"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Radio, Send, Copy, Check, Zap, TrendingUp, Flame, Sparkles, User, Pause, Play, ChevronUp, ChevronDown, MousePointer2 } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { isGenuine } from "./coinQuality";
import { coinChain, chainLabel } from "./chains";

// Live callouts: each one names the real figures that triggered it, and tracks how the
// price has moved since the call (price at call time is recorded in this browser).
const LOG_KEY = "pumproyal_call_log_v2";
const MINE_KEY = "pumproyal_pro_callouts_v2";
const DAY = 86400000;

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const pct = (v) => `${v >= 0 ? "+" : ""}${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}%`;
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);
const ago = (ms) => {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
};
const toMs = (t) => {
  const n = typeof t === "number" ? t : Date.parse(t);
  return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : null;
};

// The real signals a coin is showing right now, strongest first
function signalsOf(c) {
  const out = [];
  const pc = c.priceChange || {};
  const m5 = num(pc.m5), h1 = num(pc.h1), h24 = num(pc.h24);
  const t1 = c.txns?.h1;
  const buys = Number(t1?.buys || 0), sells = Number(t1?.sells || 0);
  const vol = num(c.volume?.h24), liq = num(c.liquidity?.usd);
  const born = toMs(c.createdAt);
  if (buys + sells >= 30 && buys / (buys + sells) >= 0.65) out.push({ kind: "buys", score: 40 + (buys / (buys + sells)) * 40, text: `${Math.round((buys / (buys + sells)) * 100)}% buys in 1h (${buys + sells} trades)` });
  if (m5 != null && m5 >= 8) out.push({ kind: "momentum", score: 50 + Math.min(m5, 100), text: `5m breakout ${pct(m5)}` });
  if (h1 != null && h1 >= 15) out.push({ kind: "momentum", score: 35 + Math.min(h1, 200) / 2, text: `1h momentum ${pct(h1)}` });
  if (h24 != null && h24 >= 100) out.push({ kind: "momentum", score: 25 + Math.min(h24, 2000) / 40, text: `24h runner ${pct(h24)}` });
  if (born && Date.now() - born < 3 * 3600000 && vol > 0) out.push({ kind: "new", score: 45, text: `New pool · ${ago(born)} old · ${usd(vol)} traded` });
  if (vol > 0 && liq > 0 && vol / liq >= 5) out.push({ kind: "volume", score: 30 + Math.min(vol / liq, 50), text: `Volume ${(vol / liq).toFixed(1)}× its liquidity` });
  return out.sort((a, b) => b.score - a.score);
}

const readJson = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || "null");
    return v ?? d;
  } catch {
    return d;
  }
};

export default function HubCallouts({ coins = [], onChart }) {
  const [mine, setMine] = useState([]);
  const [log, setLog] = useState({});
  const [tab, setTab] = useState("all");
  const [ca, setCa] = useState("");
  const [note, setNote] = useState("");
  const [posting, setPosting] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [atTop, setAtTop] = useState(true);
  const box = useRef(null);
  const [, tick] = useState(0);

  useEffect(() => {
    setMine(readJson(MINE_KEY, []));
    const l = readJson(LOG_KEY, {});
    const fresh = Object.fromEntries(Object.entries(l).filter(([, v]) => Date.now() - v.at < DAY));
    setLog(fresh);
    const id = setInterval(() => tick((x) => x + 1), 15000); // keeps "called 3m ago" current
    return () => clearInterval(id);
  }, []);

  const live = useMemo(() => new Map(coins.map((c) => [c.baseToken?.address, c])), [coins]);

  const auto = useMemo(
    () =>
      coins
        .filter((c) => Number(c.priceUsd) > 0 && (c.baseToken?.address || "").length >= 32 && isGenuine(c))
        // never call a coin that is crashing (a rug's exit volume looks like a "volume spike")
        .filter((c) => {
          const h24 = num(c.priceChange?.h24), h1 = num(c.priceChange?.h1), m5 = num(c.priceChange?.m5);
          return !(h24 != null && h24 <= -40) && !(h1 != null && h1 <= -20) && !(m5 != null && m5 <= -10);
        })
        .map((c) => ({ coin: c, sig: signalsOf(c) }))
        .filter((x) => x.sig.length > 0)
        .sort((a, b) => b.sig[0].score + b.sig.length * 5 - (a.sig[0].score + a.sig.length * 5))
        .slice(0, 40),
    [coins]
  );

  // Record the price the first time a coin is called (kept 24h)
  useEffect(() => {
    if (auto.length === 0) return;
    setLog((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const { coin } of auto) {
        const a = coin.baseToken.address;
        if (!next[a]) {
          next[a] = { price: Number(coin.priceUsd), at: Date.now() };
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem(LOG_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [auto]);

  const items = useMemo(() => {
    const own = mine.map((m) => ({ id: m.id, coin: live.get(m.coin.baseToken.address) || m.coin, sig: [{ kind: "mine", text: m.note }], called: { price: m.price, at: m.at }, isMine: true }));
    const autos = auto.map(({ coin, sig }) => ({ id: coin.baseToken.address, coin, sig, called: log[coin.baseToken.address] || null, isMine: false }));
    const all = [...own, ...autos];
    if (tab === "mine") return own;
    if (tab === "all") return all;
    return autos.filter((x) => x.sig.some((s) => s.kind === tab));
  }, [mine, auto, log, live, tab]);

  // Auto-scroll the feed; pauses while hovered or when the visitor presses pause
  useEffect(() => {
    const el = box.current;
    if (!el || paused || hover) return;
    const id = setInterval(() => {
      if (el.scrollHeight <= el.clientHeight + 4) return;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) el.scrollTop = 0;
      else el.scrollTop += 1;
    }, 45);
    return () => clearInterval(id);
  }, [paused, hover, items.length]);

  const post = async (e) => {
    e.preventDefault();
    const q = ca.trim();
    setErr("");
    if (q.length < 20) return setErr("Paste a contract address");
    setPosting(true);
    try {
      let coin = coins.find((c) => (c.baseToken?.address || "").toLowerCase() === q.toLowerCase());
      if (!coin) {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const j = r.ok ? await r.json() : null;
        coin = (j?.coins || [])[0];
      }
      // Only real, priced coins can be called: never a placeholder
      if (!coin || !(Number(coin.priceUsd) > 0)) {
        setErr("No live market found for that address");
        return;
      }
      const entry = { id: `${coin.baseToken.address}-${Date.now()}`, coin, note: note.trim().slice(0, 60) || "My call", price: Number(coin.priceUsd), at: Date.now() };
      const next = [entry, ...mine].slice(0, 20);
      setMine(next);
      try {
        localStorage.setItem(MINE_KEY, JSON.stringify(next));
      } catch {}
      setCa("");
      setNote("");
      setTab("mine");
    } catch {
      setErr("Search failed, try again");
    } finally {
      setPosting(false);
    }
  };

  const TABS = [
    { id: "all", label: "All", icon: Radio },
    { id: "momentum", label: "Momentum", icon: TrendingUp },
    { id: "buys", label: "Buyers", icon: Zap },
    { id: "new", label: "New", icon: Sparkles },
    { id: "volume", label: "Volume", icon: Flame },
    { id: "mine", label: "Mine", icon: User },
  ];
  const KIND_CLS = { buys: "text-emerald-300", momentum: "text-amber-300", new: "text-sky-300", volume: "text-orange-300", mine: "text-fuchsia-300" };

  return (
    // Stretches to the full height of the hub column beside it; the feed scrolls inside
    <aside className="lg:col-span-1 bg-[#08130e] border border-emerald-500/40 rounded-2xl p-3 flex flex-col gap-2.5 shadow-xl min-h-0">
      <div className="flex items-center justify-between border-b border-emerald-900/60 pb-2">
        <span className="inline-flex items-center gap-1.5 font-black text-xs text-white">
          <Radio className="w-4 h-4 text-emerald-400 animate-pulse" /> Live Alpha Callouts
        </span>
        <button type="button" onClick={() => setPaused((p) => !p)} title={paused ? "Resume auto-scroll" : "Pause auto-scroll"} className="inline-flex items-center gap-1 text-[11px] sm:text-xs sm:text-[11px] font-black px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
          {paused ? <Play className="w-2.5 h-2.5" /> : <Pause className="w-2.5 h-2.5" />} {paused ? "PAUSED" : "LIVE"}
        </button>
      </div>

      <form onSubmit={post} className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 space-y-1.5">
        <input value={ca} onChange={(e) => setCa(e.target.value)} placeholder="Paste any token CA to call it…" className="w-full bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs text-white font-mono outline-none" />
        <div className="flex items-center gap-1">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why? (e.g. dev locked LP)" className="flex-1 min-w-0 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2 py-1 text-[11px] sm:text-xs text-white outline-none" />
          <button type="submit" disabled={posting} className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] sm:text-xs px-2.5 py-1 rounded-lg shrink-0 disabled:opacity-50">
            <Send className="w-2.5 h-2.5" /> {posting ? "…" : "Call"}
          </button>
        </div>
        {err && <div className="text-[11px] sm:text-xs text-red-300">{err}</div>}
      </form>

      <div className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs sm:text-[11px] font-black ${tab === t.id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
            <t.icon className="w-2.5 h-2.5" /> {t.label}
          </button>
        ))}
      </div>

      <div className="relative flex-1 min-h-[420px] lg:min-h-0">
        <div
          ref={box}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onTouchStart={() => setHover(true)}
          onScroll={(e) => setAtTop(e.currentTarget.scrollTop < 8)}
          className="absolute inset-0 overflow-y-auto pr-1 space-y-1.5 callout-scroll"
        >
        {items.length === 0 && <div className="text-[11px] sm:text-xs text-emerald-200/50 text-center py-6">{tab === "mine" ? "Your calls appear here, with their result since you called." : "Waiting for live signals…"}</div>}
        {items.map((item) => {
          const c = item.coin;
          const a = c.baseToken.address;
          const now = Number(c.priceUsd || 0);
          const since = item.called?.price > 0 && now > 0 ? ((now - item.called.price) / item.called.price) * 100 : null;
          const h24 = num(c.priceChange?.h24);
          const chain = coinChain(c);
          return (
            <div key={item.id} onClick={() => onChart?.(c)} className={`bg-[#040a07] hover:border-emerald-400/60 border rounded-xl p-2 space-y-1 cursor-pointer transition ${item.isMine ? "border-fuchsia-500/40" : "border-emerald-900/70"}`}>
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <TokenLogo src={c.info?.imageUrl} mint={a} symbol={c.baseToken.symbol} sizeClass="w-5 h-5 rounded text-[8px]" />
                  <span className="font-black text-white text-[11px] truncate">${c.baseToken.symbol}</span>
                  {chain && chain !== "solana" && <span className="text-[8px] font-black px-1 rounded border border-sky-500/50 text-sky-300">{chainLabel(chain)}</span>}
                </div>
                {h24 != null && <span className={`text-[11px] sm:text-xs font-black shrink-0 ${h24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(h24)} 24h</span>}
              </div>
              {item.sig.slice(0, 2).map((s, i) => (
                <div key={i} className={`text-[11px] sm:text-xs sm:text-[11px] font-bold truncate ${KIND_CLS[s.kind] || "text-emerald-300"}`}>
                  ▸ {s.text}
                </div>
              ))}
              <div className="flex items-center justify-between text-[11px] sm:text-xs sm:text-[11px] pt-1 border-t border-emerald-950 gap-1">
                <span className="font-mono text-white/90 truncate">{formatExactPrice(now)}</span>
                {item.called && (
                  <span className="font-mono text-emerald-200/60 shrink-0" title={`Called at ${formatExactPrice(item.called.price)}`}>
                    {ago(item.called.at)} ago{since != null && <b className={`ml-1 ${since >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(since)}</b>}
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigator.clipboard?.writeText(a);
                    setCopied(a);
                    setTimeout(() => setCopied(""), 1500);
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300 font-bold inline-flex items-center gap-0.5 shrink-0"
                >
                  {copied === a ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />} CA
                </button>
              </div>
            </div>
          );
        })}
              </div>
        {/* scroll cue: fades at the edges, buttons to move the feed, live auto-scroll icon */}
        <div className={`pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-[#08130e] to-transparent transition-opacity ${atTop ? "opacity-0" : "opacity-100"}`} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#08130e] to-transparent" />
        <div className="absolute right-1.5 bottom-1.5 flex flex-col items-center gap-1 z-10">
          <button type="button" title="Scroll up" onClick={() => box.current?.scrollBy({ top: -220, behavior: "smooth" })} className="p-1 rounded-full bg-[#040a07]/90 border border-emerald-500/40 text-emerald-300 hover:text-white">
            <ChevronUp className="w-3 h-3" />
          </button>
          <span title={paused || hover ? "Auto-scroll paused" : "Auto-scrolling"} className="flex flex-col items-center px-1 py-1 rounded-full bg-[#040a07]/90 border border-emerald-500/40">
            <MousePointer2 className="w-3 h-3 text-emerald-300 -rotate-90" />
            <span className={`mt-0.5 w-1 h-1.5 rounded-full bg-emerald-400 ${paused || hover ? "" : "scroll-cue"}`} />
          </span>
          <button type="button" title="Scroll down" onClick={() => box.current?.scrollBy({ top: 220, behavior: "smooth" })} className="p-1 rounded-full bg-[#040a07]/90 border border-emerald-500/40 text-emerald-300 hover:text-white">
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      </div>
      <div className="text-[11px] sm:text-xs sm:text-[11px] text-emerald-200/40 leading-snug">Signals come from live market figures. &quot;Since call&quot; compares today&apos;s price with the price when the coin was first called in this browser. Not financial advice.</div>
    </aside>
  );
}
