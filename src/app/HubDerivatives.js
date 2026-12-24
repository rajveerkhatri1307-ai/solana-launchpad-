"use client";

import React, { useEffect, useState } from "react";
import { Activity, Gauge, Flame, Snowflake, Clock } from "lucide-react";

// Pro Hub → Market: crypto futures board from /api/derivatives (Binance USDⓈ-M futures + Crypto Fear & Greed).
// Shows funding, open interest and who is long, only as Binance reports them; a missing figure shows "—".

const pct = (v, d = 2) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
const usd = (n) => (n == null ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
const price = (v) => (v == null ? "—" : v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 1 }) : v >= 1 ? v.toFixed(3) : v.toPrecision(4));
const fCls = (f) => (f == null ? "text-emerald-200/40" : f > 0.03 ? "text-red-400" : f < 0 ? "text-sky-300" : "text-emerald-300");
const fngCls = (v) => (v <= 25 ? "text-red-400" : v <= 45 ? "text-orange-300" : v <= 55 ? "text-yellow-200" : v <= 75 ? "text-emerald-300" : "text-emerald-400");

function FngLine({ rows }) {
  if (!rows?.length) return null;
  const w = 220, h = 40;
  const pts = rows.map((r, i) => `${(i / Math.max(1, rows.length - 1)) * w},${h - (r.value / 100) * h}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-10" preserveAspectRatio="none" aria-hidden>
      <line x1="0" x2={w} y1={h / 2} y2={h / 2} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
      <polyline points={pts} fill="none" stroke="#fbbf24" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function countdown(ms) {
  if (!ms) return "—";
  const s = Math.max(0, Math.floor((ms - Date.now()) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function HubDerivatives() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [, tick] = useState(0);

  useEffect(() => {
    let off = false;
    const load = () =>
      fetch("/api/derivatives", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => {
          if (off) return;
          if (j?.top?.length) (setD(j), setErr(""));
          else setErr(j?.error || "Futures data didn't load.");
        })
        .catch(() => !off && setErr("Futures data didn't load."));
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => {
      off = true;
      clearInterval(id);
      clearInterval(t);
    };
  }, []);

  const fng = d?.fearGreed;
  const next = d?.top?.find((x) => x.nextFunding)?.nextFunding;

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-3 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-sm text-emerald-400">
          <Activity className="w-4 h-4 text-fuchsia-300" /> Futures &amp; Sentiment
          <span className="text-[10px] font-bold text-emerald-200/45">Binance perpetuals · Fear &amp; Greed · live</span>
        </span>
        {next && (
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-200/60">
            <Clock className="w-3 h-3" /> Next funding in <span className="font-mono text-white">{countdown(next)}</span>
          </span>
        )}
      </div>

      {!d && <div className="text-xs text-emerald-200/50 text-center py-8">{err || "Loading futures data…"}</div>}

      {d && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {fng?.now && (
              <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl px-3 py-2">
                <p className="text-[10px] font-bold text-emerald-200/55 flex items-center gap-1">
                  <Gauge className="w-3 h-3" /> Fear &amp; Greed
                </p>
                <p className={`font-black text-xl leading-tight ${fngCls(fng.now.value)}`}>
                  {fng.now.value} <span className="text-xs">{fng.now.label}</span>
                </p>
                <FngLine rows={fng.history} />
                <p className="text-[10px] text-emerald-200/40">last 30 days{fng.weekAgo ? ` · a week ago ${fng.weekAgo.value}` : ""}</p>
              </div>
            )}
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl px-3 py-2">
              <p className="text-[10px] font-bold text-emerald-200/55">Average funding (busiest 50)</p>
              <p className={`font-black text-xl leading-tight ${fCls(d.avgFunding)}`}>{pct(d.avgFunding, 4)}</p>
              <p className="text-[10px] text-emerald-200/45 leading-snug">
                {d.avgFunding == null ? "" : d.avgFunding > 0.01 ? "Longs are paying shorts: traders lean long." : d.avgFunding < 0 ? "Shorts are paying longs: traders lean short." : "Close to neutral."}
              </p>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl px-3 py-2">
              <p className="text-[10px] font-bold text-emerald-200/55">Perps with positive funding</p>
              <p className="font-black text-xl leading-tight text-white">{d.positiveShare != null ? `${d.positiveShare}%` : "—"}</p>
              <p className="text-[10px] text-emerald-200/45">of perpetuals trading $5M+ a day</p>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl px-3 py-2">
              <p className="text-[10px] font-bold text-emerald-200/55">Open interest (top 16)</p>
              <p className="font-black text-xl leading-tight text-white">{usd(d.totalOiUsd)}</p>
              <p className="text-[10px] text-emerald-200/45">money in open futures positions</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-emerald-900/50">
            <table className="w-full text-xs min-w-[640px]">
              <thead>
                <tr className="text-emerald-200/50 text-left bg-[#040a07]">
                  <th className="py-1.5 px-2">Perpetual</th>
                  <th className="py-1.5 px-2 text-right">Mark price</th>
                  <th className="py-1.5 px-2 text-right">24h</th>
                  <th className="py-1.5 px-2 text-right">Funding</th>
                  <th className="py-1.5 px-2 text-right">Open interest</th>
                  <th className="py-1.5 px-2 text-right">OI 24h</th>
                  <th className="py-1.5 px-2">Accounts long</th>
                  <th className="py-1.5 px-2 text-right">Volume 24h</th>
                </tr>
              </thead>
              <tbody>
                {d.top.map((x) => (
                  <tr key={x.symbol} className="border-t border-emerald-900/40">
                    <td className="py-1.5 px-2 font-black text-white">{x.symbol.replace(/USDT$/, "")}</td>
                    <td className="py-1.5 px-2 text-right font-mono text-white/85">{price(x.mark)}</td>
                    <td className={`py-1.5 px-2 text-right font-black ${x.change24h >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(x.change24h)}</td>
                    <td className={`py-1.5 px-2 text-right font-mono font-black ${fCls(x.funding)}`}>{pct(x.funding, 4)}</td>
                    <td className="py-1.5 px-2 text-right text-white">{usd(x.oiUsd)}</td>
                    <td className={`py-1.5 px-2 text-right font-black ${x.oiChange24h == null ? "text-emerald-200/40" : x.oiChange24h >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(x.oiChange24h, 1)}</td>
                    <td className="py-1.5 px-2">
                      {x.longPct != null ? (
                        <span className="flex items-center gap-1.5">
                          <span className="relative w-16 h-1.5 rounded-full bg-red-500/60 overflow-hidden">
                            <span className="absolute inset-y-0 left-0 bg-emerald-400" style={{ width: `${x.longPct}%` }} />
                          </span>
                          <span className="font-black text-white/85">{Math.round(x.longPct)}%</span>
                        </span>
                      ) : (
                        <span className="text-emerald-200/40">—</span>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-right text-emerald-100/70">{usd(x.vol24h)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {[
              ["Highest funding (longs pay most)", d.highestFunding, Flame, "text-red-300"],
              ["Lowest funding (shorts pay most)", d.lowestFunding, Snowflake, "text-sky-300"],
            ].map(([title, rows, Icon, cls]) => (
              <div key={title} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2">
                <p className={`text-[11px] font-black mb-1 flex items-center gap-1 ${cls}`}>
                  <Icon className="w-3.5 h-3.5" /> {title}
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(rows || []).map((x) => (
                    <div key={x.symbol} className="flex items-center justify-between gap-1 bg-[#08130e] rounded-md px-1.5 py-1 text-[11px]">
                      <span className="font-black text-white truncate">{x.symbol.replace(/USDT$/, "")}</span>
                      <span className={`font-mono font-black ${fCls(x.funding)}`}>{pct(x.funding, 3)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[10.5px] text-emerald-200/40 leading-snug">
            Funding is paid between longs and shorts every funding period (8 hours on most Binance perpetuals); high positive funding means many traders are long with leverage. Figures
            are Binance&apos;s own, refreshed every minute. Not financial advice.
          </p>
        </>
      )}
    </div>
  );
}
