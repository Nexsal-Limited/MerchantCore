import { marketStore, type MarketStoreProduct } from "../demoMarketStore";
import { fetchMarketData } from "../marketApi";
import { marketServicesStore, fetchMarketServices, type MarketService } from "../servicesStore";
import { addToMarketCart, getMarketCartTotals, marketCartStore } from "../cart";
import { api } from "@/lib/api";
import {
  interpretAssistantCommand,
  summarizeAssistantToolResult,
  type AssistantTool,
  type AssistantToolResult,
} from "./assistantLLM";
import { buildAssistantAppContext, type AssistantAppContext } from "./assistantContext";
import { getMyShop, getUploadedSourceMap } from "../marketUpload";
import {
  assistantStore,
  pushMessage,
  setAssistantBusy,
  setLastProducts,
  uid,
  updateMessage,
  type AssistantAction,
  type AssistantMessage,
  type AssistantPendingConfirmation,
  type AssistantProductRef,
  type AssistantServiceRef,
  type AssistantStep,
} from "./assistantStore";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Ctx = {
  ownerKey: string;
  isOrgMember: boolean;
  isLoggedIn: boolean;
  navigate: (path: string) => void;
  requireAuth: () => boolean;
  userName?: string;
  userEmail?: string;
  orgName?: string;
  orgRole?: string;
};

interface ToolExecution extends AssistantToolResult {
  products?: AssistantProductRef[];
  services?: AssistantServiceRef[];
  actions?: AssistantAction[];
}

interface StepTracker {
  add: (label: string, detail?: string) => string;
  update: (id: string, label: string, detail?: string) => void;
  done: (id: string, detail?: string) => void;
  error: (id: string, detail?: string) => void;
  list: () => AssistantStep[];
}

function createStepTracker(msgId: string): StepTracker {
  const steps: AssistantStep[] = [];
  const emit = () => updateMessage(msgId, { steps: steps.map((s) => ({ ...s })) });
  return {
    add(label, detail) {
      const id = uid("step");
      steps.push({ id, label, status: "running", detail });
      emit();
      return id;
    },
    update(id, label, detail) {
      const step = steps.find((s) => s.id === id);
      if (step) {
        step.label = label;
        step.status = "running";
        if (detail !== undefined) step.detail = detail;
      }
      emit();
    },
    done(id, detail) {
      const step = steps.find((s) => s.id === id);
      if (step) {
        step.status = "done";
        if (detail !== undefined) step.detail = detail;
      }
      emit();
    },
    error(id, detail) {
      const step = steps.find((s) => s.id === id);
      if (step) {
        step.status = "error";
        if (detail !== undefined) step.detail = detail;
      }
      emit();
    },
    list() {
      return steps.map((s) => ({ ...s }));
    },
  };
}

function toRef(p: MarketStoreProduct): AssistantProductRef {
  return {
    product_id: p.product_id,
    product_name: p.product_name,
    product_price: p.product_price,
    shop_name: p.shop_name || "Market",
    productImageUrl: p.productImageUrl,
    category: p.category,
    inStock: p.inStock,
  };
}

function toServiceRef(s: MarketService): AssistantServiceRef {
  return {
    id: s.id,
    name: s.name,
    shop_name: s.shop_name || "Market",
    price: s.price,
    image_url: s.image_url,
    rating: s.rating,
    description: s.description || undefined,
  };
}

function normalize(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function includesAny(text: string, words: string[]) {
  return words.some((w) => text.includes(w));
}

function scoreProduct(p: MarketStoreProduct, q: string) {
  const hay = normalize(`${p.product_name} ${p.category} ${(p.keywords || []).join(" ")} ${p.description || ""}`);
  const tokens = normalize(q).split(" ").filter((t) => t.length > 1);
  let score = 0;
  for (const t of tokens) {
    if (normalize(p.product_name).includes(t)) score += 4;
    else if (normalize(p.category).includes(t)) score += 3;
    else if ((p.keywords || []).some((k) => normalize(k).includes(t))) score += 2;
    else if (hay.includes(t)) score += 1;
  }
  if (p.inStock) score += 0.2;
  return score;
}

function findProductsByQuery(query: string, limit = 8): MarketStoreProduct[] {
  const q = normalize(query);
  const tokens = q.split(" ").filter((t) => t.length > 1);
  const products = marketStore.getState().products;
  return products
    .map((p) => ({ p, score: scoreProduct(p, q) }))
    .filter(({ p, score }) => score > 0 || tokens.some((t) => normalize(`${p.product_name} ${p.category} ${(p.keywords || []).join(" ")}`).includes(t)))
    .sort((a, b) => b.score - a.score || Number(b.p.product_rating || 0) - Number(a.p.product_rating || 0))
    .slice(0, limit)
    .map(({ p }) => p);
}

function findProductsByShop(shopQuery: string): MarketStoreProduct[] {
  const q = normalize(shopQuery);
  const products = marketStore.getState().products;
  return products.filter((p) => normalize(p.shop_name || "").includes(q));
}

function latestProducts(limit = 8): MarketStoreProduct[] {
  return [...marketStore.getState().products]
    .sort((a, b) => new Date(b.uploadedAt || 0).getTime() - new Date(a.uploadedAt || 0).getTime())
    .slice(0, limit);
}

function money(value: number) {
  return `NLE ${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function openMarketPath(suffix = ""): string {
  return typeof window !== "undefined" && window.location.pathname.startsWith("/market")
    ? `/market${suffix}`
    : `/home/market${suffix}`;
}

function lastResultProducts() {
  const source = assistantStore.getState().lastProducts;
  return source
    .map((r) => marketStore.getState().products.find((p) => p.product_id === r.product_id))
    .filter((p): p is MarketStoreProduct => !!p);
}

async function getInventoryProducts(ctx: Ctx): Promise<Array<Record<string, unknown>>> {
  if (!ctx.isLoggedIn) return [];
  return (ctx.isOrgMember ? api.org.getProducts() : api.getProducts()).catch(() => []) as Promise<Array<Record<string, unknown>>>;
}

function matchInventoryProduct(products: Array<Record<string, unknown>>, match: { id?: string; sku?: string; name?: string }) {
  const byId = match.id ? products.find((p) => String(p.id || "") === match.id) : undefined;
  if (byId) return byId;
  const bySku = match.sku ? products.find((p) => String(p.sku || "").toLowerCase() === match.sku!.toLowerCase()) : undefined;
  if (bySku) return bySku;
  const q = normalize(match.name || "");
  if (!q) return undefined;
  const exact = products.find((p) => normalize(String(p.name || "")) === q);
  if (exact) return exact;
  const contains = products.filter((p) => normalize(String(p.name || "")).includes(q) || q.includes(normalize(String(p.name || ""))));
  if (contains.length === 1) return contains[0];
  return undefined;
}

function findInventoryMatches(products: Array<Record<string, unknown>>, match: { id?: string; sku?: string; name?: string }) {
  const q = normalize(match.name || "");
  return products.filter((p) => {
    if (match.id && String(p.id || "") === match.id) return true;
    if (match.sku && String(p.sku || "").toLowerCase() === match.sku.toLowerCase()) return true;
    if (q && normalize(String(p.name || "")).includes(q)) return true;
    return false;
  }).slice(0, 8);
}

function canManageInventory(ctx: Ctx) {
  if (!ctx.isLoggedIn) return { ok: false, reason: "Sign in to manage inventory." };
  if (!ctx.isOrgMember) return { ok: true, reason: "" }; // personal account owns its products
  const role = (ctx.orgRole || "").toLowerCase();
  const staffRoles = new Set(["staff", "manager", "admin", "super-admin", "hrm-manager", "finance-manager", "logistics-manager"]);
  return staffRoles.has(role) ? { ok: true, reason: "" } : { ok: false, reason: "Your role does not have permission to change inventory." };
}

function canDeleteInventory(ctx: Ctx) {
  if (!ctx.isLoggedIn) return { ok: false, reason: "Sign in to manage inventory." };
  if (!ctx.isOrgMember) return { ok: true, reason: "" };
  const role = (ctx.orgRole || "").toLowerCase();
  const managerRoles = new Set(["manager", "admin", "super-admin", "hrm-manager", "finance-manager", "logistics-manager"]);
  return managerRoles.has(role) ? { ok: true, reason: "" } : { ok: false, reason: "Only managers/admins can delete inventory items." };
}

function canManageMarket(ctx: Ctx) {
  if (!ctx.isLoggedIn || !ctx.isOrgMember) return { ok: false, reason: "Market publishing is available for organisation members." };
  const role = (ctx.orgRole || "").toLowerCase();
  const managerRoles = new Set(["manager", "admin", "super-admin", "hrm-manager", "finance-manager", "logistics-manager"]);
  return managerRoles.has(role) ? { ok: true, reason: "" } : { ok: false, reason: "Only managers/admins can publish or remove market listings." };
}

function productActions(ctx: Ctx): AssistantAction[] {
  const actions: AssistantAction[] = [];
  if (ctx.isLoggedIn) actions.push({ label: "Add to inventory", onClick: () => { void runAssistantCommand("Add these to my inventory", ctx); } });
  actions.push({ label: "Add to cart", onClick: () => { void runAssistantCommand("Add these to the cart", ctx); } });
  return actions;
}

async function addProductsToInventory(products: MarketStoreProduct[], ctx: Ctx, onProgress: (done: number, total: number, name: string) => void) {
  const result = { added: 0, skipped: 0, failed: 0 };
  const existing = await getInventoryProducts(ctx);
  const existingSku = new Set(existing.map((p) => String(p.sku || "").toLowerCase()));
  const existingName = new Set(existing.map((p) => String(p.name || "").toLowerCase()));

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    onProgress(i + 1, products.length, p.product_name);
    const sku = `MKT-${p.product_id.slice(0, 8).toUpperCase()}`;
    if (existingSku.has(sku.toLowerCase()) || existingName.has(p.product_name.toLowerCase())) {
      result.skipped++;
      continue;
    }
    const payload = { name: p.product_name, sku, price: Number(p.product_price) || 0, stock: p.inStock ? 10 : 0, category: p.category || "Market", image: p.productImageUrl };
    try {
      if (ctx.isOrgMember) await api.org.createProduct(payload as never);
      else await api.createProduct(payload);
      existingSku.add(sku.toLowerCase());
      existingName.add(p.product_name.toLowerCase());
      result.added++;
    } catch {
      result.failed++;
    }
    await sleep(120);
  }
  return result;
}


export async function confirmPendingAction(confirmed: boolean, ctx: Ctx) {
  const pending = assistantStore.getState().pendingConfirmation;
  if (!pending) return;
  assistantStore.setState({ ...assistantStore.getState(), pendingConfirmation: undefined });
  // mark latest confirmation message as resolved
  const msgs = assistantStore.getState().messages;
  const last = [...msgs].reverse().find((m) => m.confirmation && m.confirmation.status === "pending");
  if (last) updateMessage(last.id, { confirmation: { ...last.confirmation!, status: confirmed ? "confirmed" : "cancelled" } });
  if (!confirmed) {
    pushMessage({ id: uid("m"), role: "assistant", text: "Cancelled. Nothing was changed.", createdAt: Date.now() });
    return;
  }

  // Execute the confirmed action
  setAssistantBusy(true);
  const msgId = uid("m");
  const tracker = createStepTracker(msgId);
  pushMessage({ id: msgId, role: "assistant", text: "", createdAt: Date.now() });
  try {
    const execution = await executeConfirmedTool(pending.tool, ctx, tracker);
    updateMessage(msgId, { text: execution.summary, steps: tracker.list(), actions: execution.actions, products: execution.products, services: execution.services });
  } catch (e) {
    updateMessage(msgId, { text: e instanceof Error ? e.message : "Action failed.", steps: tracker.list() });
  } finally {
    setAssistantBusy(false);
  }
}

function notifyInventoryChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("merchantcore:inventory-changed"));
  }
}

async function refreshAfterInventoryMutation() {
  notifyInventoryChanged();
  // Warm dashboard cache in background so dashboard reflects changes when opened/visible.
  import("@/lib/dashboardCache").then(({ refreshDashboardCache, refreshOrgDashboardCache }) => {
    void refreshDashboardCache().catch(() => undefined);
    void refreshOrgDashboardCache().catch(() => undefined);
  }).catch(() => undefined);
}

async function refreshAfterMarketMutation(ownerKey: string) {
  // Refresh market listings/products so market pages reflect changes without manual refresh.
  try { await getMyShop(ownerKey); } catch { /* ignore */ }
  try {
    const data = await fetchMarketData();
    marketStore.setState({ ...marketStore.getState(), ...data, fetchError: null });
  } catch {
    /* keep existing store data */
  }
  notifyInventoryChanged();
}

async function executeConfirmedTool(tool: AssistantTool, ctx: Ctx, tracker: StepTracker): Promise<ToolExecution> {
  switch (tool.type) {
    case "inventory_create": {
      const perm = canManageInventory(ctx);
      if (!perm.ok) return { summary: perm.reason };
      const step = tracker.add("Creating inventory item", tool.item.name);
      try {
        const payload = {
          name: tool.item.name,
          sku: tool.item.sku || `AI-${Date.now().toString().slice(-6)}`,
          price: Number(tool.item.price ?? 0),
          stock: Number(tool.item.stock ?? 0),
          category: tool.item.category || "General",
          image: tool.item.image,
        };
        const created = ctx.isOrgMember ? await api.org.createProduct(payload as never) : await api.createProduct(payload);
        await refreshAfterInventoryMutation();
        tracker.done(step, `Created ${String((created as Record<string, unknown>)?.name || payload.name)}`);
        return {
          summary: `Created inventory item "${payload.name}" (SKU ${payload.sku}, price ${money(payload.price)}, stock ${payload.stock}).`,
          data: { created: payload },
          actions: [{ label: "Open inventory", onClick: () => ctx.navigate("/home/inventory") }],
        };
      } catch (e) {
        tracker.error(step, e instanceof Error ? e.message : "Failed");
        return { summary: `Could not create the item: ${e instanceof Error ? e.message : "unknown error"}` };
      }
    }
    case "inventory_update": {
      const perm = canManageInventory(ctx);
      if (!perm.ok) return { summary: perm.reason };
      const step = tracker.add("Updating inventory item");
      const products = await getInventoryProducts(ctx);
      const target = matchInventoryProduct(products, tool.match);
      if (!target) {
        tracker.error(step, "Item not found");
        const matches = findInventoryMatches(products, tool.match);
        return { summary: matches.length ? `I couldn't uniquely identify that item. Matches: ${matches.map((p) => `${String(p.name)} [${String(p.sku)}]`).join(", ")}.` : "I couldn't find that inventory item. Check the name/SKU." };
      }
      try {
        const id = String(target.id);
        const updated = ctx.isOrgMember ? await api.org.updateProduct(id, tool.patch as never) : await api.updateProduct(id, tool.patch);
        await refreshAfterInventoryMutation();
        tracker.done(step, `Updated ${String((updated as Record<string, unknown>)?.name || target.name)}`);
        return {
          summary: `Updated "${String(target.name)}". Changes: ${Object.entries(tool.patch).map(([k, v]) => `${k}=${String(v)}`).join(", ")}.`,
          data: { id, before: { name: target.name, sku: target.sku, price: target.price, stock: target.stock, category: target.category }, patch: tool.patch },
          actions: [{ label: "Open inventory", onClick: () => ctx.navigate("/home/inventory") }],
        };
      } catch (e) {
        tracker.error(step, e instanceof Error ? e.message : "Failed");
        return { summary: `Could not update "${String(target.name)}": ${e instanceof Error ? e.message : "unknown error"}` };
      }
    }
    case "inventory_delete": {
      const perm = canDeleteInventory(ctx);
      if (!perm.ok) return { summary: perm.reason };
      const step = tracker.add("Deleting inventory item");
      const products = await getInventoryProducts(ctx);
      const target = matchInventoryProduct(products, tool.match);
      if (!target) {
        tracker.error(step, "Item not found");
        return { summary: "I couldn't find that inventory item to delete. Check the name/SKU." };
      }
      try {
        const id = String(target.id);
        if (ctx.isOrgMember) await api.org.deleteProduct(id); else await api.deleteProduct(id);
        await refreshAfterInventoryMutation();
        tracker.done(step, `Deleted ${String(target.name)}`);
        return {
          summary: `Deleted inventory item "${String(target.name)}" (SKU ${String(target.sku || "")}).`,
          data: { deleted: { id, name: target.name, sku: target.sku } },
          actions: [{ label: "Open inventory", onClick: () => ctx.navigate("/home/inventory") }],
        };
      } catch (e) {
        tracker.error(step, e instanceof Error ? e.message : "Failed");
        return { summary: `Could not delete "${String(target.name)}": ${e instanceof Error ? e.message : "unknown error"}` };
      }
    }
    case "market_publish": {
      const perm = canManageMarket(ctx);
      if (!perm.ok) return { summary: perm.reason };
      const step = tracker.add("Publishing to market");
      const products = await getInventoryProducts(ctx);
      const target = matchInventoryProduct(products, tool.match);
      if (!target) { tracker.error(step, "Item not found"); return { summary: "I couldn't find that inventory item to publish." }; }
      const shop = await getMyShop(ctx.ownerKey);
      if (!shop?.id) { tracker.error(step, "No shop"); return { summary: "Create a market shop first, then I can publish products to it." }; }
      const existingMap = await getUploadedSourceMap(ctx.ownerKey);
      const sourceId = String(target.id || "");
      if (existingMap[sourceId]) { tracker.done(step, "Already on market"); return { summary: `"${String(target.name)}" is already published on your market shop.` }; }
      const image = String(target.image || "");
      if (!image) { tracker.error(step, "Image required"); return { summary: `"${String(target.name)}" needs an image before it can be published to the market.` }; }
      try {
        await api.market.createProduct(shop.id, {
          name: String(target.name),
          price: Number(target.price || 0),
          category: String(target.category || "General"),
          in_stock: Number(target.stock || 0) > 0,
          image_url: image,
          keywords: [String(target.name).toLowerCase()],
          source_id: sourceId,
          variants: [],
        });
        await refreshAfterMarketMutation(ctx.ownerKey);
        tracker.done(step, `Published ${String(target.name)}`);
        return { summary: `Published "${String(target.name)}" to ${shop.shop_name}.`, data: { published: { name: target.name, shop: shop.shop_name } }, actions: [{ label: "Open market", onClick: () => ctx.navigate(openMarketPath()) }] };
      } catch (e) {
        tracker.error(step, e instanceof Error ? e.message : "Failed");
        return { summary: `Could not publish "${String(target.name)}": ${e instanceof Error ? e.message : "unknown error"}` };
      }
    }
    case "market_remove": {
      const perm = canManageMarket(ctx);
      if (!perm.ok) return { summary: perm.reason };
      const step = tracker.add("Removing from market");
      let marketProductId = tool.match.marketProductId;
      let name = tool.match.name || "market item";
      if (!marketProductId && tool.match.name) {
        const shop = await getMyShop(ctx.ownerKey);
        if (shop?.id) {
          const res = await api.market.getShop(shop.id).catch(() => null) as Record<string, unknown> | null;
          const products = Array.isArray(res?.products) ? (res!.products as Array<Record<string, unknown>>) : [];
          const q = normalize(tool.match.name);
          const found = products.find((p) => normalize(String(p.name || "")) === q) || products.find((p) => normalize(String(p.name || "")).includes(q));
          if (found) { marketProductId = String(found.id); name = String(found.name || name); }
        }
      }
      if (!marketProductId) { tracker.error(step, "Listing not found"); return { summary: "I couldn't find that market listing. Open your shop and tell me the exact product name." }; }
      try {
        await api.market.deleteProduct(marketProductId);
        await refreshAfterMarketMutation(ctx.ownerKey);
        tracker.done(step, `Removed ${name}`);
        return { summary: `Removed "${name}" from the market.`, data: { removed: { marketProductId, name } }, actions: [{ label: "Open market", onClick: () => ctx.navigate(openMarketPath()) }] };
      } catch (e) {
        tracker.error(step, e instanceof Error ? e.message : "Failed");
        return { summary: `Could not remove "${name}": ${e instanceof Error ? e.message : "unknown error"}` };
      }
    }
    default:
      return { summary: "Nothing to do." };
  }
}

function makeConfirmation(tool: AssistantTool, appContext: AssistantAppContext): AssistantPendingConfirmation | null {
  if (tool.type === "inventory_create") {
    const item = tool.item;
    return {
      id: uid("confirm"),
      tool,
      title: "Create inventory item",
      prompt: `I can create this inventory item. Please confirm before I make changes.\n\nName: ${item.name}\nSKU: ${item.sku || "(auto)"}\nPrice: ${money(Number(item.price || 0))}\nStock: ${Number(item.stock || 0)}\nCategory: ${item.category || "General"}`,
      confirmLabel: "Create item",
      cancelLabel: "Cancel",
      danger: false,
      status: "pending",
    };
  }
  if (tool.type === "inventory_update") {
    const target = (appContext.inventory?.sample || []).find((p) => (tool.match.id && String(p.id || "") === tool.match.id) || (tool.match.sku && p.sku.toLowerCase() === tool.match.sku.toLowerCase()) || (tool.match.name && normalize(p.name) === normalize(tool.match.name!)));
    const targetLabel = target ? `${target.name} (SKU ${target.sku})` : (tool.match.name || tool.match.sku || tool.match.id || "item");
    const changes = Object.entries(tool.patch).map(([k, v]) => `${k}: ${String(v)}`).join("\n");
    return { id: uid("confirm"), tool, title: "Update inventory item", prompt: `I can update this inventory item. Please confirm.\n\nItem: ${targetLabel}\nChanges:\n${changes}`, confirmLabel: "Apply update", cancelLabel: "Cancel", danger: false, status: "pending" };
  }
  if (tool.type === "inventory_delete") {
    const target = (appContext.inventory?.sample || []).find((p) => (tool.match.id && String(p.id || "") === tool.match.id) || (tool.match.sku && p.sku.toLowerCase() === tool.match.sku.toLowerCase()) || (tool.match.name && normalize(p.name) === normalize(tool.match.name!)));
    const targetLabel = target ? `${target.name} (SKU ${target.sku}, stock ${target.stock})` : (tool.match.name || tool.match.sku || tool.match.id || "item");
    return { id: uid("confirm"), tool, title: "Delete inventory item", prompt: `This will permanently delete an inventory item. This cannot be undone.\n\nItem: ${targetLabel}\n\nConfirm only if you are sure.`, confirmLabel: "Delete item", cancelLabel: "Cancel", danger: true, status: "pending" };
  }
  if (tool.type === "market_publish") {
    const target = (appContext.inventory?.sample || []).find((p) => (tool.match.id && String(p.id || "") === tool.match.id) || (tool.match.sku && p.sku.toLowerCase() === tool.match.sku.toLowerCase()) || (tool.match.name && normalize(p.name) === normalize(tool.match.name!)));
    const targetLabel = target ? `${target.name} (SKU ${target.sku}, ${money(target.price)})` : (tool.match.name || tool.match.sku || tool.match.id || "item");
    const shop = appContext.myShop?.name || "your market shop";
    return { id: uid("confirm"), tool, title: "Publish to market", prompt: `I can publish this inventory item to ${shop}.\n\nItem: ${targetLabel}\n\nConfirm to publish it.`, confirmLabel: "Publish", cancelLabel: "Cancel", danger: false, status: "pending" };
  }
  if (tool.type === "market_remove") {
    const targetLabel = tool.match.name || tool.match.marketProductId || "market listing";
    return { id: uid("confirm"), tool, title: "Remove from market", prompt: `This will remove a listing from your market shop.\n\nListing: ${targetLabel}\n\nConfirm only if you are sure.`, confirmLabel: "Remove listing", cancelLabel: "Cancel", danger: true, status: "pending" };
  }
  return null;
}

async function executeTool(tool: AssistantTool, ctx: Ctx, _appContext: AssistantAppContext, tracker: StepTracker): Promise<ToolExecution> {
  switch (tool.type) {
    case "none":
      return { summary: "" };

    case "market_search": {
      const step = tracker.add("Searching the market", `Query: ${tool.query}`);
      await sleep(200);
      const matches = findProductsByQuery(tool.query, 8);
      const refs = matches.map(toRef);
      setLastProducts(refs);
      tracker.done(step, `${matches.length} match(es)`);
      return { summary: matches.length ? `Found ${matches.length} product(s) matching "${tool.query}".` : `No products matched "${tool.query}".`, data: { query: tool.query, count: matches.length, products: refs.map((p) => ({ name: p.product_name, shop: p.shop_name, price: p.product_price, inStock: p.inStock })) }, products: refs, actions: refs.length ? productActions(ctx) : [{ label: "Browse products", onClick: () => ctx.navigate(openMarketPath("/products")) }] };
    }
    case "market_latest": {
      const step = tracker.add("Finding the latest products", tool.query ? `Filter: ${tool.query}` : "Sorting by newest");
      await sleep(200);
      const matches = tool.query ? findProductsByQuery(tool.query, 8) : latestProducts(8);
      const refs = matches.map(toRef);
      setLastProducts(refs);
      tracker.done(step, `${matches.length} item(s)`);
      return { summary: matches.length ? `Found ${matches.length} latest item(s)${tool.query ? ` matching "${tool.query}"` : ""}.` : `No latest items were found.`, data: { filter: tool.query, count: matches.length, products: refs.map((p) => ({ name: p.product_name, shop: p.shop_name, price: p.product_price, inStock: p.inStock })) }, products: refs, actions: refs.length ? productActions(ctx) : [] };
    }
    case "market_shop": {
      const step = tracker.add("Finding shop products", `Shop: ${tool.shop}`);
      await sleep(200);
      const matches = findProductsByShop(tool.shop);
      const refs = matches.slice(0, 10).map(toRef);
      setLastProducts(refs);
      tracker.done(step, `${matches.length} item(s)`);
      return { summary: matches.length ? `Found ${matches.length} product(s) from "${tool.shop}".` : `No products were found for a shop matching "${tool.shop}".`, data: { shop: tool.shop, count: matches.length, products: refs.map((p) => ({ name: p.product_name, shop: p.shop_name, price: p.product_price, inStock: p.inStock })) }, products: refs, actions: refs.length ? productActions(ctx) : [{ label: "Browse shops", onClick: () => ctx.navigate(openMarketPath()) }] };
    }
    case "service_search": {
      const step = tracker.add("Searching services", tool.query ? `Query: ${tool.query}` : "Loading services");
      if (marketServicesStore.getState().items.length === 0) await fetchMarketServices().catch(() => undefined);
      const q = normalize(tool.query || "");
      const items = marketServicesStore.getState().items.filter((s) => !q || normalize(`${s.name} ${s.description || ""} ${s.shop_name || ""}`).includes(q)).slice(0, 8);
      const refs = items.map(toServiceRef);
      tracker.done(step, `${items.length} match(es)`);
      return { summary: items.length ? `Found ${items.length} service(s)${tool.query ? ` matching "${tool.query}"` : ""}.` : `No services were found${tool.query ? ` for "${tool.query}"` : ""}.`, data: { query: tool.query, count: items.length, services: refs.map((s) => ({ name: s.name, shop: s.shop_name, price: s.price, rating: s.rating })) }, services: refs, actions: [{ label: "Open services", onClick: () => ctx.navigate(openMarketPath("/services")) }] };
    }
    case "inventory_low_stock": {
      const step = tracker.add("Checking inventory stock levels");
      const inventory = await getInventoryProducts(ctx);
      const low = inventory.map((p) => ({ name: String(p.name || ""), sku: String(p.sku || ""), stock: Number(p.stock || 0), status: String(p.status || "") })).filter((p) => p.status === "low-stock" || p.status === "out-of-stock" || p.stock <= 20);
      tracker.done(step, `${low.length} low/out-of-stock item(s)`);
      return { summary: low.length ? `${low.length} item(s) need attention: ${low.slice(0, 8).map((p) => `${p.name} (${p.stock} left)`).join(", ")}.` : "No low-stock or out-of-stock items were found.", data: { count: low.length, items: low.slice(0, 15) }, actions: ctx.isLoggedIn ? [{ label: "Open inventory", onClick: () => ctx.navigate("/home/inventory") }] : [] };
    }
    case "add_last_to_cart": {
      const products = lastResultProducts().filter((p) => p.inStock);
      if (products.length === 0) return { summary: "There are no in-stock product results to add. Search for products first." };
      const step = tracker.add(`Adding ${products.length} item(s) to cart`);
      let added = 0;
      for (const p of products) { if (addToMarketCart(p)) added++; await sleep(60); }
      const cart = marketCartStore.getState().items;
      const totals = getMarketCartTotals(cart);
      tracker.done(step, `${added} item(s) added`);
      return { summary: `Added ${added} item(s) to the cart.`, data: { added, cartCount: cart.reduce((sum, item) => sum + item.quantity, 0), total: totals.total }, actions: [{ label: "Open market cart", onClick: () => ctx.navigate(openMarketPath()) }] };
    }
    case "add_last_to_inventory": {
      if (!ctx.isLoggedIn) return { summary: "Adding products to inventory requires a signed-in account." };
      const products = lastResultProducts();
      if (products.length === 0) return { summary: "There are no product results to add yet. Ask me to find products first, then say \"Add these to my inventory\"." };
      const step = tracker.add(`Adding ${products.length} item(s) to inventory`, "Starting...");
      const res = await addProductsToInventory(products, ctx, (done, total, name) => { tracker.update(step, `Adding ${products.length} item(s) to inventory`, `(${done}/${total}) ${name}`); });
      if (res.added > 0) await refreshAfterInventoryMutation();
      tracker.done(step, `Added ${res.added}, skipped ${res.skipped}, failed ${res.failed}`);
      return { summary: `Inventory update complete. Added ${res.added}, skipped ${res.skipped}, failed ${res.failed}.`, data: res, actions: [{ label: "Open inventory", onClick: () => ctx.navigate("/home/inventory") }] };
    }
    case "navigate": {
      const route = _appContext.routes.find((r) => r.path === tool.path);
      if (!route) return { summary: `I can't open "${tool.path}" because it is not an available page.` };
      const step = tracker.add(`Opening ${route.label}`, route.path);
      await sleep(120);
      ctx.navigate(route.path);
      tracker.done(step, "Opened");
      return { summary: `Opened ${route.label}.`, data: { path: route.path, label: route.label } };
    }
    // write tools should be confirmed before execution
    case "inventory_create":
    case "inventory_update":
    case "inventory_delete":
    case "market_publish":
    case "market_remove":
      return executeConfirmedTool(tool, ctx, tracker);
  }
}

function dashboardSummary(appContext: AssistantAppContext): string {
  const dashboard = appContext.dashboard;
  if (!dashboard) return "I don't have dashboard data yet. Open your dashboard once so I can load the latest figures, or ask me again in a moment.";
  const s = dashboard.stats;
  const recent = dashboard.recentTransactions.slice(0, 3).map((t) => `${t.type || "transaction"}${t.customer_name ? ` for ${t.customer_name}` : ""} (${money(t.amount)}, ${t.status})`).join("; ");
  const alerts = dashboard.alerts.length ? ` Alerts: ${dashboard.alerts.slice(0, 3).map((a) => a.description).join("; ")}.` : " No active alerts.";
  return ["Here is your dashboard summary:", `- Total revenue: ${money(s.totalRevenue)}`, `- Revenue this month: ${money(s.monthlyRevenue)}`, `- Orders: ${s.totalOrders}`, `- Active customers: ${s.activeCustomers}`, `- Inventory value: ${money(s.inventoryValue)}`, `- Low stock alerts: ${s.lowStockAlerts}`, `- Credit outstanding: ${money(s.creditOutstanding)}`, `- Average order value: ${money(s.avgTicket)}`, recent ? `Recent activity: ${recent}.` : "No recent transactions are available."].join("\n") + alerts;
}

function inventorySummary(appContext: AssistantAppContext): string {
  const inventory = appContext.inventory;
  if (!inventory) return "You need to be signed in to see inventory information.";
  const low = inventory.lowStockItems.slice(0, 6).map((p) => `${p.name} (${p.stock} left)`).join(", ");
  return [`Inventory summary: ${inventory.count} product(s), total value ${money(inventory.totalValue)}.`, `Low stock: ${inventory.lowStock}. Out of stock: ${inventory.outOfStock}.`, low ? `Needs attention: ${low}.` : "No low-stock items need attention."].join("\n");
}

function cartSummary(appContext: AssistantAppContext): string {
  const cart = appContext.cart;
  if (cart.count === 0) return "Your market cart is empty.";
  const items = cart.items.slice(0, 8).map((i) => `${i.name} x ${i.quantity} (NLE ${i.price})`).join(", ");
  return `Your cart has ${cart.count} item(s): ${items}. Subtotal ${money(cart.subtotal)}, tax ${money(cart.tax)}, total ${money(cart.total)}.`;
}

function localHelp(appContext: AssistantAppContext): string {
  const orgLine = appContext.user.isOrgMember ? ` You are working in ${appContext.user.orgName || "your organisation"}${appContext.user.role ? ` as ${appContext.user.role}` : ""}.` : " Sign in to an organisation workspace for inventory actions.";
  return `I'm your MerchantCore assistant. I can summarise your dashboard, review inventory and low stock, check your cart, search the market, find services, navigate the app, and manage actions like adding items to cart, creating/editing/deleting inventory items, and publishing/removing market listings (with confirmation).${orgLine}`;
}

async function runLocalAssistant(text: string, ctx: Ctx, appContext: AssistantAppContext, msgId: string, tracker: StepTracker): Promise<void> {
  const lower = normalize(text);
  const finish = (reply: string, extra?: Partial<AssistantMessage>) => { updateMessage(msgId, { text: reply, steps: tracker.list(), ...extra }); };

  if (includesAny(lower, ["dashboard", "revenue", "sales", "orders", "customers", "business summary", "summarize my", "summary of my"])) {
    finish(dashboardSummary(appContext), { suggestions: ["What stock is low?", "What is in my cart?", "Show latest products"] }); return;
  }
  if (includesAny(lower, ["inventory", "stock", "restock", "low stock", "out of stock"])) {
    if (includesAny(lower, ["low", "restock", "out of stock", "attention"])) {
      const execution = await executeTool({ type: "inventory_low_stock" }, ctx, appContext, tracker);
      finish(execution.summary, { actions: execution.actions }); return;
    }
    finish(inventorySummary(appContext), { suggestions: ["What stock is low?", "Open inventory"], actions: ctx.isLoggedIn ? [{ label: "Open inventory", onClick: () => ctx.navigate("/home/inventory") }] : undefined }); return;
  }
  if (includesAny(lower, ["cart", "basket"])) {
    finish(cartSummary(appContext), { suggestions: ["Add these to the cart", "Show latest products"], actions: [{ label: "Open market", onClick: () => ctx.navigate(openMarketPath()) }] }); return;
  }
  const greeting = /^(hi|hello|hey|yo|good\s+(morning|afternoon|evening)|howdy)[!. ]*$/i.test(text.trim());
  if (greeting || includesAny(lower, ["help", "what can you do", "how can you help", "who are you"])) {
    finish(localHelp(appContext), { suggestions: ["Summarize my dashboard", "What stock is low?", "Find latest phone items"] }); return;
  }
  if (includesAny(lower, ["open ", "go to ", "take me to ", "navigate to "])) {
    const route = appContext.routes.find((r) => lower.includes(normalize(r.label)) || lower.includes(r.path));
    if (route) { const execution = await executeTool({ type: "navigate", path: route.path }, ctx, appContext, tracker); finish(execution.summary); return; }
  }
  let tool: AssistantTool | null = null;
  const shopMatch = text.match(/(?:from|in|at)\s+(?:the\s+)?(.+?)(?:\s+store|\s+shop)?$/i);
  if (includesAny(lower, ["get all product", "get products", "show products", "products from", "items from"]) && shopMatch) {
    const shop = shopMatch[1].replace(/^(all\s+)?(products?|items?)\s+(from|in|at)\s+/i, "").trim();
    if (shop) tool = { type: "market_shop", shop };
  }
  if (!tool && includesAny(lower, ["latest", "newest", "new arrivals", "recent"])) {
    const query = lower.replace(/(bring me|show me|find|get|the|latest|newest|new|arrivals|items|item|products|product|in|market|please)/g, " ").replace(/\s+/g, " ").trim();
    tool = { type: "market_latest", query: query || undefined };
  }
  if (!tool && includesAny(lower, ["service", "services"])) {
    const query = lower.replace(/(find|show|get|search|service|services|for|me|please)/g, " ").replace(/\s+/g, " ").trim();
    tool = { type: "service_search", query: query || undefined };
  }
  if (!tool && includesAny(lower, ["find", "search", "show", "get", "browse", "product", "products", "item", "items"])) {
    tool = { type: "market_search", query: text };
  }
  if (tool) { const execution = await executeTool(tool, ctx, appContext, tracker); finish(execution.summary, { products: execution.products, services: execution.services, actions: execution.actions }); return; }

  finish(localHelp(appContext), { suggestions: ["Summarize my dashboard", "What stock is low?", "Find latest phone items"] });
}

export async function runAssistantCommand(input: string, ctx: Ctx) {
  const text = input.trim();
  if (!text || assistantStore.getState().busy) return;
  if (assistantStore.getState().pendingConfirmation) {
    pushMessage({ id: uid("u"), role: "user", text, createdAt: Date.now() });
    pushMessage({ id: uid("m"), role: "assistant", text: "Please confirm or cancel the pending action above first.", createdAt: Date.now() });
    return;
  }

  const history = assistantStore.getState().messages
    .filter((m) => m.id !== "welcome" && (m.role === "user" || m.role === "assistant"))
    .slice(-10)
    .map((m) => ({ role: m.role, text: m.text }));

  pushMessage({ id: uid("u"), role: "user", text, createdAt: Date.now() });
  setAssistantBusy(true);

  const msgId = uid("m");
  const tracker = createStepTracker(msgId);
  pushMessage({ id: msgId, role: "assistant", text: "", createdAt: Date.now() });
  const readingStep = tracker.add("Reading app data", "Dashboard, inventory, market and cart");

  try {
    const appContext = await buildAssistantAppContext({
      isOrgMember: ctx.isOrgMember,
      isLoggedIn: ctx.isLoggedIn,
      orgName: ctx.orgName,
      userName: ctx.userName,
      userEmail: ctx.userEmail,
      orgRole: ctx.orgRole,
      ownerKey: ctx.ownerKey,
      lastProducts: assistantStore.getState().lastProducts,
    });
    tracker.done(readingStep, `${appContext.user.isLoggedIn ? "Account" : "Guest"}, ${appContext.market.products} market products, ${appContext.inventory?.count ?? 0} inventory items`);

    const planStep = tracker.add("Understanding your request");
    try {
      const result = await interpretAssistantCommand({ input: text, history, appContext, canAddInventory: ctx.isLoggedIn });
      tracker.done(planStep, result.provider === "local" ? "local fallback" : `${result.provider}${result.model ? ` / ${result.model}` : ""}`);

      if (result.plan.tool.type === "none") {
        if (result.provider === "local") {
          // Server not configured for AI; use local assistant.
          await runLocalAssistant(text, ctx, appContext, msgId, tracker);
          return;
        }
        updateMessage(msgId, { text: result.plan.reply, steps: tracker.list(), suggestions: result.plan.suggestions });
        return;
      }

      // Destructive / write actions require explicit confirmation.
      const confirmation = makeConfirmation(result.plan.tool, appContext);
      if (confirmation) {
        // permission pre-check for better message
        const precheck = toolPrecheck(result.plan.tool, ctx);
        if (!precheck.ok) {
          updateMessage(msgId, { text: precheck.reason, steps: tracker.list() });
          return;
        }
        updateMessage(msgId, { text: result.plan.reply || confirmation.prompt, steps: tracker.list(), confirmation: confirmation });
        assistantStore.setState({ ...assistantStore.getState(), pendingConfirmation: confirmation });
        return;
      }

      const execution = await executeTool(result.plan.tool, ctx, appContext, tracker);
      const responseStep = tracker.add("Writing the response");
      let finalText = execution.summary;
      if (result.provider !== "local") {
        try {
          const summary = await summarizeAssistantToolResult({ input: text, plan: result.plan, result: execution, appContext });
          finalText = summary.text || finalText;
          tracker.done(responseStep, `${summary.provider}${summary.model ? ` / ${summary.model}` : ""}`);
        } catch {
          tracker.done(responseStep, "Used action result");
        }
      } else {
        tracker.done(responseStep, "Local result");
      }
      updateMessage(msgId, { text: finalText, steps: tracker.list(), products: execution.products, services: execution.services, actions: execution.actions, suggestions: result.plan.suggestions });
      return;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "AI request failed";
      tracker.error(planStep, errorMessage);
      if (errorMessage.startsWith("ASSISTANT_RATE_LIMIT:")) {
        const [, reason, retryValue, ...messageParts] = errorMessage.split(":");
        const retryAfter = Math.max(1, Number(retryValue) || 1);
        const message = messageParts.join(":").trim() || "The assistant is temporarily busy. Please try again shortly.";
        const waitLabel = retryAfter >= 60
          ? `${Math.ceil(retryAfter / 60)} minute(s)`
          : `${retryAfter} second(s)`;
        updateMessage(msgId, {
          text: reason === "hourly"
            ? `${message} You can continue chatting after ${waitLabel}.`
            : `${message} Please try again in ${waitLabel}.`,
          steps: tracker.list(),
        });
        return;
      }
      // Fallback to local assistant only for provider/network failures, never for quota rejections.
      await runLocalAssistant(text, ctx, appContext, msgId, tracker);
      return;
    }
  } catch (err) {
    updateMessage(msgId, { text: err instanceof Error ? err.message : "Something went wrong while running that request.", steps: tracker.list() });
  } finally {
    setAssistantBusy(false);
  }
}

function toolPrecheck(tool: AssistantTool, ctx: Ctx): { ok: boolean; reason: string } {
  switch (tool.type) {
    case "inventory_create":
    case "inventory_update": return canManageInventory(ctx);
    case "inventory_delete": return canDeleteInventory(ctx);
    case "market_publish":
    case "market_remove": return canManageMarket(ctx);
    default: return { ok: true, reason: "" };
  }
}

export type { Ctx as AssistantContext };
