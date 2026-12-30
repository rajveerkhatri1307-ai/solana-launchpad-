"use client";

import { browserEase } from "./speedWatch";
import { savedCoinAges, lookupCoinAgesInBrowser } from "./browserCoinAges";
import React, { memo, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Star, BarChart2, BadgeCheck, Copy, Check, Zap } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { useLogoGate } from "./logoStore";
import { gradeCoin } from "./coinGrader";
import { formatExactPrice } from "./chartHelpers";
import { queueBrowserSparks, watchRow, isOnScreen } from "./browserSparklines";
import { fillHoles, longestHole, sameAddr } from "./sparkMath";
import { coinChain, gtNetworkOf, chainLabel } from "./chains";
import { fmtPct, pctTitle } from "./pctFormat";
import { prefetchChart } from "./useChartHistory";
import { requestCharts } from "./chartMemory";
import { storedSparks, rememberSparks, forgetSparks } from "./sparkStore";
import { rowPoolFor } from "./useEverySecondPrices";
import { useCoinLinks } from "./coinLinks";

// The coin's own website / X / Telegram as small icons under its name (pump.fun style; coinLinks.js). Each opens in a new tab and
// never opens the coin's chart (the row's own click).
const XMark = () => (
  <svg viewBox="0 0 24 24" className="w-3 h-3" fill="currentColor" aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);
const TgMark = () => (
  <svg viewBox="0 0 24 24" className="w-3 h-3" fill="currentColor" aria-hidden="true">
    <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
  </svg>
);
const WebMark = () => (
  <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" />
    <path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5S9.4 5.3 12 2.5z" />
  </svg>
);
const LINK_KINDS = [
  [0, "Website", WebMark],
  [1, "X", XMark],
  [2, "Telegram", TgMark],
];
const CoinLinks = memo(function CoinLinks({ addr }) {
  const l = useCoinLinks(addr);
  if (!l || !l.some(Boolean)) return null;
  return (
    <span className="ctm-links flex items-center gap-0.5 xl:gap-1 shrink-0">
      {LINK_KINDS.map(([i, label, Icon]) =>
        l[i] ? (
          <a
            key={i}
            href={l[i]}
            target="_blank"
            rel="noopener noreferrer nofollow"
            title={`${label}: ${l[i].replace(/^https:\/\//, "")}`}
            aria-label={label}
            onClick={(e) => e.stopPropagation()}
            className="w-[15px] h-[15px] xl:w-[18px] xl:h-[18px] rounded flex items-center justify-center bg-white/5 border border-emerald-500/20 text-emerald-200/70 hover:text-white hover:border-emerald-400/60"
          >
            <Icon />
          </a>
        ) : null
      )}
    </span>
  );
});

const SPARKLINE_CACHE = new Map();
// Lines saved in this browser from earlier visits: drawn at once, refreshed from the server (ts 0)
let SPARKS_HYDRATED = false;
function hydrateSparks() {
  if (SPARKS_HYDRATED || typeof window === "undefined") return;
  SPARKS_HYDRATED = true;
  for (const [addr, pts] of Object.entries(storedSparks())) if (!SPARKLINE_CACHE.has(addr)) SPARKLINE_CACHE.set(addr, { pts, ts: 0 });
}
// As the page starts (before the coin list arrives), fetch the lines of the coins visitors are
// looking at right now, so rows draw their chart the moment they appear
let PRELOADED = false;
/** Small charts that came with the table's first screen (thinned; the full lines are still asked for). */
export function seedSparks(sparks, pools) {
  hydrateSparks();
  const map = {};
  for (const [k, pts] of Object.entries(sparks || {})) {
    if (SPARKLINE_CACHE.get(k)?.ts || !(pts?.length >= 2)) continue;
    SPARKLINE_CACHE.set(k, { pts, ts: 0 });
    map[k] = pts;
  }
  Object.entries(pools || {}).forEach(([k, v]) => SERVER_POOL.has(k) || SERVER_POOL.set(k, v));
  if (Object.keys(map).length) notifySparks(map);
}
/** New coins' real lines from their launch (launch trades + curve reads): taken while this browser holds no longer
 *  line of the coin, so a row seconds old draws its chart with its first frame. */
export function seedLaunchSparks(sparks) {
  hydrateSparks();
  const map = {};
  for (const [k, pts] of Object.entries(sparks || {})) {
    if (!(pts?.length >= 2)) continue;
    const cur = SPARKLINE_CACHE.get(k)?.pts;
    if (cur?.length >= pts.length && Number(cur[0]?.[0]) <= Number(pts[0][0])) continue;
    SPARKLINE_CACHE.set(k, { pts, ts: 0 });
    map[k] = pts;
  }
  if (Object.keys(map).length) notifySparks(map);
}
// A coin's real 24h price line as this browser holds it ([[unixSec, price], …]), for the coin page: its
// chart shows this line at once while the candles load. Null for an exchange coin's untimed closes.
export function lineOf(addr) {
  const pts = SPARKLINE_CACHE.get(addr)?.pts;
  return Array.isArray(pts) && pts.length >= 2 && Array.isArray(pts[0]) && Number(pts[0][0]) > 1e9 ? pts : null;
}

export function preloadSparks() {
  if (PRELOADED || typeof window === "undefined") return;
  PRELOADED = true;
  hydrateSparks();
  fetch("/api/sparklines?recent=1")
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      const map = {};
      for (const [k, pts] of Object.entries(j?.sparks || {})) {
        const cur = SPARKLINE_CACHE.get(k);
        if (cur?.ts) continue; // a full line already arrived
        SPARKLINE_CACHE.set(k, { pts, ts: 0 }); // ts 0: the full line is still asked for
        map[k] = pts;
      }
      Object.entries(j?.pools || {}).forEach(([k, v]) => SERVER_POOL.has(k) || SERVER_POOL.set(k, v));
      if (Object.keys(map).length) notifySparks(map);
    })
    .catch(() => {});
}
// Tables on screen re-draw when lines arrive for coins in other tabs (loaded ahead of time)
const SPARK_LISTENERS = new Set();
const notifySparks = (map) => SPARK_LISTENERS.forEach((fn) => fn(map));
const DROP_LISTENERS = new Set();
const notifyDrops = (fn) => DROP_LISTENERS.forEach((l) => l(fn));

// Loads the real 24h lines of coins that are not on screen yet (every tab's first rows, from page.js as soon as the
// coin list is here), so switching tabs shows every chart at once. fill: the first request also has the server read
// the newest trades of up to 16 coins it holds no line for yet (new coins), which waits a couple of seconds at most
let prefetching = false;
export async function prefetchSparks(coins, { fill = false } = {}) {
  if (prefetching || typeof window === "undefined") return;
  hydrateSparks();
  const items = [];
  const seen = new Set();
  for (const c of coins || []) {
    const addr = c?.baseToken?.address;
    if (!addr || seen.has(addr) || Number(c?.priceUsd || 0) <= 0) continue;
    seen.add(addr);
    const chain = coinChain(c);
    const cached = SPARKLINE_CACHE.get(addr);
    if (cached && cached.ts && Date.now() - cached.ts < 60000) continue;
    // a coin on another chain: the server's line from the real prices the all-chains robot reads
    const born = toMs(c.createdAt);
    items.push({ addr, sym: c.baseToken?.symbol || "", pair: SERVER_POOL.get(addr) || c.pairAddress || "", ...(born ? { born } : {}), ...(chain && chain !== "solana" ? { chain } : {}) });
  }
  if (!items.length) return;
  prefetching = true;
  try {
    for (let i = 0; i < items.length; i += 120) {
      const res = await fetch("/api/sparklines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: items.slice(i, i + 120), ...(fill && i === 0 ? { fill: true } : {}) }) });
      if (!res.ok) continue;
      const json = await res.json();
      applyDrops(json?.drop, (fn) => notifyDrops(fn));
      Object.entries(json?.pools || {}).forEach(([k, v]) => SERVER_POOL.set(k, v));
      (json?.partial || []).forEach((k) => PARTIAL.add(k));
      const map = {};
      for (const [k, pts] of Object.entries(json?.sparks || {})) {
        map[k] = withEarlierHours(k, pts);
        SPARKLINE_CACHE.set(k, { pts: map[k], ts: Date.now() });
      }
      if (Object.keys(map).length) {
        rememberSparks(map);
        notifySparks(map);
      }
    }
  } catch {}
  prefetching = false;
}
const PARTIAL = new Set(); // server line holds only recently recorded prices so far
const toMs = (v) => {
  const n = typeof v === "number" ? v : Date.parse(v || "");
  return Number.isFinite(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : 0;
};
const BROWSER_DAY = new Map(); // addr -> full-day [[t,c]] this browser fetched itself
const BROWSER_POOL = new Map(); // addr -> the pool that browser line came from
const SERVER_POOL = new Map(); // addr -> the pool the server draws that coin's line from

// Lines the server withdrew (the coin's line moved to another pool, or ended far from the coin's checked
// price): every copy this browser holds from before goes, so no row keeps another pool's line.
// drop: { addr: when the server withdrew it }; each withdrawal is applied once
const DROPPED = new Map();
function applyDrops(drop, setReal) {
  const gone = [];
  for (const [k, t] of Object.entries(drop || {})) {
    if (!(Number(t) > (DROPPED.get(k) || 0))) continue;
    DROPPED.set(k, Number(t));
    SPARKLINE_CACHE.delete(k);
    BROWSER_DAY.delete(k);
    BROWSER_POOL.delete(k);
    SERVER_POOL.delete(k);
    PARTIAL.delete(k);
    gone.push(k);
  }
  if (!gone.length) return;
  forgetSparks(gone);
  setReal?.((prev) => {
    const n = { ...prev };
    gone.forEach((k) => delete n[k]);
    return n;
  });
}

// Real earlier hours (fetched by this browser) + the server's recorded recent prices. Joined
// only when both come from the same pool: two pools of one coin can trade at different
// prices, and splicing them makes the line jump between them.
function withEarlierHours(addr, serverPts) {
  const day = BROWSER_DAY.get(addr);
  if (!day?.length) return serverPts;
  const sp = SERVER_POOL.get(addr);
  // another pool's day is never drawn for this row (the row's price and the server's line are one pool)
  // (an EVM pool's address in any letter case is the same pool: DexScreener writes it mixed-case, GeckoTerminal lowercase)
  if (sp && !sameAddr(BROWSER_POOL.get(addr), sp)) return serverPts;
  if (!serverPts?.length) return day;
  // Same pool: this browser's real candles fill the earlier hours and any hole in the server's line
  const rows = fillHoles(serverPts.map(([t, c]) => ({ t, c })), day.map(([t, c]) => ({ t, c })));
  return rows.map((r) => [r.t, r.c]);
}
const LIVE_TICK_HISTORY = new Map();

// One shared 1-second clock. Only the age cells subscribe, so the rest of the table doesn't
// re-render every second.
const CLOCK = { now: 0, subs: new Set(), id: null };
function subscribeClock(cb) {
  CLOCK.subs.add(cb);
  if (!CLOCK.id) {
    CLOCK.now = Date.now();
    CLOCK.id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      CLOCK.now = Date.now();
      CLOCK.subs.forEach((f) => f());
    }, 1000);
  }
  return () => {
    CLOCK.subs.delete(cb);
    if (!CLOCK.subs.size) {
      clearInterval(CLOCK.id);
      CLOCK.id = null;
    }
  };
}
const getNow = () => CLOCK.now || Date.now();
const getServerNow = () => 0;
function AgeText({ createdAt, cex, id }) {
  const now = useSyncExternalStore(subscribeClock, getNow, getServerNow);
  // 0 while the page hydrates: render nothing then, so server and browser HTML match
  if (!now) return "";
  const t = typeof createdAt === "number" ? createdAt : Date.parse(createdAt || "");
  const title = t > 0 ? `${FIRST_TRADE_ONLY.has(id) ? "First traded" : "Launched"} ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : cex && createdAt === 0 ? "Launch date not published" : undefined;
  return <span title={title}>{formatAge(createdAt, now, cex)}</span>;
}
const RESOLVED_AGES_CACHE = new Map();
// exchange coins whose age counts from their first trade (no published launch date)
const FIRST_TRADE_ONLY = new Set();

function copyTextUniversal(text) {
  const value = String(text || "").trim();
  if (!value) return false;
  let copied = false;

  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0px";
    ta.style.left = "0px";
    ta.style.width = "2em";
    ta.style.height = "2em";
    ta.style.padding = "0";
    ta.style.border = "none";
    ta.style.outline = "none";
    ta.style.boxShadow = "none";
    ta.style.background = "transparent";
    ta.style.opacity = "0.01";
    ta.style.fontSize = "16px";
    ta.style.zIndex = "99999";

    document.body.appendChild(ta);
    ta.focus();
    ta.select();

    const range = document.createRange();
    range.selectNodeContents(ta);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    ta.setSelectionRange(0, value.length);

    copied = document.execCommand("copy");
    if (sel) sel.removeAllRanges();
    document.body.removeChild(ta);
  } catch {}

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(value).catch(() => {});
  }

  return copied;
}

function formatAge(createdAt, nowTs, isGlobalSpot = false) {
  // exchange coins: "…" while the launch date is being looked up, "—" when no source publishes it (0)
  if (createdAt === 0) return "—";
  if (!createdAt) return isGlobalSpot ? "…" : "—";
  const ts = typeof createdAt === "number" ? createdAt : Date.parse(createdAt);
  if (!ts || Number.isNaN(ts)) return "—";
  const diffSec = Math.max(1, Math.floor((nowTs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d`;
  if (diffDays < 365) {
    const mo = Math.max(1, Math.floor(diffDays / 30.44));
    return `${mo} month${mo === 1 ? "" : "s"}`;
  }
  const y = Math.floor(diffDays / 365.25);
  return `${y} year${y === 1 ? "" : "s"}`;
}

// Pump.fun-style "Last 24h" line: dense real 5m closes, thin jagged stroke, soft fade fill
export const InteractiveMiniSparkline = memo(function InteractiveMiniSparkline({ points, times, up, w = 160, h = 52, trades = null, live = false }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const uid = "spk" + useId().replace(/[^a-zA-Z0-9]/g, "");
  // each new real price at the live end flashes once (green up, red down)
  const tickRef = useRef({ v: null, n: 0, dir: 0 });

  if (!Array.isArray(points) || points.length < 2) {
    // Fewer than two real trades: there is no line to draw yet, so say so instead of "loading"
    if (trades !== null && trades < 2) {
      return (
        <div className="flex items-center justify-center rounded-md border border-dashed border-emerald-500/15 text-[11px] text-emerald-200/45" style={{ width: w, height: h }}>
          {trades === 1 ? "1 trade so far" : "No trades yet"}
        </div>
      );
    }
    return (
      <div className="relative overflow-hidden rounded-md" style={{ width: w, height: h }} aria-label="Loading real 24h prices">
        <svg width={w} height={h} viewBox="0 0 160 52" preserveAspectRatio="none" className="absolute inset-0 opacity-20">
          <path d="M0 34 L20 30 L36 36 L52 24 L70 28 L88 18 L104 26 L122 20 L140 27 L160 16" fill="none" stroke="#34d399" strokeWidth="1.2" strokeDasharray="3 3" />
        </svg>
        <div className="absolute inset-0 spark-shimmer bg-gradient-to-r from-transparent via-emerald-400/10 to-transparent" />
      </div>
    );
  }

  const padTop = 6;
  const padBottom = 6;
  let min = Infinity;
  let max = -Infinity;
  let iMin = 0;
  let iMax = 0;
  points.forEach((v, i) => {
    if (v < min) { min = v; iMin = i; }
    if (v > max) { max = v; iMax = i; }
  });
  const span = max - min;
  // A price that barely moved must look nearly flat: the vertical range is at least 3% of the
  // price, so a 0.1% wiggle is not drawn as a full-height crash
  const mid = (max + min) / 2;
  const rangeLo = span < mid * 0.03 ? mid * 0.985 : min;
  const rangeSpan = span < mid * 0.03 ? mid * 0.03 : span;
  const toY = (v) => (rangeSpan > 0 ? padTop + (1 - (v - rangeLo) / rangeSpan) * (h - padTop - padBottom) : h / 2);

  // Place points by their real time when known, so quiet hours and sudden moves look true
  const t0 = times ? times[0] : 0;
  const tSpan = times ? times[times.length - 1] - t0 : 0;
  const xAt = (i) => (times && tSpan > 0 ? ((times[i] - t0) / tSpan) * w : (i / (points.length - 1)) * w);
  const coordsArr = points.map((v, i) => ({ x: xAt(i), y: toY(v), v, t: times ? times[i] : 0 }));
  // Real points joined by straight segments (no smoothing, which would invent in-between prices,
  // and no step "holds", which turn sparse data into staircases)
  // A long stretch with no trades is not drawn as a solid slope (that would invent a gradual
  // move): the line breaks there and a faint dotted link shows the gap
  const gapSec = (() => {
    if (!times) return Infinity;
    if (times.length < 3) return 45 * 60;
    const d = [];
    for (let k = 1; k < times.length; k++) d.push(times[k] - times[k - 1]);
    d.sort((a, b) => a - b);
    return Math.max(45 * 60, d[Math.floor(d.length / 2)] * 8);
  })();
  const breakAt = (i) => i > 0 && times && times[i] - times[i - 1] > gapSec;
  const linePath = coordsArr.map((p, i) => `${i && !breakAt(i) ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
  const gapPath = coordsArr
    .map((p, i) => (breakAt(i) ? `M${coordsArr[i - 1].x.toFixed(1)} ${coordsArr[i - 1].y.toFixed(1)}L${p.x.toFixed(1)} ${p.y.toFixed(1)}` : ""))
    .join("");
  const sparse = coordsArr.length <= 24; // few real prices: mark each one

  // Baseline = the real price at the start of the window (24h ago): green above it, red below
  const base = points[0];
  const baseY = toY(base);
  const last0 = coordsArr[coordsArr.length - 1];
  // One soft fill under the whole day (a fill per stretch looked like broken bars when a coin
  // had quiet hours); the line itself still breaks at quiet hours
  const areaPath =
    coordsArr.map((p, k) => `${k ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("") +
    `L${last0.x.toFixed(1)} ${baseY.toFixed(1)}L${coordsArr[0].x.toFixed(1)} ${baseY.toFixed(1)}Z`;
  // A real price on its own between two quiet stretches has no segment: mark it with a dot
  const lonely = coordsArr.filter((p, i) => breakAt(i) || i === 0 ? i === coordsArr.length - 1 || breakAt(i + 1) : false);
  const GREEN = "#22c55e";
  const RED = "#ef4444";
  const color = up ? GREEN : RED;
  const last = coordsArr[coordsArr.length - 1];
  const activePt = hoverIdx !== null ? coordsArr[hoverIdx] : null;
  const tk = tickRef.current;
  if (live) {
    if (tk.v != null && last.v !== tk.v) {
      tk.n += 1;
      tk.dir = last.v > tk.v ? 1 : -1;
    }
    tk.v = last.v;
  } else tk.v = null;
  const pctVsStart = (v) => (base > 0 ? ((v - base) / base) * 100 : 0);
  const hi = coordsArr[iMax];
  const lo = coordsArr[iMin];
  const showExtremes = span > 0 && iMax !== coordsArr.length - 1 && iMin !== coordsArr.length - 1;

  return (
    <div
      className="relative inline-block select-none cursor-crosshair"
      data-last={last.v}
      onMouseLeave={() => setHoverIdx(null)}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = Math.max(0, Math.min(w, e.clientX - rect.left));
        let best = 0;
        for (let k = 1; k < coordsArr.length; k++) {
          if (Math.abs(coordsArr[k].x - relX) < Math.abs(coordsArr[best].x - relX)) best = k;
        }
        setHoverIdx(best);
      }}
    >
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible block">
        <defs>
          <clipPath id={`${uid}a`}><rect x="-2" y="-4" width={w + 4} height={Math.max(0, baseY + 4)} /></clipPath>
          <clipPath id={`${uid}b`}><rect x="-2" y={baseY} width={w + 4} height={Math.max(0, h - baseY + 4)} /></clipPath>
          <linearGradient id={`${uid}g`} x1="0" y1="0" x2="0" y2={baseY} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.42" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`${uid}r`} x1="0" y1={baseY} x2="0" y2={h} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={RED} stopOpacity="0.02" />
            <stop offset="100%" stopColor={RED} stopOpacity="0.42" />
          </linearGradient>
        </defs>

        {/* Price 24h ago */}
        <line x1="0" y1={baseY} x2={w} y2={baseY} stroke="rgba(167,243,208,0.22)" strokeWidth="1" strokeDasharray="2 3" />

        {/* Fills: above the start price green, below it red */}
        <g className="spark-fade">
          <path d={areaPath} fill={`url(#${uid}g)`} clipPath={`url(#${uid}a)`} />
          <path d={areaPath} fill={`url(#${uid}r)`} clipPath={`url(#${uid}b)`} />
        </g>

        {/* Soft glow under the line */}
        <g clipPath={`url(#${uid}a)`}>
          <path d={linePath} fill="none" stroke={GREEN} strokeOpacity="0.22" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        </g>
        <g clipPath={`url(#${uid}b)`}>
          <path d={linePath} fill="none" stroke={RED} strokeOpacity="0.22" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        </g>

        {/* No trades in between: a faint dotted link, not a drawn price move */}
        {gapPath && <path d={gapPath} fill="none" stroke="rgba(167,243,208,0.35)" strokeWidth="1" strokeDasharray="1.5 3" />}

        {/* The real line, two-tone around the start price */}
        <g clipPath={`url(#${uid}a)`}>
          <path d={linePath} pathLength="1" className="spark-draw" fill="none" stroke={GREEN} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
        </g>
        <g clipPath={`url(#${uid}b)`}>
          <path d={linePath} pathLength="1" className="spark-draw" fill="none" stroke={RED} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
        </g>

        {!sparse && !activePt &&
          lonely.map((p, i) => <circle key={"l" + i} cx={p.x} cy={p.y} r="1.2" fill={p.v >= base ? GREEN : RED} fillOpacity="0.85" />)}

        {sparse && !activePt &&
          coordsArr.slice(0, -1).map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r="1.3" fill={p.v >= base ? GREEN : RED} fillOpacity="0.9" />
          ))}

        {/* 24h high and low */}
        {showExtremes && !activePt && (
          <>
            <circle cx={hi.x} cy={hi.y} r="1.6" fill="#fff" fillOpacity="0.85" />
            <circle cx={lo.x} cy={lo.y} r="1.6" fill="#fff" fillOpacity="0.45" />
          </>
        )}

        {!activePt && !live && (
          <>
            {/* static halo: an animated ping on every row kept the browser repainting constantly */}
            <circle cx={last.x} cy={last.y} r="5" fill={color} fillOpacity="0.18" />
            <circle cx={last.x} cy={last.y} r="2.4" fill={color} stroke="#040a07" strokeWidth="1" />
          </>
        )}
        {activePt && (
          <>
            <line x1={activePt.x} y1={0} x2={activePt.x} y2={h} stroke="rgba(255,255,255,0.35)" strokeWidth="1" strokeDasharray="2 2" />
            <circle cx={activePt.x} cy={activePt.y} r="3.2" fill={activePt.v >= base ? GREEN : RED} stroke="#040a07" strokeWidth="1.2" />
          </>
        )}
      </svg>
      {/* Live: a pulse at the line's end (an HTML layer that only scales and fades, so the
          browser moves it without repainting the chart) */}
      {/* Live head (HTML, moved by transform only): glides to each new real price, pulses once a second,
          and each new trade flashes green (up) or red (down) */}
      {live && !activePt && (
        <span aria-hidden="true" className="spark-head absolute left-0 top-0 pointer-events-none" style={{ transform: `translate(${last.x.toFixed(1)}px, ${last.y.toFixed(1)}px)` }}>
          <span className="spark-live absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full" style={{ background: color }} />
          {tk.n > 0 && <span key={tk.n} className="spark-tick absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full" style={{ background: tk.dir > 0 ? GREEN : RED }} />}
          <span className="absolute w-[7px] h-[7px] -ml-[3.5px] -mt-[3.5px] rounded-full" style={{ background: color, boxShadow: "0 0 0 1px rgba(4,10,7,0.9), 0 0 6px " + color }} />
        </span>
      )}
      {activePt && (
        <div
          className="absolute -top-8 bg-[#040a07]/95 border border-emerald-500/50 text-white font-mono text-[9px] leading-tight px-1.5 py-1 rounded-md shadow-xl pointer-events-none whitespace-nowrap z-20"
          style={{ left: Math.min(Math.max(activePt.x, 40), w - 40), transform: "translateX(-50%)" }}
        >
          <span className="font-bold">{formatExactPrice(activePt.v)}</span>
          <span className={`ml-1 font-bold ${activePt.v >= base ? "text-emerald-400" : "text-red-400"}`}>
            {pctVsStart(activePt.v) >= 0 ? "+" : ""}
            {pctVsStart(activePt.v).toFixed(2)}%
          </span>
          {activePt.t > 0 && (
            <span className="text-emerald-300/60 ml-1">
              {/* a line under an hour long (a young coin's whole life): to the second */}
              {new Date(activePt.t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", ...(tSpan > 0 && tSpan < 3600 ? { second: "2-digit" } : {}) })}
            </span>
          )}
        </div>
      )}
    </div>
  );
});



// The small chart of a row on screen runs on to the current second. Every real price redraws it at once
// (each trade on a bonding curve arrives live); in between, the line's end moves on with the clock as
// often as that is visible: every second for a coin a couple of minutes old (2 s on phones), every few
// minutes for a 24h line, where one second is 1/86,400 of its width. The line's last real price is carried
// to now only while it is the row's live price, so the end of the line is always the coin's real current
// price. Only this chart redraws, not the whole row.
const LIVE_STEP = typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches ? 2 : 1;
const LiveSparkline = memo(function LiveSparkline({ addr, price, points, times, w = 160, ...rest }) {
  const spanSec = times?.length > 1 ? times.at(-1) - times[0] : 0;
  // seconds of time per ~0.6 px of width
  const step = Math.min(300, Math.max(LIVE_STEP, browserEase() * 3, Math.round((spanSec / Math.max(40, w)) * 0.6)));
  const liveSec = useSyncExternalStore(subscribeClock, () => (isOnScreen(addr) ? Math.floor(getNow() / (step * 1000)) * step : 0), getServerNow);
  const [pts, ts] = useMemo(() => {
    if (!liveSec || !times || !points || points.length < 2 || !(price > 0) || points.at(-1) !== price || liveSec <= times.at(-1)) return [points, times];
    return [[...points, price], [...times, liveSec]];
  }, [points, times, price, liveSec]);
  return <InteractiveMiniSparkline points={pts} times={ts} live={liveSec > 0} w={w} {...rest} />;
});

// One table row. Memoized: it re-renders only when its own coin, line, flash or watch state
// changes, instead of the whole table re-rendering on every price tick.
// Mini chart size grows with the screen, so wide screens show a bigger line instead of gaps
function useSparkSize() {
  const pick = () => {
    const vw = typeof window === "undefined" ? 1400 : window.innerWidth;
    // phones: a small line so name, line, market cap and change fit on the first screen (CoinDCX-style rows)
    if (vw < 768) return [62, 26];
    const table = Math.min(vw, 1880) - 32;
    const w = Math.max(84, Math.round(table * 0.079));
    return [w, Math.round(w * 0.355)];
  };
  const [size, setSize] = useState([116, 41]);
  useEffect(() => {
    const on = () => setSize((cur) => {
      const n = pick();
      return n[0] === cur[0] ? cur : n;
    });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

// 19,970,000 -> "19.97M"
function compactNum(n) {
  const v = Number(n);
  if (!(v > 0)) return "—";
  if (v >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

// A coin younger than the column's window shows its real change over the shorter window it has lived (Spot);
// the tag sits under the figure so a narrow column never cuts it off
const WinTag = ({ w, full, life = false }) => (
  <span
    title={
      life
        ? `This coin started trading ${w} ago, so its ${full} change is its real change since its first trade`
        : `This coin is younger than ${full}, so this is its real change over the last ${w}`
    }
    className="block w-fit mt-0.5 px-1 rounded bg-white/10 text-[10px] leading-tight font-bold text-white/60"
  >
    {w}
  </span>
);

const CoinRow = memo(function CoinRow({ c, idx, show1h, show24 = true, cexCols = false, trade = false, buy = false, own = false, isWatched, isCopied, createdAt, sparkBase, formatMoney, onChart, onToggleWatch, onCopy, sparkW = 220, sparkH = 58 }) {
  const handleCopyCa = onCopy;
  const addr = c.baseToken?.address || String(idx);
  const price = Number(c.priceUsd || 0);

  // Flash green/red for 450ms when this row's price moves (one timer, this row only)
  const prevPrice = useRef(price);
  const [flashDir, setFlashDir] = useState(null);
  useEffect(() => {
    const prev = prevPrice.current;
    prevPrice.current = price;
    if (!(prev > 0) || !(price > 0) || prev === price) return;
    setFlashDir(price > prev ? "up" : "down");
    const t = setTimeout(() => setFlashDir(null), 450);
    return () => clearTimeout(t);
  }, [price]);

  // The line ends exactly at the live price shown in the row; recomputed when the line or the price
  // changes. Running it on to the current second is LiveSparkline's job (only the chart redraws then)
  // One market: a coin on its bonding curve (the row's price and the line both come from the curve on-chain:
  // any real move is drawn, a crash of 90% in one trade too), or a pool coin whose line comes from the very pool
  // its row is priced from (the server's line or this browser's own fill: moves up to 10x either way are drawn);
  // otherwise the row's price may be another pool's and continues the line only within 10%
  const linePool = SERVER_POOL.get(addr) || BROWSER_POOL.get(addr);
  const onCurveRow = Boolean(c.onCurve);
  const onePool = onCurveRow || !sparkBase || (Boolean(linePool) && sameAddr(rowPoolFor(addr), linePool));
  const fits = (v, last) =>
    v > 0 && last > 0 && (onCurveRow || (onePool ? v / last < 10 && v / last > 0.1 : Math.abs(v / last - 1) < 0.1));
  const { realSeries, seriesTimes } = useMemo(() => {
    const liveTicks = LIVE_TICK_HISTORY.get(addr) || [];
    const base = sparkBase || (liveTicks.length >= 3 ? liveTicks : null);
    const timed = Array.isArray(base) && Array.isArray(base[0]);
    let vals = Array.isArray(base) ? (timed ? base.map((p) => p[1]) : base) : [];
    let times = timed ? base.map((p) => p[0]) : null;
    // Live: every real price seen since the line's last point is added on, so the line grows
    // tick by tick while the page is open (each must continue the line: within 10% of the last)
    if (times && base !== liveTicks && vals.length >= 2) {
      for (const [t, v] of liveTicks) {
        if (t <= times.at(-1) || !fits(v, vals.at(-1))) continue;
        vals = [...vals, v];
        times = [...times, t];
      }
    }
    // The row's live price may come from another of the coin's pools: it ends the line only
    // when it continues it (within 10% of the line's latest real price)
    if (vals.length >= 2 && price > 0 && vals.at(-1) !== price && fits(price, vals.at(-1))) {
      vals = [...vals, price];
      if (times) times = [...times, Math.max(times.at(-1) + 1, Math.floor(Date.now() / 1000))];
    }
    return { realSeries: vals.length >= 2 ? vals : null, seriesTimes: vals.length >= 2 ? times : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sparkBase, price, addr, onePool, onCurveRow]);

  const sym = c.baseToken?.symbol || "SPL";
  const name = c.baseToken?.name || sym;
  const mcap = Number(c.marketCap || c.fdv || 0);
  const h1Known = c.priceChange?.h1 != null; // null = no real 1h figure from the source
  const h1 = Number(c.priceChange?.h1 || 0);
  const h24Known = c.priceChange?.h24 != null && Number.isFinite(Number(c.priceChange.h24)) && Number(c.priceChange.h24) >= -100;
  const h24 = h24Known ? Number(c.priceChange.h24) : 0;
  // A coin younger than a window: its figure is its real change since its first trade (it had no
  // price before), tagged with its age, like pump.fun's 24h change of a coin launched today
  const bornTs = typeof createdAt === "number" ? createdAt : Date.parse(createdAt || "");
  const lifeFor = (win) => (bornTs > 0 && Date.now() - bornTs < win ? formatAge(bornTs, Date.now()) : null);
  const life24 = h24Known && !c.pcWin?.h24 ? lifeFor(864e5) : null;
  const life1 = h1Known && !c.pcWin?.h1 ? lifeFor(36e5) : null;
  const hasLiveStats = price > 0;
  const up24 = h24 >= 0;
  const rating = gradeCoin(c);
  const tx24 = c.txns?.h24 ? Number(c.txns.h24.buys || 0) + Number(c.txns.h24.sells || 0) : null;

  const isSolMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  const seriesUp = realSeries ? realSeries.at(-1) >= realSeries[0] : up24;

  const observedMaxPrice = Array.isArray(realSeries) && realSeries.length > 0
    ? Math.max(...realSeries, price)
    : price;
  // ATH market cap: the source's own all-time high (pump.fun's ath_market_cap; CoinGecko's ATH
  // for exchange coins), raised if the real line has gone higher since. Without one, the highest
  // point of the row's real line, tagged with the stretch it covers ("24h", "8h"); it is the all-time
  // high only when the line goes back to a young coin's first minutes. With neither, nobody knows its
  // high: "—", never today's market cap or the few seconds this page has been open.
  const lineHighMcap = mcap > 0 && price > 0 ? mcap * (observedMaxPrice / price) : 0;
  // the all-time high's own price moves the figure with the live price; CoinGecko's percentage only when it is missing
  const cexPrice = Number(c.priceUsd);
  const cexPct = c.cex ? (c.cex.ath > 0 && cexPrice > 0 ? Math.min(0, (cexPrice / c.cex.ath - 1) * 100) : c.cex.athPct ?? null) : null;
  const cexAth = cexPct != null && cexPct > -100 && mcap > 0 ? mcap / (1 + cexPct / 100) : 0;
  const sourceAth = Number(c.athMcap) > 0 ? Number(c.athMcap) : cexAth;
  const createdMs = typeof createdAt === "number" ? createdAt : createdAt ? Date.parse(createdAt) : 0;
  const lineFrom = sparkBase && seriesTimes ? Number(seriesTimes[0]) * 1000 : 0;
  const lineHours = lineFrom > 0 ? (Date.now() - lineFrom) / 3600000 : sparkBase && realSeries?.length >= 24 ? 24 : 0;
  const wholeLife = lineFrom > 0 && createdMs > 0 && Date.now() - createdMs < 86400000 && lineFrom - createdMs < 600000;
  const realAthMcap = sourceAth > 0 || wholeLife || lineHours >= 1 ? Math.max(sourceAth, lineHighMcap, mcap) : 0;
  const athWin = sourceAth > 0 || wholeLife ? "" : lineHours >= 20 ? "24h" : `${Math.floor(lineHours)}h`; // only this stretch's high is known
  const athRatioPct = realAthMcap > 0 ? Math.min(100, Math.max(3, Math.round((mcap / realAthMcap) * 100))) : 0;
  // The live market cap set a new high while the row is open: the bar flashes once
  const athSeen = useRef({ v: 0, n: 0 });
  if (realAthMcap > 0) {
    const a = athSeen.current;
    if (a.v > 0 && realAthMcap > a.v * 1.001 && mcap >= realAthMcap * 0.999) a.n += 1;
    a.v = Math.max(a.v, realAthMcap);
  }

  return (
    <tr
      key={`${addr}_${idx}`}
      data-row=""
      onClick={() => onChart && onChart(c)}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") prefetchChart(c); }}
      onPointerDown={() => prefetchChart(c)}
      className={`cursor-pointer transition-colors duration-200 group ${
        flashDir === "up"
          ? "bg-emerald-500/12"
          : flashDir === "down"
          ? "bg-red-500/12"
          : "hover:bg-emerald-950/35"
      }`}
    >
      <td
        className="ctm-c1 py-2.5 pl-4 pr-1"
        onClick={(e) => {
          e.stopPropagation();
          if (onToggleWatch) onToggleWatch(addr);
        }}
      >
        <Star
          className={`w-3.5 h-3.5 transition ${
            isWatched ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30 hover:text-yellow-300"
          }`}
        />
      </td>

      <td className="ctm-c2 py-2.5 px-2 sm:px-3">
        <div className="flex items-center gap-3 min-w-0">
          <TokenLogo src={c.info?.imageUrl} mint={addr} symbol={sym} sizeClass="ctm-logo w-9 h-9 sm:w-10 sm:h-10 2xl:w-12 2xl:h-12 rounded-lg text-xs shrink-0" />
          <div className="min-w-0">
            <div className="ctm-l1 flex items-center gap-1.5">
              <span className="font-medium text-white text-[14px] sm:text-[15px] 2xl:text-[17px] group-hover:text-emerald-300 truncate ctm-name max-w-[150px] sm:max-w-[230px]">
                {name}
              </span>
              {addr.length >= 32 && (
                <button
                  type="button"
                  onClick={(e) => handleCopyCa(e, addr, sym)}
                  title={isCopied ? "Copied" : "Copy contract address"}
                  className="ctm-copy text-emerald-200/50 hover:text-white shrink-0"
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
              {c.isRoyalVerified && <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              <span className={`text-[9px] font-black px-1 rounded border shrink-0 ${rating.cls}`}>
                {rating.grade}
              </span>
              {coinChain(c) && coinChain(c) !== "solana" && (
                <span title={`On ${coinChain(c)}`} className="text-[9px] font-black px-1 rounded border shrink-0 border-sky-500/50 text-sky-300 bg-sky-500/10">
                  {chainLabel(coinChain(c))}
                </span>
              )}
              {c.suspect && (
                <span title={`Shown because you searched for it. Warning: ${c.suspect}.`} className="text-[9px] font-black px-1 rounded border shrink-0 border-amber-500/60 text-amber-300 bg-amber-500/10">
                  ⚠ RISKY
                </span>
              )}
            </div>
            <div className="ctm-l2 flex items-center gap-1 xl:gap-1.5 mt-0.5 overflow-hidden text-[11px] sm:text-[13px] 2xl:text-[15px] text-emerald-200/60">
              <span className="ctm-sym uppercase truncate max-w-[110px]">{sym}</span>
              <span className="ctm-sep text-emerald-200/25">|</span>
              <span
                className={`px-1 rounded transition-colors duration-200 shrink-0 ${
                  flashDir === "up"
                    ? "bg-emerald-500 text-black"
                    : flashDir === "down"
                    ? "bg-red-500 text-white"
                    : hasLiveStats
                    ? "text-emerald-300"
                    : "text-emerald-200/45"
                }`}
              >
                {hasLiveStats ? formatExactPrice(price) : "Click to Price"}
              </span>
              {!addr.startsWith("GLOBAL_") && <CoinLinks addr={addr} />}
            </div>
          </div>
        </div>
      </td>

      <td className="py-1.5 px-3 hidden sm:table-cell" data-addr={addr} ref={watchRow}>
        <LiveSparkline addr={addr} price={price} points={realSeries} times={realSeries ? seriesTimes : null} up={seriesUp} w={sparkW} h={sparkH} trades={tx24} />
      </td>

      <td className="py-2.5 px-3 text-left font-medium text-white">
        {hasLiveStats && mcap > 0 ? formatMoney(mcap) : "—"}
      </td>

      {show1h && (
        <td className={`py-2.5 px-3 text-left font-medium whitespace-nowrap overflow-hidden text-ellipsis ${show24 ? "hidden md:table-cell " : ""}${h1 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
          {hasLiveStats && h1Known ? (
            // flashes with each live price tick, like the 24h change
            <>
            <span
              title={pctTitle(h1, c.pcWin?.h1 || (life1 ? `${life1} (since its first trade)` : "1h"))}
              className={`py-0.5 rounded transition-colors duration-200 ${
                flashDir === "up" ? "bg-emerald-500 text-black" : flashDir === "down" ? "bg-red-500 text-white" : ""
              }`}
            >
              {fmtPct(h1)}
            </span>
            {c.pcWin?.h1 ? <WinTag w={c.pcWin.h1} full="1h" /> : life1 && <WinTag w={life1} full="1h" life />}
            </>
          ) : (
            "—"
          )}
        </td>
      )}

      {/* Both Change 24h and exact USD price flicker together on every tick (Movers shows 1h instead) */}
      {show24 && (
      <td className="py-2.5 px-2 xl:px-3 text-left font-medium whitespace-nowrap overflow-hidden text-ellipsis">
        {hasLiveStats && h24Known ? (
          <>
          <span
            title={pctTitle(h24, c.pcWin?.h24 || (life24 ? `${life24} (since its first trade)` : "24h"))}
            className={`py-0.5 rounded transition-colors duration-200 ${
              flashDir === "up"
                ? "bg-emerald-500 text-black"
                : flashDir === "down"
                ? "bg-red-500 text-white"
                : up24
                ? "text-emerald-400"
                : "text-red-400"
            }`}
          >
            {fmtPct(h24)}
          </span>
          {c.pcWin?.h24 ? <WinTag w={c.pcWin.h24} full="24h" /> : life24 && <WinTag w={life24} full="24h" life />}
          </>
        ) : (
          <span className="text-emerald-200/30">—</span>
        )}
      </td>
      )}

      <td className="py-2.5 px-3 text-left whitespace-nowrap overflow-hidden hidden md:table-cell">
        {hasLiveStats && realAthMcap > 0 ? (
          <div
            className="flex flex-col gap-1 w-full max-w-[120px]"
            title={`${athWin ? `Highest market cap in the last ${athWin}` : "All-time high market cap"}: ${formatMoney(realAthMcap)} · now ${athRatioPct}% of it`}
          >
            <span className="flex items-baseline gap-1 min-w-0">
              <span className="font-medium text-white truncate">{formatMoney(realAthMcap)}</span>
              {athWin && <span className="text-[9px] font-bold text-emerald-200/40 shrink-0">{athWin}</span>}
              {!athWin && athRatioPct >= 97 && <span className="text-[9px] font-black text-amber-300 shrink-0">ATH</span>}
            </span>
            {/* pump.fun-style bar: how close the market cap is to its high right now */}
            <span className="relative block h-1.5 w-full rounded-full bg-emerald-950/80 overflow-hidden">
              {/* full-width bar slid left by the share still missing (transform only: it moves with every live tick) */}
              <span
                className={`ath-fill absolute inset-0 rounded-full ${
                  athRatioPct >= 97 ? "bg-gradient-to-r from-amber-400 to-yellow-300" : athRatioPct >= 60 ? "bg-gradient-to-r from-emerald-500 to-emerald-300" : athRatioPct >= 25 ? "bg-gradient-to-r from-sky-500 to-sky-300" : "bg-gradient-to-r from-red-500 to-red-400"
                }`}
                style={{ transform: `translateX(${athRatioPct - 100}%)` }}
              />
              {athSeen.current.n > 0 && <span key={athSeen.current.n} className="ath-flash absolute inset-0 rounded-full bg-gradient-to-r from-amber-300 to-yellow-200" />}
            </span>
          </div>
        ) : (
          <span className="text-emerald-200/30">—</span>
        )}
      </td>

      <td className="py-2.5 px-2 lg:px-3 text-left hidden sm:table-cell whitespace-nowrap overflow-hidden text-ellipsis font-semibold tracking-tight tabular-nums text-emerald-50 text-[14px] xl:text-[15px] 2xl:text-[17px]">
        <AgeText createdAt={createdAt} cex={addr.length < 32} id={addr} />
      </td>

      <td className="py-2.5 px-2 xl:px-3 text-left font-medium text-white hidden lg:table-cell whitespace-nowrap overflow-hidden text-ellipsis">
        {hasLiveStats && c.volume?.h24 != null && Number(c.volume.h24) > 0 ? formatMoney(c.volume.h24) : "—"}
      </td>

      {cexCols ? (
        <>
          <td className="py-2.5 px-3 text-left font-medium text-white hidden xl:table-cell whitespace-nowrap overflow-hidden text-ellipsis">
            {c.cex?.supply > 0 ? <>{compactNum(c.cex.supply)}{sym.length <= 5 && <span className="hidden min-[1800px]:inline text-emerald-200/60"> {sym}</span>}</> : <span className="text-emerald-200/30">—</span>}
          </td>
          <td className={`py-2.5 px-3 text-left font-medium hidden lg:table-cell whitespace-nowrap ${cexPct != null && cexPct > -0.5 ? "text-emerald-400" : "text-red-300"}`}>
            {/USD|DAI|EUR/.test(sym) && Math.abs(Number(c.priceUsd) - 1) < 0.05 ? <span className="text-emerald-200/50" title="Stablecoin: its all-time high was a brief price spike">Stable</span> : cexPct == null ? <span className="text-emerald-200/30">—</span> : cexPct > -0.5 ? "At ATH" : `${cexPct.toFixed(1)}%`}
          </td>
        </>
      ) : (
      <>
      <td className="py-2.5 px-3 text-left font-medium text-white hidden xl:table-cell">
        {hasLiveStats && Number(c.liquidity?.usd) > 0 ? (
          formatMoney(c.liquidity.usd)
        ) : c.onCurve || c.dexId === "pumpfun" ? (
          <span title="Still on its launchpad's bonding curve: the curve itself is the market" className="whitespace-nowrap text-[11px] sm:text-xs font-bold px-1.5 py-0.5 rounded bg-lime-500/15 text-lime-300 border border-lime-400/30">On curve</span>
        ) : (
          "—"
        )}
      </td>

      <td className="py-2.5 px-3 text-left font-medium text-white hidden lg:table-cell">
        {tx24 != null && tx24 > 0 ? tx24.toLocaleString("en-US") : <span className="text-emerald-200/30">—</span>}
      </td>
      </>
      )}

      {trade ? (
      <td className="py-2.5 pl-2 pr-3 text-right">
        {/* Sell only on coins the connected wallet holds (Spot reads its holdings: `owned`) */}
        <div className="inline-flex items-center gap-1.5">
          <button type="button" onClick={(e) => { e.stopPropagation(); if (onChart) onChart({ ...c, tradeSide: "buy" }); }} className="spot-buy" aria-label={`Buy ${sym}`}>
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Buy</span>
          </button>
          {own && (
            <button type="button" onClick={(e) => { e.stopPropagation(); if (onChart) onChart({ ...c, tradeSide: "sell" }); }} className="spot-sell" aria-label={`Sell ${sym}: you hold it`} title="You hold this coin">
              Sell
            </button>
          )}
        </div>
      </td>
      ) : (
      <td className="py-2.5 pl-2 pr-4 text-right hidden sm:table-cell">
        <div className="inline-flex items-center gap-1.5">
          {buy && (
            <button type="button" onClick={(e) => { e.stopPropagation(); if (onChart) onChart({ ...c, tradeSide: "buy" }); }} className="spot-buy" aria-label={`Buy ${sym}`}>
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Buy</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => handleCopyCa(e, addr, sym)}
            title="Copy Contract Address"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#040a07] hover:bg-emerald-500/20 border border-emerald-800/80 text-emerald-300 transition active:scale-95"
          >
            {isCopied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onChart) onChart(c);
            }}
            title="Open chart"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/40 text-emerald-300 hover:text-black transition"
          >
            <BarChart2 className="w-4 h-4" />
          </button>
        </div>
      </td>
      )}
    </tr>
  );
});

export default function CoinTable({
  list: list0 = [],
  formatMoney,
  onChart,
  watchlist = [],
  onToggleWatch,
  show1h = false,
  show24 = true,
  cexCols = false,
  trade = false, // Spot: Buy / Sell buttons instead of the copy and chart buttons
  buy = false, // Markets' Big Market Cap: a Buy button beside the copy and chart buttons
  owned = null, // Spot: the coins the connected wallet holds (Sell shows only on those)
}) {
  // a brand-new coin's row waits for its logo (logoStore.js)
  const list = useLogoGate(list0);
  const watchSet = new Set(watchlist);
  const [copiedAddr, setCopiedAddr] = useState("");
  const [toastText, setToastText] = useState("");
  const [realSparks, setRealSparks] = useState({});
  hydrateSparks();
  useEffect(() => {
    const fn = (map) => setRealSparks((prev) => ({ ...prev, ...map }));
    const dropFn = (update) => setRealSparks(update);
    SPARK_LISTENERS.add(fn);
    DROP_LISTENERS.add(dropFn);
    return () => {
      SPARK_LISTENERS.delete(fn);
      DROP_LISTENERS.delete(dropFn);
    };
  }, []);
  const [sparkW, sparkH] = useSparkSize();
  const [resolvedAges, setResolvedAges] = useState({});

  // Long lists draw only the rows near the screen (the rest are empty space of the same height),
  // so an endless list of thousands of coins scrolls as smoothly as 100 rows
  const tbodyRef = useRef(null);
  const rowHRef = useRef(52);
  const WINDOW_FROM = 150;
  const [win, setWin] = useState({ start: 0, end: 80 });
  const listLen = list.length;
  useEffect(() => {
    if (listLen <= WINDOW_FROM) return undefined;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const tb = tbodyRef.current;
      if (!tb) return;
      const rows = tb.querySelectorAll("tr[data-row]");
      if (rows.length > 4) {
        const h = (rows[rows.length - 1].getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top) / rows.length;
        if (h > 20 && h < 200) rowHRef.current = h;
      }
      const rowH = rowHRef.current;
      const top = tb.getBoundingClientRect().top;
      const first = Math.floor(-top / rowH);
      const last = Math.ceil((-top + window.innerHeight) / rowH);
      const start = Math.max(0, Math.floor((first - 40) / 20) * 20);
      const end = Math.min(listLen, Math.ceil((last + 40) / 20) * 20);
      setWin((w) => (w.start === start && w.end === end ? w : { start, end }));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [listLen]);
  const windowed = listLen > WINDOW_FROM;
  const winStart = windowed ? Math.min(win.start, Math.max(0, listLen - 1)) : 0;
  const winEnd = windowed ? Math.max(winStart, Math.min(win.end, listLen)) : listLen;
  const latestListRef = useRef(list);
  latestListRef.current = list;

  const visibleKeys = useMemo(
    () =>
      (list || [])
        .slice(0, 60)
        .map((c) => `${c?.baseToken?.address || ""}:${c?.pairAddress || ""}`)
        .join("|"),
    [list]
  );

  // Resolve exact on-chain creation timestamps for any Solana coin missing createdAt
  useEffect(() => {
    if (!visibleKeys) return;
    let cancelled = false;

    const missingAgeMints = (latestListRef.current || [])
      .slice(0, 40)
      .map((c) => ({ addr: c?.baseToken?.address || "", created: c?.createdAt }))
      .filter((x) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x.addr) && !x.created && !RESOLVED_AGES_CACHE.has(x.addr))
      .map((x) => x.addr)
      .slice(0, 30);

    if (missingAgeMints.length === 0) return;

    fetch("/api/mint-ages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mints: missingAgeMints }),
    })
      .then((r) => (r.ok ? r.json() : { ages: {} }))
      .then((d) => {
        if (cancelled) return;
        const map = d?.ages || {};
        const keys = Object.keys(map);
        if (keys.length > 0) {
          keys.forEach((k) => RESOLVED_AGES_CACHE.set(k, map[k]));
          setResolvedAges((prev) => ({ ...prev, ...map }));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [visibleKeys]);

  // Launch dates of exchange coins (CoinGecko ids), looked up and kept by the server
  const cexIdsKey = useMemo(
    () =>
      (list || [])
        .filter((c) => {
          const a = c?.baseToken?.address || "";
          if (!a || a.length >= 32 || !/^[a-z0-9-_.]+$/.test(a)) return false;
          // most rows bring their date with them
          if (c.createdAt && c.firstTrade) FIRST_TRADE_ONLY.add(a);
          return !c.createdAt;
        })
        .slice(0, 300)
        .map((c) => [c.baseToken.address, c.baseToken.symbol || "", (c.baseToken.name || "").replace(/[,|]/g, " ")].join("|"))
        .join(","),
    [list]
  );
  useEffect(() => {
    if (!cexIdsKey) return;
    let stop = false;
    let timer = null;
    const found = (id, t, first) => {
      RESOLVED_AGES_CACHE.set(id, t);
      if (first) FIRST_TRADE_ONLY.add(id);
      setResolvedAges((prev) => ({ ...prev, [id]: t }));
    };
    // dates this browser found before show at once
    const saved = savedCoinAges();
    const fromSaved = {};
    for (const x of cexIdsKey.split(",")) {
      const id = x.split("|")[0];
      const v = saved[id];
      if (v?.t && !RESOLVED_AGES_CACHE.get(id)) {
        RESOLVED_AGES_CACHE.set(id, v.t);
        if (v.first) FIRST_TRADE_ONLY.add(id);
        fromSaved[id] = v.t;
      }
    }
    if (Object.keys(fromSaved).length) setResolvedAges((prev) => ({ ...prev, ...fromSaved }));
    let browserAsked = false;
    const ask = () => {
      const coins = cexIdsKey
        .split(",")
        .map((x) => {
          const [id, symbol, name] = x.split("|");
          return { id, symbol, name };
        })
        .filter((c) => !RESOLVED_AGES_CACHE.has(c.id))
        .slice(0, 150);
      if (!coins.length) return;
      fetch("/api/coin-ages", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ coins }) })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (stop || !d) return;
          const got = {};
          for (const [id, t] of Object.entries(d.ages || {})) {
            const v = Number(t) > 0 ? Number(t) : 0; // 0 = no source publishes a launch date
            RESOLVED_AGES_CACHE.set(id, v);
            if (v && (d.firstTrade || []).includes(id)) FIRST_TRADE_ONLY.add(id);
            got[id] = v;
          }
          if (Object.keys(got).length) setResolvedAges((prev) => ({ ...prev, ...got }));
          // what the server couldn't find (yet), this browser looks up itself, with its own free allowance
          if (!browserAsked) {
            browserAsked = true;
            const missing = coins.filter((c) => !(Number(d.ages?.[c.id]) > 0));
            if (missing.length) lookupCoinAgesInBrowser(missing, found);
          }
          if (d.pending > 0) timer = setTimeout(ask, 6000);
        })
        .catch(() => {
          if (!stop) timer = setTimeout(ask, 30000);
        });
    };
    ask();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [cexIdsKey]);

  // Real prices seen live this session (a line for rows with no history yet)
  useEffect(() => {
    for (const c of list) {
      const addr = c?.baseToken?.address;
      const p = Number(c?.priceUsd || 0);
      if (!addr || p <= 0) continue;
      const hist = LIVE_TICK_HISTORY.get(addr) || [];
      if (hist.length === 0 || hist[hist.length - 1][1] !== p) {
        const t = Math.floor(Date.now() / 1000);
        if (hist.length && hist[hist.length - 1][0] >= t) hist[hist.length - 1] = [t, p];
        else hist.push([t, p]);
        if (hist.length > 900) hist.shift();
        LIVE_TICK_HISTORY.set(addr, hist);
      }
    }
  }, [list]);

  // Poll every 15s: the server fills its queue in the background
  const [sparkTick, setSparkTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") setSparkTick((t) => t + 1);
    }, 5000);
    return () => clearInterval(id);
  }, []);

  // The charts of the rows on screen, sent ahead by the server (only those it already holds): tapping one of
  // these coins draws its chart at once
  useEffect(() => {
    const seen = (latestListRef.current || []).filter((c) => c?.baseToken?.address && isOnScreen(c.baseToken.address)).slice(0, 24);
    if (!seen.length) return;
    requestCharts(
      seen.map((c) => {
        const addr = c.baseToken.address;
        const chain = coinChain(c);
        return { addr, pair: c.pairAddress && c.pairAddress !== addr ? c.pairAddress : "", chain, cg: chain ? "" : c.cgId || "", born: toMs(c.createdAt || RESOLVED_AGES_CACHE.get(addr)) || 0 };
      })
    );
  }, [sparkTick, visibleKeys]);

  // Load real 24h lines for EVERY row on the page via server-cached /api/sparklines
  useEffect(() => {
    if (!visibleKeys) return;
    let cancelled = false;

    const candidates = (latestListRef.current || [])
      .filter((c) => {
        const addr = c?.baseToken?.address || "";
        if (!addr || Number(c?.priceUsd || 0) <= 0) return false;
        const cached = SPARKLINE_CACHE.get(addr);
        // Lines grow every minute on the server, so refresh them every 60s; a coin under an hour old on
        // screen every 15 s (the server re-reads its newest trades every 30 s and adds the robot's on-chain
        // reads, so its whole short life is drawn in fine detail)
        const born = toMs(c.createdAt || RESOLVED_AGES_CACHE.get(addr));
        const young = born > 0 && Date.now() - born < 3600000 && isOnScreen(addr);
        return !cached || Date.now() - cached.ts > (young ? 14000 : 60000);
      })
      .map((c) => ({
        addr: c.baseToken.address,
        sym: c.baseToken?.symbol || "",
        pair: SERVER_POOL.get(c.baseToken.address) || c.pairAddress || "",
        row: c.pairAddress && c.pairAddress !== c.baseToken.address ? c.pairAddress : "",
        chain: coinChain(c),
        created: toMs(c.createdAt || RESOLVED_AGES_CACHE.get(c.baseToken.address)),
      }));
    const createdOf = new Map(candidates.map((x) => [x.addr, x.created]));

    if (candidates.length === 0) return;

    (async () => {
      try {
        const res = await fetch("/api/sparklines", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            // the server records Solana coins and exchange-listed coins; a coin on another chain gets the real
            // prices the all-chains robot read from its main pool (its earlier hours load in the browser)
            items: [
              ...[...candidates.filter((x) => isOnScreen(x.addr)), ...candidates.filter((x) => !isOnScreen(x.addr))]
                .filter((x) => x.chain === "solana" || x.chain === "")
                // row/born: the chart robot gets the coin page's chart (that pool) ready for the top rows
                // vis: on this visitor's screen now (a young coin there gets its newest trades read every 30 s)
                .map(({ addr, sym, pair, row, created }) => ({ addr, sym, pair, row, born: created || 0, vis: isOnScreen(addr) ? 1 : 0 }))
                .slice(0, 120),
              ...[...candidates.filter((x) => isOnScreen(x.addr)), ...candidates.filter((x) => !isOnScreen(x.addr))]
                .filter((x) => x.chain && x.chain !== "solana")
                .map(({ addr, sym, pair, chain, created }) => ({ addr, sym, pair, chain, born: created || 0, vis: isOnScreen(addr) ? 1 : 0 }))
                .slice(0, 40),
            ],
          }),
        });
        // applied even if the list changed meanwhile: the lines are real and already here
        if (res.ok) {
          const json = await res.json();
          const map = json?.sparks || {};
          applyDrops(json?.drop, setRealSparks);
          Object.entries(json?.pools || {}).forEach(([k, v]) => SERVER_POOL.set(k, v));
          (json?.partial || []).forEach((k) => PARTIAL.add(k));
          Object.keys(map).forEach((k) => {
            if (!(json?.partial || []).includes(k)) PARTIAL.delete(k);
            map[k] = withEarlierHours(k, map[k]);
          });
          const keys = Object.keys(map);
          if (keys.length > 0) {
            keys.forEach((k) => SPARKLINE_CACHE.set(k, { pts: map[k], ts: Date.now() }));
            setRealSparks((prev) => ({ ...prev, ...map }));
            rememberSparks(map);
          }
          // New pump.fun coins on screen with no line yet: ask again at once, and the server
          // reads their newest real trades while answering (a few seconds at most)
          const noLine = candidates
            .filter((x) => x.chain === "solana" && !map[x.addr] && !SPARKLINE_CACHE.get(x.addr)?.pts?.length && isOnScreen(x.addr))
            .slice(0, 16);
          if (noLine.length && !cancelled) {
            fetch("/api/sparklines", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ fill: true, items: noLine.map(({ addr, sym, pair }) => ({ addr, sym, pair })) }),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((j) => {
                const got = j?.sparks || {};
                applyDrops(j?.drop, setRealSparks);
                Object.entries(j?.pools || {}).forEach(([k, v]) => SERVER_POOL.set(k, v));
                if (!Object.keys(got).length) return;
                Object.entries(got).forEach(([k, pts]) => SPARKLINE_CACHE.set(k, { pts, ts: Date.now() }));
                setRealSparks((prev) => ({ ...prev, ...got }));
                rememberSparks(got);
              })
              .catch(() => {});
          }
        }
      } catch {}
      if (cancelled) return;

      // Rows on screen with no line, or only the last few minutes of one: this browser asks
      // GeckoTerminal for the full day itself (each visitor has their own request allowance)
      // A line that starts long after the coin's 24h window (or its launch) begins is missing
      // real hours: e.g. a coin up 1,000% today drawn from only its last 30 minutes looks flat
      const shortCover = (addr) => {
        const pts = SPARKLINE_CACHE.get(addr)?.pts;
        if (!pts?.length) return true;
        const want = Math.max(Date.now() / 1000 - 86400, (createdOf.get(addr) || 0) / 1000);
        return Number(pts[0][0]) - want > 45 * 60;
      };
      // Only lines that really miss hours: a coin whose recorded line already starts at its
      // launch (most New coins) needs no extra fetch, which keeps the queue short and fast
      const needDay = (addr) => {
        if (BROWSER_DAY.has(addr)) return false;
        if (!SPARKLINE_CACHE.has(addr)) return true;
        if (longestHole(SPARKLINE_CACHE.get(addr)?.pts) > 20 * 60) return true;
        return createdOf.get(addr) ? shortCover(addr) : PARTIAL.has(addr) || shortCover(addr);
      };
      const stale = candidates
        .filter((x) => x.chain && gtNetworkOf(x.chain) && needDay(x.addr) && isOnScreen(x.addr))
        .map((x) => ({ ...x, net: gtNetworkOf(x.chain), bare: !SPARKLINE_CACHE.get(x.addr)?.pts?.length }));
      if (stale.length > 0) {
        queueBrowserSparks(stale, needDay, (addr, pts, pool) => {
          BROWSER_DAY.set(addr, pts);
          BROWSER_POOL.set(addr, pool);
          // Share the real candles so the server can draw this coin's full day for every visitor
          if (pool && pts.length >= 40) {
            fetch("/api/sparklines", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ items: [], share: [{ addr, pool, pts }] }),
            }).catch(() => {});
          }
          const line = withEarlierHours(addr, SPARKLINE_CACHE.get(addr)?.pts || []);
          SPARKLINE_CACHE.set(addr, { pts: line, ts: SPARKLINE_CACHE.get(addr)?.ts || Date.now() });
          setRealSparks((prev) => ({ ...prev, [addr]: line }));
          rememberSparks({ [addr]: line });
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visibleKeys, sparkTick]);

  // Stable handlers, so memoized rows don't re-render when the parent does
  const fmtRef = useRef(formatMoney);
  fmtRef.current = formatMoney;
  const fmt = useCallback((n) => fmtRef.current(n), []);
  const chartRef = useRef(onChart);
  chartRef.current = onChart;
  const chartCb = useCallback((c) => chartRef.current && chartRef.current(c), []);
  const watchRef = useRef(onToggleWatch);
  watchRef.current = onToggleWatch;
  const watchCb = useCallback((a) => watchRef.current && watchRef.current(a), []);

  const handleCopyCa = useCallback((e, addr, sym) => {
    e.preventDefault();
    e.stopPropagation();
    if (!addr) return;
    copyTextUniversal(addr);
    setCopiedAddr(addr);
    setToastText(`Copied ${sym ? `$${sym} ` : ""}CA: ${addr}`);
    setTimeout(() => {
      setCopiedAddr("");
      setToastText("");
    }, 2000);
  }, []);

  return (
    <>
      {toastText && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-emerald-500 text-black font-black text-xs px-4 py-2 rounded-full shadow-2xl flex items-center gap-1.5">
          <Check className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[280px] sm:max-w-md">{toastText}</span>
        </div>
      )}

      <p className="md:hidden flex items-center justify-end gap-1 text-[11px] font-bold text-emerald-300/70 mb-1 pr-1">Swipe the table <span className="ctm-hint">→</span> for every column</p>
      <div className="ctm-wrap bg-[#08130e] border border-emerald-900/60 rounded-xl overflow-x-auto shadow-xl overscroll-x-contain">
        <table className="ctm w-full table-fixed text-left border-collapse text-[13px] sm:text-[15px] 2xl:text-[17px]">
          <thead>
            <tr className="border-b border-emerald-900/60 text-[12px] sm:text-[14px] 2xl:text-[15px] font-medium text-emerald-200/55 bg-[#050d0a] whitespace-nowrap">
              <th data-col="star" className="ctm-c1 py-3 pl-2 sm:pl-4 pr-1 w-[30px] sm:w-[4%]"></th>
              <th data-col="coin" className={`ctm-c2 py-2.5 px-3 font-medium w-[48%] ${trade ? "sm:w-[22%] md:w-[18%]" : show1h && show24 ? "sm:w-[22%] md:w-[15%]" : "sm:w-[22%]"}`}>Coin</th>
              <th data-col="spark" className={`py-2.5 px-3 font-medium hidden sm:table-cell ${trade ? "w-[10%]" : "w-[11%]"}`}>Last 24h</th>
              <th data-col="mcap" className="py-2.5 px-3 font-medium w-[24%] sm:w-[8.5%]">Market cap</th>
              {show1h && (
                <th data-col="pct" className={`py-2.5 px-3 font-medium w-[22%] sm:w-[8.5%] ${show24 ? "hidden md:table-cell" : ""}`}><span className="sm:hidden">1h</span><span className="hidden sm:inline">Change 1h</span></th>
              )}
              {show24 && (
                <th data-col="pct" className="py-2.5 px-3 font-medium w-[22%] sm:w-[8.5%]"><span className="sm:hidden">24h</span><span className="hidden sm:inline">Change 24h</span></th>
              )}
              <th data-col="ath" className="py-2.5 px-3 font-medium hidden md:table-cell w-[9%]" title="All-time high market cap, and how close the coin is to it now">ATH</th>
              <th data-col="age" className={`py-2.5 px-2 lg:px-3 font-medium hidden sm:table-cell ${trade ? "w-[7.5%]" : "w-[7.5%]"}`}>Age</th>
              <th data-col="vol" className="py-2.5 px-3 font-medium hidden lg:table-cell w-[8%]">Volume 24h</th>
              <th data-col="liq" className="py-2.5 px-3 font-medium hidden xl:table-cell w-[8.5%]">{cexCols ? <span title="Coins in circulation (CoinGecko)">Supply</span> : "Liquidity"}</th>
              <th data-col="tx" className="py-2.5 px-3 font-medium hidden lg:table-cell w-[7.5%]">{cexCols ? <span title="How far the price is below its all-time high (CoinGecko)">From ATH</span> : "Trades 24h"}</th>
              {trade ? <th data-col="trade" className="py-3 pl-2 pr-3 font-medium text-right w-[128px]">Trade</th> : <th data-col={buy ? "buybtn" : "btn"} className={`py-3 pl-2 pr-4 font-medium text-right hidden sm:table-cell ${buy ? "w-[170px]" : "w-[92px]"}`}>{buy ? "Trade" : "Chart"}</th>}
            </tr>
          </thead>
          <tbody ref={tbodyRef} className="divide-y divide-emerald-950/70">
            {winStart > 0 && <tr aria-hidden="true" style={{ height: winStart * rowHRef.current }}><td colSpan={13} /></tr>}
            {(() => { const seenKeys = new Set(); return list.slice(winStart, winEnd).map((c, i) => {
              const idx = winStart + i;
              const addr = c.baseToken?.address || String(idx);
              // Stable key per coin: re-sorting moves rows instead of rebuilding them
              const rowKey = seenKeys.has(addr) ? `${addr}_${idx}` : addr;
              seenKeys.add(addr);
              const isSolMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
              return (
                <CoinRow
                  key={rowKey}
                  c={c}
                  idx={c.baseToken?.address ? 0 : idx}
                  show1h={show1h}
                  show24={show24}
                  cexCols={cexCols}
                  trade={trade}
                  buy={buy}
                  own={Boolean(trade && owned?.has(addr))}
                  isWatched={watchSet.has(addr)}
                  isCopied={copiedAddr === addr}
                  createdAt={c.createdAt || resolvedAges[addr] || RESOLVED_AGES_CACHE.get(addr) || (resolvedAges[addr] === 0 || RESOLVED_AGES_CACHE.get(addr) === 0 ? 0 : null)}
                  sparkBase={
                    realSparks[addr] ||
                    SPARKLINE_CACHE.get(addr)?.pts ||
                    (!isSolMint && Array.isArray(c.sparkline) && c.sparkline.length >= 4 ? c.sparkline : null)
                  }
                  formatMoney={fmt}
                  onChart={chartCb}
                  onToggleWatch={watchCb}
                  onCopy={handleCopyCa}
                  sparkW={sparkW}
                  sparkH={sparkH}
                />
              );
            }); })()}
            {winEnd < listLen && <tr aria-hidden="true" style={{ height: (listLen - winEnd) * rowHRef.current }}><td colSpan={13} /></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
