import { Star } from "lucide-react";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { GracefulImage } from "@/components/GracefulImage";
import { valueFormater } from "../market";
import type { MarketService } from "../servicesStore";

export type MarketServiceCardLayout = "grid" | "list";

export function MarketServiceCard({
  service,
  onClick,
  fluid = false,
  layout = "grid",
}: {
  service: MarketService;
  onClick?: () => void;
  /** Fill the width of a grid cell instead of using a fixed rail width. */
  fluid?: boolean;
  /** `grid` renders a portrait tile, `list` renders a wide horizontal row. */
  layout?: MarketServiceCardLayout;
}) {
  const bp = useBreakpoint();
  const isList = layout === "list";

  const stars = Math.round(Math.max(0, Math.min(5, service.rating)));

  return (
    <div
      className={onClick ? "click" : undefined}
      onClick={onClick}
      style={{
        display: "flex",
        flexDirection: isList ? "row" : "column",
        width: fluid || isList ? "100%" : bp.lg ? "240px" : "205px",
        minWidth: fluid || isList ? 0 : bp.lg ? "240px" : "205px",
        minHeight: isList ? "9rem" : undefined,
        height: isList ? undefined : "100%",
        boxSizing: "border-box",

        borderRadius: "1rem",
        overflow: "hidden",
        cursor: onClick ? "pointer" : "default",
        background: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        boxShadow: "var(--shadow-card)",

      }}
    >
      <div
        style={{
          position: "relative",
          width: isList ? (bp.sm ? "6.5rem" : "10rem") : "100%",
          height: isList ? undefined : "8.25rem",
          minHeight: isList ? "9rem" : undefined,
          alignSelf: isList ? "stretch" : undefined,
          flexShrink: 0,

          overflow: "hidden",
          background: "var(--bg-tertiary)",
        }}
      >
        <GracefulImage src={service.image_url} alt={service.name} />


        {service.offer && (
          <span
            style={{
              position: "absolute",
              top: ".6rem",
              left: ".6rem",
              fontSize: ".64rem",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: ".04em",
              padding: ".25rem .55rem",
              borderRadius: "3rem",
              background: "rgba(2,6,23,.6)",
              color: "#fff",
              maxWidth: "calc(100% - 1.2rem)",

              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {service.offer}
          </span>
        )}


        {service.shop_name && (
          <span
            style={{
              position: "absolute",
              bottom: ".6rem",
              left: ".6rem",
              maxWidth: "calc(100% - 1.2rem)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              fontSize: ".62rem",
              fontWeight: 700,
              letterSpacing: ".04em",
              padding: ".22rem .55rem",
              borderRadius: "3rem",
              background: "rgba(2,6,23,.58)",
              border: "1px solid rgba(255,255,255,.22)",
              color: "#fff",
              backdropFilter: "blur(6px)",

            }}
          >
            {service.shop_name}
          </span>
        )}
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: ".35rem",
          padding: isList && !bp.sm ? ".85rem 1rem" : ".7rem .8rem .8rem",
          flex: 1,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: ".3rem",
            minWidth: 0,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: ".05rem",
              flexShrink: 0,
              color: "var(--text-warning)",
            }}
          >
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                size={12}
                fill={i < stars ? "currentColor" : "transparent"}
                color={i < stars ? "currentColor" : "var(--border-default)"}
              />
            ))}
          </span>
          <span
            style={{
              fontSize: ".68rem",
              fontWeight: 600,
              color: "var(--text-muted)",
              whiteSpace: "nowrap",
            }}
          >

            {service.rating.toFixed(1)}
          </span>
        </div>

        <h3
          style={{
            margin: 0,
            fontSize: ".9rem",
            fontWeight: 700,
            lineHeight: 1.35,
            color: "var(--text-primary)",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            lineClamp: 2,
            overflow: "hidden",
            minHeight: isList ? undefined : "2.35em",

          }}
        >
          {service.name}
        </h3>

        {service.description && (
          <p
            style={{
              margin: 0,
              fontSize: ".78rem",
              color: "var(--text-secondary)",
              lineHeight: 1.45,

              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              lineClamp: 2,
              overflow: "hidden",
            }}
          >
            {service.description}
          </p>
        )}

        <span
          style={{
            fontSize: ".92rem",
            fontWeight: 900,
            color: "var(--text-primary)",
            marginTop: "auto",
            paddingTop: ".35rem",
            fontVariantNumeric: "tabular-nums",

          }}
        >
          NLE{valueFormater(String(service.price))}
        </span>
      </div>
    </div>
  );
}
