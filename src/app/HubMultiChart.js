"use client";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid, Maximize2 } from "lucide-react";
import MiniCandleChart from "./MiniCandleChart";
import { formatExactPrice } from "./chartHelpers";
import { coinChain, gtNetworkOf, chainLabel } from "./chains";
// Four live charts side by side: real candles of each coin's own pool. All four load at once,
// from the site's candle cache (/api/chart-candles) and GeckoTerminal in this browser in
// parallel; the longer real series wins. The last candles are kept 6 h so a return visit shows
// them instantly. Stablecoins and wrapped BTC/ETH/SOL are left out (their lines are flat).
const TFS = [
  { id: "5m", type: "minute", agg: 5, label: "5m" },
  { id: "15m", type: "minute", agg: 15, label: "15m" },
  { id: "1h", type: "hour", agg: 1, label: "1H" },
  { id: "4h", type: "hour", agg: 4, label: "4H" },
  { id: "1d", type: "day", agg: 1, label: "1D" },
];
const GT = "https://api.geckoterminal.com/api/v2/networks";
const HEADERS = { Accept: "application/json;version=20230302" };
const POOL_CACHE = new Map(); // addr -> pool address GeckoTerminal indexes

async function gtJson(url) {
  try {
    return await gtQueue(url, GT_PRIORITY.CHART);
  } catch {
    return null;
  }
}

const STABLE = /^(USDC|USDT|USDS|USDE|USD1|USDG|USDH|USDY|PYUSD|FDUSD|DAI|TUSD|EURC|USDX|USDB|USDD|AUSD|UXD|SUSD|BUSD|FRAX|EUSD|USX|USD\*?)$/i;
const WRAPPED = /^(W|CB|ST|JITO|M|B|JUP|H|V|INF|LST|S|W?ST|DSOL|BN|LB|J)?(BTC|ETH|SOL)$/i;
const isFlat = (c) => {
  const sym = String(c?.baseToken?.symbol || "").replace(/^\$/, "");
  const p = Number(c?.priceUsd || 0);
  return STABLE.test(sym) || WRAPPED.test(sym) || /SOL$/i.test(sym) && /stak|liquid/i.test(c?.baseToken?.name || "") || (/USD/i.test(sym) && p > 0.97 && p < 1.03);
};
const seasoned = (c) => {
  const t = c?.createdAt ?? c?.pairCreatedAt;
  const ms = t == null ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
  return Number.isFinite(ms) && Date.now() - ms >= 4 * 3600e3 ? 1 : 0;
};
const tradesH1 = (c) => Number(c?.txns?.h1?.buys || 0) + Number(c?.txns?.h1?.sells || 0);

const CACHE = "pr_hubmc_v1:";
const readCache = (k) => {
  try {
    const j = JSON.parse(localStorage.getItem(CACHE + k) || "null");
    return j && Date.now() - j.t < 10 * 60e3 && Array.isArray(j.c) ? j.c : null;
  } catch {
    return null;
  }
};
const writeCache = (k, c) => {
  try {
    localStorage.setItem(CACHE + k, JSON.stringify({ t: Date.now(), c: c.slice(-200) }));
  } catch {}
};

const poolOf = (coin) => {
  const addr = coin.baseToken.address;
  const pa = String(coin.pairAddress || "");
  const isPool = pa !== addr && (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pa) || /^0x[a-fA-F0-9]{40,64}$/.test(pa));
  return POOL_CACHE.get(addr) || (isPool ? pa : "");
};

// The site's candle cache: answers at once from the server's last copy
async function serverCandles(coin, tf) {
  if (coinChain(coin) !== "solana") return [];
  const q = new URLSearchParams({ mint: coin.baseToken.address, pair: poolOf(coin), symbol: coin.baseToken.symbol || "", tf });
  try {
    const r = await fetch(`/api/chart-candles?${q}`, { cache: "no-store", signal: AbortSignal.timeout(25000) });
    const j = r.ok ? await r.json() : null;
    return Array.isArray(j?.candles) ? j.candles.map((x) => ({ time: Number(x.time), open: Number(x.open), high: Number(x.high), low: Number(x.low), close: Number(x.close), volume: Number(x.volume || 0) })) : [];
  } catch {
    return [];
  }
}

async function loadCandles(coin, tf) {
  const addr = coin.baseToken.address;
  const net = gtNetworkOf(coinChain(coin));
  if (!net) return [];
  // a real pool address only (exchange pairs like "SOLUSDT" are not pools)
  let pool = poolOf(coin);
  if (!pool) {
    const j = await gtJson(`${GT}/${net}/tokens/${encodeURIComponent(addr)}/pools?page=1`);
    pool = j?.data?.[0]?.attributes?.address || "";
  }
  if (!pool) return [];
  POOL_CACHE.set(addr, pool);
  const t = TFS.find((x) => x.id === tf) || TFS[0];
  const j = await gtJson(`${GT}/${net}/pools/${encodeURIComponent(pool)}/ohlcv/${t.type}?aggregate=${t.agg}&limit=200&token=${encodeURIComponent(addr)}`);
  const rows = j?.data?.attributes?.ohlcv_list;
  return Array.isArray(rows)
    ? rows.map((r) => ({ time: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5] || 0) })).sort((a, b) => a.time - b.time)
    : [];
}

export default function HubMultiChart({ coins = [], onChart }) {
  // Real trading coins only, one per ticker, busiest first (stablecoins draw a flat line)
  const candidates = useMemo(() => {
    const seen = new Set();
    return coins
      .filter((c) => gtNetworkOf(coinChain(c)) && !isFlat(c) && Number(c.priceUsd) > 0)
      // busiest first, but coins with at least 4 h of history first (a minutes-old coin has 1-2 candles)
      .sort((a, b) => seasoned(b) - seasoned(a) || tradesH1(b) - tradesH1(a) || Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0))
      .filter((c) => {
        const k = String(c.baseToken.symbol || "").toUpperCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 40);
  }, [coins]);
  const [slots, setSlots] = useState([]);
  const [tf, setTf] = useState("15m");
  const [mode, setMode] = useState("candles");
  const [data, setData] = useState({}); // `${addr}:${tf}` -> candles
  const [loading, setLoading] = useState({});
  const dataRef = useRef(data);
  dataRef.current = data;
  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  // Start with the four most-traded coins; the visitor can swap any of them
  useEffect(() => {
    if (slots.length === 0 && candidates.length >= 1) setSlots(candidates.slice(0, 4).map((c) => c.baseToken.address));
  }, [candidates, slots.length]);

  const byAddr = useMemo(() => new Map(candidates.map((c) => [c.baseToken.address, c])), [candidates]);
  const [held] = useState(() => new Map()); // keeps a chosen coin even if it leaves the feed
  slots.forEach((a) => byAddr.has(a) && held.set(a, byAddr.get(a)));
  const coinOf = (a) => byAddr.get(a) || held.get(a);

  useEffect(() => {
    let dead = false;
    // The last real candles of each chart (from the last 10 minutes) show at once; fresh ones replace them
    for (const addr of slotsRef.current) {
      const key = `${addr}:${tf}`;
      const hit = !dataRef.current[key]?.length && readCache(key);
      if (hit && hit.length) setData((p) => ({ ...p, [key]: hit }));
    }
    const show = (key, rows) => {
      if (dead || !rows.length) return;
      setData((p) => {
        const cur = p[key] || [];
        let next = rows;
        // a shorter answer (a source with only the newest trades) updates the latest candles but
        // never wipes the longer real history already shown
        if (cur.length && rows.length < cur.length) {
          const byTime = new Map(cur.map((c) => [c.time, c]));
          for (const c of rows) byTime.set(c.time, c);
          next = [...byTime.values()].sort((a, b) => a.time - b.time).slice(-300);
        }
        writeCache(key, next);
        return { ...p, [key]: next };
      });
    };
    const run = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      // all four charts at once; each asks the site's cache and GeckoTerminal in parallel
      await Promise.all(
        slotsRef.current.map(async (addr) => {
          const coin = coinOf(addr);
          if (!coin || dead) return;
          const key = `${addr}:${tf}`;
          setLoading((p) => ({ ...p, [key]: true }));
          const sort = (r) => r.filter((x) => x.time > 0 && x.close > 0).sort((a, b) => a.time - b.time);
          await Promise.all([
            serverCandles(coin, tf).then((r) => show(key, sort(r))),
            loadCandles(coin, tf).catch(() => []).then((r) => show(key, sort(r))),
          ]);
          if (!dead) setLoading((p) => ({ ...p, [key]: false }));
        })
      );
      // A chart that came back empty or with only a few candles (GeckoTerminal busy, so only the
      // newest trades answered) tries again soon, up to 5 times, not in a minute
      tries += 1;
      if (!dead && tries <= 5 && slotsRef.current.some((a) => (dataRef.current[`${a}:${tf}`]?.length || 0) < 5)) {
        clearTimeout(retry);
        retry = setTimeout(run, 6000);
      }
    };
    let retry = null;
    let tries = 0;
    run();
    const id = setInterval(run, 60000);
    return () => {
      dead = true;
      clearInterval(id);
      clearTimeout(retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots.join(","), tf]);

  if (candidates.length === 0) return null;

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-xs text-emerald-400">
          <LayoutGrid className="w-4 h-4" /> Live Multi-Chart
          <span className="text-[11px] sm:text-xs sm:text-[11px] font-bold text-emerald-200/45">real pool candles · refreshes every minute</span>
        </span>
        <div className="flex items-center gap-1">
          {TFS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTf(t.id)} className={`px-2 py-0.5 rounded-md text-[11px] sm:text-xs font-black ${tf === t.id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              {t.label}
            </button>
          ))}
          <span className="w-px h-4 bg-emerald-900 mx-1" />
          {["candles", "line"].map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`px-2 py-0.5 rounded-md text-[11px] sm:text-xs font-black capitalize ${mode === m ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {slots.map((addr, i) => {
          const coin = coinOf(addr);
          if (!coin) return null;
          const rows = data[`${addr}:${tf}`] || [];
          const first = rows[0]?.open;
          const last = rows.at(-1)?.close;
          const chg = first > 0 && last > 0 ? ((last - first) / first) * 100 : null;
          const chain = coinChain(coin);
          return (
            <div key={`${i}-${addr}`} className="bg-[#030806] border border-emerald-900/60 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-emerald-950">
                <select
                  value={addr}
                  onChange={(e) => setSlots((p) => p.map((x, j) => (j === i ? e.target.value : x)))}
                  className="min-w-0 max-w-[45%] bg-[#040a07] border border-emerald-900/70 rounded-md text-[11px] font-black text-white px-1 py-0.5 outline-none"
                >
                  {!byAddr.has(addr) && <option value={addr}>${coin.baseToken.symbol}</option>}
                  {candidates.map((c) => (
                    <option key={c.baseToken.address} value={c.baseToken.address}>
                      ${c.baseToken.symbol}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 font-mono text-[11px] sm:text-xs">
                  {chain !== "solana" && <span className="px-1 rounded border border-sky-500/50 text-sky-300">{chainLabel(chain)}</span>}
                  <span className="text-white font-bold">{last ? formatExactPrice(last) : "—"}</span>
                  {chg != null && <span className={chg >= 0 ? "text-emerald-400" : "text-red-400"}>{chg >= 0 ? "+" : ""}{chg.toFixed(2)}%</span>}
                  <button type="button" title="Open full analyzer" onClick={() => onChart?.(coin)} className="p-1 rounded bg-[#040a07] border border-emerald-900/70 text-emerald-300 hover:text-white">
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="relative">
                <MiniCandleChart candles={rows} height={220} mode={mode} />
                {rows.length === 0 && (
                  <div className="absolute inset-0 z-10 pointer-events-none flex items-center justify-center text-[11px] sm:text-xs text-emerald-200/60 bg-[#030806]/60">
                    {loading[`${addr}:${tf}`] !== false ? "Loading real candles…" : "No candles for this timeframe yet"}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
