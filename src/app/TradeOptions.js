"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Info, Loader2, X } from "lucide-react";
import { formatUsdPrice } from "./chartHelpers";
import OptionsTrade from "./OptionsTrade";

// Options: the live options chain of BTC, ETH, SOL, XRP, HYPE, gold, oil, S&P 500, Nasdaq-100 and US stocks on Derive (/api/derive-chain, the prices a
// visitor can trade from their own wallet via OptionsTrade.js), with Deribit's market (/api/options-chain) as a
// read-only fallback when Derive doesn't answer. Payoff calculator for buying a call or a put. Every figure is the market's own.
const COINS = [
  ["BTC", "BTC"], ["ETH", "ETH"], ["SOL", "SOL"], ["XRP", "XRP"], ["HYPE", "HYPE"],
  ["XAUT", "Gold"], ["WTI", "Oil (WTI)"], ["US500", "S&P 500"], ["US100", "Nasdaq-100"], ["NVDA", "NVIDIA"], ["TSLA", "Tesla"], ["GOOGL", "Google"],
];
const SYM_NAME = Object.fromEntries(COINS);
const LONG = "#16c784", SHORT = "#ea3943";
const px = (v) =>
  !(v > 0) ? "—" : v >= 1 ? `$${v.toLocaleString(undefined, { minimumFractionDigits: v >= 1000 && Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}` : formatUsdPrice(v); // quoted in USDC
const DAY = 86400e3;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtExp = (t) => {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}`;
};

function Payoff({ pick, spot, onClose }) {
  const { type, strike, ask, expiry, sym } = pick;
  const prem = ask;
  const be = type === "call" ? strike + prem : strike - prem;
  const pnl = (p) => (type === "call" ? Math.max(0, p - strike) : Math.max(0, strike - p)) - prem;
  const lo = Math.min(spot, strike) * 0.6, hi = Math.max(spot, strike) * 1.4;
  const N = 80;
  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const p = lo + ((hi - lo) * i) / N;
    return [p, pnl(p)];
  });
  const maxY = Math.max(...pts.map((x) => x[1]), prem), minY = -prem;
  const W = 1000, H = 170;
  const xOf = (p) => ((p - lo) / (hi - lo)) * W;
  const yOf = (v) => H - 8 - ((v - minY) / (maxY - minY || 1)) * (H - 16);
  const line = pts.map(([p, v]) => `${xOf(p).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
  const pctX = (p) => `${Math.min(92, Math.max(0, (xOf(p) / W) * 100))}%`;
  const moves = [-30, -20, -10, -5, 0, 5, 10, 20, 30];
  const days = Math.max(0, (expiry - Date.now()) / DAY);
  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-3 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-black text-white">
            Buy 1 {sym} {type} · strike {px(strike)} · expires {fmtExp(expiry)} ({days.toFixed(1)} days)
          </p>
          <p className="text-[11px] text-emerald-200/55">At expiry, priced at today&apos;s ask. You can lose at most the premium you pay.</p>
        </div>
        <button type="button" onClick={onClose} className="text-emerald-200/60 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
        {[
          ["Premium (cost)", px(prem)],
          ["Break-even at expiry", px(be)],
          ["Break-even move", `${(((be - spot) / spot) * 100).toFixed(2)}%`],
          ["Max loss", px(prem)],
        ].map(([k, v]) => (
          <div key={k} className="bg-[#040a07] border border-emerald-900/60 rounded-lg p-2">
            <p className="text-[10px] uppercase font-bold text-emerald-200/50">{k}</p>
            <p className="font-black text-white font-mono">{v}</p>
          </div>
        ))}
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-40 bg-[#040a07] rounded-lg">
          <line x1="0" x2={W} y1={yOf(0)} y2={yOf(0)} stroke="#334155" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          <line x1={xOf(spot)} x2={xOf(spot)} y1="0" y2={H} stroke="#94a3b8" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
          <line x1={xOf(be)} x2={xOf(be)} y1="0" y2={H} stroke="#fbbf24" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
          <polyline points={line} fill="none" stroke={type === "call" ? LONG : SHORT} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="absolute top-1 text-[10px] text-slate-400 pl-1" style={{ left: pctX(spot) }}>now {px(spot)}</span>
        <span className="absolute top-4 text-[10px] text-amber-300 pl-1" style={{ left: pctX(be) }}>break-even {px(be)}</span>
        <span className="absolute bottom-1 left-1 text-[10px] text-white/40">{px(lo)}</span>
        <span className="absolute bottom-1 right-1 text-[10px] text-white/40">{px(hi)}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[11px] min-w-[520px]">
          <thead>
            <tr className="text-emerald-200/50 text-[10px] uppercase">
              <th className="text-left py-1">{sym} at expiry</th>
              {moves.map((m) => (
                <th key={m} className="text-right">{m > 0 ? `+${m}` : m}%</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="py-1 text-emerald-200/60">Price</td>
              {moves.map((m) => (
                <td key={m} className="text-right font-mono text-white/80">{px(spot * (1 + m / 100))}</td>
              ))}
            </tr>
            <tr>
              <td className="py-1 text-emerald-200/60">Profit / loss</td>
              {moves.map((m) => {
                const v = pnl(spot * (1 + m / 100));
                return (
                  <td key={m} className="text-right font-mono font-black" style={{ color: v >= 0 ? LONG : SHORT }}>
                    {v >= 0 ? "+" : "−"}
                    {px(Math.abs(v))}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function TradeOptions() {
  const [sym, setSym] = useState("BTC");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [expiry, setExpiry] = useState(0);
  const [all, setAll] = useState(false);
  const [pick, setPick] = useState(null);

  useEffect(() => {
    let dead = false;
    setData(null);
    setErr("");
    setExpiry(0);
    setPick(null);
    const get = (u) => fetch(u).then((r) => r.json()).then((d) => (d?.rows?.length ? d : Promise.reject(new Error("empty"))));
    const run = () =>
      get(`/api/derive-chain?sym=${sym}`)
        .catch((e) => (["BTC", "ETH", "SOL", "XRP", "HYPE"].includes(sym) ? get(`/api/options-chain?sym=${sym}`).then((d) => ({ ...d, source: "deribit" })) : Promise.reject(e)))
        .then((d) => {
          if (dead) return;
          setData(d);
          setErr("");
        })
        .catch(() => !dead && setErr("The options market isn't answering right now. Retrying…"));
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), 10000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [sym]);

  const expiries = useMemo(() => [...new Set((data?.rows || []).map((r) => r.expiry))].sort((a, b) => a - b), [data]);
  const exp = expiry && expiries.includes(expiry) ? expiry : expiries.find((t) => t - Date.now() > 2 * DAY) || expiries[0] || 0;
  const spot = useMemo(() => {
    const r = (data?.rows || []).find((x) => x.expiry === exp && x.under > 0);
    return r?.under || data?.spot || 0;
  }, [data, exp]);

  const strikes = useMemo(() => {
    const by = new Map();
    for (const r of data?.rows || []) {
      if (r.expiry !== exp) continue;
      const s = by.get(r.strike) || { strike: r.strike };
      s[r.type] = r;
      by.set(r.strike, s);
    }
    let list = [...by.values()].sort((a, b) => a.strike - b.strike);
    if (!all && spot > 0) list = list.filter((s) => Math.abs(s.strike / spot - 1) <= 0.25);
    return list;
  }, [data, exp, all, spot]);
  const atm = strikes.reduce((best, s) => (!best || Math.abs(s.strike - spot) < Math.abs(best.strike - spot) ? s : best), null);

  const tradable = data?.source === "derive";
  const cell = (r, type) =>
    r ? (
      <>
        <td className="font-mono text-right text-white/50">{r.iv ? `${r.iv.toFixed(0)}%` : "—"}</td>
        <td className="font-mono text-right text-white/60">{r.oi ? r.oi.toLocaleString() : "—"}</td>
        <td className="font-mono text-right" style={{ color: LONG }}>{px(r.bid)}</td>
        <td className="text-right">
          <button
            type="button"
            disabled={!(r.ask > 0)}
            onClick={() => setPick({ type, strike: r.strike, ask: r.ask, bid: r.bid, expiry: r.expiry, sym, name: r.name, side: "buy", minp: r.minp, maxp: r.maxp, mark: r.mark })}
            className={`font-mono px-1.5 py-0.5 rounded disabled:opacity-40 ${tradable ? "bg-emerald-500/10 hover:bg-emerald-500/25 border border-emerald-500/30" : "hover:bg-emerald-500/15"}`}
            style={{ color: SHORT }}
            title={tradable ? "Buy this option" : "See the payoff of buying this option"}
          >
            {px(r.ask)}
          </button>
        </td>
      </>
    ) : (
      <td colSpan={4} className="text-center text-white/25">—</td>
    );

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 bg-sky-500/10 border border-sky-400/30 rounded-xl px-3 py-2 text-[11.5px] text-sky-100/90">
        <Info className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
        <span>
          {tradable ? (
            <>
              Live options market on Derive, an on-chain options exchange: every strike, bid, ask, implied volatility and open interest. Tap an ask price to see
              what buying that call or put pays at expiry, and buy it from your own wallet. Your USDC stays in your own Derive account; this site never holds it.
            </>
          ) : (
            <>
              Derive isn&apos;t answering, so this is Deribit&apos;s market (the biggest crypto options exchange) for research only: buying is back once Derive answers.
            </>
          )}{" "}
          Options can expire worthless: you can lose the whole premium.
          {tradable && " Derive's own terms: not for people in the US, Ontario or Australia (tax residents), or anyone under sanctions."}
        </span>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {COINS.map(([c, label]) => (
            <button key={c} type="button" onClick={() => setSym(c)} className={`px-3 py-1.5 rounded-lg text-xs font-black ${sym === c ? "bg-emerald-500 text-black" : "text-emerald-200/70 border border-emerald-900/70 hover:text-white"}`}>
              {label}
            </button>
          ))}
          <span className="ml-auto text-xs text-emerald-200/60">
            {SYM_NAME[sym] !== sym ? `${SYM_NAME[sym]} (${sym})` : sym} now <b className="text-white font-mono">{px(spot)}</b>
          </span>
        </div>
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {expiries.map((t) => (
            <button key={t} type="button" onClick={() => setExpiry(t)} className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-black ${t === exp ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/50" : "text-emerald-200/60 border border-emerald-900/70 hover:text-white"}`}>
              {fmtExp(t)} <span className="opacity-60">{Math.max(0, Math.ceil((t - Date.now()) / DAY))}d</span>
            </button>
          ))}
        </div>
      </div>

      {pick && spot > 0 && <Payoff pick={pick} spot={spot} onClose={() => setPick(null)} />}

      {tradable && <OptionsTrade sym={sym} spot={spot} pick={pick?.name ? pick : null} onClearPick={() => setPick(null)} />}

      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl overflow-x-auto">
        {!data ? (
          <p className="text-xs text-emerald-200/50 p-4 flex items-center gap-2">
            {err || (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Loading the live options chain…
              </>
            )}
          </p>
        ) : (
          <table className="w-full text-[11.5px] min-w-[760px]">
            <thead>
              <tr className="text-[10px] uppercase tracking-wide">
                <th colSpan={4} className="py-2 text-center font-black" style={{ color: LONG }}>Calls (profit if {sym} rises)</th>
                <th className="text-center text-white">Strike</th>
                <th colSpan={4} className="text-center font-black" style={{ color: SHORT }}>Puts (profit if {sym} falls)</th>
              </tr>
              <tr className="text-[10px] uppercase text-emerald-200/50 border-b border-emerald-950">
                <th className="text-right py-1.5">IV</th>
                <th className="text-right">Open int.</th>
                <th className="text-right">Bid</th>
                <th className="text-right">Ask</th>
                <th className="text-center">USD</th>
                <th className="text-right">IV</th>
                <th className="text-right">Open int.</th>
                <th className="text-right">Bid</th>
                <th className="text-right pr-2">Ask</th>
              </tr>
            </thead>
            <tbody>
              {strikes.map((s) => {
                const itmCall = s.strike < spot, isAtm = s === atm;
                return (
                  <tr key={s.strike} className={`border-b border-emerald-950/60 ${isAtm ? "bg-emerald-500/10" : ""}`}>
                    {cell(s.call, "call")}
                    <td className={`text-center font-black font-mono ${isAtm ? "text-emerald-300" : itmCall ? "text-white" : "text-white/80"}`}>{px(s.strike)}</td>
                    {cell(s.put, "put")}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {data && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-[10.5px] text-emerald-200/50">
            <span>
              Prices per 1 {sym}, in USD · {tradable ? "Derive" : "Deribit"} · refreshed every 10 s · highlighted row = closest to today&apos;s price
            </span>
            <button type="button" onClick={() => setAll((v) => !v)} className="font-black text-emerald-300 hover:text-white">
              {all ? "Only strikes near the price" : "Show all strikes"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
