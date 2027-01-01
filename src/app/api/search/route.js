import { noteLogos } from "../logoBot";
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getSolUsd } from "../solUsd";
import { withRpc } from "../solanaRpc";
import { curveFigures, fakeReason } from "../../coinQuality";
import { num, cleanLogo, fromDexPair, rankSearch } from "../../searchMappers";
import { splitGtId, chainFromGt } from "../../chains";
import { isOtherCurve } from "../../curveDex";
import { cexSearch } from "../cexCoins";
import { ageOf } from "../coinAges";
import { withCheckedChanges } from "../priceBot";
import { tooMany } from "../visitor";
import { askSelf } from "../speedGuard";

export const dynamic = "force-dynamic";

// Search any coin on any chain by name, ticker or contract address, across DexScreener, pump.fun
// and GeckoTerminal. Every figure is the source's own; a figure a source doesn't give stays
// null ("—"). Coins that fail the fake-market check are still returned (someone searched for
// them), flagged with `suspect` so the table can warn.

const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const PF_CHAIN = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const DEX = "https://api.dexscreener.com";
const GT = "https://api.geckoterminal.com/api/v2";
const PF = "https://frontend-api-v3.pump.fun";
const CG = "https://api.coingecko.com/api/v3";

// Coins the exchange robot doesn't follow, from CoinGecko's index, with live prices for the best matches. Only ones
// that really trade ($10K+ a day): its index is full of dead namesakes ("Bonk on Base", $49 traded a day)
async function cexCoins(q) {
  const s = await getJson(`${CG}/search?query=${encodeURIComponent(q)}`);
  const ids = (Array.isArray(s?.coins) ? s.coins : []).slice(0, 25).map((c) => c.id).filter(Boolean);
  if (ids.length === 0) return [];
  const rows = await getJson(`${CG}/coins/markets?vs_currency=usd&ids=${ids.map(encodeURIComponent).join(",")}&price_change_percentage=1h,24h`);
  return (Array.isArray(rows) ? rows : [])
    .filter((c) => c?.id && c.id.length < 32 && Number(c.current_price) > 0 && Number(c.total_volume) >= 10000)
    .map((c) => {
      const sym = String(c.symbol || "").toUpperCase();
      return {
        cgId: c.id,
        pairAddress: sym + "USDT",
        createdAt: ageOf(c.id)?.t || null,
        baseToken: { address: c.id, name: String(c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
        info: { imageUrl: c.image || "" },
        priceUsd: Number(c.current_price),
        priceChange: { m5: null, h1: num(c.price_change_percentage_1h_in_currency), h6: null, h24: num(c.price_change_percentage_24h_in_currency) },
        volume: { h24: num(c.total_volume) },
        liquidity: { usd: null }, // exchange coin: no DEX pool
        marketCap: num(c.market_cap),
        fdv: num(c.fully_diluted_valuation),
      };
    });
}
// The coins this site lists right now (worldCalls.js keeps the index: every pool coin of every list, any chain). They
// are found at once, also while the outside searches are busy or refuse this server
function ownCoins(q, isAddr) {
  const out = [];
  for (const [k, hit] of globalThis.__prWorld?.idx || []) {
    const c = hit?.row;
    const b = c?.baseToken;
    if (!b || k[0] === ":" || !(Number(c.priceUsd) > 0)) continue;
    const fits = isAddr ? String(b.address).toLowerCase() === q : String(b.symbol || "").toLowerCase().includes(q) || String(b.name || "").toLowerCase().includes(q);
    if (fits) out.push({ ...c, chainId: c.chainId || "solana", fillOnly: undefined, info: { imageUrl: c.info?.imageUrl || "" } });
  }
  return out.sort((a, b) => (Number(b.volume?.h24) || 0) - (Number(a.volume?.h24) || 0)).slice(0, 60);
}
// Coins launched on CreateCrypto's own launch settings, still on their curve: found by name, ticker or address the moment
// they launch (the outside searches answer "OM" with big coins and never reach a coin minutes old). Read through
// /api/curve?all=1 (its own 20 s cache), kept here 20 s.
// the list is read again in the background when over 20 s old (searches use the copy held); only the very first search
// after a start waits for it, at most 6 s
function readLaunches() {
  const G = globalThis;
  if (G.__prSearchSiteJob) return G.__prSearchSiteJob;
  G.__prSearchSiteJob = askSelf("/api/curve?all=1", { timeoutMs: 20000 })
    .then((r) => {
      const coins = Array.isArray(r?.json?.coins) ? r.json.coins : null;
      const solUsd = Number(r?.json?.solUsd) || 0;
      // the curve route answering this ask has already left the list here with the time it was read on-chain
      if (coins && solUsd > 0 && !G.__prSearchSite) G.__prSearchSite = { at: Date.now(), coins, solUsd };
    })
    .catch(() => {})
    .finally(() => {
      G.__prSearchSiteJob = null;
    });
  return G.__prSearchSiteJob;
}
async function siteLaunches(q, isAddr) {
  const G = globalThis;
  if (!G.__prSearchSite) await Promise.race([readLaunches(), new Promise((r) => setTimeout(r, 6000))]);
  else if (Date.now() - G.__prSearchSite.at > 20000) readLaunches();
  const list = G.__prSearchSite;
  if (!list) return null; // not read yet: the answer is kept only a few seconds
  const { coins, solUsd } = list;
  return coins
    .filter((c) => !c.graduated && c.priceSol > 0 && c.symbol)
    .filter((c) => (isAddr ? String(c.mint).toLowerCase() === q : String(c.symbol).toLowerCase().includes(q) || String(c.name || "").toLowerCase().includes(q)))
    .slice(0, 30)
    .map((c) => ({
      chainId: "solana",
      dexId: "meteora-dbc",
      pairAddress: c.pool,
      onCurve: true,
      createdAt: c.launchedAt ? c.launchedAt * 1000 : null,
      baseToken: { address: c.mint, name: String(c.name || c.symbol).slice(0, 28), symbol: String(c.symbol).slice(0, 12) },
      info: { imageUrl: c.image || "" },
      priceUsd: c.priceSol * solUsd,
      priceChange: { m5: null, h1: null, h6: null, h24: null },
      volume: { h24: null },
      liquidity: { usd: (c.liquiditySol || 0) * solUsd },
      marketCap: c.mcapSol * solUsd,
      fdv: c.mcapSol * solUsd,
      curveProgress: c.progress,
    }));
}

const CACHE = new Map(); // q -> { at, coins }
const TTL = 30000;

const getJson = (url, headers = {}) =>
  fetch(url, { headers: { Accept: "application/json", ...headers }, cache: "no-store", signal: AbortSignal.timeout(9000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);



function fromPumpCoin(x) {
  const liq = num(x.canonical_pool_liquidity_usd);
  // pump.fun also lists coins it didn't launch (program "non_launchpad", e.g. WIF): those
  // are not on a bonding curve, whatever `complete` says
  const launched = x.program !== "non_launchpad";
  return {
    pairAddress: x.pool_address || x.mint,
    chainId: "solana",
    dexId: !launched ? "" : x.complete ? "pumpswap" : "pumpfun",
    onCurve: launched && !x.complete,
    createdAt: num(x.created_timestamp),
    isPumpMarket: launched,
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
  const [net, mint] = splitGtId(baseId);
  const dex = pool.relationships?.dex?.data?.id || "";
  const m = meta.get(baseId) || {};
  const pc = a.price_change_percentage || {};
  return {
    pairAddress: a.address || mint,
    chainId: chainFromGt(net),
    dexId: dex === "pump-fun" ? "pumpfun" : dex,
    onCurve: dex === "pump-fun" || isOtherCurve(dex),
    createdAt: a.pool_created_at || null,
    isPumpMarket: mint.endsWith("pump"),
    baseToken: { address: mint, name: String(m.name || (a.name || "").split("/")[0].trim()).slice(0, 28), symbol: String(m.symbol || (a.name || "").split("/")[0].trim()).slice(0, 12) },
    info: { imageUrl: cleanLogo(m.image_url) },
    priceUsd: num(a.base_token_price_usd),
    priceChange: { m5: num(pc.m5), h1: num(pc.h1), h6: num(pc.h6), h24: num(pc.h24) },
    volume: { h24: num(a.volume_usd?.h24) },
    liquidity: { usd: isOtherCurve(dex) ? null : num(a.reserve_in_usd) },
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
  const busy = tooMany(request, "search", 240);
  if (busy) return busy;
  const q = String(new URL(request.url).searchParams.get("q") || "").trim().slice(0, 64);
  if (q.length < 2) return NextResponse.json({ coins: [] });
  const key = q.toLowerCase();
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ coins: hit.coins });

  // A contract address on any chain (Solana base58, EVM 0x…, and others)
  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
  const isAddr = isMint || /^0x[a-fA-F0-9]{40}$/.test(q) || (/^[A-Za-z0-9:_-]{30,90}$/.test(q) && /\d/.test(q));
  const enc = encodeURIComponent(q);
  const pfHeaders = { Origin: "https://pump.fun", Referer: "https://pump.fun" };
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const none = Promise.resolve(null);
  // the exchange coins this server follows (live prices, no waiting); CoinGecko's own search only when none matches
  const known = isAddr ? [] : cexSearch(q, 40);
  const own = ownCoins(key, isAddr);
  const siteRows = await siteLaunches(key, isAddr);
  const site = siteRows || [];
  // with coins to show already, the outside searches get 2.5 s; with none, all the time they need
  let cut = false;
  const wait = (p) => {
    if (!own.length && !known.length && !site.length) return p;
    return Promise.race([p, new Promise((r) => setTimeout(() => ((cut = true), r(null)), 2500))]);
  };
  const asked = [
    getJson(isMint ? `${DEX}/token-pairs/v1/solana/${enc}` : isAddr ? none : `${DEX}/latest/dex/search?q=${enc}`),
    // every chain's pools for an address (EVM tokens can live on several chains)
    isAddr ? getJson(`${DEX}/latest/dex/tokens/${enc}`) : none,
    isAddr && !isMint ? none : getJson(`${PF}/coins/search-v2?searchTerm=${enc}&offset=0&limit=50`, pfHeaders),
    isAddr ? none : getJson(`${PF}/coins/search-v2?searchTerm=${enc}&offset=50&limit=50`, pfHeaders),
    getJson(`${GT}/search/pools?query=${enc}&include=base_token&page=1`, gtHeaders),
    isAddr || known.length ? Promise.resolve([]) : cexCoins(q).catch(() => []),
  ];
  let open = asked.length;
  for (const p of asked) p.then(() => open--);
  const [dex, dexAll, pf1, pf2, gt, cex] = await Promise.all(asked.map(wait));
  if (!open) cut = false;
  // Deepest pool per coin, the coin as the pool's base token (so price and market cap are its own)
  const map = new Map();
  // one row per coin per chain (an EVM address can exist on several chains)
  const keyOf = (c) => `${c.chainId || "solana"}:${String(c.baseToken?.address || "").toLowerCase()}`;
  const put = (c, liqRank = c.liquidity?.usd || 0) => {
    const mint = c.baseToken?.address;
    if (!mint || mint.length < 20 || !(c.priceUsd > 0)) return;
    const k = keyOf(c);
    const prev = map.get(k);
    // A coin with a PumpSwap pool has finished its pump.fun curve: the old curve's frozen price is never used
    if (prev && prev.dexId === "pumpswap" && c.onCurve) return;
    const grad = prev?.onCurve && c.dexId === "pumpswap";
    if (!prev || grad || liqRank > (prev.liquidity?.usd || 0)) map.set(k, prev ? { ...c, info: { imageUrl: c.info.imageUrl || prev.info.imageUrl } } : c);
    else if (!prev.info.imageUrl && c.info.imageUrl) prev.info.imageUrl = c.info.imageUrl;
  };

  const dexPairs = Array.isArray(dex) ? dex : Array.isArray(dex?.pairs) ? dex.pairs : [];
  const allPairs = Array.isArray(dexAll?.pairs) ? dexAll.pairs : [];
  for (const p of [...dexPairs, ...allPairs]) if (p.chainId) put(fromDexPair(p));
  for (const x of [...(Array.isArray(pf1) ? pf1 : []), ...(Array.isArray(pf2) ? pf2 : [])]) {
    if (x?.chain_id !== PF_CHAIN || !x.mint) continue;
    const c = fromPumpCoin(x);
    // pump.fun's own figures win for coins on its curve; DexScreener reports those with $0 liquidity
    const k = keyOf(c);
    if (c.onCurve && c.priceUsd > 0 && map.has(k)) map.set(k, { ...map.get(k), ...c, info: { imageUrl: c.info.imageUrl || map.get(k).info.imageUrl } });
    else put(c);
  }
  if (gt?.data) {
    const meta = new Map((gt.included || []).filter((x) => x.type === "token").map((x) => [x.id, x.attributes || {}]));
    for (const pool of gt.data) put(fromGtPool(pool, meta));
  }
  for (const c of own) if (!map.has(keyOf(c))) map.set(keyOf(c), c);
  // a launch of this site: its name, ticker and logo from its own launch record, the price from its curve on-chain (another
  // source's row keeps its volume and % changes)
  for (const c of site) {
    const prev = map.get(keyOf(c));
    map.set(keyOf(c), prev ? { ...prev, baseToken: c.baseToken, info: { imageUrl: c.info.imageUrl || prev.info?.imageUrl || "" }, dexId: c.dexId, pairAddress: c.pairAddress, priceUsd: c.priceUsd, marketCap: c.marketCap, fdv: c.fdv, liquidity: c.liquidity, createdAt: prev.createdAt || c.createdAt, onCurve: true, isPumpMarket: undefined } : c);
  }
  for (const c of [...known, ...(cex || [])]) if (!map.has(`cex:${c.cgId}`)) map.set(`cex:${c.cgId}`, c);
  if (isMint && !map.has(`solana:${q.toLowerCase()}`)) {
    const c = await curveCoin(q);
    if (c) map.set(`solana:${q.toLowerCase()}`, { chainId: "solana", ...c });
  }

  let coins = Array.from(map.values());
  if (isAddr) coins = coins.filter((c) => c.baseToken.address.toLowerCase() === q.toLowerCase());
  // the gains the price robot checked, so a coin shows the same figure here and in the table
  coins = withCheckedChanges(coins).map((c) => {
    const why = fakeReason(c);
    return why ? { ...c, suspect: why } : c;
  });
  // Exact ticker / name matches first (the exchange-listed coin first), risky ones last, then by real 24h volume
  coins = rankSearch(coins, key).slice(0, 150);

  if (!siteRows) cut = true; // the site's own launches weren't read yet
  CACHE.set(key, { at: Date.now() - (cut ? TTL - 6000 : 0), coins }); // an answer some source missed is asked again soon
  if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value);
  noteLogos(coins, 30);
  return NextResponse.json({ coins });
}
