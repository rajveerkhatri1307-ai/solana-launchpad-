"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Network } from "lucide-react";
import { binanceJson } from "./binance";

// Pro Hub → Market: how the major coins move together. Real Binance daily closes only (the last 30 or 90 days):
// correlation of daily returns between every pair, each coin's move over the period, its volatility (annualised
// standard deviation of daily returns) and its beta to Bitcoin. Nothing is estimated; a coin Binance didn't return is left out.

const COINS = ["BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "LINK", "SUI", "LTC", "TRX"];
const cache = new Map(); // `${days}` → { at, closes }

function returns(closes) {
  const r = [];
  for (let i = 1; i < closes.length; i++) r.push(closes[i] / closes[i - 1] - 1);
  return r;
}
function corr(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 10) return null;
  const x = a.slice(-n), y = b.slice(-n);
  const mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}
function stdev(a) {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1));
}
const cellBg = (c) => {
  if (c == null) return "transparent";
  const a = Math.min(1, Math.abs(c));
  return c >= 0 ? `rgba(16,185,129,${0.12 + a * 0.6})` : `rgba(239,68,68,${0.12 + a * 0.6})`;
};

export default function HubCorrelation() {
  const [days, setDays] = useState(90);
  const [closes, setCloses] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    const hit = cache.get(days);
    if (hit && Date.now() - hit.at < 30 * 60_000) {
      setCloses(hit.closes);
      return;
    }
    setBusy(true);
    (async () => {
      const out = {};
      await Promise.all(
        COINS.map(async (c) => {
          // closed daily candles only: the last (still open) day is dropped
          const k = await binanceJson(`/api/v3/klines?symbol=${c}USDT&interval=1d&limit=${days + 2}`).catch(() => null);
          // skip a pair Binance no longer trades (its last candle isn't from the last 2 days)
          if (Array.isArray(k) && k.length > 20 && Date.now() - Number(k.at(-1)[0]) < 2 * 86400_000) out[c] = k.slice(0, -1).map((r) => [Number(r[0]), Number(r[4])]).filter((r) => r[1] > 0);
        })
      );
      if (off) return;
      cache.set(days, { at: Date.now(), closes: out });
      setCloses(out);
      setBusy(false);
    })();
    return () => {
      off = true;
    };
  }, [days]);

  const view = useMemo(() => {
    if (!closes) return null;
    // keep only coins that share at least 20 days with Bitcoin's candles
    const btcDays = new Set((closes.BTC || []).map((r) => r[0]));
    const coins = COINS.filter((c) => closes[c]?.length > 20 && closes[c].filter((r) => btcDays.has(r[0])).length > 20);
    if (coins.length < 2) return null;
    // align every coin on the same days
    const common = coins.reduce((set, c) => (set ? new Set(closes[c].map((r) => r[0]).filter((t) => set.has(t))) : new Set(closes[c].map((r) => r[0]))), null);
    const series = Object.fromEntries(coins.map((c) => [c, closes[c].filter((r) => common.has(r[0])).map((r) => r[1])]));
    const rets = Object.fromEntries(coins.map((c) => [c, returns(series[c])]));
    const matrix = coins.map((a) => coins.map((b) => (a === b ? 1 : corr(rets[a], rets[b]))));
    const btc = rets.BTC;
    const stats = coins.map((c) => {
      const s = series[c];
      const vol = stdev(rets[c]) * Math.sqrt(365) * 100;
      let beta = null;
      if (btc && c !== "BTC") {
        const cv = corr(rets[c], btc);
        beta = cv != null ? (cv * stdev(rets[c])) / stdev(btc) : null;
      }
      return { c, move: (s.at(-1) / s[0] - 1) * 100, vol, beta: c === "BTC" ? 1 : beta, corrBtc: c === "BTC" ? 1 : corr(rets[c], btc || []) };
    });
    return { coins, matrix, stats, n: common.size };
  }, [closes]);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-sm text-emerald-400">
          <Network className="w-4 h-4 text-sky-300" /> Correlation Map
          <span className="text-[10px] font-bold text-emerald-200/45">how the majors move together · Binance daily closes</span>
        </span>
        <div className="flex items-center gap-1 text-[11px] font-black">
          {[30, 90].map((dd) => (
            <button key={dd} type="button" onClick={() => setDays(dd)} className={`px-2 py-0.5 rounded-md ${days === dd ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              {dd} days
            </button>
          ))}
        </div>
      </div>
      {!view && <div className="text-xs text-emerald-200/50 text-center py-8">{busy ? "Reading Binance daily candles…" : "Binance didn't answer."}</div>}
      {view && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-3">
          <div className="overflow-x-auto">
            <table className="text-[10.5px] border-separate border-spacing-[2px] mx-auto">
              <thead>
                <tr>
                  <th />
                  {view.coins.map((c) => (
                    <th key={c} className="px-1 font-black text-emerald-200/60">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.coins.map((a, i) => (
                  <tr key={a}>
                    <th className="pr-1 text-right font-black text-emerald-200/60">{a}</th>
                    {view.matrix[i].map((c, j) => (
                      <td key={j} title={c == null ? "" : `${a} vs ${view.coins[j]}: ${c.toFixed(2)}`} className="w-9 h-7 text-center rounded font-mono font-bold text-white/90" style={{ background: i === j ? "rgba(255,255,255,0.06)" : cellBg(c) }}>
                        {i === j ? "" : c == null ? "—" : Math.abs(c) < 0.005 ? "0.00" : c.toFixed(2)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[10px] text-emerald-200/40 text-center mt-1">1.00 = always move together · 0 = unrelated · negative = opposite. From {view.n} days.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-emerald-200/50 text-left">
                  <th className="py-1 px-1.5">Coin</th>
                  <th className="py-1 px-1.5 text-right">{days}d move</th>
                  <th className="py-1 px-1.5 text-right" title="Annualised volatility of daily returns">Volatility</th>
                  <th className="py-1 px-1.5 text-right" title="Average move for each 1% move in Bitcoin">Beta to BTC</th>
                </tr>
              </thead>
              <tbody>
                {[...view.stats].sort((a, b) => b.move - a.move).map((s) => (
                  <tr key={s.c} className="border-t border-emerald-900/40">
                    <td className="py-1 px-1.5 font-black text-white">{s.c}</td>
                    <td className={`py-1 px-1.5 text-right font-black ${s.move >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {s.move >= 0 ? "+" : ""}
                      {s.move.toFixed(1)}%
                    </td>
                    <td className="py-1 px-1.5 text-right text-white/85">{s.vol.toFixed(0)}%</td>
                    <td className="py-1 px-1.5 text-right text-white/85">{s.beta != null ? s.beta.toFixed(2) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[10px] text-emerald-200/40 mt-1 leading-snug">Beta 1.5 means the coin moved about 1.5% for each 1% move in Bitcoin over the period. Past behaviour, not a forecast.</p>
          </div>
        </div>
      )}
    </div>
  );
}
