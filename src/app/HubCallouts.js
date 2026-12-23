"use client";

import { solanaMintOf } from "./coinSafety";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Radio, Send, Copy, Check, Zap, TrendingUp, Flame, Sparkles, User, Bell, BellOff, Share2, Trophy, Clock, Fish, RotateCcw, ShieldCheck } from "lucide-react";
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
  const m5 = num(pc.m5), h1 = num(pc.h1), h6 = num(pc.h6), h24 = num(pc.h24);
  const t1 = c.txns?.h1;
  const buys = Number(t1?.buys || 0), sells = Number(t1?.sells || 0);
  const vol = num(c.volume?.h24), liq = num(c.liquidity?.usd);
  const born = toMs(c.createdAt);
  const vol1 = num(c.volume?.h1);
  const n1 = buys + sells, share = n1 > 0 ? buys / n1 : 0;
  const age = born ? Date.now() - born : null;
  if (n1 >= 20 && share >= 0.58) out.push({ kind: "buys", score: 30 + share * 45 + Math.min(n1, 400) / 40, text: `${Math.round(share * 100)}% buys in 1h (${n1} trades)` });
  if (m5 != null && m5 >= 3) out.push({ kind: "momentum", score: 40 + Math.min(m5, 100), text: `5m ${m5 >= 8 ? "breakout" : "push"} ${pct(m5)}` });
  if (h1 != null && h1 >= 5) out.push({ kind: "momentum", score: 25 + Math.min(h1, 200) / 2, text: `1h momentum ${pct(h1)}` });
  if (h6 != null && h6 >= 20) out.push({ kind: "momentum", score: 22 + Math.min(h6, 1000) / 20, text: `6h trend ${pct(h6)}` });
  if (h24 != null && h24 >= 30) out.push({ kind: "momentum", score: 20 + Math.min(h24, 2000) / 40, text: `24h runner ${pct(h24)}` });
  if (m5 != null && h1 != null && h6 != null && h24 != null && m5 > 0 && h1 > 0 && h6 > 0 && h24 > 0) out.push({ kind: "momentum", score: 42, text: "Up on 5m, 1h, 6h and 24h" });
  if (age != null && age < 6 * 3600000 && vol > 0) out.push({ kind: "new", score: 45 - age / 3600000 * 3, text: `New pool · ${ago(born)} old · ${usd(vol)} traded` });
  if (vol > 0 && liq > 0 && vol / liq >= 2) out.push({ kind: "volume", score: 25 + Math.min(vol / liq, 50), text: `Volume ${(vol / liq).toFixed(1)}× its liquidity` });
  if (vol1 > 0 && vol > 0 && age != null && age >= 3 * 3600000 && vol1 / (vol / 24) >= 2.5) out.push({ kind: "volume", score: 35 + Math.min(vol1 / (vol / 24), 30), text: `Last hour ${(vol1 / (vol / 24)).toFixed(1)}× its average hour` });
  if (n1 >= 150) out.push({ kind: "volume", score: 28 + Math.min(n1, 2000) / 100, text: `${n1.toLocaleString("en-US")} trades in the last hour` });
  // big average trade size in the last hour (real volume / real trade count)
  if (vol1 > 0 && n1 >= 10 && vol1 / n1 >= 1500) out.push({ kind: "whale", score: 30 + Math.min(vol1 / n1 / 500, 40), text: `Big buyers: ${usd(vol1 / n1)} average trade in 1h` });
  // bounce: down on the day, buyers taking over in the last hour
  if (h24 != null && h24 <= -20 && h24 > -40 && h1 != null && h1 >= 5 && share >= 0.55) out.push({ kind: "reversal", score: 32 + Math.min(h1, 60) / 2, text: `Bounce: ${pct(h1)} 1h after ${pct(h24)} 24h` });
  if (m5 != null && m5 >= 2 && h1 != null && h1 < 0 && share >= 0.6 && n1 >= 20) out.push({ kind: "reversal", score: 30 + m5, text: `Turning up: ${pct(m5)} 5m, ${Math.round(share * 100)}% buys` });
  // deep pool with a steady climb
  if (liq >= 100_000 && h24 != null && h24 >= 10 && h24 < 300) out.push({ kind: "solid", score: 24 + Math.min(liq / 100_000, 20), text: `${usd(liq)} liquidity, ${pct(h24)} 24h` });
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

export default function HubCallouts({ coins = [], onChart, wide = false }) {
  const [mine, setMine] = useState([]);
  const [log, setLog] = useState({});
  const [tab, setTab] = useState("all");
  const [ca, setCa] = useState("");
  const [note, setNote] = useState("");
  const [posting, setPosting] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const [shown, setShown] = useState(48); // the board grows as the visitor scrolls (no auto-scroll)
  const more = useRef(null);
  const [, tick] = useState(0);
  const [sort, setSort] = useState("strong");
  const [notify, setNotify] = useState(false);
  const notified = useRef(new Set());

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
        .slice(0, 1000),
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
    const picked = tab === "mine" ? own : tab === "all" ? all : autos.filter((x) => x.sig.some((s) => s.kind === tab));
    const sinceOf = (x) => {
      const now = Number(x.coin.priceUsd || 0);
      return x.called?.price > 0 && now > 0 ? (now - x.called.price) / x.called.price : -Infinity;
    };
    if (sort === "newest") return [...picked].sort((a, b) => (b.called?.at || 0) - (a.called?.at || 0));
    if (sort === "best") return [...picked].sort((a, b) => sinceOf(b) - sinceOf(a));
    return picked;
  }, [mine, auto, log, live, tab, sort]);

  // Scoreboard: how the calls made in this browser over the last 24h have done since the call
  const board = useMemo(() => {
    const rows = [];
    for (const [a, v] of Object.entries(log)) {
      const c = live.get(a);
      const now = Number(c?.priceUsd || 0);
      if (!c || !(now > 0) || !(v.price > 0) || Date.now() - v.at < 5 * 60000) continue; // a call needs 5 minutes before it is judged
      rows.push({ c, since: ((now - v.price) / v.price) * 100 });
    }
    if (rows.length < 3) return null;
    rows.sort((x, y) => y.since - x.since);
    return { best: rows[0], upShare: Math.round((rows.filter((r) => r.since > 0).length / rows.length) * 100) };
  }, [log, live]);

  // Optional browser alerts for new strong calls (the visitor turns them on)
  useEffect(() => {
    if (!notify || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    for (const { coin, sig } of auto.slice(0, 5)) {
      const a = coin.baseToken.address;
      if (notified.current.has(a) || sig[0].score < 70) continue;
      notified.current.add(a);
      try {
        new Notification(`$${coin.baseToken.symbol} called on CreateCrypto`, { body: sig[0].text, tag: a });
      } catch {}
    }
  }, [auto, notify]);
  const toggleNotify = async () => {
    if (notify) return setNotify(false);
    if (typeof Notification === "undefined") return;
    // Calls already on screen are not re-announced
    auto.forEach(({ coin }) => notified.current.add(coin.baseToken.address));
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
      // ...and never a coin that failed the safety check (honeypot, can't be sold, flagged scam)
      const sm = solanaMintOf(coin);
      if (sm) {
        const sv = await fetch(`/api/coin-safety?mints=${sm}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const v = sv?.verdicts?.[sm];
        if (v && !v.ok) {
          setErr(`This coin can't be called: ${v.why}.`);
          return;
        }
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
    { id: "whale", label: "Big buyers", icon: Fish },
    { id: "reversal", label: "Bounces", icon: RotateCcw },
    { id: "solid", label: "Deep liquidity", icon: ShieldCheck },
    // On the Community page people call coins on-chain; older calls saved in this browser stay under "Mine"
    ...(!wide || mine.length ? [{ id: "mine", label: "Mine", icon: User }] : []),
  ];
  const KIND_CLS = { buys: "text-emerald-300", momentum: "text-amber-300", new: "text-sky-300", volume: "text-orange-300", whale: "text-cyan-300", reversal: "text-violet-300", solid: "text-teal-300", mine: "text-fuchsia-300" };

  const marketCap = (c) => num(c.marketCap) || num(c.fdv);

  return (
    <section className={`${wide ? "w-full" : "lg:col-span-1"} space-y-3`}>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="inline-flex items-center gap-2 font-black text-lg sm:text-xl text-white">
            <span className="relative flex w-2.5 h-2.5">
              <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
              <span className="relative w-2.5 h-2.5 rounded-full bg-emerald-400" />
            </span>
            {wide ? "Signal callouts" : "Callouts"}
          </h2>
          <p className="text-[11.5px] text-emerald-100/50">Coins showing real signals right now, and how each did since it was called.</p>
        </div>
        <button type="button" onClick={toggleNotify} title={notify ? "Alerts on: new strong calls pop up" : "Get a browser alert for new strong calls"} className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black ${notify ? "bg-emerald-500 text-black" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/80 hover:text-white"}`}>
          {notify ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />} {notify ? "Alerts on" : "Alerts"}
        </button>
      </div>

      {!wide && (
      <form onSubmit={post} className="flex flex-col sm:flex-row gap-2 bg-[#08130e] border border-emerald-900/70 rounded-xl p-2">
        <input value={ca} onChange={(e) => setCa(e.target.value)} placeholder="Paste a token address to call it" className="sm:flex-[3] min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none" />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why? (e.g. dev locked LP)" className="sm:flex-[2] min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white outline-none" />
        <button type="submit" disabled={posting} className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2 rounded-lg shrink-0 disabled:opacity-50">
          <Send className="w-3.5 h-3.5" /> {posting ? "Checking…" : "Call coin"}
        </button>
      </form>
      )}
      {!wide && err && <div className="text-xs text-red-300 -mt-1">{err}</div>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-black whitespace-nowrap ${tab === t.id ? "bg-emerald-500 text-black" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              <t.icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          ))}
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-200/60">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="bg-[#08130e] border border-emerald-900/70 rounded-lg px-2 py-1.5 text-xs font-black text-white outline-none">
            <option value="strong">Strongest signal</option>
            <option value="newest">Newest call</option>
            <option value="best">Best since call</option>
          </select>
        </label>
      </div>

      {board && (
        <button type="button" onClick={() => onChart?.(board.best.c)} className="w-full flex items-center justify-between gap-2 bg-gradient-to-r from-amber-500/10 to-emerald-500/10 border border-amber-400/30 rounded-xl px-3 py-2 text-left">
          <span className="flex items-center gap-2 min-w-0 text-xs">
            <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-emerald-200/70 shrink-0">Top call today</span>
            <b className="text-white truncate">${board.best.c.baseToken.symbol}</b>
            <b className={board.best.since >= 0 ? "text-emerald-400" : "text-red-400"}>{pct(board.best.since)}</b>
          </span>
          <span className="text-[11px] text-emerald-200/60 shrink-0">{board.upShare}% of calls up since called</span>
        </button>
      )}

      {items.length === 0 && <div className="text-xs text-emerald-200/50 text-center py-10 bg-[#08130e] border border-emerald-900/70 rounded-xl">{tab === "mine" ? "Your calls appear here, with their result since you called." : "Waiting for live signals…"}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {items.slice(0, shown).map((item) => {
          const c = item.coin;
          const a = c.baseToken.address;
          const now = Number(c.priceUsd || 0);
          const since = item.called?.price > 0 && now > 0 ? ((now - item.called.price) / item.called.price) * 100 : null;
          const h24 = num(c.priceChange?.h24);
          const mc = marketCap(c);
          const chain = coinChain(c);
          const strength = item.isMine ? null : Math.min(100, (item.sig[0]?.score || 0) + item.sig.length * 5);
          return (
            <div key={item.id} onClick={() => onChart?.(c)} className={`callout-card group flex gap-3 p-2.5 rounded-xl bg-[#040a07] border cursor-pointer transition-colors hover:bg-[#08130e] ${item.isMine ? "border-fuchsia-500/40 hover:border-fuchsia-400/70" : "border-emerald-900/60 hover:border-emerald-400/60"}`}>
              <TokenLogo src={c.info?.imageUrl} mint={a} symbol={c.baseToken.symbol} sizeClass="w-[88px] h-[88px] sm:w-24 sm:h-24 rounded-lg text-lg shrink-0" />
              <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-black text-white text-sm truncate">{c.baseToken.name || c.baseToken.symbol}</span>
                  <span className="text-xs font-bold text-emerald-200/60 shrink-0">({c.baseToken.symbol})</span>
                  {chain && chain !== "solana" && <span className="text-[9px] font-black px-1 rounded border border-sky-500/50 text-sky-300 shrink-0">{chainLabel(chain)}</span>}
                </div>
                <div className="flex items-center gap-1 text-[11px] text-emerald-100/50 min-w-0">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {item.isMine ? "your call" : "called"} {item.called ? `${ago(item.called.at)} ago` : "now"}
                    {item.called?.price > 0 && <> at {formatExactPrice(item.called.price)}</>}
                  </span>
                </div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-[12.5px] font-black text-emerald-400">market cap: {mc ? usd(mc) : "—"}</span>
                  {h24 != null && <span className={`text-[11px] font-black ${h24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(h24)} 24h</span>}
                </div>
                {strength != null && (
                  <div className="h-1 rounded-full bg-emerald-950 overflow-hidden my-0.5" title="Signal strength">
                    <div className="h-full bg-gradient-to-r from-emerald-500 to-amber-400" style={{ width: `${strength}%` }} />
                  </div>
                )}
                {item.sig.slice(0, 2).map((sg, i) => (
                  <div key={i} className={`text-[11px] font-bold truncate leading-4 ${KIND_CLS[sg.kind] || "text-emerald-300"}`}>▸ {sg.text}</div>
                ))}
                <div className="mt-auto pt-1 flex items-center gap-1.5 text-[11px] whitespace-nowrap">
                  <span className="font-mono text-white/85 truncate">{formatExactPrice(now)}</span>
                  {since != null && (
                    <span title="Since called" className={`font-black px-1.5 rounded ${since >= 0 ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                      {pct(since)} since call
                    </span>
                  )}
                  <span className="ml-auto flex gap-1 shrink-0">
                    <button
                      type="button"
                      title="Copy address"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard?.writeText(a);
                        setCopied(a);
                        setTimeout(() => setCopied(""), 1500);
                      }}
                      className="px-1.5 py-0.5 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300 font-bold inline-flex items-center gap-0.5"
                    >
                      {copied === a ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} CA
                    </button>
                    <button
                      type="button"
                      title="Share"
                      onClick={(e) => {
                        e.stopPropagation();
                        const url = `${window.location.origin}/?coin=${a}`;
                        const text = `$${c.baseToken.symbol}: ${item.sig[0]?.text || "called"}`;
                        if (navigator.share) navigator.share({ title: `$${c.baseToken.symbol}`, text, url }).catch(() => {});
                        else navigator.clipboard?.writeText(`${text}\n${url}`);
                      }}
                      className="p-1 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300"
                    >
                      <Share2 className="w-3 h-3" />
                    </button>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {shown < items.length && <div ref={more} className="h-8" />}
      <div className="text-[11px] text-emerald-200/40 leading-snug">Signals come from live market figures. &quot;Since call&quot; compares today&apos;s price with the price when the coin was first called in this browser. Not financial advice.</div>
    </section>
  );
}
