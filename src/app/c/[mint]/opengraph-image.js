// Preview picture for a shared coin link (1200x630): the coin's real logo, name, price, market cap and 24h change.
import { ImageResponse } from "next/og";
import { coinInfo, money } from "../coinInfo";

export const runtime = "nodejs";
export const revalidate = 60;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Coin on CreateCrypto";

// Plain digits only (the image font has no subscript numbers)
function plainPrice(v) {
  if (!(v > 0)) return "";
  if (v >= 1) return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const z = Math.floor(-Math.log10(v));
  return `$${v.toFixed(Math.min(z + 4, 14))}`;
}

async function logoData(url) {
  if (!url) return null;
  const src = url.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${url.slice(7)}` : url;
  try {
    const r = await fetch(src, { signal: AbortSignal.timeout(4000) });
    const type = (r.headers.get("content-type") || "").split(";")[0];
    if (!r.ok || !/^image\/(png|jpe?g)$/.test(type)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 3_000_000) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function Image({ params }) {
  const c = await coinInfo(String(params.mint || "")).catch(() => null);
  const logo = await logoData(c?.image);
  const up = c?.change24 != null ? c.change24 >= 0 : null;
  const sym = c?.symbol || "?";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "linear-gradient(135deg,#05070a 0%,#0b1712 100%)", color: "#fff", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
          {logo ? (
            <img src={logo} width={180} height={180} style={{ borderRadius: 90, objectFit: "cover", border: "4px solid #10b981" }} />
          ) : (
            <div style={{ width: 180, height: 180, borderRadius: 90, background: "#10b981", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 72, fontWeight: 800, color: "#04120c" }}>
              {sym.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 68, fontWeight: 800, maxWidth: 820, overflow: "hidden" }}>{(c?.name || "Coin").slice(0, 28)}</div>
            <div style={{ fontSize: 40, color: "#34d399", fontWeight: 700 }}>{`$${sym.slice(0, 12)}`}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 64, marginTop: 64 }}>
          {c?.mcapUsd > 0 && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 28, color: "#a1a1aa" }}>Market cap</div>
              <div style={{ fontSize: 60, fontWeight: 800 }}>{money(c.mcapUsd)}</div>
            </div>
          )}
          {c?.priceUsd > 0 && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 28, color: "#a1a1aa" }}>Price</div>
              <div style={{ fontSize: 60, fontWeight: 800 }}>{plainPrice(c.priceUsd)}</div>
            </div>
          )}
          {up != null && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 28, color: "#a1a1aa" }}>24h</div>
              <div style={{ fontSize: 60, fontWeight: 800, color: up ? "#16c784" : "#ea3943" }}>{`${up ? "+" : ""}${c.change24.toFixed(1)}%`}</div>
            </div>
          )}
          {c?.progress != null && c.progress < 1 && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 28, color: "#a1a1aa" }}>To graduation</div>
              <div style={{ fontSize: 60, fontWeight: 800, color: "#fbbf24" }}>{`${Math.round(c.progress * 100)}%`}</div>
            </div>
          )}
        </div>
        <div style={{ display: "flex", marginTop: "auto", justifyContent: "space-between", alignItems: "center", fontSize: 30, color: "#a1a1aa" }}>
          <div style={{ display: "flex", color: "#34d399", fontWeight: 800, fontSize: 36 }}>CreateCrypto</div>
          <div style={{ display: "flex" }}>Live chart · Safety check · Buy / Sell</div>
        </div>
      </div>
    ),
    size
  );
}
