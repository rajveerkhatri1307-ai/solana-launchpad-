// More free, public, real data for the Pro Hub AI Analyst (used by /api/analyst-research; every source is optional):
//  - venues: the coin's perpetual futures on OKX, Bybit and Hyperliquid (funding, open interest), so funding and
//    open interest aren't read from Binance alone
//  - options (BTC, ETH): Deribit's whole options book: put/call open interest and 24h volume, money in open options,
//    "max pain" of the biggest expiry in the next 45 days, 10%-out-of-the-money put vs call implied volatility (skew)
//    and the DVOL implied-volatility index with its 1-year range
//  - coinbase: the Coinbase premium (Coinbase USD price vs Binance USDT price × Coinbase's USDT/USD), a sign of US demand
//  - chain: for a coin that runs its own blockchain (ETH, SOL, BNB…): DefiLlama's value locked (now, 7 and 30 days ago),
//    fees paid on the chain and its DEX volume
//  - stables: total stablecoin supply now and 30 days ago (DefiLlama): money waiting on the sidelines
//  - polymarket: open Polymarket markets about the coin that are still undecided (5-95% Yes), with real money on them
// A source that doesn't answer (or doesn't list the coin) is null. Nothing is estimated or filled in.

const g = globalThis.__prResearchExtra || (globalThis.__prResearchExtra = { c: new Map() });
const n = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

async function json(url, opts = {}, ms = 8000) {
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(ms), ...opts, headers: { "User-Agent": "Mozilla/5.0 (compatible; createcrypto-analyst/1.0)", Accept: "application/json", ...(opts.headers || {}) } });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
// cache one value per key for `ttl` ms; a failed refresh keeps serving the last good value for up to 4× ttl
async function memo(key, ttl, fn) {
  const hit = g.c.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.v;
  const v = await fn().catch(() => null);
  if (v != null) g.c.set(key, { at: Date.now(), v });
  else if (hit && Date.now() - hit.at < ttl * 4) return hit.v;
  if (g.c.size > 600) g.c.delete(g.c.keys().next().value);
  return v ?? null;
}

// ---------- futures on other exchanges ----------
// OKX lists PEPE/SHIB/BONK at their own unit price; Bybit and Hyperliquid use 1000x / k-prefixed contracts
const K_SYMS = new Set(["PEPE", "SHIB", "BONK", "FLOKI", "LUNC", "DOGS", "NEIRO"]);
/** The same coin? A contract under this ticker trades at the coin's price (or 1000 of them), else it is another coin. */
export const sameCoin = (mark, price) => !(price > 0) || !(mark > 0) || [1, 1000].some((k) => Math.abs(mark / k / price - 1) < 0.08);

async function okx(sym) {
  const id = `${sym}-USDT-SWAP`;
  const [f, oi, t] = await Promise.all([
    json(`https://www.okx.com/api/v5/public/funding-rate?instId=${id}`),
    json(`https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=${id}`),
    json(`https://www.okx.com/api/v5/market/ticker?instId=${id}`),
  ]);
  const fr = f?.data?.[0];
  if (!fr) return null;
  const interval = n(fr.nextFundingTime) && n(fr.fundingTime) ? (n(fr.nextFundingTime) - n(fr.fundingTime)) / 3600e3 : null;
  return { venue: "OKX", mark: n(t?.data?.[0]?.last), funding: n(fr.fundingRate) != null ? n(fr.fundingRate) * 100 : null, intervalH: interval > 0 && interval <= 24 ? interval : null, oiUsd: n(oi?.data?.[0]?.oiUsd) };
}
async function bybit(sym) {
  for (const s of K_SYMS.has(sym) ? [`1000${sym}USDT`, `${sym}1000USDT`, `${sym}USDT`] : [`${sym}USDT`]) {
    const j = await json(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${s}`);
    const t = j?.result?.list?.[0];
    if (t) return { venue: "Bybit", mark: n(t.markPrice), funding: n(t.fundingRate) != null ? n(t.fundingRate) * 100 : null, intervalH: n(t.fundingIntervalHour), oiUsd: n(t.openInterestValue) };
  }
  return null;
}
async function hyperliquid(sym) {
  const all = await memo("hl", 60_000, () => json("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "metaAndAssetCtxs" }) }));
  if (!Array.isArray(all) || all.length < 2) return null;
  const names = all[0].universe.map((u) => u.name);
  let i = names.indexOf(sym);
  if (i < 0 && K_SYMS.has(sym)) i = names.indexOf(`k${sym}`);
  const c = i >= 0 ? all[1][i] : null;
  if (!c) return null;
  return { venue: "Hyperliquid", mark: n(c.markPx), funding: n(c.funding) != null ? n(c.funding) * 100 : null, intervalH: 1, oiUsd: n(c.openInterest) != null && n(c.markPx) ? n(c.openInterest) * n(c.markPx) : null, vol24hUsd: n(c.dayNtlVlm) };
}
export async function venues(sym) {
  return memo(`venues:${sym}`, 60_000, async () => {
    const list = (await Promise.all([okx(sym), bybit(sym), hyperliquid(sym)])).filter(Boolean);
    // funding per 8 hours, so venues with hourly and 8-hourly payments compare; a venue whose interval isn't known is shown but not averaged
    for (const v of list) v.funding8h = v.funding != null && v.intervalH ? (v.funding / v.intervalH) * 8 : null;
    return list.length ? list : null;
  });
}

// ---------- options (Deribit) ----------
const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
function parseInst(name) {
  // BTC-27DEC26-50000-C (options expire at 08:00 UTC)
  const m = /^[A-Z]+-(\d{1,2})([A-Z]{3})(\d{2})-([\d.]+)-([CP])$/.exec(name);
  if (!m || MONTHS[m[2]] == null) return null;
  return { expiry: Date.UTC(2000 + Number(m[3]), MONTHS[m[2]], Number(m[1]), 8), strike: Number(m[4]), type: m[5] };
}
export async function options(sym) {
  if (sym !== "BTC" && sym !== "ETH") return null;
  return memo(`opt:${sym}`, 5 * 60_000, async () => {
    const j = await json(`https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=${sym}&kind=option`, {}, 10000);
    const rows = (j?.result || []).map((r) => ({ ...parseInst(r.instrument_name), oi: n(r.open_interest) || 0, vol: n(r.volume) || 0, iv: n(r.mark_iv), spot: n(r.underlying_price) })).filter((r) => r.expiry && r.expiry > Date.now());
    if (!rows.length) return null;
    const spot = rows.find((r) => r.spot)?.spot || null;
    const sum = (f) => rows.filter(f).reduce((s, r) => s + r.oi, 0);
    const sumV = (f) => rows.filter(f).reduce((s, r) => s + r.vol, 0);
    const callOi = sum((r) => r.type === "C"), putOi = sum((r) => r.type === "P");
    const callVol = sumV((r) => r.type === "C"), putVol = sumV((r) => r.type === "P");
    // the expiry holding the most open options within 45 days (not the one expiring within a day)
    const byExp = new Map();
    for (const r of rows) if (r.expiry - Date.now() > 86400e3 && r.expiry - Date.now() < 45 * 86400e3) byExp.set(r.expiry, (byExp.get(r.expiry) || 0) + r.oi);
    const main = [...byExp.entries()].sort((a, b) => b[1] - a[1])[0];
    let maxPain = null, skew = null, mainExp = null, mainOi = null;
    if (main) {
      mainExp = main[0];
      mainOi = main[1];
      const ex = rows.filter((r) => r.expiry === mainExp);
      const strikes = [...new Set(ex.map((r) => r.strike))].sort((a, b) => a - b);
      // max pain: the expiry price at which option buyers would be paid the least
      let best = null;
      for (const P of strikes) {
        let pay = 0;
        for (const r of ex) pay += r.oi * (r.type === "C" ? Math.max(0, P - r.strike) : Math.max(0, r.strike - P));
        if (!best || pay < best.pay) best = { P, pay };
      }
      maxPain = best?.P ?? null;
      // skew from the expiry nearest 30 days (very short expiries have jumpy implied volatility)
      const exps = [...new Set(rows.map((r) => r.expiry))].filter((t) => t - Date.now() > 7 * 86400e3);
      const skewExp = exps.sort((a, b) => Math.abs(a - Date.now() - 30 * 86400e3) - Math.abs(b - Date.now() - 30 * 86400e3))[0];
      const sx = rows.filter((r) => r.expiry === skewExp);
      if (spot && skewExp) {
        const near = (type, target) => sx.filter((r) => r.type === type && r.iv).sort((a, b) => Math.abs(a.strike - target) - Math.abs(b.strike - target))[0];
        const p = near("P", spot * 0.9), c = near("C", spot * 1.1);
        if (p && c && Math.abs(p.strike / spot - 0.9) < 0.04 && Math.abs(c.strike / spot - 1.1) < 0.04) skew = { putIv: p.iv, callIv: c.iv, putStrike: p.strike, callStrike: c.strike, diff: p.iv - c.iv, expiry: skewExp };
      }
    }
    // DVOL: Deribit's 30-day implied volatility index, daily closes for a year
    const now = Date.now();
    const dv = await json(`https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=${sym}&resolution=86400&start_timestamp=${now - 366 * 86400e3}&end_timestamp=${now}`, {}, 10000);
    const dvs = (dv?.result?.data || []).map((x) => n(x[4])).filter((x) => x != null);
    const dvol = dvs.length
      ? { now: dvs.at(-1), monthAgo: dvs.length > 30 ? dvs[dvs.length - 31] : null, yearLow: Math.min(...dvs), yearHigh: Math.max(...dvs), pctile: Math.round((dvs.filter((x) => x <= dvs.at(-1)).length / dvs.length) * 100), days: dvs.length }
      : null;
    return {
      spot,
      putCallOi: callOi ? putOi / callOi : null,
      putCallVol: callVol ? putVol / callVol : null,
      oiUsd: spot ? (callOi + putOi) * spot : null,
      callOiUsd: spot ? callOi * spot : null,
      putOiUsd: spot ? putOi * spot : null,
      mainExpiry: mainExp,
      mainExpiryOiUsd: spot && mainOi ? mainOi * spot : null,
      maxPain,
      skew,
      dvol,
    };
  });
}

// ---------- Coinbase premium ----------
export async function coinbase(sym) {
  return memo(`cb:${sym}`, 60_000, async () => {
    const [cb, usdt, bin] = await Promise.all([
      json(`https://api.exchange.coinbase.com/products/${sym}-USD/ticker`),
      memo("cb:usdt", 60_000, () => json("https://api.exchange.coinbase.com/products/USDT-USD/ticker")),
      json(`https://data-api.binance.vision/api/v3/ticker/price?symbol=${sym}USDT`),
    ]);
    const c = n(cb?.price), u = n(usdt?.price), b = n(bin?.price);
    if (!c || !u || !b) return null;
    // a premium of a few hundredths of a percent needs prices quoted to 5+ significant digits (PEPE at $0.0000039 is not)
    const sig = (v) => String(v).replace(/^[-0.]+/, "").replace(".", "").replace(/0+$/, "").length;
    if (sig(cb.price) < 5 || sig(bin.price) < 5) return null;
    return { coinbaseUsd: c, binanceUsdt: b, usdtUsd: u, premiumPct: (c / (b * u) - 1) * 100, coinbaseVol24h: n(cb.volume) != null ? n(cb.volume) * c : null };
  });
}

// ---------- DefiLlama: the coin's own blockchain, and stablecoin supply ----------
export async function chain(sym) {
  const list = await memo("llama:chains", 3600e3, () => json("https://api.llama.fi/v2/chains", {}, 15000));
  // only coins whose own blockchain holds real DeFi money ($50M+); Bitcoin's "chain" figure covers a small DeFi niche, not BTC itself
  if (sym === "BTC") return null;
  const c = (Array.isArray(list) ? list : []).filter((x) => String(x.tokenSymbol || "").toUpperCase() === sym && n(x.tvl) >= 50e6).sort((a, b) => b.tvl - a.tvl)[0];
  if (!c) return null;
  return memo(`llama:chain:${c.name}`, 3600e3, async () => {
    const q = "excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true";
    const [hist, fees, dexs] = await Promise.all([
      json(`https://api.llama.fi/v2/historicalChainTvl/${encodeURIComponent(c.name)}`, {}, 15000),
      json(`https://api.llama.fi/summary/fees/${encodeURIComponent(c.name)}?dataType=dailyFees&${q}`, {}, 15000),
      json(`https://api.llama.fi/overview/dexs/${encodeURIComponent(c.name)}?${q}`, {}, 15000),
    ]);
    const h = Array.isArray(hist) ? hist.map((x) => n(x.tvl)).filter((x) => x != null) : [];
    const back = (d) => (h.length > d && h[h.length - 1 - d] ? (h.at(-1) / h[h.length - 1 - d] - 1) * 100 : null);
    return {
      name: c.name,
      tvlUsd: n(c.tvl),
      tvlChange7d: back(7),
      tvlChange30d: back(30),
      fees24hUsd: n(fees?.total24h),
      fees30dUsd: n(fees?.total30d),
      dexVol24hUsd: n(dexs?.total24h),
      dexVol30dUsd: n(dexs?.total30d),
      dexVolChange30d: n(dexs?.change_30dover30d),
    };
  });
}
export async function stables() {
  return memo("llama:stables", 3600e3, async () => {
    const j = await json("https://stablecoins.llama.fi/stablecoincharts/all", {}, 15000);
    const rows = (Array.isArray(j) ? j : []).map((x) => n(x.totalCirculatingUSD?.peggedUSD)).filter((x) => x != null);
    if (rows.length < 31) return null;
    const now = rows.at(-1);
    return { totalUsd: now, change7d: (now / rows[rows.length - 8] - 1) * 100, change30d: (now / rows[rows.length - 31] - 1) * 100 };
  });
}

// ---------- Polymarket: open, undecided markets about the coin ----------
export async function polymarket(sym, name) {
  const q = name || sym;
  return memo(`pm:${q}`, 10 * 60_000, async () => {
    const j = await json(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q)}&limit_per_type=20&events_status=active`, {}, 10000);
    const words = [sym, name].filter(Boolean).map((w) => new RegExp(`\\b${String(w).replace(/[^A-Za-z0-9 ]/g, "")}\\b`, "i"));
    const out = [];
    for (const e of j?.events || []) {
      if (e.closed || !words.some((w) => w.test(e.title || ""))) continue;
      for (const m of e.markets || []) {
        if (m.closed || m.active === false) continue;
        let outs, prices;
        try {
          outs = JSON.parse(m.outcomes || "[]");
          prices = JSON.parse(m.outcomePrices || "[]").map(Number);
        } catch {
          continue;
        }
        const yi = outs.indexOf("Yes");
        const yes = yi >= 0 ? prices[yi] : null;
        const end = Date.parse(m.endDate || e.endDate || "");
        const vol = n(m.volumeNum) ?? n(m.volume);
        if (yes == null || yes < 0.05 || yes > 0.95 || !(end > Date.now() + 2 * 86400e3) || !(vol >= 10000)) continue;
        out.push({ question: m.question, yesPct: yes * 100, volumeUsd: vol, end });
      }
    }
    out.sort((a, b) => b.volumeUsd - a.volumeUsd);
    return out.slice(0, 6);
  });
}

export async function extraResearch(sym, name, price = 0) {
  const [v, o, cb, ch, st, pm] = await Promise.all([
    venues(sym).catch(() => null),
    options(sym).catch(() => null),
    coinbase(sym).catch(() => null),
    chain(sym).catch(() => null),
    stables().catch(() => null),
    polymarket(sym, name).catch(() => null),
  ]);
  const own = (v || []).filter((x) => sameCoin(x.mark, price));
  return { venues: own.length ? own : null, options: o, coinbase: cb && sameCoin(cb.coinbaseUsd, price) ? cb : null, chain: ch, stables: st, polymarket: pm?.length ? pm : null };
}
