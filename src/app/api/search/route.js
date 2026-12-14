import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getSolUsd } from "../solUsd";
import { withRpc } from "../solanaRpc";
import { curveFigures, fakeReason } from "../../coinQuality";

export const dynamic = "force-dynamic";

// Search any Solana coin by name, ticker or contract address, across DexScreener, pump.fun
// and GeckoTerminal. Every figure is the source's own; a figure a source doesn't give stays
// null ("—"). Coins that fail the fake-market check are still returned (someone searched for
// them), flagged with `suspect` so the table can warn.

const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const PF_CHAIN = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const DEX = "https://api.dexscreener.com";
const GT = "https://api.geckoterminal.com/api/v2";
const PF = "https://frontend-api-v3.pump.fun";
const CACHE = new Map(); // q -> { at, coins }
const TTL = 30000;

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const getJson = (url, headers = {}) =>
  fetch(url, { headers: { Accept: "application/json", ...headers }, cache: "no-store", signal: AbortSignal.timeout(9000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

function cleanLogo(raw) {
  const s = String(raw || "").trim();
  if (!s || s.includes("missing")) return "";
  if (s.startsWith("ipfs://")) return "https://gateway.pinata.cloud/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  return s.startsWith("http") ? s : "";
}

function fromDexPair(p) {
  const mint = p.baseToken?.address || "";
  return {
    pairAddress: p.pairAddress || mint,
    dexId: p.dexId || "",
    onCurve: p.dexId === "pumpfun",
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
  };
}

function fromPumpCoin(x) {
  const liq = num(x.canonical_pool_liquidity_usd);
  return {
    pairAddress: x.pool_address || x.mint,
    dexId: x.complete ? "pumpswap" : "pumpfun",
    onCurve: !x.complete,
    createdAt: num(x.created_timestamp),
    isPumpMarket: true,
    baseToken: { address: x.mint, name: String(x.name || x.symbol || "").slice(0, 28), symbol: String(x.symbol || "").slice(0, 12) },
    info: { imageUrl: cleanLogo(x.image_uri) },
    priceUsd: num(x.price_usd),
    // pump.fun reports the 24h change in basis points
    priceChange: { m5: null, h1: null, h6: null, h24: x.price_change_24h_bps == null ? null : Number(x.price_change_24h_bps) / 100 },
    volume: { h24: num(x.volume_24h_usd) },
    liquidity: { usd: liq != null && liq >= 1 ? Math.round(liq) : null },
    marketCap: num(x.usd_market_cap),
  };
}

function fromGtPool(pool, meta) {
  const a = pool.attributes || {};
  const baseId = pool.relationships?.base_token?.data?.id || "";
  const mint = baseId.replace(/^solana_/, "");
  const dex = pool.relationships?.dex?.data?.id || "";
  const m = meta.get(baseId) || {};
  const pc = a.price_change_percentage || {};
  return {
    pairAddress: a.address || mint,
    dexId: dex === "pump-fun" ? "pumpfun" : dex,
    onCurve: dex === "pump-fun",
    createdAt: a.pool_created_at || null,
    isPumpMarket: mint.endsWith("pump"),
    baseToken: { address: mint, name: String(m.name || (a.name || "").split("/")[0].trim()).slice(0, 28), symbol: String(m.symbol || (a.name || "").split("/")[0].trim()).slice(0, 12) },
    info: { imageUrl: cleanLogo(m.image_url) },
    priceUsd: num(a.base_token_price_usd),
    priceChange: { m5: num(pc.m5), h1: num(pc.h1), h6: num(pc.h6), h24: num(pc.h24) },
    volume: { h24: num(a.volume_usd?.h24) },
    liquidity: { usd: num(a.reserve_in_usd) },
    txns: a.transactions || undefined,
    marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
    fdv: num(a.fdv_usd),
  };
}

// A coin still on its pump.fun bonding curve, read straight from Solana (brand-new coins that
// no indexer lists yet). Price and market cap come from the curve; nothing else is known.
async function curveCoin(mint) {
  try {
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from("bonding-curve"), new PublicKey(mint).toBuffer()], PUMP_PROGRAM_ID);
    const [info, solUsd] = await Promise.all([withRpc((c) => c.getAccountInfo(pda)), getSolUsd()]);
    const buf = info?.data;
    if (!buf || buf.length < 49 || buf[48] === 1) return null; // no curve, or it graduated
    const vTok = Number(buf.readBigUInt64LE(8)) / 1e6;
    const vSol = Number(buf.readBigUInt64LE(16)) / 1e9;
    const realSol = Number(buf.readBigUInt64LE(32)) / 1e9;
    const f = curveFigures({ vSol, vTok, realSol, solUsd });
    if (!f) return null;
    return {
      pairAddress: pda.toBase58(),
      dexId: "pumpfun",
      onCurve: true,
      createdAt: null,
      isPumpMarket: true,
      baseToken: { address: mint, name: `${mint.slice(0, 4)}…${mint.slice(-4)}`, symbol: "" },
      info: { imageUrl: "" },
      priceUsd: f.priceUsd,
      priceChange: { m5: null, h1: null, h6: null, h24: null },
      volume: { h24: null },
      liquidity: { usd: f.liq },
      marketCap: f.mcap,
    };
  } catch {
    return null;
  }
}

export async function GET(request) {
  const q = String(new URL(request.url).searchParams.get("q") || "").trim().slice(0, 64);
  if (q.length < 2) return NextResponse.json({ coins: [] });
  const key = q.toLowerCase();
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ coins: hit.coins });

  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
  const enc = encodeURIComponent(q);
  const pfHeaders = { Origin: "https://pump.fun", Referer: "https://pump.fun" };
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const [dex, pf1, pf2, gt] = await Promise.all([
    getJson(isMint ? `${DEX}/token-pairs/v1/solana/${enc}` : `${DEX}/latest/dex/search?q=${enc}`),
    getJson(`${PF}/coins/search-v2?searchTerm=${enc}&offset=0&limit=50`, pfHeaders),
    isMint ? Promise.resolve(null) : getJson(`${PF}/coins/search-v2?searchTerm=${enc}&offset=50&limit=50`, pfHeaders),
    isMint ? Promise.resolve(null) : getJson(`${GT}/search/pools?query=${enc}&network=solana&include=base_token&page=1`, gtHeaders),
  ]);

  // Deepest pool per coin, the coin as the pool's base token (so price and market cap are its own)
  const map = new Map();
  const put = (c, liqRank = c.liquidity?.usd || 0) => {
    const mint = c.baseToken?.address;
    if (!mint || mint.length < 32 || !(c.priceUsd > 0)) return;
    const prev = map.get(mint);
    if (!prev || liqRank > (prev.liquidity?.usd || 0)) map.set(mint, prev ? { ...c, info: { imageUrl: c.info.imageUrl || prev.info.imageUrl } } : c);
    else if (!prev.info.imageUrl && c.info.imageUrl) prev.info.imageUrl = c.info.imageUrl;
  };

  const dexPairs = Array.isArray(dex) ? dex : Array.isArray(dex?.pairs) ? dex.pairs : [];
  for (const p of dexPairs) if (p.chainId === "solana") put(fromDexPair(p));
  for (const x of [...(Array.isArray(pf1) ? pf1 : []), ...(Array.isArray(pf2) ? pf2 : [])]) {
    if (x?.chain_id !== PF_CHAIN || !x.mint) continue;
    const c = fromPumpCoin(x);
    // pump.fun's own figures win for coins on its curve; DexScreener reports those with $0 liquidity
    if (c.onCurve && map.has(x.mint)) map.set(x.mint, { ...map.get(x.mint), ...c, info: { imageUrl: c.info.imageUrl || map.get(x.mint).info.imageUrl } });
    else put(c);
  }
  if (gt?.data) {
    const meta = new Map((gt.included || []).filter((x) => x.type === "token").map((x) => [x.id, x.attributes || {}]));
    for (const pool of gt.data) put(fromGtPool(pool, meta));
  }
  if (isMint && !map.has(q)) {
    const c = await curveCoin(q);
    if (c) map.set(q, c);
  }

  let coins = Array.from(map.values());
  if (isMint) coins = coins.filter((c) => c.baseToken.address === q);
  // Exact ticker / name matches first, then by real 24h volume
  const lq = key.replace(/^\$/, "");
  const rank = (c) => ((c.baseToken.symbol || "").toLowerCase() === lq ? 2 : (c.baseToken.name || "").toLowerCase() === lq ? 1 : 0);
  coins.sort((a, b) => rank(b) - rank(a) || (b.volume?.h24 || 0) - (a.volume?.h24 || 0));
  coins = coins.slice(0, 150).map((c) => {
    const why = fakeReason(c);
    return why ? { ...c, suspect: why } : c;
  });

  CACHE.set(key, { at: Date.now(), coins });
  if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value);
  return NextResponse.json({ coins });
}
