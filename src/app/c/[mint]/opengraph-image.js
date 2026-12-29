// Preview picture for a shared coin link (1200x630): the coin's real logo, name, price, market cap and 24h change.
import { ImageResponse } from "next/og";
import { coinInfo, inrPrice, inrRate, inrShort, money } from "../coinInfo";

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

// The picture's font has no ₹ sign, so it is drawn as a shape: DejaVu Sans Bold's own outline of U+20B9 (free licence)
const RUPEE =
  "M103 1298 191 1493H1325L1239 1298H923Q955 1242 967 1168H1325L1239 973H962Q945 896 902 838Q830 743 686 698Q765 680 828 616Q891 552 954 424L1163 0H753L571 371Q516 483 459.5 524.0Q403 565 309 565H159V831H362Q483 831 536 898Q562 931 575 973H103L191 1168H572Q559 1205 536 1234Q483 1298 362 1298Z";
function Amount({ text, size = 60 }) {
  if (!String(text).startsWith("₹")) return <div style={{ fontSize: size, fontWeight: 800 }}>{text}</div>;
  const h = size * 0.7;
  return (
    <div style={{ display: "flex", alignItems: "flex-end" }}>
      <svg width={h * 0.954} height={h} viewBox="0 0 1425 1493" style={{ marginBottom: size * 0.19, marginRight: size * 0.05 }}>
        <path d={RUPEE} transform="translate(0 1493) scale(1 -1)" fill="#fff" />
      </svg>
      <div style={{ fontSize: size, fontWeight: 800 }}>{String(text).slice(1)}</div>
    </div>
  );
}

async function logoData(url) {
  if (!url) return null;
  const src = url.startsWith("ipfs://") ? `https://gateway.pinata.cloud/ipfs/${url.slice(7)}` : url;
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
  const [c, inr] = await Promise.all([coinInfo(String(params.mint || "")).catch(() => null), inrRate()]);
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
              <Amount text={inr ? inrShort(c.mcapUsd, inr) : money(c.mcapUsd)} />
              {inr && <div style={{ fontSize: 26, color: "#a1a1aa" }}>{money(c.mcapUsd)}</div>}
            </div>
          )}
          {c?.priceUsd > 0 && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 28, color: "#a1a1aa" }}>Price</div>
              <Amount text={inr ? inrPrice(c.priceUsd, inr, true) : plainPrice(c.priceUsd)} />
              {inr && <div style={{ fontSize: 26, color: "#a1a1aa" }}>{plainPrice(c.priceUsd)}</div>}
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
