import { isOtherCurve } from "./curveDex";
import { paperCap } from "./coinQuality";
// Shared by /api/search and the browser search: turn source rows into table coins.
// Every figure is the source's own; a missing figure stays null.

export const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export function cleanLogo(raw) {
  const s = String(raw || "").trim();
  if (!s || s.includes("missing")) return "";
  if (s.startsWith("ipfs://")) return "https://gateway.pinata.cloud/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  return s.startsWith("http") ? s : "";
}

export function fromDexPair(p) {
  const mint = p.baseToken?.address || "";
  return {
    pairAddress: p.pairAddress || mint,
    chainId: p.chainId || "solana",
    dexId: p.dexId || "",
    onCurve: p.dexId === "pumpfun" || isOtherCurve(p.dexId),
    createdAt: p.pairCreatedAt || null,
    isPumpMarket: mint.endsWith("pump"),
    baseToken: { address: mint, name: String(p.baseToken?.name || "").slice(0, 28), symbol: String(p.baseToken?.symbol || "").slice(0, 12) },
    info: { imageUrl: cleanLogo(p.info?.imageUrl) },
    priceUsd: num(p.priceUsd),
    priceChange: { m5: num(p.priceChange?.m5), h1: num(p.priceChange?.h1), h6: num(p.priceChange?.h6), h24: num(p.priceChange?.h24) },
    volume: { h24: num(p.volume?.h24) },
    liquidity: { usd: num(p.liquidity?.usd) },
    txns: p.txns || undefined,
    marketCap: num(p.marketCap) ?? num(p.fdv),
    fdv: num(p.fdv),
    paper: paperCap(p) || undefined,
  };
}

// Exact ticker / name matches first, then the deepest, most-traded coins
export function rankSearch(coins, q) {
  const lq = String(q || "").trim().toLowerCase().replace(/^\$/, "");
  const norm = (v) => String(v || "").toLowerCase().replace(/^\$/, "").trim();
  // exact ticker or name, then names starting with it, then the rest
  const rank = (c) => {
    const s = norm(c.baseToken.symbol);
    const n = norm(c.baseToken.name);
    let r = s === lq || n === lq ? 3 : s.startsWith(lq) || n.startsWith(lq) ? 1 : 0;
    // the exchange-listed coin (CoinGecko / Binance) is the genuine one; same-ticker DEX copies follow
    if (r === 3 && (c.cgId || (c.baseToken.address || "").length < 32)) r += 1;
    if (c.suspect) r -= 2; // coins that fail the quality check go below real ones
    return r;
  };
  // Real trading counts most; liquidity alone can be parked in a pool nobody trades
  const depth = (c) => (c.volume?.h24 || 0) + (c.liquidity?.usd || 0) * 0.01;
  return coins.sort((a, b) => rank(b) - rank(a) || depth(b) - depth(a));
}
