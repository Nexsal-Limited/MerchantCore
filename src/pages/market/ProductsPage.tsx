import { useState } from "react";
import { useStore } from "elk-components";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Package, Ban, Search, LayoutGrid, List } from "lucide-react";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { marketStore } from "./demoMarketStore";
import type { MarketStoreProduct } from "./demoMarketStore";
import { addToMarketCart } from "./cart";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { MarketProductCard } from "./components/MarketProductCard";
import { ProductInfoPanel } from "./components/ProductInfoPanel";


export function ProductsPage() {
  const bp = useBreakpoint();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { requireAuth } = useRequireAuth();
  const { products, catergories } = useStore(marketStore);
  const [query, setQuery] = useState("");
  const [selectedProduct, setSelectedProduct] =
    useState<MarketStoreProduct | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [layout, setLayout] = useState<"grid" | "list">("grid");

  const categories = catergories ?? ["All"];

  // Deep links from the market landing page can preselect a category. Derive
  // the active chip from the URL so no effect/setState round-trip is needed.
  const categoryParam = searchParams.get("category");
  const paramIndex = categoryParam ? categories.indexOf(categoryParam) : -1;
  const activeCat = paramIndex >= 0 ? paramIndex : 0;

  const selectCategory = (idx: number) => {
    const next = new URLSearchParams(searchParams);
    if (idx === 0) next.delete("category");
    else next.set("category", categories[idx]);
    setSearchParams(next, { replace: true });
  };

  const handleAddToCart = (product: MarketStoreProduct) => {
    if (!product.inStock || !requireAuth()) return;
    addToMarketCart(product);
    setAddedId(product.product_id);
    window.setTimeout(() => {
      setAddedId((current) =>
        current === product.product_id ? null : current,
      );
    }, 1200);

  };

  const baseProducts =
    categories[activeCat] === "All"
      ? products
      : products.filter((p) => p.category === categories[activeCat]);

  const filtered =
    query.trim() === ""
      ? baseProducts
      : baseProducts.filter(
          (p) =>
            p.product_name.toLowerCase().includes(query.toLowerCase()) ||
            p.category.toLowerCase().includes(query.toLowerCase()),
        );

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "var(--bg-page)",
        boxSizing: "border-box",
        overflowY: "auto",
        overflowX: "hidden",
        WebkitOverflowScrolling: "touch",

      }}
    >
      <div
        style={{
          position: "sticky",
          top: 0,
          paddingTop: "var(--safe-top)",
          zIndex: 20,
          display: "flex",
          flexDirection: "column",
          gap: ".7rem",
          paddingBottom: ".85rem",
          paddingLeft: "1rem",
          paddingRight: "1rem",
          borderBottom: "1px solid var(--border-default)",
          background: "var(--bg-nav)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: ".75rem",
            width: "100%",
          }}
        >
          <button
            className="click"
            onClick={() => navigate(-1)}
            aria-label="Back"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: ".4rem",
              borderRadius: "50%",
              cursor: "pointer",
              background: "var(--bg-secondary)",
              border: "1px solid var(--border-default)",
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={18} />
          </button>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: ".5rem",
              minWidth: 0,
            }}
          >

            <Package size={18} color="var(--text-info)" />
            <h1
              style={{
                margin: 0,
                fontSize: "1.05rem",
                fontWeight: 800,
                color: "var(--text-primary)",
                whiteSpace: "nowrap",
              }}
            >
              Products
            </h1>
            <span
              style={{
                fontSize: ".75rem",
                fontWeight: 600,
                padding: ".15rem .5rem",
                borderRadius: "3rem",
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-default)",
                color: "var(--text-muted)",
              }}
            >
              {products.length}
            </span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "stretch",
            gap: ".5rem",
            width: "100%",
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: ".5rem",
              flex: 1,
              minWidth: 0,
              boxSizing: "border-box",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              borderRadius: ".75rem",
              padding: ".55rem .75rem",
            }}
          >
            <Search size={16} color="var(--text-muted)" />
            <input
              placeholder="Search products..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                flex: 1,
                minWidth: 0,
                border: "none",
                outline: "none",
                background: "transparent",
                color: "var(--text-primary)",
                fontSize: ".85rem",
              }}
            />
          </div>

          <button
            type="button"
            className="click"
            onClick={() =>
              setLayout((current) => (current === "grid" ? "list" : "grid"))
            }
            aria-label={
              layout === "grid" ? "Switch to list view" : "Switch to grid view"
            }
            title={
              layout === "grid" ? "Switch to list view" : "Switch to grid view"
            }
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "2.6rem",
              flexShrink: 0,
              borderRadius: ".75rem",
              border: "1px solid var(--border-default)",
              background: "var(--bg-surface)",
              color: "var(--text-primary)",
              cursor: "pointer",
            }}
          >
            {layout === "grid" ? <List size={18} /> : <LayoutGrid size={18} />}
          </button>

        </div>

        {categories.length > 1 && (
          <div
            style={{
              display: "flex",
              gap: ".5rem",
              alignItems: "center",
              width: "100%",
              overflowX: "auto",
              scrollbarWidth: "none",
            }}
          >
            {categories.map((cat, idx) => (
              <button
                key={idx}
                style={{
                  padding: ".4rem .85rem",
                  borderRadius: "2rem",
                  border: "1px solid var(--border-default)",
                  flex: "0 0 auto",
                  cursor: "pointer",
                  fontSize: ".8rem",
                  fontWeight: 500,
                  background:
                    activeCat == idx ? "var(--bg-nav-active)" : "transparent",
                  color:
                    activeCat == idx ? "var(--bg-surface)" : "var(--text-primary)",
                  transition: "background .3s ease, color .3s ease",
                }}
                onClick={() => selectCategory(idx)}

              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        style={{
          flex: 1,
          width: "100%",
          maxWidth: "1100px",
          margin: "0 auto",
          padding: bp.lg
            ? "1.5rem 1rem 2.5rem"
            : "1rem 1rem calc(6.5rem + var(--safe-bottom))",
          boxSizing: "border-box",

        }}
      >
        {products.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: ".5rem",
              padding: "4rem 0",
              color: "var(--text-muted)",
            }}
          >
            <Ban size={28} color="var(--text-placeholder)" />
            <span style={{ fontSize: ".9rem" }}>No products listed yet.</span>
          </div>
        ) : filtered.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: ".5rem",
              padding: "4rem 0",
              color: "var(--text-muted)",
            }}
          >
            <Ban size={28} color="var(--text-placeholder)" />
            <span style={{ fontSize: ".9rem" }}>
              No products found for this search or category.
            </span>
          </div>
        ) : (
          <div
            style={{
              display: layout === "grid" ? "grid" : "flex",
              flexDirection: layout === "list" ? "column" : undefined,
              gridTemplateColumns:
                layout === "grid"
                  ? bp.xxsm
                    ? "1fr"
                    : bp.lg
                      ? "repeat(auto-fill, minmax(220px, 1fr))"
                      : "repeat(2, minmax(0, 1fr))"
                  : undefined,
              gap:
                layout === "list" ? ".7rem" : bp.lg ? "1rem" : ".8rem",
              width: "100%",
              minWidth: 0,
            }}
          >
            {filtered.map((product) => (
              <MarketProductCard
                key={product.product_id}
                product={product}
                layout={layout}
                onOpen={() => setSelectedProduct(product)}
                onAddToCart={() => handleAddToCart(product)}
                added={addedId === product.product_id}
              />
            ))}

          </div>
        )}
      </div>

      {selectedProduct && (
        <ProductInfoPanel
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}