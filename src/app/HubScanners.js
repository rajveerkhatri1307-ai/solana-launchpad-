"use client";

import React, { useMemo, useState } from "react";
import { Radar, BarChart2 } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { isGenuine } from "./coinQuality";

// Pro scanners for the Pro Hub. Every figure is the source's own (DexScreener / GeckoTerminal /
// pump.fun): trade counts, volumes, liquidity and % changes. A coin missing the figure a scanner
// needs is left out of that scanner, never estimated. No coin counts are shown.
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const usd = (n) => (n == null ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);
const pct = (v) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toLocaleString("en-US", Math.abs(v) >= 100 ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 1 })}%`);
const ageMs = (c) => {
  const t = typeof c.createdAt === "number" ? c.createdAt : Date.parse(c.createdAt || "");
  return Number.isFinite(t) && t > 0 ? Date.now() - t : null;
};
const ageText = (ms) => (ms == null ? "—" : ms < 3600000 ? `${Math.max(1, Math.round(ms / 60000))}m` : ms < 86400000 ? `${Math.round(ms / 3600000)}h` : `${Math.round(ms / 86400000)}d`);
const tx = (c, k) => {
  const t = c.txns?.[k];
  if (!t) return null;
  const b = num(t.buys), s = num(t.sells);
  return b == null || s == null ? null : { b, s, n: b + s };
};

const SCANNERS = [
  {
    id: "pressure",
    label: "Buy pressure",
    hint: "Most buying vs selling in the last hour (at least 40 trades).",
    pick: (coins) =>
      coins
        .map((c) => ({ c, t: tx(c, "h1") }))
        .filter((x) => x.t && x.t.n >= 40)
        .map((x) => ({ ...x, score: x.t.b / x.t.n }))
        .sort((a, b) => b.score - a.score),
    metric: (x) => ({ main: `${Math.round(x.score * 100)}% buys`, sub: `${x.t.b.toLocaleString()} buys · ${x.t.s.toLocaleString()} sells`, bar: x.score }),
  },
  {
    id: "surge",
    label: "Volume surge",
    hint: "Last hour's volume vs the coin's average hour today (coins 3h+ old).",
    pick: (coins) =>
      coins
        // at least 3 hours old, so "an average hour" means something; younger coins' whole
        // volume is in the last hour. The average uses the hours the coin has really traded.
        .map((c) => ({ c, v1: num(c.volume?.h1), v24: num(c.volume?.h24), age: ageMs(c) }))
        .filter((x) => x.v1 != null && x.v24 > 0 && x.v1 >= 1000 && x.age != null && x.age >= 3 * 3600000)
        .map((x) => ({ ...x, score: x.v1 / (x.v24 / Math.min(24, x.age / 3600000)) }))
        .filter((x) => x.score >= 2)
        .sort((a, b) => b.score - a.score),
    metric: (x) => ({ main: `${x.score.toFixed(1)}× avg hour`, sub: `${usd(x.v1)} in 1h · ${usd(x.v24)} in 24h · age ${ageText(x.age)}` }),
  },
  {
    id: "turnover",
    label: "Turnover",
    hint: "24h volume compared with the money in the pool: how hard the pool is being traded.",
    pick: (coins) =>
      coins
        .map((c) => ({ c, v: num(c.volume?.h24), l: num(c.liquidity?.usd) }))
        .filter((x) => x.v > 0 && x.l >= 5000)
        .map((x) => ({ ...x, score: x.v / x.l }))
        .sort((a, b) => b.score - a.score),
    metric: (x) => ({ main: `${x.score.toFixed(1)}× pool`, sub: `${usd(x.v)} volume · ${usd(x.l)} liquidity` }),
  },
  {
    id: "fresh",
    label: "Fresh runners",
    hint: "Coins under 6 hours old that are rising, ranked by their 1h move.",
    pick: (coins) =>
      coins
        .map((c) => ({ c, age: ageMs(c), h1: num(c.priceChange?.h1) }))
        .filter((x) => x.age != null && x.age < 6 * 3600000 && x.h1 != null && x.h1 > 0)
        .map((x) => ({ ...x, score: x.h1 }))
        .sort((a, b) => b.score - a.score),
    metric: (x) => ({ main: `${pct(x.h1)} 1h`, sub: `age ${ageText(x.age)} · ${pct(num(x.c.priceChange?.h24))} 24h` }),
  },
  {
    id: "selloff",
    label: "Sell-off radar",
    hint: "Heavy selling right now: sellers outnumber buyers and the price fell 15%+ in the last hour.",
    pick: (coins) =>
      coins
        .map((c) => ({ c, t: tx(c, "h1"), h1: num(c.priceChange?.h1) }))
        .filter((x) => x.t && x.t.n >= 30 && x.h1 != null && x.h1 <= -15 && x.t.s > x.t.b)
        .map((x) => ({ ...x, score: x.t.s / x.t.n }))
        .sort((a, b) => a.h1 - b.h1),
    metric: (x) => ({ main: `${pct(x.h1)} 1h`, sub: `${Math.round(x.score * 100)}% sells · ${x.t.n.toLocaleString()} trades`, bar: 1 - x.score, bad: true }),
  },
];

export default function HubScanners({ coins = [], onChart }) {
  const [tab, setTab] = useState("pressure");
  const pool = useMemo(
    () => coins.filter((c) => (c.baseToken?.address || "").length >= 32 && Number(c.priceUsd) > 0 && isGenuine(c)),
    [coins]
  );
  const results = useMemo(() => Object.fromEntries(SCANNERS.map((s) => [s.id, s.pick(pool).slice(0, 8)])), [pool]);
  const cur = SCANNERS.find((s) => s.id === tab);
  const rows = results[tab] || [];

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-black text-white">
          <Radar className="w-4 h-4 text-cyan-300" /> Pro Scanners
          <span className="ml-1 text-[10px] font-bold text-emerald-300/70 bg-emerald-500/10 border border-emerald-500/20 rounded px-1.5 py-0.5">LIVE · REAL DATA</span>
        </h3>
        <div className="flex flex-wrap gap-1">
          {SCANNERS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setTab(s.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                tab === s.id ? "bg-emerald-500 text-black border-emerald-400" : "bg-black/30 text-emerald-200/70 border-emerald-900/60 hover:text-white"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-emerald-200/50">{cur.hint}</p>

      {rows.length === 0 ? (
        <div className="py-6 text-center text-[12px] text-emerald-200/40">No coin matches this scanner right now.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {rows.map((x, i) => {
            const c = x.c;
            const m = cur.metric(x);
            const sym = (c.baseToken?.symbol || "").toUpperCase();
            return (
              <button
                key={c.baseToken.address}
                type="button"
                onClick={() => onChart && onChart(c)}
                className="flex items-center gap-2.5 p-2 rounded-xl bg-black/30 border border-emerald-900/40 hover:border-emerald-500/40 text-left min-w-0"
              >
                <span className="text-[11px] font-bold text-emerald-200/40 w-4">{i + 1}</span>
                <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={sym} sizeClass="w-8 h-8 rounded-lg text-[10px]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white truncate">{sym}</span>
                    <span className={`font-black whitespace-nowrap ${m.bad ? "text-red-400" : "text-emerald-400"}`}>{m.main}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10.5px] text-emerald-200/50">
                    <span className="truncate">{formatExactPrice(Number(c.priceUsd))} · mcap {usd(num(c.marketCap || c.fdv))}</span>
                    <span className="whitespace-nowrap">{m.sub}</span>
                  </div>
                  {m.bar != null && (
                    <div className="mt-1 h-1 rounded-full bg-red-500/50 overflow-hidden">
                      <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${Math.round(m.bar * 100)}%` }} />
                    </div>
                  )}
                </div>
                <BarChart2 className="w-3.5 h-3.5 text-emerald-300/50 shrink-0" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
