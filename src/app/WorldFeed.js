"use client";

// Community → World feed: every coin called anywhere in the world, newest first (kept by the server's callout robot,
// /api/world-calls). Each post says who called it and why, with that source's own figures, the real price at the call,
// the price now, and the highest price it reached since. The small line is the coin's real last 24 hours with the moment
// of the call marked on it. Nothing here is estimated; a figure nobody has is left out.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Rocket, Zap, BadgePlus, TrendingUp, Mountain, Search, Flame, Sparkles, Video, Users, Megaphone, Radio, UserRound, AtSign, Cloud, Newspaper, Send, ShieldCheck, ArrowUp, Copy, Check, Share2, LineChart } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { fmtPct } from "./pctFormat";
import { chainName } from "./chains";
import { useLiveQuotesVersion, liveQuote } from "./liveQuotes";
import { SOURCES, SOURCE_IDS, why, ageText, PEOPLE, caller, said } from "./worldSources";
import { useLiveCallPrices, CallMove, CallGain } from "./callLive";
import { openFlex, flexLink } from "./flexCard";
import { moneyShort } from "./currency";
import { watchRow } from "./browserSparklines";

const LOOK = {
  run: [Rocket, "bg-amber-500/15 text-amber-300 border-amber-400/40"],
  surge: [Zap, "bg-yellow-500/15 text-yellow-300 border-yellow-400/40"],
  list: [BadgePlus, "bg-sky-500/15 text-sky-300 border-sky-400/40"],
  ex: [TrendingUp, "bg-emerald-500/15 text-emerald-300 border-emerald-400/40"],
  ath: [Mountain, "bg-orange-500/15 text-orange-300 border-orange-400/40"],
  cg: [Search, "bg-lime-500/15 text-lime-300 border-lime-400/40"],
  gt: [Flame, "bg-cyan-500/15 text-cyan-300 border-cyan-400/40"],
  jup: [Sparkles, "bg-teal-500/15 text-teal-300 border-teal-400/40"],
  live: [Video, "bg-rose-500/15 text-rose-300 border-rose-400/40"],
  cto: [Users, "bg-violet-500/15 text-violet-300 border-violet-400/40"],
  boost: [Megaphone, "bg-slate-500/15 text-slate-300 border-slate-400/40"],
  sig: [Radio, "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/40"],
  wallet: [UserRound, "bg-pink-500/15 text-pink-300 border-pink-400/40"],
  x: [AtSign, "bg-zinc-500/15 text-zinc-100 border-zinc-300/40"],
  bsky: [Cloud, "bg-sky-500/15 text-sky-300 border-sky-400/40"],
  news: [Newspaper, "bg-amber-500/15 text-amber-200 border-amber-300/40"],
  tg: [Send, "bg-sky-500/15 text-sky-200 border-sky-300/40"],
  rug: [ShieldCheck, "bg-teal-500/15 text-teal-200 border-teal-300/40"],
};
// a person's round picture: their initial on a colour drawn from their name, with the place they called it as a small badge
const HUES = [265, 285, 305, 330, 200, 160, 25, 45];
function PersonMark({ x, name }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  const letter = (name.replace(/^[@$#\s]+/, "")[0] || "?").toUpperCase();
  return (
    <span className="relative shrink-0 w-11 h-11" title={name}>
      <span className="w-11 h-11 rounded-full grid place-items-center text-[17px] font-black text-white border border-white/15" style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 52%), hsl(${(hue + 40) % 360} 70% 38%))` }}>
        {letter}
      </span>
      <span className="absolute -right-1 -bottom-1 rounded-full ring-2 ring-[#0c0714]">
        <SrcIcon s={x.s} size="w-5 h-5" icon="w-3 h-3" />
      </span>
    </span>
  );
}

export function SrcIcon({ s, size = "w-10 h-10", icon = "w-5 h-5", title }) {
  const [Icon, cls] = LOOK[s] || LOOK.sig;
  return (
    <span className={`shrink-0 ${size} rounded-full grid place-items-center border ${cls}`} title={title || SOURCES[s]?.name}>
      <Icon className={icon} />
    </span>
  );
}

// in the visitor's currency (currency.js)
export const usd = (n) => moneyShort(n);
export const ago = (ms) => {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
/** A move since a call, always as a % change ("+34.2%", "+240%") */
export const moveText = (x) => fmtPct((x - 1) * 100);
export const moveTone = (x) => (x >= 1.005 ? "text-emerald-400" : x <= 0.995 ? "text-red-400" : "text-white/60");
export const chainText = (c) => (c ? chainName(c) : "Exchanges");
/** The coin as the rest of the site opens it */
export const coinRow = (c, side) => ({
  ...(c.c ? { chainId: c.c } : {}),
  baseToken: { address: c.a, name: c.n || c.y || "Coin", symbol: c.y || "" },
  priceUsd: c.p,
  marketCap: c.m || undefined,
  ...(c.l ? { liquidity: { usd: c.l } } : {}),
  createdAt: c.b || undefined,
  info: { imageUrl: c.i || "" },
  ...(side ? { tradeSide: side } : {}),
});
// the table's live price for this coin when it has one (one price per coin over the whole site), else the robot's
export function livePrice(c) {
  const q = liveQuote(c.a);
  return q?.priceUsd > 0 && !c.d ? { p: q.priceUsd, m: c.m && c.p > 0 ? c.m * (q.priceUsd / c.p) : c.m } : { p: c.p, m: c.m };
}

/* ---------- small lines, asked for together for the posts on screen ---------- */
const LINES = new Map(); // address -> { pts, part: it starts later than the coin's day }
const asked = new Map();
const waiting = new Map();
const hearers = new Set();
let timer = null;
function askLine(c) {
  const at = asked.get(c.a) || 0;
  if (Date.now() - at < 60000) return;
  waiting.set(c.a, c);
  timer ||= setTimeout(async () => {
    timer = null;
    const list = [...waiting.values()].slice(0, 60);
    list.forEach((x) => {
      waiting.delete(x.a);
      asked.set(x.a, Date.now());
    });
    try {
      const r = await fetch("/api/sparklines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: list.map((x) => ({ addr: x.a, sym: x.y || "", chain: x.c || "", born: x.b || 0, vis: 1 })) }) });
      const j = r.ok ? await r.json() : null;
      for (const [k, pts] of Object.entries(j?.sparks || {})) if (Array.isArray(pts) && pts.length >= 2) LINES.set(k, { pts, part: (j.partial || []).includes(k) });
      hearers.forEach((f) => f());
    } catch {}
  }, 180);
}
function useLine(c, on) {
  const [, again] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const hear = () => again((n) => n + 1);
    hearers.add(hear);
    askLine(c);
    const t = setInterval(() => document.visibilityState === "visible" && askLine(c), 61000);
    return () => {
      hearers.delete(hear);
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.a, on]);
  return LINES.get(c.a) || null;
}

// The coin's real 24 hours. Before the call: grey. From the call on: green or red, by its real result. It is drawn in
// a 300-wide picture stretched to the space it gets (lines keep their thickness; the dot is an element of its own).
const W = 300;
export const CallLine = memo(function CallLine({ coin, t, p0, price, h = 44, whole = false, className = "w-full", dot = "it was called", fold = false }) {
  const box = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return setOn(true);
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setOn(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const line = useLine(coin, on);
  const pts0 = whole && line?.part ? null : line?.pts; // whole: only a line that covers the coin's day
  const g = useMemo(() => {
    if (!pts0) return null;
    const now = Date.now() / 1000;
    const pts = price > 0 ? [...pts0.filter((p) => p[0] < now - 5), [now, price]] : pts0;
    // a line that ends far away from the coin's price is another market's: not drawn
    const end = pts0[pts0.length - 1][1];
    if (price > 0 && (end / price > 1.6 || end / price < 0.625)) return null;
    const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    let lo = Infinity, hi = -Infinity;
    if (p0 > 0 && t / 1000 > t0 && t / 1000 < t1) lo = hi = p0;
    for (const p of pts) {
      if (p[1] < lo) lo = p[1];
      if (p[1] > hi) hi = p[1];
    }
    const X = (s) => ((s - t0) / (t1 - t0 || 1)) * W;
    const Y = (v) => h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 8);
    const path = (list) => list.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("");
    const call = t / 1000;
    if (call <= t0 || call >= t1) return { after: path(pts), up: pts[pts.length - 1][1] >= pts[0][1] };
    const i = pts.findIndex((p) => p[0] >= call);
    const a = pts[i - 1], b = pts[i];
    // the real price at the call, when it belongs to this line's market
    const mid = a[1] + ((b[1] - a[1]) * (call - a[0])) / (b[0] - a[0] || 1);
    const at = p0 > 0 && p0 / mid < 1.6 && p0 / mid > 0.625 ? p0 : mid;
    return { before: path([...pts.slice(0, i), [call, at]]), after: path([[call, at], ...pts.slice(i)]), dot: [X(call), Y(at)], up: pts[pts.length - 1][1] >= at };
  }, [pts0, t, p0, price, h]);
  return (
    <span ref={box} className={`relative block min-w-0 ${className}`} style={{ height: fold && !g ? 0 : h }} title={g?.dot ? `The coin's real last 24 hours; the dot is the moment ${dot}` : g ? "The coin's real last 24 hours" : undefined}>
      {g && (
        <>
          <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
            {g.before && <path d={g.before} fill="none" className="stroke-purple-300/40" strokeWidth="1.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
            <path d={g.after} fill="none" stroke={g.up ? "#16c784" : "#ea3943"} strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {g.dot && (
            <>
              <span className="absolute top-0 bottom-0 w-px border-l border-dashed border-fuchsia-400/50" style={{ left: `${(g.dot[0] / W) * 100}%` }} />
              <span className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-fuchsia-400 ring-1 ring-white/80" style={{ left: `${(g.dot[0] / W) * 100}%`, top: g.dot[1] }} />
            </>
          )}
        </>
      )}
    </span>
  );
});

/* ---------- one post ---------- */
const watchCard = (el) => {
  if (el) watchRow(el);
};

const Post = memo(function Post({ x, p, m, fresh, delay, onOpen, onShare, onCopy, copied, FollowBtn, follows, onFollow, me, onProfile }) {
  const r = p / x.p0;
  const peak = Math.max(x.pk / x.p0, 1);
  const src = SOURCES[x.s] || {};
  const person = x.s === "wallet" && x.f?.w;
  const who = PEOPLE.has(x.s) ? caller(x) : null;
  return (
    <article ref={watchCard} data-addr={x.a} className={`relative flex gap-3 px-3.5 sm:px-5 pt-4 pb-3 border-b border-purple-900/40 hover:bg-white/[0.02] ${fresh ? "callout-in" : ""}`} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 200px", ...(fresh && delay ? { animationDelay: `${delay}ms` } : {}) }}>
      {/* who called it, with the thread line under it */}
      <div className="shrink-0 flex flex-col items-center">
        {person ? (
          <button type="button" onClick={() => onProfile?.(x.f.w)} aria-label="Caller's record">
            <PersonMark x={x} name={x.f.w === me ? "You" : who.name} />
          </button>
        ) : who ? (
          <PersonMark x={x} name={who.name} />
        ) : (
          <SrcIcon s={x.s} size="w-11 h-11" icon="w-5 h-5" title={src.about} />
        )}
        <span aria-hidden="true" className="mt-1.5 w-[2px] flex-1 rounded-full bg-purple-500/20" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0 text-[14px]">
          {person ? (
            <button type="button" onClick={() => onProfile?.(x.f.w)} className={`font-black text-white truncate hover:underline text-[15px] ${x.who ? "" : "font-mono"}`}>
              {x.f.w === me ? "You" : who.name}
            </button>
          ) : who ? (
            <span className="font-black text-white truncate text-[15px]" title={who.wallet || who.name}>
              {who.name}
            </span>
          ) : (
            <span className="font-black text-white truncate text-[15px]" title={src.about}>
              {src.name}
            </span>
          )}
          {who?.place && <span className="shrink-0 hidden sm:inline text-purple-100/50 text-[12.5px]">{who.place}</span>}
          <span className="shrink-0 text-[10.5px] font-black px-1.5 py-px rounded-md bg-sky-500/20 text-sky-300">{chainText(x.c)}</span>
          {src.paid && <span className="shrink-0 text-[10px] font-black px-1.5 rounded-md border border-slate-400/40 bg-slate-500/15 text-slate-300">paid</span>}
          <span className="shrink-0 text-purple-100/45" title={new Date(x.t).toLocaleString()}>
            · {ago(x.t)}
          </span>
          {person && FollowBtn && <FollowBtn wallet={x.f.w} follows={follows} onFollow={onFollow} me={me} small />}
        </div>
        <p className="mt-0.5 text-[15px] leading-snug text-white/90 break-words">{who ? said(x) : why(x)}</p>

        {/* the coin, as pump.fun shows it: who it is on the left, the result on the right */}
        <div className="mt-2.5 max-w-[600px] flex flex-wrap sm:flex-nowrap items-center gap-3 rounded-2xl bg-white/[0.04] border border-purple-500/20 px-3 sm:px-3.5 py-3">
          <button type="button" onClick={() => onOpen(x)} className="shrink-0" aria-label={`Open ${x.y}`}>
            <TokenLogo src={x.i} mint={x.a} symbol={x.y} sizeClass="w-12 h-12 rounded-full text-[11px]" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 min-w-0">
              <button type="button" onClick={() => onOpen(x)} className="font-black text-white text-[15px] truncate hover:underline">
                {x.n || x.y || short(x.a)}
              </button>
              <button type="button" onClick={() => onCopy(x.a)} className="shrink-0 text-purple-100/45 hover:text-white" title="Copy the coin's address">
                {copied === x.a ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[12.5px] font-bold uppercase tracking-wide text-purple-100/45 truncate">{x.y}</p>
          </div>
          <span className="hidden md:block w-24 lg:w-28 shrink-0">
            <CallLine coin={x} t={x.t} p0={x.p0} price={p} h={34} />
          </span>
          {/* what the coin was worth when it was called, and now: its market cap (else its price), real prices both */}
          <CallGain className="w-full sm:w-auto shrink-0" ratio={r} p0={x.p0} now={p} dead={Boolean(x.d)} />
        </div>

        {/* actions, then the market cap now on the right */}
        <div className="mt-2 max-w-[600px] flex items-center gap-1 text-[12.5px] text-purple-100/55">
          {!x.d && (
            <button type="button" onClick={() => onOpen(x, "buy")} className="px-5 py-1.5 rounded-xl text-[17px] font-black text-white" style={{ background: "#16c784" }}>
              Buy
            </button>
          )}
          <button type="button" onClick={() => onOpen(x)} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold hover:text-white hover:bg-white/5" title="Chart">
            <LineChart className="w-4 h-4" /> <span className="hidden sm:inline">Chart</span>
          </button>
          {peak >= 1.05 && (
            <span className="px-1.5 whitespace-nowrap" title="The highest price it reached since the call (two readings in a row)">
              High <b className="text-amber-300">{moveText(peak)}</b>
            </span>
          )}
          {x.o?.length > 0 && (
            <span className="hidden sm:flex items-center gap-0.5 px-1" title={`Also called by ${x.o.map((s) => SOURCES[s]?.name).join(", ")}`}>
              {x.o.slice(0, 3).map((s) => (
                <SrcIcon key={s} s={s} size="w-5 h-5" icon="w-3 h-3" />
              ))}
            </span>
          )}
          <span className="ml-auto whitespace-nowrap" title={x.l > 0 ? `Liquidity ${usd(x.l)}` : "Market cap now"}>
            {x.m0 ? (
              x.l > 0 && <span className="text-purple-100/45">Liq <b className="text-white/75">{usd(x.l)}</b></span>
            ) : m ? (
              <>
                <b className="text-lime-300">{usd(m)}</b> MC
              </>
            ) : (
              <b className="text-white/80">{formatExactPrice(p)}</b>
            )}
          </span>
          {!x.d && r >= 1.05 && (
            <button
              type="button"
              onClick={() => openFlex({ kind: "call", symbol: x.y, name: x.n, mint: x.a, logo: x.i, pct: (r - 1) * 100, fromUsd: x.p0, toUsd: p, fromLabel: "Called at", toLabel: "Now", label: `Called on CreateCrypto · ${src.name || "Callouts"}`, link: flexLink(x.a, x.c, me), ref: Boolean(me), at: Date.now() })}
              className="px-2 py-1 rounded-lg text-[12px] font-black text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/10"
              title="Make a profit card of this call to share"
            >
              Flex
            </button>
          )}
          <button type="button" onClick={() => onShare(x)} className="p-1.5 rounded-lg hover:text-white hover:bg-white/5" title="Share" aria-label="Share">
            {copied === x.id ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </article>
  );
});

/* ---------- the feed ---------- */
const PAGE = 40;
const MINS = [
  [0, "Any result"],
  [1.5, "+50%"],
  [2, "+100%"],
  [6, "+500%"],
  [11, "+1,000%"],
  [101, "+10,000%"],
  [1001, "+100,000%"],
];


export const WORLD_SORTS = [
  ["new", "Recent"],
  ["now", "Best now"],
  ["peak", "Highest"],
];
export default function WorldFeed({ sums, onOpen, onShare, onCopy, copied, FollowBtn, follows, onFollow, me, onProfile, sort = "now", filters = false }) {
  const [src, setSrc] = useState([]);
  const [chain, setChain] = useState("");
  const [min, setMin] = useState(0);
  const [st, setSt] = useState({ rows: [], more: false, ready: false });
  const [held, setHeld] = useState([]); // new calls waiting while the visitor reads further down
  const [fresh, setFresh] = useState(() => new Map());
  const top = useRef(null);
  const rows = useRef([]);
  rows.current = st.rows;
  useLiveQuotesVersion();
  useLiveCallPrices(st.rows);

  // the feed shows callouts made by people (writers, channels, streaming creators, wallets), each under their name
  const query = useMemo(() => new URLSearchParams({ ...(src.length ? { src: src.join(",") } : { people: "1" }), ...(chain ? { chain } : {}), ...(min ? { min: String(min) } : {}), sort }).toString(), [src, chain, min, sort]);
  const asking = useRef(query);
  const read = useCallback(async (q, from, n) => {
    const r = await fetch(`/api/world-calls?${q}&from=${from}&n=${n}`, { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    return Array.isArray(j?.calls) ? j : null;
  }, []);
  const nearTop = () => !top.current || top.current.getBoundingClientRect().top > -300;

  useEffect(() => {
    asking.current = query;
    setSt({ rows: [], more: false, ready: false });
    setHeld([]);
    setFresh(new Map());
    let dead = false;
    read(query, 0, PAGE)
      .then((j) => !dead && setSt({ rows: j?.calls || [], more: Boolean(j?.more), ready: true, failed: !j }))
      .catch(() => !dead && setSt({ rows: [], more: false, ready: true, failed: true }));
    // new calls and the newest prices of the ones already shown, every 10 s while someone is looking
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible" || dead) return;
      const now = rows.current;
      const j = await read(query, 0, Math.min(100, Math.max(PAGE, now.length))).catch(() => null);
      if (!j || dead || asking.current !== query) return;
      const got = new Map(j.calls.map((c) => [c.id, c]));
      if (sort !== "new") return setSt((s) => ({ ...s, rows: [...j.calls, ...s.rows.filter((c) => !got.has(c.id)).slice(0, Math.max(0, s.rows.length - j.calls.length))], ready: true, failed: false }));
      const have = new Set(now.map((c) => c.id));
      const add = j.calls.filter((c) => !have.has(c.id) && (!now.length || c.t >= now[now.length - 1].t));
      setSt((s) => ({ ...s, rows: s.rows.map((c) => got.get(c.id) || c), ready: true, failed: false }));
      if (add.length) setHeld((h) => [...add, ...h.filter((c) => !got.has(c.id))]);
    }, 10000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [query, read, sort]);

  const release = useCallback(() => {
    setHeld((h) => {
      if (!h.length) return h;
      const ids = new Map(h.map((c, i) => [c.id, Math.min(i, 8) * 90]));
      setFresh(ids);
      setSt((s) => {
        const have = new Set(s.rows.map((c) => c.id));
        return { ...s, rows: [...h.filter((c) => !have.has(c.id)), ...s.rows].sort((a, b) => b.t - a.t) };
      });
      return [];
    });
  }, []);
  // at the top of the feed they come in by themselves
  useEffect(() => {
    if (held.length && nearTop()) release();
  }, [held, release]);

  const more = useRef(null);
  const busy = useRef(false);
  useEffect(() => {
    const el = more.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(
      async (e) => {
        if (!e.some((x) => x.isIntersecting) || busy.current) return;
        busy.current = true;
        const j = await read(query, rows.current.length, PAGE).catch(() => null);
        busy.current = false;
        if (!j || asking.current !== query) return;
        setSt((s) => {
          const have = new Set(s.rows.map((c) => c.id));
          return { ...s, rows: [...s.rows, ...j.calls.filter((c) => !have.has(c.id))], more: j.more };
        });
      },
      { rootMargin: "900px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [query, read, st.more, st.rows.length]);

  const counts = useMemo(() => Object.fromEntries((sums?.sources || []).map((s) => [s.s, s.day])), [sums]);
  const shownSrc = SOURCE_IDS.filter((s) => counts[s] > 0 || src.includes(s));
  const flip = (s) => setSrc((v) => (v.includes(s) ? v.filter((x) => x !== s) : [...v, s]));
  const pill = (on) => `shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-black whitespace-nowrap border ${on ? "bg-fuchsia-500 border-fuchsia-400 text-black" : "bg-[#120a20]/70 border-purple-900/60 text-purple-100/75 hover:text-white"}`;

  return (
    <div className="min-w-0">
      {filters && (
        <div className="px-3.5 sm:px-5 py-3 space-y-2 border-b border-purple-900/40 bg-white/[0.015]">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="group" aria-label="Who called">
            <button type="button" onClick={() => setSrc([])} className={pill(!src.length)}>
              Everyone
            </button>
            {shownSrc.map((s) => {
              const [Icon] = LOOK[s];
              return (
                <button key={s} type="button" aria-pressed={src.includes(s)} onClick={() => flip(s)} title={SOURCES[s].about} className={pill(src.includes(s))}>
                  <Icon className="w-3.5 h-3.5" /> {SOURCES[s].name}
                  {counts[s] > 0 && <span className="opacity-60 font-bold">{counts[s]}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <select value={chain} onChange={(e) => setChain(e.target.value)} aria-label="Chain" className="bg-[#120a20] border border-purple-900/60 rounded-lg px-2 py-1.5 text-[11.5px] font-black text-purple-100/90 outline-none focus:border-fuchsia-400">
              <option value="">Every chain</option>
              {(sums?.chains || []).map(([c]) => (
                <option key={c} value={c}>
                  {c === "exchanges" ? "Exchange coins" : chainName(c)}
                </option>
              ))}
            </select>
            <div className="flex gap-1 overflow-x-auto no-scrollbar" role="group" aria-label="Result since the call">
              {MINS.map(([v, label]) => (
                <button key={v} type="button" onClick={() => setMin(v)} title={v ? "Coins that reached this since they were called (big winners: since they launched)" : ""} className={pill(min === v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {!filters && (src.length > 0 || chain || min > 0) && (
        <div className="px-3.5 sm:px-5 py-2 border-b border-purple-900/40 text-[11.5px] text-purple-100/60 flex items-center gap-2">
          Filtered: {[src.length ? src.map((s) => SOURCES[s]?.name).join(", ") : "", chain ? (chain === "exchanges" ? "Exchange coins" : chainName(chain)) : "", min ? MINS.find(([v]) => v === min)?.[1] : ""].filter(Boolean).join(" · ")}
          <button
            type="button"
            onClick={() => {
              setSrc([]);
              setChain("");
              setMin(0);
            }}
            className="ml-auto font-black text-fuchsia-300 hover:text-white"
          >
            Clear
          </button>
        </div>
      )}
      <div ref={top} className="relative min-w-0">
        {held.length > 0 && !nearTop() && (
          <div className="sticky top-20 z-20 flex justify-center pointer-events-none">
            <button
              type="button"
              onClick={() => {
                release();
                top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="pointer-events-auto -mb-10 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-fuchsia-500 text-black text-sm font-black shadow-xl"
            >
              <ArrowUp className="w-4 h-4" /> {held.length} new callout{held.length > 1 ? "s" : ""}
            </button>
          </div>
        )}
        {!st.ready && <div className="text-xs text-purple-100/50 text-center py-14">Listening to the world…</div>}
        {st.ready && !st.rows.length && (
          <div className="text-xs text-purple-100/50 text-center py-14 px-4">
            {st.failed ? "The feed didn't answer. Trying again in a few seconds." : min || src.length || chain ? "No callout matches these filters yet. Results grow as each call is followed." : "The robot is hearing its first callouts. They appear here within a minute."}
          </div>
        )}
        {st.rows.map((x) => {
          const now = livePrice(x);
          return <Post key={x.id} x={x} p={now.p} m={now.m} fresh={fresh.has(x.id)} delay={fresh.get(x.id) || 0} onOpen={onOpen} onShare={onShare} onCopy={onCopy} copied={copied === x.a || copied === x.id ? copied : ""} FollowBtn={FollowBtn} follows={follows} onFollow={onFollow} me={me} onProfile={onProfile} />;
        })}
        {st.more && (
          <div ref={more} className="py-4 text-center text-[11px] text-purple-100/40">
            Loading older callouts…
          </div>
        )}
      </div>
    </div>
  );
}
