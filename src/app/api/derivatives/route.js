// Pro Hub → Market: the crypto futures board. Real figures from Binance USDⓈ-M futures (public endpoints) and the
// alternative.me Crypto Fear & Greed index, read by the server and cached 60 s for every visitor:
//  - every perpetual's mark price, last funding rate (per 8 h), next funding time and 24 h price change / volume
//  - for the 16 perpetuals with the most 24 h volume: open interest now and its change over 24 h, and the share of
//    all Binance accounts holding longs
//  - Fear & Greed now plus the last 30 days
// Nothing is estimated: a figure Binance didn't return is null and the board leaves it out.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
const FAPI = "https://fapi.binance.com";
const g = (globalThis.__prDerivs ||= { at: 0, data: null, busy: null, fng: null });

const n = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
async function json(url, ms = 8000) {
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(ms), headers: { "User-Agent": "Mozilla/5.0 (compatible; createcrypto-hub/1.0)", Accept: "application/json" } });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

async function fearGreed() {
  if (g.fng && Date.now() - g.fng.at < 30 * 60_000) return g.fng.v;
  const j = await json("https://api.alternative.me/fng/?limit=30", 7000);
  const rows = (j?.data || []).map((x) => ({ t: Number(x.timestamp), value: n(x.value), label: x.value_classification })).filter((x) => x.value != null).sort((a, b) => a.t - b.t);
  const v = rows.length ? { now: rows.at(-1), weekAgo: rows.at(-8) || null, history: rows } : null;
  if (v) g.fng = { at: Date.now(), v };
  return v || g.fng?.v || null;
}

async function build() {
  const [prem, tick, fng] = await Promise.all([json(`${FAPI}/fapi/v1/premiumIndex`), json(`${FAPI}/fapi/v1/ticker/24hr`), fearGreed()]);
  if (!Array.isArray(prem) || !Array.isArray(tick)) return null;
  const t24 = new Map(tick.map((t) => [t.symbol, t]));
  const all = prem
    .filter((p) => p.symbol.endsWith("USDT") && n(p.markPrice) > 0 && t24.has(p.symbol))
    .map((p) => {
      const t = t24.get(p.symbol);
      return {
        symbol: p.symbol,
        coin: p.symbol.replace(/USDT$/, "").replace(/^1000+/, ""),
        mark: n(p.markPrice),
        funding: n(p.lastFundingRate) != null ? n(p.lastFundingRate) * 100 : null, // % per funding period (8 h on most)
        nextFunding: n(p.nextFundingTime),
        change24h: n(t.priceChangePercent),
        vol24h: n(t.quoteVolume),
      };
    })
    .filter((x) => x.vol24h > 0);
  all.sort((a, b) => b.vol24h - a.vol24h);
  const top = all.slice(0, 16);
  await Promise.all(
    top.map(async (x) => {
      const [oiNow, oiHist, acc] = await Promise.all([
        json(`${FAPI}/fapi/v1/openInterest?symbol=${x.symbol}`),
        json(`${FAPI}/futures/data/openInterestHist?symbol=${x.symbol}&period=1h&limit=25`),
        json(`${FAPI}/futures/data/globalLongShortAccountRatio?symbol=${x.symbol}&period=5m&limit=1`),
      ]);
      const oi = n(oiNow?.openInterest);
      x.oiUsd = oi != null ? oi * x.mark : null;
      const h = Array.isArray(oiHist) ? oiHist.map((r) => n(r.sumOpenInterestValue)).filter((v) => v > 0) : [];
      x.oiChange24h = x.oiUsd && h.length >= 25 ? (x.oiUsd / h[0] - 1) * 100 : null;
      x.longPct = Array.isArray(acc) && n(acc[0]?.longAccount) != null ? n(acc[0].longAccount) * 100 : null;
    })
  );
  // Market-wide funding: the volume-weighted average of the 50 busiest perpetuals
  const busy = all.slice(0, 50).filter((x) => x.funding != null);
  const w = busy.reduce((s, x) => s + x.vol24h, 0);
  const avgFunding = w > 0 ? busy.reduce((s, x) => s + x.funding * x.vol24h, 0) / w : null;
  const withF = all.filter((x) => x.funding != null && x.vol24h >= 5_000_000);
  const byF = [...withF].sort((a, b) => b.funding - a.funding);
  return {
    updatedAt: Date.now(),
    top,
    avgFunding,
    positiveShare: withF.length ? Math.round((withF.filter((x) => x.funding > 0).length / withF.length) * 100) : null,
    highestFunding: byF.slice(0, 6),
    lowestFunding: byF.slice(-6).reverse(),
    totalOiUsd: top.reduce((s, x) => s + (x.oiUsd || 0), 0) || null,
    fearGreed: fng,
  };
}

export async function GET() {
  const noStore = { headers: { "Cache-Control": "no-store" } };
  if (g.data && Date.now() - g.at < 60_000) return NextResponse.json(g.data, noStore);
  if (!g.busy)
    g.busy = build()
      .then((d) => {
        if (d) Object.assign(g, { at: Date.now(), data: d });
      })
      .finally(() => (g.busy = null));
  // answer from the last board at once while a fresh one loads (first visit waits for it)
  if (g.data) return NextResponse.json(g.data, noStore);
  await g.busy;
  return NextResponse.json(g.data || { error: "Binance futures didn't answer. Try again in a minute.", top: [] }, noStore);
}
