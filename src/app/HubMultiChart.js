"use client";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid, Maximize2 } from "lucide-react";
import MiniCandleChart from "./MiniCandleChart";
import { formatExactPrice } from "./chartHelpers";
import { coinChain, gtNetworkOf, chainLabel } from "./chains";
import { waitWhileChartOpen } from "./gtPriority";

// Four live charts side by side: real GeckoTerminal candles for each coin's own pool,
// fetched by this browser (one request per chart, refreshed every minute).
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
  await waitWhileChartOpen();
  try {
    return await gtQueue(url, GT_PRIORITY.CHART);
  } catch {
    return null;
  }
}

async function loadCandles(coin, tf) {
  const addr = coin.baseToken.address;
  const net = gtNetworkOf(coinChain(coin));
  if (!net) return [];
  // a real pool address only (exchange pairs like "SOLUSDT" are not pools)
  const pa = String(coin.pairAddress || "");
  const isPool = pa !== addr && (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pa) || /^0x[a-fA-F0-9]{40,64}$/.test(pa));
  let pool = POOL_CACHE.get(addr) || (isPool ? pa : "");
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
  const candidates = useMemo(() => coins.filter((c) => gtNetworkOf(coinChain(c))).slice(0, 40), [coins]);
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
    const run = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      for (const addr of slotsRef.current) {
        const coin = coinOf(addr);
        if (!coin || dead) continue;
        const key = `${addr}:${tf}`;
        setLoading((p) => ({ ...p, [key]: true }));
        const rows = await loadCandles(coin, tf).catch(() => []);
        if (dead) return;
        // keep the last real series if a refresh comes back empty (rate limit)
        if (rows.length) setData((p) => ({ ...p, [key]: rows }));
        setLoading((p) => ({ ...p, [key]: false }));
      }
      // A chart that came back empty (GeckoTerminal busy) tries again soon, not in a minute
      if (!dead && slotsRef.current.some((a) => !dataRef.current[`${a}:${tf}`]?.length)) {
        clearTimeout(retry);
        retry = setTimeout(run, 8000);
      }
    };
    let retry = null;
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
