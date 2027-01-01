import { NextResponse } from "next/server";
import { extraResearch, sameCoin } from "../researchExtra";
import { cexRow } from "../cexCoins";
import { tooMany } from "../visitor";

// Extra real data for the Pro Hub AI Analyst, fetched on the server (cached) so every visitor
// doesn't hit these APIs themselves:
//  - Binance USDⓈ-M futures: funding rates, open interest, what Binance's top traders and all
//    accounts hold (long/short), taker buy/sell volume (only the last 30 days are published)
//  - Crypto Fear & Greed index (alternative.me), last 30 days
//  - CoinGecko: rank, supply, valuation, all-exchange ATH, community sentiment, and the market's
//    total value and Bitcoin dominance
//  - researchExtra.js: the coin's futures on OKX, Bybit and Hyperliquid, Deribit options (BTC, ETH), the Coinbase premium,
//    DefiLlama (the coin's own blockchain, stablecoin supply) and open Polymarket markets about the coin
// A source that doesn't answer is null; nothing is filled in or estimated.
export const dynamic = "force-dynamic";

const FAPI = "https://fapi.binance.com";
const CG = "https://api.coingecko.com/api/v3";
const COIN_TTL = 120000;
const g = globalThis.__analystResearch || (globalThis.__analystResearch = { coins: new Map(), fng: null, global: null, cg: new Map(), ids: new Map() });

const CG_IDS = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  DOGE: "dogecoin",
  ADA: "cardano",
  TRX: "tron",
  AVAX: "avalanche-2",
  LINK: "chainlink",
  TON: "the-open-network",
  SUI: "sui",
  DOT: "polkadot",
  LTC: "litecoin",
  NEAR: "near",
  PEPE: "pepe",
  SHIB: "shiba-inu",
  BONK: "bonk",
  WIF: "dogwifcoin",
  JUP: "jupiter-exchange-solana",
};

async function json(url, ms = 8000) {
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(ms), headers: { "User-Agent": "Mozilla/5.0 (compatible; createcrypto-analyst/1.0)", Accept: "application/json" } });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

const n = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

async function futures(sym) {
  // PEPE, SHIB, BONK… trade as 1000PEPEUSDT etc. on Binance futures
  let s = `${sym}USDT`;
  let prem = await json(`${FAPI}/fapi/v1/premiumIndex?symbol=${s}`);
  if (!prem?.markPrice) {
    s = `1000${sym}USDT`;
    prem = await json(`${FAPI}/fapi/v1/premiumIndex?symbol=${s}`);
  }
  if (!prem?.markPrice) return null;
  const [fund, oiNow, oiHist, topPos, topPosH, globalAcc, taker] = await Promise.all([
    json(`${FAPI}/fapi/v1/fundingRate?symbol=${s}&limit=90`),
    json(`${FAPI}/fapi/v1/openInterest?symbol=${s}`),
    json(`${FAPI}/futures/data/openInterestHist?symbol=${s}&period=1d&limit=30`),
    json(`${FAPI}/futures/data/topLongShortPositionRatio?symbol=${s}&period=1d&limit=30`),
    json(`${FAPI}/futures/data/topLongShortPositionRatio?symbol=${s}&period=1h&limit=24`),
    json(`${FAPI}/futures/data/globalLongShortAccountRatio?symbol=${s}&period=1d&limit=30`),
    json(`${FAPI}/futures/data/takerlongshortRatio?symbol=${s}&period=1d&limit=30`),
  ]);
  const mark = n(prem.markPrice);
  const funding = (Array.isArray(fund) ? fund : []).map((f) => ({ t: Math.floor(Number(f.fundingTime) / 1000), r: n(f.fundingRate) })).filter((f) => f.r != null);
  const ls = (rows) => (Array.isArray(rows) ? rows : []).map((x) => ({ t: Math.floor(Number(x.timestamp) / 1000), longPct: n(x.longAccount) != null ? n(x.longAccount) * 100 : null, ratio: n(x.longShortRatio) })).filter((x) => x.longPct != null);
  const oi = (Array.isArray(oiHist) ? oiHist : []).map((x) => ({ t: Math.floor(Number(x.timestamp) / 1000), usd: n(x.sumOpenInterestValue) })).filter((x) => x.usd != null);
  const oiUsd = n(oiNow?.openInterest) != null && mark ? n(oiNow.openInterest) * mark : oi.at(-1)?.usd ?? null;
  const chg = (days) => (days >= 1 && oi.length > days && oiUsd && oi[oi.length - 1 - days].usd ? (oiUsd / oi[oi.length - 1 - days].usd - 1) * 100 : null);
  const last = (k) => funding.slice(-k).map((f) => f.r);
  return {
    symbol: s,
    markPrice: mark,
    fundingRate: n(prem.lastFundingRate),
    nextFundingTime: n(prem.nextFundingTime),
    fundingAvg7d: avg(last(21)),
    fundingAvg30d: avg(last(90)),
    fundingPositiveShare30d: funding.length ? (funding.filter((f) => f.r > 0).length / funding.length) * 100 : null,
    funding: funding.slice(-90),
    oiUsd,
    oiChange7d: chg(7),
    oiChange30d: chg(oi.length - 1),
    oi,
    topPositions: ls(topPos),
    topPositionsHourly: ls(topPosH),
    allAccounts: ls(globalAcc),
    taker: (Array.isArray(taker) ? taker : []).map((x) => ({ t: Math.floor(Number(x.timestamp) / 1000), ratio: n(x.buySellRatio), buy: n(x.buyVol), sell: n(x.sellVol) })).filter((x) => x.ratio != null),
  };
}

async function fearGreed() {
  if (g.fng && Date.now() - g.fng.ts < 30 * 60000) return g.fng.data;
  const j = await json("https://api.alternative.me/fng/?limit=30", 7000);
  const rows = (j?.data || []).map((d) => ({ t: Number(d.timestamp), value: n(d.value), label: String(d.value_classification || "") })).filter((d) => d.value != null);
  if (!rows.length) return g.fng?.data || null;
  const data = { now: rows[0], weekAgo: rows[7] || null, monthAgo: rows.at(-1), avg30: avg(rows.map((r) => r.value)), history: rows.reverse() };
  g.fng = { ts: Date.now(), data };
  return data;
}

async function cgGlobal() {
  if (g.global && Date.now() - g.global.ts < 10 * 60000) return g.global.data;
  const j = await json(`${CG}/global`, 7000);
  const d = j?.data;
  if (!d) return g.global?.data || null;
  const data = {
    totalMcapUsd: n(d.total_market_cap?.usd),
    mcapChange24h: n(d.market_cap_change_percentage_24h_usd),
    btcDominance: n(d.market_cap_percentage?.btc),
    ethDominance: n(d.market_cap_percentage?.eth),
  };
  g.global = { ts: Date.now(), data };
  return data;
}

async function cgId(sym) {
  if (CG_IDS[sym]) return CG_IDS[sym];
  const hit = g.ids.get(sym);
  if (hit && Date.now() - hit.ts < 24 * 3600000) return hit.id;
  const j = await json(`${CG}/search?query=${encodeURIComponent(sym)}`, 7000);
  const best = (j?.coins || []).filter((c) => String(c.symbol || "").toUpperCase() === sym && c.market_cap_rank).sort((a, b) => a.market_cap_rank - b.market_cap_rank)[0];
  if (best?.id) g.ids.set(sym, { id: best.id, ts: Date.now() });
  return best?.id || null;
}

// CoinGecko refused: the facts its coin list already gave the exchange robot
function fromList(id) {
  const r = cexRow(id);
  if (!r) return null;
  const x = r.cex || {};
  return { id, name: r.baseToken.name, rank: null, mcapUsd: n(r.marketCap), fdvUsd: null, volume24hUsd: n(r.volume?.h24), circulating: n(x.supply), total: null, max: null, athUsd: n(x.ath), athDate: null, athChangePct: n(x.athPct), sentimentUpPct: null, categories: [], genesisDate: null, hashing: null };
}
async function cgCoin(sym, known) {
  const id = known || (await cgId(sym));
  if (!id) return null;
  const hit = g.cg.get(id);
  if (hit && Date.now() - hit.ts < 10 * 60000) return hit.data;
  const c = await json(`${CG}/coins/${id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`, 8000);
  const m = c?.market_data;
  if (!m) return hit?.data || fromList(id);
  const data = {
    id,
    name: c.name,
    rank: n(c.market_cap_rank),
    mcapUsd: n(m.market_cap?.usd),
    fdvUsd: n(m.fully_diluted_valuation?.usd),
    volume24hUsd: n(m.total_volume?.usd),
    circulating: n(m.circulating_supply),
    total: n(m.total_supply),
    max: n(m.max_supply),
    athUsd: n(m.ath?.usd),
    athDate: m.ath_date?.usd || null,
    athChangePct: n(m.ath_change_percentage?.usd),
    atlUsd: n(m.atl?.usd),
    atlDate: m.atl_date?.usd || null,
    change7d: n(m.price_change_percentage_7d),
    change30d: n(m.price_change_percentage_30d),
    change1y: n(m.price_change_percentage_1y),
    sentimentUpPct: n(c.sentiment_votes_up_percentage),
    categories: (c.categories || []).filter(Boolean).slice(0, 5),
    genesisDate: c.genesis_date || null,
    hashing: c.hashing_algorithm || null,
  };
  g.cg.set(id, { ts: Date.now(), data });
  return data;
}

// ?sym=BTC · &id=<CoinGecko id> the exact coin (tickers repeat) · &price= its price now: futures under the same ticker
// at another price belong to another coin and are left out
export async function GET(req) {
  const busy = tooMany(req, "analyst-research", 120);
  if (busy) return busy;
  const p = new URL(req.url).searchParams;
  const id = /^[a-z0-9._-]{1,60}$/.test(p.get("id") || "") ? p.get("id") : "";
  const price = n(p.get("price")) > 0 ? n(p.get("price")) : cexRow(id)?.priceUsd || 0;
  const sym = String(p.get("sym") || "")
    .toUpperCase()
    .replace(/USDT$/, "")
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);
  if (!sym) return NextResponse.json({ error: "sym required" }, { status: 400 });
  const key = id ? `${sym}:${id}` : sym;
  const hit = g.coins.get(key);
  if (hit && Date.now() - hit.ts < COIN_TTL) return NextResponse.json(hit.data);
  const coinP = cgCoin(sym, id).catch(() => null);
  const [fut, fng, glob, coin, extra] = await Promise.all([
    futures(sym).then((f) => (f && sameCoin(f.markPrice, price) ? f : null)).catch(() => null),
    fearGreed().catch(() => null),
    cgGlobal().catch(() => null),
    coinP,
    coinP.then((c) => extraResearch(sym, c?.name, price, id || c?.id || "")).catch(() => null), // Polymarket needs the coin's name, DefiLlama its id
  ]);
  const data = { sym, futures: fut, fearGreed: fng, global: glob, coin, extra, ts: Date.now() };
  g.coins.set(key, { ts: Date.now(), data });
  if (g.coins.size > 200) g.coins.delete(g.coins.keys().next().value);
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
