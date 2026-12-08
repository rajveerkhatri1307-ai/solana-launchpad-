"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Star, BarChart2, BadgeCheck, Copy, Check } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { gradeCoin } from "./coinGrader";
import { formatExactPrice } from "./chartHelpers";

const SPARKLINE_CACHE = new Map();
const LIVE_TICK_HISTORY = new Map();
const IN_FLIGHT_KEYS = new Set();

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

function formatAge(createdAt) {
  if (!createdAt) return "—";
  const ts = typeof createdAt === "number" ? createdAt : Date.parse(createdAt);
  if (!ts || Number.isNaN(ts)) return "—";
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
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

function getFallbackSeries(coin) {
  const now = Number(coin?.priceUsd || 0);
  if (!now || now <= 0) return null;

  const h24 = Number(coin?.priceChange?.h24);
  const h6 = Number(coin?.priceChange?.h6);
  const h1 = Number(coin?.priceChange?.h1);
  const m5 = Number(coin?.priceChange?.m5);

  const pts = [];
  if (Number.isFinite(h24) && h24 > -99.9) pts.push(now / (1 + h24 / 100));
  if (Number.isFinite(h6) && h6 > -99.9) pts.push(now / (1 + h6 / 100));
  if (Number.isFinite(h1) && h1 > -99.9) pts.push(now / (1 + h1 / 100));
  if (Number.isFinite(m5) && m5 > -99.9) pts.push(now / (1 + m5 / 100));
  pts.push(now);

  return pts.length >= 2 ? pts : null;
}

function InteractiveMiniSparkline({ points, up }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!Array.isArray(points) || points.length < 2) {
    return <span className="text-[10px] text-emerald-200/30 font-mono">—</span>;
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 104;
  const h = 30;

  const coordsArr = points.map((v, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 4) - 2;
    return { x, y, v };
  });

  const polylinePts = coordsArr.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaCoords = `0,${h} ${polylinePts} ${w},${h}`;
  const strokeColor = up ? "#4ade80" : "#f87171";
  const activePt = hoverIdx !== null ? coordsArr[hoverIdx] : null;

  return (
    <div
      className="relative inline-block select-none"
      onMouseLeave={() => setHoverIdx(null)}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = Math.max(0, Math.min(w, e.clientX - rect.left));
        const idx = Math.round((relX / w) * (coordsArr.length - 1));
        setHoverIdx(idx);
      }}
    >
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
        <polygon fill={up ? "rgba(74,222,128,0.14)" : "rgba(248,113,113,0.14)"} points={areaCoords} />
        <polyline fill="none" stroke={strokeColor} strokeWidth="1.55" strokeLinejoin="round" points={polylinePts} />
        {activePt && (
          <>
            <line x1={activePt.x} y1={0} x2={activePt.x} y2={h} stroke="rgba(255,255,255,0.35)" strokeWidth="1" strokeDasharray="2 2" />
            <circle cx={activePt.x} cy={activePt.y} r="2.8" fill={strokeColor} stroke="#040a07" strokeWidth="1" />
          </>
        )}
      </svg>
      {activePt && (
        <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-[#040a07] border border-emerald-500/60 text-white font-mono text-[9px] px-1.5 py-0.5 rounded shadow-lg pointer-events-none whitespace-nowrap z-20">
          {formatExactPrice(activePt.v)}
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
}) {
  const watchSet = new Set(watchlist);
  const [copiedAddr, setCopiedAddr] = useState("");
  const [toastText, setToastText] = useState("");
  const [realSparks, setRealSparks] = useState({});
  const [priceFlashes, setPriceFlashes] = useState({});
  const prevPricesRef = useRef({});
  const latestListRef = useRef(list);
  latestListRef.current = list;

  // Stable key covering both Solana mints and Binance spot symbols on current page
  const visibleKeys = useMemo(
    () =>
      (list || [])
        .slice(0, 35)
        .map((c) => `${c?.baseToken?.address || ""}:${c?.pairAddress || ""}`)
        .join("|"),
    [list]
  );

  useEffect(() => {
    const nextFlashes = {};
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
        nextFlashes[addr] = p > prevP ? "up" : "down";
        changed = true;
      }
      prevPricesRef.current[addr] = p;
    }

    if (changed) {
      setPriceFlashes((prev) => ({ ...prev, ...nextFlashes }));
      const t = setTimeout(() => {
        setPriceFlashes((prev) => {
          const copy = { ...prev };
          Object.keys(nextFlashes).forEach((k) => delete copy[k]);
          return copy;
        });
      }, 650);
      return () => clearTimeout(t);
    }
  }, [list]);

  // Fetch genuine 24h fluctuating candles for BOTH Solana pools (GeckoTerminal) AND Spot coins (Binance 1h klines)
  useEffect(() => {
    if (!visibleKeys) return;
    let cancelled = false;

    const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
    const bnKlinesUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";
    const gtHeaders = { Accept: "application/json;version=20230302" };

    const candidates = (latestListRef.current || [])
      .filter((c) => {
        const addr = c?.baseToken?.address || "";
        if (!addr || Number(c?.priceUsd || 0) <= 0) return false;
        if (Array.isArray(c?.sparkline) && c.sparkline.length >= 10) return false;
        if (IN_FLIGHT_KEYS.has(addr)) return false;
        const cached = SPARKLINE_CACHE.get(addr);
        return !cached || Date.now() - cached.ts > 300000;
      })
      .slice(0, 35);

    if (candidates.length === 0) return;

    (async () => {
      for (let i = 0; i < candidates.length; i += 6) {
        if (cancelled) return;
        const chunk = candidates.slice(i, i + 6);
        const batchUpdates = {};

        await Promise.all(
          chunk.map(async (c) => {
            const addr = c.baseToken.address;
            const sym = String(c.baseToken?.symbol || "").toUpperCase();
            const pair = String(c.pairAddress || "");
            IN_FLIGHT_KEYS.add(addr);

            try {
              // Path A: Global Spot Coin (e.g. KAITOUSDT, ALLOUSDT, SOMIUSDT, INITUSDT, REZUSDT) -> Binance 24h 1h candles
              if (addr.length < 32 && (pair.endsWith("USDT") || sym.length >= 2)) {
                const bnSym = pair.endsWith("USDT") ? pair : `${sym}USDT`;
                const kRes = await fetch(`${bnKlinesUrl}?symbol=${encodeURIComponent(bnSym)}&interval=1h&limit=24`);
                if (kRes.ok) {
                  const kRows = await kRes.json();
                  if (Array.isArray(kRows) && kRows.length >= 4) {
                    const closes = kRows.map((r) => Number(r[4])).filter((v) => v > 0);
                    if (closes.length >= 4) {
                      SPARKLINE_CACHE.set(addr, { pts: closes, ts: Date.now() });
                      batchUpdates[addr] = closes;
                      return;
                    }
                  }
                }
              }

              // Path B: Solana SPL Token -> GeckoTerminal 15m / 1m pool candles
              if (addr.length >= 32) {
                let pool = pair;
                if (!pool || pool === addr) {
                  const pRes = await fetch(`${gtOrigin}/tokens/${encodeURIComponent(addr)}/pools?page=1`, { headers: gtHeaders });
                  if (pRes.ok) {
                    const pJson = await pRes.json();
                    pool = pJson?.data?.[0]?.attributes?.address || "";
                  }
                }

                if (pool && pool !== addr) {
                  let oRes = await fetch(
                    `${gtOrigin}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=15&limit=48`,
                    { headers: gtHeaders }
                  );
                  let rows = oRes.ok ? (await oRes.json())?.data?.attributes?.ohlcv_list || [] : [];

                  if (rows.length < 5) {
                    const oRes1m = await fetch(
                      `${gtOrigin}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=1&limit=48`,
                      { headers: gtHeaders }
                    );
                    if (oRes1m.ok) {
                      rows = (await oRes1m.json())?.data?.attributes?.ohlcv_list || [];
                    }
                  }

                  if (rows.length >= 4) {
                    const closes = rows
                      .slice()
                      .reverse()
                      .map((r) => Number(r[4]))
                      .filter((v) => v > 0);
                    if (closes.length >= 4) {
                      SPARKLINE_CACHE.set(addr, { pts: closes, ts: Date.now() });
                      batchUpdates[addr] = closes;
                    }
                  }
                }
              }
            } catch {} finally {
              IN_FLIGHT_KEYS.delete(addr);
            }
          })
        );

        if (!cancelled && Object.keys(batchUpdates).length > 0) {
          setRealSparks((prev) => ({ ...prev, ...batchUpdates }));
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visibleKeys]);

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
              <th className="py-2.5 px-2 text-right hidden sm:table-cell">1H</th>
              <th className="py-2.5 px-2 text-right">Change 24h</th>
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
              const h1 = Number(c.priceChange?.h1 || 0);
              const h24 = Number(c.priceChange?.h24 || 0);
              const hasLiveStats = price > 0;
              const up24 = h24 >= 0;
              const isWatched = watchSet.has(addr);
              const isCopied = copiedAddr === addr;
              const flash = priceFlashes[addr];
              const rating = gradeCoin(c);
              const ageText = formatAge(c.createdAt);

              const liveTicks = LIVE_TICK_HISTORY.get(addr);
              const baseFallback = getFallbackSeries(c) || [];
              const mergedTickSeries =
                liveTicks && liveTicks.length >= 3
                  ? [...baseFallback.slice(0, -1), ...liveTicks]
                  : baseFallback;

              const realSeries =
                (Array.isArray(c.sparkline) && c.sparkline.length >= 4 && c.sparkline) ||
                realSparks[addr] ||
                SPARKLINE_CACHE.get(addr)?.pts ||
                (mergedTickSeries.length >= 2 ? mergedTickSeries : null);

              return (
                <tr
                  key={`${addr}_${idx}`}
                  onClick={() => onChart && onChart(c)}
                  className={`cursor-pointer transition-colors duration-300 group ${
                    flash === "up"
                      ? "bg-emerald-500/15"
                      : flash === "down"
                      ? "bg-red-500/15"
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
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-200/65">
                          <span>${sym}</span>
                          <span>•</span>
                          <span
                            className={`font-bold px-1 rounded transition-colors ${
                              flash === "up"
                                ? "bg-emerald-500 text-black"
                                : flash === "down"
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

                  <td className="py-2.5 px-2">
                    <InteractiveMiniSparkline points={realSeries} up={up24} />
                  </td>

                  <td className="py-2.5 px-2 text-right font-black text-white font-mono">
                    {hasLiveStats && mcap > 0 ? formatMoney(mcap) : "—"}
                  </td>

                  <td className={`py-2.5 px-2 text-right font-bold font-mono hidden sm:table-cell ${h1 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {hasLiveStats ? `${h1 >= 0 ? "+" : ""}${h1.toFixed(1)}%` : "—"}
                  </td>

                  <td className={`py-2.5 px-2 text-right font-black font-mono ${up24 ? "text-emerald-400" : "text-red-400"}`}>
                    {hasLiveStats
                      ? `${up24 ? "+" : ""}${h24.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`
                      : "—"}
                  </td>

                  <td className="py-2.5 px-2 text-center font-mono text-[11px] text-emerald-200/75 hidden sm:table-cell">
                    {ageText}
                  </td>

                  <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden lg:table-cell">
                    {hasLiveStats ? formatMoney(c.volume?.h24) : "—"}
                  </td>

                  <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden xl:table-cell">
                    {hasLiveStats ? formatMoney(c.liquidity?.usd) : "—"}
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
