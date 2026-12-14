"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Star, BarChart2, BadgeCheck, Copy, Check } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { gradeCoin } from "./coinGrader";
import { formatExactPrice } from "./chartHelpers";
import { queueBrowserSparks, watchRow, isOnScreen } from "./browserSparklines";
import { coinChain, gtNetworkOf, chainLabel } from "./chains";

const SPARKLINE_CACHE = new Map();
const PARTIAL = new Set(); // server line holds only recently recorded prices so far
const BROWSER_DAY = new Map(); // addr -> full-day [[t,c]] this browser fetched itself

// Real earlier hours (fetched by this browser) + the server's recorded recent prices
function withEarlierHours(addr, serverPts) {
  const day = BROWSER_DAY.get(addr);
  if (!day?.length) return serverPts;
  if (!serverPts?.length) return day;
  const first = serverPts[0][0];
  const earlier = day.filter(([t]) => t < first - 30);
  return earlier.length ? [...earlier, ...serverPts] : serverPts.length >= day.length ? serverPts : day;
}
const LIVE_TICK_HISTORY = new Map();
const RESOLVED_AGES_CACHE = new Map();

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
  if (!createdAt) return isGlobalSpot ? "1y+" : "—";
  const ts = typeof createdAt === "number" ? createdAt : Date.parse(createdAt);
  if (!ts || Number.isNaN(ts)) return isGlobalSpot ? "1y+" : "—";
  const diffSec = Math.max(1, Math.floor((nowTs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo`;
  return `${Math.floor(diffDays / 365)}y`;
}

// Pump.fun-style "Last 24h" line: dense real 5m closes, thin jagged stroke, soft fade fill
export function InteractiveMiniSparkline({ points, times, up }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const uid = "spk" + useId().replace(/[^a-zA-Z0-9]/g, "");

  if (!Array.isArray(points) || points.length < 2) {
    return (
      <div className="relative w-[160px] h-[52px] overflow-hidden rounded-md" aria-label="Loading real 24h prices">
        <svg width="160" height="52" viewBox="0 0 160 52" className="absolute inset-0 opacity-20">
          <path d="M0 34 L20 30 L36 36 L52 24 L70 28 L88 18 L104 26 L122 20 L140 27 L160 16" fill="none" stroke="#34d399" strokeWidth="1.2" strokeDasharray="3 3" />
        </svg>
        <div className="absolute inset-0 spark-shimmer bg-gradient-to-r from-transparent via-emerald-400/10 to-transparent" />
      </div>
    );
  }

  const w = 160;
  const h = 52;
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
  const linePath = coordsArr.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
  const sparse = coordsArr.length <= 24; // few real prices: mark each one

  // Baseline = the real price at the start of the window (24h ago): green above it, red below
  const base = points[0];
  const baseY = toY(base);
  const areaPath = `${linePath}L${w} ${baseY.toFixed(1)}L0 ${baseY.toFixed(1)}Z`;
  const GREEN = "#22c55e";
  const RED = "#ef4444";
  const color = up ? GREEN : RED;
  const last = coordsArr[coordsArr.length - 1];
  const activePt = hoverIdx !== null ? coordsArr[hoverIdx] : null;
  const pctVsStart = (v) => (base > 0 ? ((v - base) / base) * 100 : 0);
  const hi = coordsArr[iMax];
  const lo = coordsArr[iMin];
  const showExtremes = span > 0 && iMax !== coordsArr.length - 1 && iMin !== coordsArr.length - 1;

  return (
    <div
      className="relative inline-block select-none cursor-crosshair"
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
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.38" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`${uid}r`} x1="0" y1={baseY} x2="0" y2={h} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={RED} stopOpacity="0.02" />
            <stop offset="100%" stopColor={RED} stopOpacity="0.38" />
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

        {/* The real line, two-tone around the start price */}
        <g clipPath={`url(#${uid}a)`}>
          <path d={linePath} pathLength="1" className="spark-draw" fill="none" stroke={GREEN} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
        </g>
        <g clipPath={`url(#${uid}b)`}>
          <path d={linePath} pathLength="1" className="spark-draw" fill="none" stroke={RED} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
        </g>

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

        {!activePt && (
          <>
            <circle cx={last.x} cy={last.y} r="2.2" fill={color} className="spark-ping" />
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
              {new Date(activePt.t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default function CoinTable({
  list = [],
  formatMoney,
  onChart,
  watchlist = [],
  onToggleWatch,
  show1h = false,
}) {
  const watchSet = new Set(watchlist);
  const [copiedAddr, setCopiedAddr] = useState("");
  const [toastText, setToastText] = useState("");
  const [realSparks, setRealSparks] = useState({});
  const [resolvedAges, setResolvedAges] = useState({});
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [priceFlashes, setPriceFlashes] = useState({});
  const prevPricesRef = useRef({});
  const latestListRef = useRef(list);
  latestListRef.current = list;

  // Live 1-second clock so ages like 14s -> 15s -> 16s tick in real time
  useEffect(() => {
    const clock = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        setNowTs(Date.now());
      }
    }, 1000);
    return () => clearInterval(clock);
  }, []);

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

  // Trigger crisp 450ms green/red flicker whenever a coin's exact price or growth rate changes
  useEffect(() => {
    const now = Date.now();
    const updates = {};
    let changed = false;

    for (const c of list) {
      const addr = c?.baseToken?.address;
      const p = Number(c?.priceUsd || 0);
      if (!addr || p <= 0) continue;

      const hist = LIVE_TICK_HISTORY.get(addr) || [];
      if (hist.length === 0 || hist[hist.length - 1] !== p) {
        hist.push(p);
        if (hist.length > 36) hist.shift();
        LIVE_TICK_HISTORY.set(addr, hist);
      }

      const prevP = prevPricesRef.current[addr];
      if (prevP && prevP !== p) {
        updates[addr] = { dir: p > prevP ? "up" : "down", until: now + 450 };
        changed = true;
      }
      prevPricesRef.current[addr] = p;
    }

    if (changed) {
      setPriceFlashes((prev) => ({ ...prev, ...updates }));
    }
  }, [list]);

  // Guaranteed flash reset sweep every 120ms so price & growth badges always return to normal
  useEffect(() => {
    if (Object.keys(priceFlashes).length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setPriceFlashes((prev) => {
        let expiredAny = false;
        const next = {};
        for (const [addr, info] of Object.entries(prev)) {
          if (info && info.until > now) {
            next[addr] = info;
          } else {
            expiredAny = true;
          }
        }
        return expiredAny ? next : prev;
      });
    }, 120);
    return () => clearInterval(timer);
  }, [priceFlashes]);

  // Poll every 15s: the server fills its queue in the background
  const [sparkTick, setSparkTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") setSparkTick((t) => t + 1);
    }, 8000);
    return () => clearInterval(id);
  }, []);

  // Load real 24h lines for EVERY row on the page via server-cached /api/sparklines
  useEffect(() => {
    if (!visibleKeys) return;
    let cancelled = false;

    const candidates = (latestListRef.current || [])
      .filter((c) => {
        const addr = c?.baseToken?.address || "";
        if (!addr || Number(c?.priceUsd || 0) <= 0) return false;
        const cached = SPARKLINE_CACHE.get(addr);
        // Lines grow every minute on the server, so refresh them every 60s
        return !cached || Date.now() - cached.ts > 60000;
      })
      .map((c) => ({
        addr: c.baseToken.address,
        sym: c.baseToken?.symbol || "",
        pair: c.pairAddress || "",
        chain: coinChain(c),
      }));

    if (candidates.length === 0) return;

    (async () => {
      try {
        const res = await fetch("/api/sparklines", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            // the server records Solana coins and exchange-listed coins; other chains load in the browser
            items: [...candidates.filter((x) => isOnScreen(x.addr)), ...candidates.filter((x) => !isOnScreen(x.addr))]
              .filter((x) => x.chain === "solana" || x.chain === "")
              .map(({ addr, sym, pair }) => ({ addr, sym, pair }))
              .slice(0, 120),
          }),
        });
        if (res.ok && !cancelled) {
          const json = await res.json();
          const map = json?.sparks || {};
          (json?.partial || []).forEach((k) => PARTIAL.add(k));
          Object.keys(map).forEach((k) => {
            if (!(json?.partial || []).includes(k)) PARTIAL.delete(k);
            map[k] = withEarlierHours(k, map[k]);
          });
          const keys = Object.keys(map);
          if (keys.length > 0) {
            keys.forEach((k) => SPARKLINE_CACHE.set(k, { pts: map[k], ts: Date.now() }));
            setRealSparks((prev) => ({ ...prev, ...map }));
          }
        }
      } catch {}
      if (cancelled) return;

      // Rows on screen with no line, or only the last few minutes of one: this browser asks
      // GeckoTerminal for the full day itself (each visitor has their own request allowance)
      const needDay = (addr) => !BROWSER_DAY.has(addr) && (!SPARKLINE_CACHE.has(addr) || PARTIAL.has(addr));
      const stale = candidates
        .filter((x) => x.chain && gtNetworkOf(x.chain) && needDay(x.addr) && isOnScreen(x.addr))
        .map((x) => ({ ...x, net: gtNetworkOf(x.chain) }));
      if (stale.length > 0) {
        queueBrowserSparks(stale, needDay, (addr, pts) => {
          BROWSER_DAY.set(addr, pts);
          const line = withEarlierHours(addr, SPARKLINE_CACHE.get(addr)?.pts || []);
          SPARKLINE_CACHE.set(addr, { pts: line, ts: SPARKLINE_CACHE.get(addr)?.ts || Date.now() });
          setRealSparks((prev) => ({ ...prev, [addr]: line }));
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visibleKeys, sparkTick]);

  const handleCopyCa = (e, addr, sym) => {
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
  };

  return (
    <>
      {toastText && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-emerald-500 text-black font-black text-xs px-4 py-2 rounded-full shadow-2xl flex items-center gap-1.5">
          <Check className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[280px] sm:max-w-md">{toastText}</span>
        </div>
      )}

      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl overflow-x-auto shadow-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-emerald-900/60 text-[10px] uppercase tracking-wider text-emerald-200/55 bg-[#050d0a]">
              <th className="py-2.5 pl-3 pr-1 w-8"></th>
              <th className="py-2.5 px-2">Coin</th>
              <th className="py-2.5 px-2">Last 24h</th>
              <th className="py-2.5 px-2 text-right">Market Cap</th>
              {show1h && <th className="py-2.5 px-2 text-right hidden sm:table-cell">1H</th>}
              <th className="py-2.5 px-2 text-right">Change 24h</th>
              <th className="py-2.5 px-2 text-right hidden md:table-cell">24H High</th>
              <th className="py-2.5 px-2 text-center hidden sm:table-cell">Age</th>
              <th className="py-2.5 px-2 text-right hidden lg:table-cell">Volume 24h</th>
              <th className="py-2.5 px-2 text-right hidden xl:table-cell">Liquidity</th>
              <th className="py-2.5 pl-2 pr-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-950/70">
            {list.map((c, idx) => {
              const addr = c.baseToken?.address || String(idx);
              const sym = c.baseToken?.symbol || "SPL";
              const name = c.baseToken?.name || sym;
              const price = Number(c.priceUsd || 0);
              const mcap = Number(c.marketCap || c.fdv || 0);
              const h1Known = c.priceChange?.h1 != null; // null = no real 1h figure from the source
              const h1 = Number(c.priceChange?.h1 || 0);
              const h24Known = c.priceChange?.h24 != null && Number.isFinite(Number(c.priceChange.h24)) && Number(c.priceChange.h24) > -100;
              const h24 = h24Known ? Number(c.priceChange.h24) : 0;
              const hasLiveStats = price > 0;
              const up24 = h24 >= 0;
              const isWatched = watchSet.has(addr);
              const isCopied = copiedAddr === addr;
              const flashDir = priceFlashes[addr]?.dir;
              const rating = gradeCoin(c);

              const effectiveCreatedAt = c.createdAt || resolvedAges[addr] || RESOLVED_AGES_CACHE.get(addr) || null;
              const ageText = formatAge(effectiveCreatedAt, nowTs, addr.length < 32);

              // Only real price history: API candles, or real prices observed live in this session
              const liveTicks = LIVE_TICK_HISTORY.get(addr) || [];
              const mergedTickSeries = liveTicks.length >= 12 ? liveTicks : [];

              // 1. Real 24h candles fetched for this exact address
              // 2. CoinGecko 24h line (global coins only - Solana tickers can collide with other coins)
              // 3. Real prices observed live this session
              const isSolMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
              const baseSeries =
                realSparks[addr] ||
                SPARKLINE_CACHE.get(addr)?.pts ||
                (!isSolMint && Array.isArray(c.sparkline) && c.sparkline.length >= 4 ? c.sparkline : null) ||
                (mergedTickSeries.length >= 2 ? mergedTickSeries : null);
              // Server lines are [unixSec, close] pairs; older sources are plain prices
              const timed = Array.isArray(baseSeries) && Array.isArray(baseSeries[0]);
              let seriesVals = Array.isArray(baseSeries) ? (timed ? baseSeries.map((p) => p[1]) : baseSeries) : [];
              let seriesTimes = timed ? baseSeries.map((p) => p[0]) : null;
              // End the line exactly at the live price shown in the row
              if (seriesVals.length >= 2 && price > 0 && seriesVals.at(-1) !== price) {
                seriesVals = [...seriesVals, price];
                if (seriesTimes) seriesTimes = [...seriesTimes, Math.max(seriesTimes.at(-1) + 1, Math.floor(nowTs / 1000))];
              }
              const realSeries = seriesVals.length >= 2 ? seriesVals : null;
              const seriesUp = realSeries ? realSeries.at(-1) >= realSeries[0] : up24;

              const observedMaxPrice = Array.isArray(realSeries) && realSeries.length > 0
                ? Math.max(...realSeries, price)
                : price;
              const realAthMcap = mcap > 0 && price > 0 ? mcap * (observedMaxPrice / price) : 0;
              const athRatioPct = realAthMcap > 0 ? Math.min(100, Math.max(12, Math.round((mcap / realAthMcap) * 100))) : 0;

              return (
                <tr
                  key={`${addr}_${idx}`}
                  onClick={() => onChart && onChart(c)}
                  className={`cursor-pointer transition-colors duration-200 group ${
                    flashDir === "up"
                      ? "bg-emerald-500/12"
                      : flashDir === "down"
                      ? "bg-red-500/12"
                      : "hover:bg-emerald-950/35"
                  }`}
                >
                  <td
                    className="py-2.5 pl-3 pr-1"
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

                  <td className="py-2.5 px-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TokenLogo src={c.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-9 h-9 rounded-lg text-xs" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-white group-hover:text-emerald-300 truncate max-w-[125px] sm:max-w-[175px]">
                            {name}
                          </span>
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
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-200/65">
                          <span>${sym}</span>
                          <span>•</span>
                          <span
                            className={`font-bold px-1 rounded transition-colors duration-200 ${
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
                          {addr.length >= 32 && (
                            <button
                              type="button"
                              onClick={(e) => handleCopyCa(e, addr, sym)}
                              title="Copy Contract Address"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#040a07] hover:bg-emerald-500/20 border border-emerald-900/70 text-emerald-300 font-sans font-bold text-[9px] ml-0.5 active:scale-95"
                            >
                              {isCopied ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                              <span>{isCopied ? "Copied" : `${addr.slice(0, 4)}..${addr.slice(-4)}`}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="py-2.5 px-2" data-addr={addr} ref={watchRow}>
                    <InteractiveMiniSparkline points={realSeries} times={realSeries ? seriesTimes : null} up={seriesUp} />
                  </td>

                  <td className="py-2.5 px-2 text-right font-black text-white font-mono">
                    {hasLiveStats && mcap > 0 ? formatMoney(mcap) : "—"}
                  </td>

                  {show1h && (
                    <td className={`py-2.5 px-2 text-right font-bold font-mono hidden sm:table-cell ${h1 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {hasLiveStats && h1Known ? `${h1 >= 0 ? "+" : ""}${h1.toFixed(1)}%` : "—"}
                    </td>
                  )}

                  {/* Both Change 24h and exact USD price flicker together on every tick */}
                  <td className="py-2.5 px-2 text-right font-black font-mono">
                    {hasLiveStats && h24Known ? (
                      <span
                        title={h24 >= 1000 ? `${h24.toLocaleString("en-US", { maximumFractionDigits: 1 })}% in 24h (×${(1 + h24 / 100).toLocaleString("en-US", { maximumFractionDigits: 1 })})` : undefined}
                        className={`px-1.5 py-0.5 rounded transition-colors duration-200 ${
                          flashDir === "up"
                            ? "bg-emerald-500 text-black"
                            : flashDir === "down"
                            ? "bg-red-500 text-white"
                            : up24
                            ? "text-emerald-400"
                            : "text-red-400"
                        }`}
                      >
                        {`${up24 ? "+" : ""}${h24.toLocaleString("en-US", { maximumFractionDigits: Math.abs(h24) >= 100 ? 0 : 1 })}%`}
                        {h24 >= 1000 && <span className="ml-1 text-[9px] opacity-80">×{(1 + h24 / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>}
                      </span>
                    ) : (
                      <span className="text-emerald-200/30">—</span>
                    )}
                  </td>

                  <td className="py-2.5 px-2 text-right hidden md:table-cell">
                    {hasLiveStats && realAthMcap > 0 ? (
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="w-12 h-1.5 bg-emerald-950 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${athRatioPct >= 85 ? "bg-emerald-400" : "bg-sky-400"}`}
                            style={{ width: `${athRatioPct}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold text-white/90">{formatMoney(realAthMcap)}</span>
                      </div>
                    ) : (
                      <span className="text-emerald-200/30 font-mono">—</span>
                    )}
                  </td>

                  <td className="py-2.5 px-2 text-center font-mono text-[11px] text-emerald-200/75 hidden sm:table-cell">
                    {ageText}
                  </td>

                  <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden lg:table-cell">
                    {hasLiveStats && c.volume?.h24 != null && Number(c.volume.h24) > 0 ? formatMoney(c.volume.h24) : "—"}
                  </td>

                  <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden xl:table-cell">
                    {hasLiveStats && Number(c.liquidity?.usd) > 0 ? (
                      formatMoney(c.liquidity.usd)
                    ) : c.onCurve || c.dexId === "pumpfun" ? (
                      <span title="Still on pump.fun's bonding curve: the curve itself is the market" className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-lime-500/15 text-lime-300 border border-lime-400/30">Bonding curve</span>
                    ) : (
                      "—"
                    )}
                  </td>

                  <td className="py-2.5 pl-2 pr-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => handleCopyCa(e, addr, sym)}
                        title="Copy Contract Address"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] hover:bg-emerald-500/20 border border-emerald-800/80 text-emerald-300 font-black text-[10px] transition active:scale-95"
                      >
                        {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{isCopied ? "Copied" : "CA"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onChart) onChart(c);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/40 text-emerald-300 hover:text-black font-black text-[10px] transition"
                      >
                        <BarChart2 className="w-3 h-3" />
                        <span>Chart</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
