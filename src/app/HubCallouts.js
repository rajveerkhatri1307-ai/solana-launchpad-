"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Radio, Copy, Check, Zap, TrendingUp, Flame, Sparkles, Bell, BellOff, Share2, Trophy, Clock, Fish, RotateCcw, ShieldCheck, LineChart, Target } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { isGenuine } from "./coinQuality";
import { coinChain, chainLabel } from "./chains";

// Signal callouts (Community → Signals). Each category ranks coins by its OWN measure, computed only from the live
// figures the coin lists carry (price change per window, buys vs sells, volume, trades, liquidity, age): nothing is
// estimated, and a coin missing a figure simply doesn't qualify for that category. "All" mixes the top of every category.
// When a coin was first called and at what price is recorded by the server (/api/signal-log, priced from Jupiter),
// so every visitor sees the same call time and the real move since.

const DAY = 86400000;
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const pct = (v) => `${v >= 0 ? "+" : ""}${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}%`;
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);
const int = (n) => Math.round(n).toLocaleString("en-US");
const ago = (ms) => {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
const toMs = (t) => {
  const n = typeof t === "number" ? t : Date.parse(t);
  return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : null;
};
const ticker = (c) => `$${String(c.baseToken?.symbol || "").replace(/^\$+/, "")}`;
const isSolMint = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || "");

// Trades in a window: buys, sells and their total (null when the source didn't give that window)
function tx(c, w) {
  const t = c.txns?.[w];
  if (!t) return null;
  const b = Number(t.buys || 0), s = Number(t.sells || 0);
  return b + s > 0 ? { b, s, n: b + s, share: b / (b + s) } : null;
}
// The shortest window with enough trades to judge who is in control
function flow(c) {
  for (const [w, min, label] of [["h1", 20, "1h"], ["m5", 10, "5m"], ["h6", 60, "6h"]]) {
    const t = tx(c, w);
    if (t && t.n >= min) return { ...t, w, label };
  }
  return null;
}

// Each category: a score (how strongly the coin shows it, used to rank) and the real figures behind it, or null
export const CATS = {
  momentum(c, f) {
    const { m5, h1, h6, h24 } = f.pc;
    const parts = [];
    let score = 0;
    if (m5 != null && m5 >= 3) (score += Math.min(m5, 150) * 2.2), parts.push(`5m ${pct(m5)}`);
    if (h1 != null && h1 >= 5) (score += Math.min(h1, 500) * 0.9), parts.push(`1h ${pct(h1)}`);
    if (h6 != null && h6 >= 15) (score += Math.min(h6, 1500) * 0.25), parts.push(`6h ${pct(h6)}`);
    if (h24 != null && h24 >= 25) (score += Math.min(h24, 3000) * 0.08), parts.push(`24h ${pct(h24)}`);
    if (!parts.length || !(f.trades1 >= 15 || f.trades24 >= 150)) return null;
    return { score, lines: [parts.join(" · "), f.fl ? `${Math.round(f.fl.share * 100)}% buys over ${f.fl.label} (${int(f.fl.n)} trades)` : null] };
  },
  buys(c, f) {
    const fl = f.fl;
    if (!fl || fl.share < 0.58) return null;
    return { score: (fl.share - 0.5) * 300 + Math.log10(fl.n) * 12, lines: [`${Math.round(fl.share * 100)}% buys over ${fl.label}`, `${int(fl.b)} buys vs ${int(fl.s)} sells`] };
  },
  new(c, f) {
    if (f.age == null || f.age > DAY || !(f.trades24 >= 30)) return null;
    const h = f.age / 3600000;
    return { score: 120 - h * 4 + Math.log10(f.trades24) * 10, lines: [`Launched ${ago(f.born)} ago`, `${int(f.trades24)} trades${f.vol24 ? ` · ${usd(f.vol24)} traded` : ""}`] };
  },
  volume(c, f) {
    const lines = [];
    let score = 0;
    // last hour against the coin's average hour of the day (only for coins older than 3 hours)
    if (f.age != null && f.age >= 3 * 3600000 && f.vol1 > 0 && f.vol24 > 0) {
      const r = f.vol1 / (f.vol24 / 24);
      if (r >= 2) (score = Math.max(score, r * 12)), lines.push(`Last hour ${r.toFixed(1)}× its average hour (${usd(f.vol1)})`);
    } else if (f.age != null && f.age >= 3 * 3600000 && f.trades1 > 0 && f.trades24 > 0) {
      const r = f.trades1 / (f.trades24 / 24);
      if (r >= 2) (score = Math.max(score, r * 11)), lines.push(`${int(f.trades1)} trades in 1h, ${r.toFixed(1)}× its average hour`);
    }
    if (f.vol24 > 0 && f.liq > 0 && f.vol24 / f.liq >= 3) {
      const r = f.vol24 / f.liq;
      (score = Math.max(score, 20 + Math.min(r, 60))), lines.push(`24h volume ${r.toFixed(1)}× its liquidity`);
    }
    return lines.length ? { score, lines } : null;
  },
  whale(c, f) {
    // average trade size = real volume / real trade count, in the shortest window that has both
    let avg = null, label = null, n = 0;
    const vol6 = num(c.volume?.h6), t6 = tx(c, "h6")?.n || 0;
    if (f.vol1 > 0 && f.trades1 >= 10) (avg = f.vol1 / f.trades1), (label = "1h"), (n = f.trades1);
    else if (vol6 > 0 && t6 >= 30) (avg = vol6 / t6), (label = "6h"), (n = t6);
    else if (f.vol24 > 0 && f.trades24 >= 50) (avg = f.vol24 / f.trades24), (label = "24h"), (n = f.trades24);
    if (avg == null || avg < 150) return null;
    const share = tx(c, label === "1h" ? "h1" : label === "6h" ? "h6" : "h24")?.share;
    if (share != null && share < 0.5) return null; // big trades, but mostly selling: not a buy signal
    return { score: Math.log10(avg) * 30 + (share || 0.5) * 20, lines: [`Average trade ${usd(avg)} over ${label} (${int(n)} trades)`, share != null ? `${Math.round(share * 100)}% of trades are buys` : null] };
  },
  reversal(c, f) {
    const { m5, h1, h6, h24 } = f.pc;
    // a real bounce, not a rug: down 8-60%, a coin with a real market (no dust)
    if ((h24 != null && h24 <= -60) || (h6 != null && h6 <= -60) || !(f.mcap >= 10_000) || !(f.trades24 >= 100) || !(f.liq >= 5_000 || c.onCurve)) return null;
    const down = h24 != null && h24 <= -8 ? ["24h", h24] : h6 != null && h6 <= -8 ? ["6h", h6] : null;
    const up = h1 != null && h1 >= 3 ? ["1h", h1] : m5 != null && m5 >= 2 ? ["5m", m5] : null;
    if (!down || !up || (f.fl && f.fl.share < 0.52)) return null;
    return { score: 30 + Math.min(up[1], 100) + Math.min(-down[1], 60) / 3, lines: [`Bouncing ${pct(up[1])} over ${up[0]} after ${pct(down[1])} over ${down[0]}`, f.fl ? `${Math.round(f.fl.share * 100)}% buys over ${f.fl.label}` : null] };
  },
  solid(c, f) {
    if (!(f.liq >= 50_000) || !(f.mcap > 0) || f.liq / f.mcap < 0.03 || !(f.pc.h24 > 0) || !(f.trades24 >= 100)) return null;
    return { score: Math.log10(f.liq) * 20 + Math.min(f.pc.h24, 200) / 10, lines: [`${usd(f.liq)} liquidity (${Math.round((f.liq / f.mcap) * 100)}% of market cap)`, `${pct(f.pc.h24)} over 24h · ${int(f.trades24)} trades`] };
  },
  uptrend(c, f) {
    const { m5, h1, h6, h24 } = f.pc;
    const ws = [["1h", h1], ["6h", h6], ["24h", h24]].filter(([, v]) => v != null);
    if (ws.length < 3 || ws.some(([, v]) => v <= 0) || (m5 != null && m5 < -2) || !(f.trades24 >= 100)) return null;
    // steady: no single window far ahead of the others
    return { score: 40 + Math.min(h24, 500) / 10 + (h1 > 0 && h6 > h1 && h24 > h6 ? 15 : 0), lines: [`Up on every window: ${ws.map(([w, v]) => `${w} ${pct(v)}`).join(" · ")}`, f.fl ? `${Math.round(f.fl.share * 100)}% buys over ${f.fl.label}` : null] };
  },
};

export const META = {
  momentum: { label: "Momentum", icon: TrendingUp, cls: "text-amber-300", chip: "bg-amber-500/15 text-amber-300 border-amber-400/30", note: "Biggest real price moves right now, short windows weigh most" },
  buys: { label: "Buyers", icon: Zap, cls: "text-emerald-300", chip: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30", note: "Buys clearly outnumber sells" },
  new: { label: "New", icon: Sparkles, cls: "text-sky-300", chip: "bg-sky-500/15 text-sky-300 border-sky-400/30", note: "Launched in the last 24 hours and already trading" },
  volume: { label: "Volume surge", icon: Flame, cls: "text-orange-300", chip: "bg-orange-500/15 text-orange-300 border-orange-400/30", note: "Trading far above the coin's own normal" },
  whale: { label: "Big buyers", icon: Fish, cls: "text-cyan-300", chip: "bg-cyan-500/15 text-cyan-300 border-cyan-400/30", note: "Large average trade size, mostly buying" },
  reversal: { label: "Bounces", icon: RotateCcw, cls: "text-violet-300", chip: "bg-violet-500/15 text-violet-300 border-violet-400/30", note: "Turning up after a drop, with buyers in control" },
  uptrend: { label: "Steady uptrend", icon: LineChart, cls: "text-lime-300", chip: "bg-lime-500/15 text-lime-300 border-lime-400/30", note: "Up over 1h, 6h and 24h" },
  solid: { label: "Deep liquidity", icon: ShieldCheck, cls: "text-teal-300", chip: "bg-teal-500/15 text-teal-300 border-teal-400/30", note: "Large pools and rising: easier to buy and sell" },
};
const ORDER = ["momentum", "buys", "new", "volume", "whale", "reversal", "uptrend", "solid"];

export function figuresOf(c) {
  const pc = { m5: num(c.priceChange?.m5), h1: num(c.priceChange?.h1), h6: num(c.priceChange?.h6), h24: num(c.priceChange?.h24) };
  const born = toMs(c.createdAt ?? c.pairCreatedAt);
  return {
    pc,
    born,
    age: born ? Date.now() - born : null,
    vol1: num(c.volume?.h1),
    vol24: num(c.volume?.h24),
    liq: num(c.liquidity?.usd),
    mcap: num(c.marketCap) || num(c.fdv),
    trades1: tx(c, "h1")?.n || 0,
    trades24: tx(c, "h24")?.n || 0,
    fl: flow(c),
  };
}

export default function HubCallouts({ coins = [], onChart }) {
  const [tab, setTab] = useState("all");
  const [sort, setSort] = useState("strong");
  const [calls, setCalls] = useState({}); // mint → { at, price, kind } from the server
  const [record, setRecord] = useState(null);
  const [copied, setCopied] = useState("");
  const [shown, setShown] = useState(48);
  const [notify, setNotify] = useState(false);
  const notified = useRef(new Set());
  const more = useRef(null);
  const [, tick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 15000); // keeps "called 3m ago" current
    return () => clearInterval(id);
  }, []);

  // Every coin's qualifying categories, from its live figures
  const scored = useMemo(() => {
    const safe = coins.filter((c) => Number(c.priceUsd) > 0 && (c.baseToken?.address || "").length >= 32 && isGenuine(c));
    // one coin per ticker: two coins named alike would look like a duplicate call (the busier one is kept)
    const byTicker = new Map();
    for (const c of safe) {
      const k = `${coinChain(c) || "solana"}:${(c.baseToken?.symbol || "").toUpperCase()}`;
      const prev = byTicker.get(k);
      if (!prev || Number(c.volume?.h24 || 0) > Number(prev.volume?.h24 || 0)) byTicker.set(k, c);
    }
    const out = [];
    for (const c of byTicker.values()) {
      const f = figuresOf(c);
      // never call a coin that is crashing (a rug's exit volume looks like a "volume spike"); bounces have their own rule
      const crashing = (f.pc.h1 != null && f.pc.h1 <= -20) || (f.pc.m5 != null && f.pc.m5 <= -10);
      if (crashing) continue;
      const hits = {};
      for (const k of ORDER) {
        if (k !== "reversal" && f.pc.h24 != null && f.pc.h24 <= -40) continue;
        if (k === "reversal" && f.pc.h24 != null && f.pc.h24 <= -70) continue;
        const r = CATS[k](c, f);
        if (r) hits[k] = { score: r.score, lines: r.lines.filter(Boolean) };
      }
      if (Object.keys(hits).length) out.push({ coin: c, f, hits });
    }
    return out;
  }, [coins]);

  // Ranked list per category, and "All" = the top of every category taken in turn (no duplicates)
  const lists = useMemo(() => {
    const per = {};
    for (const k of ORDER) per[k] = scored.filter((x) => x.hits[k]).sort((a, b) => b.hits[k].score - a.hits[k].score).map((x) => ({ ...x, kind: k }));
    const seen = new Set();
    const all = [];
    const depth = Math.max(0, ...ORDER.map((k) => per[k].length));
    for (let i = 0; i < depth && all.length < 1000; i++)
      for (const k of ORDER) {
        const x = per[k][i];
        if (!x || seen.has(x.coin.baseToken.address)) continue;
        seen.add(x.coin.baseToken.address);
        all.push(x);
      }
    per.all = all;
    for (const k of ORDER) per[k] = per[k].slice(0, 1000);
    return per;
  }, [scored]);

  // Report the coins being called to the server (Solana coins only); it records the first call and its real price
  const reportKey = useMemo(() => lists.all.filter((x) => isSolMint(x.coin.baseToken.address) && (coinChain(x.coin) || "solana") === "solana").slice(0, 300).map((x) => `${x.coin.baseToken.address}:${x.kind}`).join(","), [lists]);
  const lastReport = useRef(0);
  useEffect(() => {
    if (!reportKey) return;
    const wait = Math.max(0, 45_000 - (Date.now() - lastReport.current));
    const t = setTimeout(async () => {
      lastReport.current = Date.now();
      try {
        const items = reportKey.split(",").map((s) => ({ mint: s.split(":")[0], kind: s.split(":")[1] }));
        const r = await fetch("/api/signal-log", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
        const j = r.ok ? await r.json() : null;
        if (j?.calls) setCalls((p) => ({ ...p, ...j.calls }));
      } catch {}
    }, wait);
    return () => clearTimeout(t);
  }, [reportKey]);
  useEffect(() => {
    const get = () => fetch("/api/signal-log", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setRecord(j)).catch(() => {});
    get();
    const id = setInterval(() => document.visibilityState === "visible" && get(), 60_000);
    return () => clearInterval(id);
  }, []);

  const sinceOf = (x) => {
    const call = calls[x.coin.baseToken.address];
    const now = Number(x.coin.priceUsd || 0);
    return call?.price > 0 && now > 0 && Date.now() - call.at >= 60_000 ? ((now - call.price) / call.price) * 100 : null;
  };
  const items = useMemo(() => {
    const list = lists[tab] || [];
    if (sort === "newest") return [...list].sort((a, b) => (calls[b.coin.baseToken.address]?.at || 0) - (calls[a.coin.baseToken.address]?.at || 0));
    if (sort === "best") return [...list].sort((a, b) => (sinceOf(b) ?? -1e9) - (sinceOf(a) ?? -1e9));
    if (sort === "mcap") return [...list].sort((a, b) => (b.f.mcap || 0) - (a.f.mcap || 0));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists, tab, sort, calls]);

  // Optional browser alerts for new strong calls (the visitor turns them on)
  useEffect(() => {
    if (!notify || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    for (const x of lists.all.slice(0, 8)) {
      const a = x.coin.baseToken.address;
      if (notified.current.has(a)) continue;
      notified.current.add(a);
      try {
        new Notification(`${ticker(x.coin)}: ${META[x.kind].label}`, { body: x.hits[x.kind].lines[0], tag: a });
      } catch {}
    }
  }, [lists, notify]);
  const toggleNotify = async () => {
    if (notify) return setNotify(false);
    if (typeof Notification === "undefined") return;
    lists.all.forEach((x) => notified.current.add(x.coin.baseToken.address)); // calls already on screen are not re-announced
    const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission().catch(() => "denied");
    setNotify(p === "granted");
  };

  useEffect(() => setShown(48), [tab, sort]);
  useEffect(() => {
    const el = more.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((ents) => ents[0]?.isIntersecting && setShown((n) => n + 48), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [items.length, shown]);

  const best = record?.best ? scored.find((x) => x.coin.baseToken.address === record.best.mint)?.coin : null;
  const tabs = [{ id: "all", label: "All", icon: Radio, n: lists.all.length }, ...ORDER.map((k) => ({ id: k, label: META[k].label, icon: META[k].icon, n: lists[k].length }))];
  const kindRecord = tab !== "all" ? record?.byKind?.[tab] : null;

  return (
    <section className="w-full space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="inline-flex items-center gap-2 font-black text-lg sm:text-xl text-white">
            <span className="relative flex w-2.5 h-2.5">
              <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
              <span className="relative w-2.5 h-2.5 rounded-full bg-emerald-400" />
            </span>
            Signal callouts
          </h2>
          <p className="text-[11.5px] text-emerald-100/50">{tab === "all" ? "The strongest coins of every signal, from live market figures." : META[tab].note + "."}</p>
        </div>
        <button type="button" onClick={toggleNotify} title={notify ? "Alerts on: new strong calls pop up" : "Get a browser alert for new strong calls"} className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black ${notify ? "bg-emerald-500 text-black" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/80 hover:text-white"}`}>
          {notify ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />} {notify ? "Alerts on" : "Alerts"}
        </button>
      </div>

      {/* Track record of the server's recorded calls, last 24 hours */}
      {record?.judged >= 5 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl px-3 py-2">
            <p className="text-[10px] font-bold text-emerald-200/55 flex items-center gap-1"><Radio className="w-3 h-3" /> Signals in 24h</p>
            <p className="font-black text-white text-base">{int(record.calls24h)}</p>
          </div>
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl px-3 py-2">
            <p className="text-[10px] font-bold text-emerald-200/55 flex items-center gap-1"><Target className="w-3 h-3" /> Up since called</p>
            <p className={`font-black text-base ${record.upShare >= 50 ? "text-emerald-400" : "text-white"}`}>{record.upShare}%</p>
            <p className="text-[10px] text-emerald-200/40">of {int(record.judged)} judged after 15 min</p>
          </div>
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl px-3 py-2">
            <p className="text-[10px] font-bold text-emerald-200/55 flex items-center gap-1"><TrendingUp className="w-3 h-3" /> Typical move</p>
            <p className={`font-black text-base ${record.median >= 0 ? "text-emerald-400" : "text-red-400"}`}>{record.median != null ? pct(record.median) : "—"}</p>
            <p className="text-[10px] text-emerald-200/40">median since called</p>
          </div>
          <button type="button" disabled={!best} onClick={() => best && onChart?.(best)} className="text-left bg-gradient-to-r from-amber-500/10 to-[#08130e] border border-amber-400/30 rounded-xl px-3 py-2 disabled:cursor-default">
            <p className="text-[10px] font-bold text-amber-200/70 flex items-center gap-1"><Trophy className="w-3 h-3" /> Best call in 24h</p>
            <p className={`font-black text-base ${record.best?.move >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {best ? `${ticker(best)} ` : ""}
              {record.best ? pct(record.best.move) : "—"}
            </p>
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          {tabs.map((t) => (
            <button key={t.id} type="button" data-cat={t.id} onClick={() => setTab(t.id)} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-black whitespace-nowrap ${tab === t.id ? "bg-emerald-500 text-black" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              <t.icon className="w-3.5 h-3.5" /> {t.label}
              {t.n > 0 && <span className={`text-[10px] ${tab === t.id ? "text-black/60" : "text-emerald-200/40"}`}>{t.n > 999 ? "999+" : t.n}</span>}
            </button>
          ))}
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-200/60">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="bg-[#08130e] border border-emerald-900/70 rounded-lg px-2 py-1.5 text-xs font-black text-white outline-none">
            <option value="strong">Strongest signal</option>
            <option value="newest">Newest call</option>
            <option value="best">Best since call</option>
            <option value="mcap">Market cap</option>
          </select>
        </label>
      </div>
      {kindRecord && kindRecord.n >= 5 && (
        <p className="text-[11px] text-emerald-200/60 -mt-1">
          Last 24h, {META[tab].label} calls: <b className={kindRecord.upShare >= 50 ? "text-emerald-400" : "text-white"}>{kindRecord.upShare}% up</b> since called, typical move{" "}
          <b className={kindRecord.median >= 0 ? "text-emerald-400" : "text-red-400"}>{pct(kindRecord.median)}</b> ({kindRecord.n} judged).
        </p>
      )}

      {items.length === 0 && (
        <div className="text-xs text-emerald-200/50 text-center py-10 bg-[#08130e] border border-emerald-900/70 rounded-xl">
          {coins.length ? `No coin shows a ${tab === "all" ? "" : META[tab].label.toLowerCase() + " "}signal right now. The board updates with every live price.` : "Loading live market figures…"}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5">
        {items.slice(0, shown).map((x) => {
          const c = x.coin;
          const a = c.baseToken.address;
          const now = Number(c.priceUsd || 0);
          const call = calls[a];
          const since = sinceOf(x);
          const h24 = x.f.pc.h24;
          const chain = coinChain(c);
          const m = META[x.kind];
          const hit = x.hits[x.kind];
          const strength = Math.max(8, Math.min(100, Math.round((hit.score / (lists[x.kind][0]?.hits[x.kind].score || hit.score)) * 100)));
          const others = ORDER.filter((k) => k !== x.kind && x.hits[k]);
          return (
            <div key={a} onClick={() => onChart?.(c)} className="callout-card group flex flex-col gap-2 p-3 rounded-2xl bg-[#040a07] border border-emerald-900/60 hover:border-emerald-400/60 cursor-pointer transition-colors">
              <div className="flex gap-3 min-w-0">
                <TokenLogo src={c.info?.imageUrl} mint={a} symbol={c.baseToken.symbol} sizeClass="w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-xl text-lg shrink-0" />
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-black text-white text-sm truncate">{c.baseToken.name || c.baseToken.symbol}</span>
                    <span className="text-xs font-bold text-emerald-200/55 shrink-0">{ticker(c)}</span>
                    {chain && chain !== "solana" && <span className="text-[9px] font-black px-1 rounded border border-sky-500/50 text-sky-300 shrink-0">{chainLabel(chain)}</span>}
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className={`inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded border ${m.chip}`}>
                      <m.icon className="w-3 h-3" /> {m.label}
                    </span>
                    {others.slice(0, 2).map((k) => (
                      <span key={k} title={META[k].label} className={`inline-flex items-center text-[10px] font-black px-1 py-0.5 rounded border ${META[k].chip}`}>
                        {React.createElement(META[k].icon, { className: "w-3 h-3" })}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-[12.5px] font-black text-emerald-400">MC {x.f.mcap ? usd(x.f.mcap) : "—"}</span>
                    {h24 != null && <span className={`text-[11px] font-black ${h24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(h24)} 24h</span>}
                    {x.f.liq > 0 && <span className="text-[10.5px] text-emerald-200/50">Liq {usd(x.f.liq)}</span>}
                  </div>
                  <div className="h-1 rounded-full bg-emerald-950 overflow-hidden mt-0.5" title="Signal strength against the strongest coin in this signal">
                    <div className="h-full bg-gradient-to-r from-emerald-500 to-amber-400" style={{ width: `${strength}%` }} />
                  </div>
                </div>
              </div>
              <div className="space-y-0.5">
                {hit.lines.map((l, i) => (
                  <div key={i} className={`text-[11.5px] font-bold leading-4 ${i === 0 ? m.cls : "text-emerald-100/60"}`}>
                    {i === 0 ? "▸ " : ""}
                    {l}
                  </div>
                ))}
              </div>
              <div className="mt-auto flex items-center gap-1.5 text-[11px] whitespace-nowrap">
                <span className="flex items-center gap-1 text-emerald-100/50 min-w-0 truncate">
                  <Clock className="w-3 h-3 shrink-0" />
                  {call ? (
                    <>
                      called {ago(call.at)} ago at <span className="font-mono text-white/80">{formatExactPrice(call.price)}</span>
                    </>
                  ) : (
                    <>
                      now <span className="font-mono text-white/80">{formatExactPrice(now)}</span>
                    </>
                  )}
                </span>
                {since != null && (
                  <span title="Real move since the coin was first called" className={`shrink-0 font-black px-1.5 rounded ${since >= 0 ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                    {pct(since)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChart?.({ ...c, tradeSide: "buy" });
                  }}
                  className="flex-1 py-1.5 rounded-lg text-[12px] font-black text-white"
                  style={{ background: "#16c784" }}
                >
                  Buy
                </button>
                <button
                  type="button"
                  title="Copy address"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigator.clipboard?.writeText(a);
                    setCopied(a);
                    setTimeout(() => setCopied(""), 1500);
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#08130e] border border-emerald-900/70 text-emerald-300 text-[10px] font-black inline-flex items-center gap-0.5"
                >
                  {copied === a ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} CA
                </button>
                <button
                  type="button"
                  title="Share"
                  onClick={(e) => {
                    e.stopPropagation();
                    const url = `${window.location.origin}/?coin=${a}`;
                    const text = `${ticker(c)}: ${m.label}, ${hit.lines[0]}`;
                    if (navigator.share) navigator.share({ title: ticker(c), text, url }).catch(() => {});
                    else navigator.clipboard?.writeText(`${text}\n${url}`);
                  }}
                  className="p-1.5 rounded-lg bg-[#08130e] border border-emerald-900/70 text-emerald-300"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {shown < items.length && <div ref={more} className="h-8" />}
      <div className="text-[11px] text-emerald-200/40 leading-snug">
        Signals come only from live market figures (price change, buys and sells, volume, trades, liquidity, age); coins that fail the safety check never appear. A coin&apos;s call time and price are
        recorded by CreateCrypto&apos;s server from Jupiter&apos;s live price, the same for everyone. Not financial advice.
      </div>
    </section>
  );
}
