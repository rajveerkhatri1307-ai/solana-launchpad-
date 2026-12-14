"use client";

import React, { useEffect, useRef, useState } from "react";
import { Search, CandlestickChart, ShieldCheck } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { formatExactPrice } from "./chartHelpers";
import { normalizeRealCandles } from "./chartNormalization";
import { gtTradePrice } from "./sparkMath";

// Each pair's main pool, checked on DexScreener (deepest liquidity / most traded)
const FEATURED_POOLS = [
  { label: "SOL / USDC", mint: "So11111111111111111111111111111111111111112", pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE" },
  { label: "WIF / SOL", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", pool: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx" },
  { label: "BONK / SOL", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", pool: "5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9" },
  { label: "POPCAT / SOL", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", pool: "FRhB8L7Y9Qq41qZXYLtC2nw8An1RJfLLxRF2x9RwLLMo" },
];

const RESOLUTIONS = [
  { id: "1m", type: "minute", agg: 1, sec: 60 },
  { id: "5m", type: "minute", agg: 5, sec: 300 },
  { id: "15m", type: "minute", agg: 15, sec: 900 },
  { id: "1h", type: "hour", agg: 1, sec: 3600 },
  { id: "4h", type: "hour", agg: 4, sec: 14400 },
  { id: "1d", type: "day", agg: 1, sec: 86400 },
];

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const GT_HEADERS = { Accept: "application/json;version=20230302" };
const gtGet = (url) =>
  fetch(url, { headers: GT_HEADERS, signal: AbortSignal.timeout(10000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

export default function SolanaDexEmbedChart() {
  const [sel, setSel] = useState(FEATURED_POOLS[0]); // { label, mint, pool }
  const [resolution, setResolution] = useState("15m");
  const [showSwaps, setShowSwaps] = useState(true);
  const [query, setQuery] = useState("");
  const [resolving, setResolving] = useState(false);
  const [searchMsg, setSearchMsg] = useState("");

  const [candles, setCandles] = useState([]);
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [supply, setSupply] = useState(0);
  const loadedKey = useRef("");

  const res = RESOLUTIONS.find((r) => r.id === resolution) || RESOLUTIONS[2];

  // Real candles and trades of the selected coin in its pool; refreshed every 30s
  useEffect(() => {
    let cancelled = false;
    const key = `${sel.pool}:${sel.mint}:${resolution}`;
    // A new pair or timeframe never shows the previous one's bars while it loads
    if (loadedKey.current !== key) {
      setCandles([]);
      setTrades([]);
      setFailed(false);
    }
    const load = async () => {
      if (loadedKey.current !== key) setLoading(true);
      const pool = encodeURIComponent(sel.pool);
      const token = encodeURIComponent(sel.mint);
      const [oj, tj] = await Promise.all([
        gtGet(`${GT}/pools/${pool}/ohlcv/${res.type}?aggregate=${res.agg}&limit=500&token=${token}`),
        showSwaps ? gtGet(`${GT}/pools/${pool}/trades`) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      const rows = oj?.data?.attributes?.ohlcv_list;
      if (Array.isArray(rows)) {
        const series = normalizeRealCandles(
          rows.map((r) => ({ time: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5] || 0) }))
        );
        setCandles(series);
        loadedKey.current = key;
      } else if (loadedKey.current !== key) {
        setFailed(true);
      }
      if (Array.isArray(tj?.data)) {
        setTrades(
          tj.data
            .map((item) => {
              const a = item.attributes || {};
              if (a.is_anomalous || !a.block_timestamp) return null;
              // A trade that received the coin is a buy, whichever side of the pool it is on
              const isBuy = a.to_token_address === sel.mint || (a.from_token_address !== sel.mint && a.kind === "buy");
              return {
                id: item.id,
                time: new Date(a.block_timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
                kind: isBuy ? "BUY" : "SELL",
                priceUsd: gtTradePrice(a, sel.mint),
                volumeUsd: Number(a.volume_in_usd || 0),
                maker: (a.tx_from_address || "").slice(0, 5),
              };
            })
            .filter((t) => t && t.priceUsd > 0)
            .slice(0, 12)
        );
      }
      setLoading(false);
    };
    load();
    const id = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [sel, resolution, showSwaps, res.type, res.agg]);

  // The coin's real circulating supply (GeckoTerminal market cap ÷ price) for the market-cap view
  useEffect(() => {
    let cancelled = false;
    setSupply(0);
    gtGet(`${GT}/tokens/${encodeURIComponent(sel.mint)}`).then((j) => {
      const a = j?.data?.attributes || {};
      const price = Number(a.price_usd);
      const cap = Number(a.market_cap_usd) || Number(a.fdv_usd);
      if (!cancelled && price > 0 && cap > 0) setSupply(cap / price);
    });
    return () => {
      cancelled = true;
    };
  }, [sel.mint]);

  const handleSearch = async (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setResolving(true);
    setSearchMsg("");
    const isAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
    const url = isAddr
      ? `${GT}/tokens/${encodeURIComponent(q)}/pools?page=1`
      : `https://api.geckoterminal.com/api/v2/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`;
    const json = await gtGet(url);
    const top = json?.data?.[0];
    const pool = top?.attributes?.address;
    if (pool) {
      // The coin is the searched address, else the pool's base token
      const baseId = String(top?.relationships?.base_token?.data?.id || "").replace(/^solana_/, "");
      const mint = isAddr ? q : baseId;
      setSel({ label: top.attributes.name || `${mint.slice(0, 4)}…${mint.slice(-4)}`, mint, pool });
    } else {
      setSearchMsg(json ? "No Solana pool found for that coin." : "Search is busy right now, try again in a few seconds.");
    }
    setResolving(false);
  };

  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl overflow-hidden shadow-xl space-y-2.5 p-3">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-black text-xs text-emerald-400 mr-1">
            <CandlestickChart className="w-4 h-4" /> pump.royal Pro Solana Chart ({sel.label}):
          </span>
          {FEATURED_POOLS.map((item) => (
            <button
              key={item.pool}
              type="button"
              onClick={() => setSel(item)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition ${
                sel.pool === item.pool ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-1.5 w-full md:w-80">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-emerald-300/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Paste any Solana token CA or name..."
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg pl-8 pr-2.5 py-1.5 text-[11px] text-white outline-none"
            />
          </div>
          <button type="submit" disabled={resolving} className="bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-3 py-1.5 rounded-lg shrink-0 transition">
            {resolving ? "..." : "Load"}
          </button>
        </form>
      </div>
      {searchMsg && <div className="text-[11px] text-amber-300/90 px-1">{searchMsg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl px-2.5 py-1.5 text-[10px]">
        <div className="flex items-center gap-1">
          {RESOLUTIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setResolution(r.id)}
              className={`px-2 py-0.5 rounded font-black uppercase transition ${resolution === r.id ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"}`}
            >
              {r.id}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowSwaps((s) => !s)}
          className={`px-2 py-0.5 rounded border font-bold ${showSwaps ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300" : "bg-[#08130e] border-emerald-900/70 text-gray-400"}`}
        >
          Live Trades: {showSwaps ? "ON" : "OFF"}
        </button>
      </div>

      <div className="rounded-xl overflow-hidden border border-emerald-900/60 bg-[#040a07] p-2">
        <AnalyzerChart
          candles={candles}
          loading={loading}
          supplyMultiplier={supply}
          intervalSec={res.sec}
          emptyText={failed ? "GeckoTerminal is busy right now. The real chart loads on the next refresh (30s)." : `No ${resolution} trades for ${sel.label} yet.`}
        />
      </div>

      {showSwaps && trades.length > 0 && (
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden text-[11px]">
          <div className="grid grid-cols-5 px-3 py-1.5 bg-[#06110c] text-[10px] font-bold text-emerald-200/60 border-b border-emerald-950">
            <span>Time</span>
            <span>Type</span>
            <span className="text-right">Price USD</span>
            <span className="text-right">Value USD</span>
            <span className="text-right">Wallet</span>
          </div>
          <div className="divide-y divide-emerald-950/70 max-h-44 overflow-y-auto">
            {trades.map((tr) => {
              const isBuy = tr.kind === "BUY";
              return (
                <div key={tr.id} className="grid grid-cols-5 px-3 py-1.5 font-mono text-[10px]">
                  <span className="text-emerald-200/60">{tr.time}</span>
                  <span className={`font-black ${isBuy ? "text-emerald-400" : "text-red-400"}`}>{tr.kind}</span>
                  <span className="text-right text-white">{formatExactPrice(tr.priceUsd)}</span>
                  <span className={`text-right font-bold ${isBuy ? "text-emerald-300" : "text-red-300"}`}>
                    ${tr.volumeUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-right text-emerald-200/50">{tr.maker}...</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-[10px] text-emerald-200/60 px-1">
        <span>Real on-chain candles and swaps from GeckoTerminal · refreshed every 30s</span>
        <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
          <ShieldCheck className="w-3 h-3" /> Real data only
        </span>
      </div>
    </div>
  );
}
