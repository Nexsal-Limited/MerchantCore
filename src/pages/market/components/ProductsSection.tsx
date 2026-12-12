import { useState } from "react";
import { useStore } from "elk-components";
import { useNavigate } from "react-router-dom";
import { Package, ArrowRight } from "lucide-react";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { marketStore } from "../demoMarketStore";
import type { MarketStoreProduct } from "../demoMarketStore";
import { marketBasePath } from "../market";
import { addToMarketCart } from "../cart";
import { MarketProductCard } from "./MarketProductCard";
import { ProductInfoPanel } from "./ProductInfoPanel";

export const PRODUCTS_PANEL_MAX = 8;

function SectionHeading({
  title,
  subtitle,
  total,
  onSeeAll,
}: {
  title: string;
  subtitle: string;
  total: number;
  onSeeAll: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: ".75rem",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: ".2rem",
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: ".35rem",
            fontSize: ".66rem",
            fontWeight: 800,
            letterSpacing: ".12em",
            textTransform: "uppercase",
            color: "var(--text-info)",
          }}
        >
          <Package size={13} />
          Discover
        </span>
        <h2
          style={{
            margin: 0,
            fontSize: "1.15rem",
            fontWeight: 900,
            letterSpacing: "-0.02em",
            color: "var(--text-primary)",
          }}
        >
          {title}
          {total > 0 && (
            <span
              style={{
                marginLeft: ".5rem",
                fontSize: ".72rem",
                fontWeight: 700,
                color: "var(--text-muted)",
                verticalAlign: "middle",
              }}
            >
              {total}
            </span>
          )}
        </h2>
        <span style={{ fontSize: ".78rem", color: "var(--text-muted)" }}>
          {subtitle}
        </span>
      </div>
      <button
        className="click"
        onClick={onSeeAll}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: ".25rem",
          flexShrink: 0,
          padding: ".45rem .85rem",
          borderRadius: "3rem",
          border: "1px solid var(--border-default)",
          background: "var(--bg-surface)",
          color: "var(--text-primary)",
          fontSize: ".76rem",
          fontWeight: 800,
          cursor: "pointer",
        }}
      >
        See all
        <ArrowRight size={14} />
      </button>
    </div>
  );
}


export function ProductsSection() {
  const bp = useBreakpoint();
  const navigate = useNavigate();
  const { requireAuth } = useRequireAuth();
  const { products } = useStore(marketStore);
  const [selected, setSelected] = useState<MarketStoreProduct | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);


  if (products.length === 0) return null;

  const featured = [...products]
    .sort(
      (a, b) =>
        parseFloat(b.product_rating || "0") - parseFloat(a.product_rating || "0"),
    )
    .slice(0, PRODUCTS_PANEL_MAX);

  const columns = bp.xxsm
    ? "1fr"
    : bp.lg
      ? "repeat(4, minmax(0, 1fr))"
      : "repeat(2, minmax(0, 1fr))";


  return (
    <section
      style={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
        padding: "0",
      }}
    >
      <SectionHeading
        title="Featured products"
        subtitle="Hand-picked from top-rated shops"
        total={products.length}
        onSeeAll={() => navigate(`${marketBasePath()}/products`)}
      />


      <div
        style={{
          display: "grid",
          gridTemplateColumns: columns,
          gap: bp.lg ? "1rem" : ".8rem",
          minWidth: 0,
        }}
      >
        {featured.map((product) => (
          <MarketProductCard
            key={product.product_id}
            product={product}
            onOpen={() => setSelected(product)}
            onAddToCart={() => {
              if (!product.inStock || !requireAuth()) return;
              addToMarketCart(product);
              setAddedId(product.product_id);
              window.setTimeout(() => {
                setAddedId((current) =>
                  current === product.product_id ? null : current,
                );
              }, 1200);
            }}
            added={addedId === product.product_id}
          />
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "center" }}>

        <button
          className="click"
          onClick={() => navigate(`${marketBasePath()}/products`)}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: ".4rem",
            width: "100%",
            maxWidth: "420px",
            padding: ".8rem 1.25rem",

            borderRadius: "3rem",
            cursor: "pointer",
            border: "none",
            background: "var(--bg-nav-active)",
            color: "var(--bg-surface)",
            fontSize: ".88rem",
            fontWeight: 800,
            boxShadow: "var(--shadow-card)",
          }}
        >
          Browse all products
          <ArrowRight size={16} />

        </button>
      </div>

      {selected && (
        <ProductInfoPanel product={selected} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}

