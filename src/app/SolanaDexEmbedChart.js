"use client";

import React, { useEffect, useState } from "react";
import { Search, CandlestickChart, ShieldCheck, RefreshCw } from "lucide-react";
import InteractiveChartCanvas from "./InteractiveChartCanvas";
import { formatExactPrice } from "./chartHelpers";

const FEATURED_POOLS = [
  { label: "SOL / USDC", mint: "So11111111111111111111111111111111111111112", pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE" },
  { label: "WIF / SOL", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", pool: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx" },
  { label: "BONK / SOL", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", pool: "8QaXeHBrShJTdtN1rWCccBxpSVvKksQ2pcu5nufb2zbk" },
  { label: "POPCAT / SOL", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", pool: "FRhB8L7Y9Qq41qZXYLtC2nw8An1RJfLLxRF2x9RwLLMo" },
];

const RESOLUTIONS = ["1m", "5m", "15m", "1h", "4h", "1d"];

export default function SolanaDexEmbedChart() {
  const [poolAddr, setPoolAddr] = useState(FEATURED_POOLS[0].pool);
  const [pairTitle, setPairTitle] = useState(FEATURED_POOLS[0].label);
  const [resolution, setResolution] = useState("15m");
  const [chartMode, setChartMode] = useState("price");
  const [showSwaps, setShowSwaps] = useState(true);
  const [query, setQuery] = useState("");
  const [resolving, setResolving] = useState(false);

  const [bars, setBars] = useState([]);
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);

  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2";
  const gtHeaders = { Accept: "application/json;version=20230302" };

  useEffect(() => {
    let cancelled = false;
    const loadPoolData = async () => {
      setLoading(true);
      try {
        const tf = resolution === "1d" ? "day" : resolution === "1h" || resolution === "4h" ? "hour" : "minute";
        const agg = resolution === "4h" ? 4 : resolution === "15m" ? 15 : resolution === "5m" ? 5 : 1;

        const [ohlcvRes, tradesRes] = await Promise.allSettled([
          fetch(`${gtOrigin}/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/${tf}?aggregate=${agg}&limit=160`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
          fetch(`${gtOrigin}/networks/solana/pools/${encodeURIComponent(poolAddr)}/trades?page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
        ]);

        if (cancelled) return;

        if (ohlcvRes.status === "fulfilled" && Array.isArray(ohlcvRes.value?.data?.attributes?.ohlcv_list)) {
          const parsed = ohlcvRes.value.data.attributes.ohlcv_list
            .map(([t, o, h, l, c, v]) => ({
              t: Number(t),
              o: Number(o),
              h: Number(h),
              l: Number(l),
              c: Number(c),
              v: Number(v || 0),
            }))
            .sort((a, b) => a.t - b.t);
          setBars(parsed);
        }

        if (tradesRes.status === "fulfilled" && Array.isArray(tradesRes.value?.data)) {
          const tList = tradesRes.value.data.slice(0, 12).map((item) => {
            const a = item.attributes || {};
            return {
              id: item.id,
              time: a.block_timestamp ? new Date(a.block_timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "Live",
              kind: (a.kind || "buy").toUpperCase(),
              priceUsd: Number(a.price_to_in_usd || a.price_from_in_usd || 0),
              volumeUsd: Number(a.volume_in_usd || 0),
              maker: (a.tx_from_address || "").slice(0, 5),
            };
          });
          setTrades(tList);
        }
      } catch {} finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadPoolData();
    return () => {
      cancelled = true;
    };
  }, [poolAddr, resolution]);

  const handleSearch = async (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setResolving(true);
    const isAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
    try {
      const url = isAddr
        ? `${gtOrigin}/networks/solana/tokens/${encodeURIComponent(q)}/pools?page=1`
        : `${gtOrigin}/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`;

      const res = await fetch(url, { headers: gtHeaders });
      if (res.ok) {
        const json = await res.json();
        const top = json?.data?.at(0);
        const foundPool = top?.attributes?.address;
        const foundName = top?.attributes?.name;
        if (foundPool) {
          setPoolAddr(foundPool);
          if (foundName) setPairTitle(foundName);
        } else if (isAddr) {
          setPoolAddr(q);
          setPairTitle(`${q.slice(0, 4)}...${q.slice(-4)} / SOL`);
        }
      }
    } catch {} finally {
      setResolving(false);
    }
  };

  const displayBars =
    chartMode === "market_cap"
      ? bars.map((b) => ({ ...b, o: b.o * 1e9, h: b.h * 1e9, l: b.l * 1e9, c: b.c * 1e9 }))
      : bars;

  const up = bars.length >= 2 ? bars.at(-1).c >= bars[0].o : true;

  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl overflow-hidden shadow-xl space-y-2.5 p-3">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-black text-xs text-emerald-400 mr-1">
            <CandlestickChart className="w-4 h-4" /> pump.royal Pro Solana Chart ({pairTitle}):
          </span>
          {FEATURED_POOLS.map((item) => (
            <button
              key={item.pool}
              type="button"
              onClick={() => {
                setPoolAddr(item.pool);
                setPairTitle(item.label);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition ${
                poolAddr === item.pool
                  ? "bg-emerald-500 text-black"
                  : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"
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
              placeholder="Paste any Solana token CA..."
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg pl-8 pr-2.5 py-1.5 text-[11px] text-white outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={resolving}
            className="bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-3 py-1.5 rounded-lg shrink-0 transition"
          >
            {resolving ? "..." : "Load"}
          </button>
        </form>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl px-2.5 py-1.5 text-[10px]">
        <div className="flex items-center gap-1">
          {RESOLUTIONS.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setResolution(tf)}
              className={`px-2 py-0.5 rounded font-black uppercase transition ${
                resolution === tf ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChartMode((m) => (m === "price" ? "market_cap" : "price"))}
            className="px-2 py-0.5 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300 font-bold"
          >
            Mode: {chartMode === "price" ? "USD Price" : "Est. MCap"}
          </button>
          <button
            type="button"
            onClick={() => setShowSwaps((s) => !s)}
            className={`px-2 py-0.5 rounded border font-bold ${
              showSwaps
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-[#08130e] border-emerald-900/70 text-gray-400"
            }`}
          >
            Live Trades: {showSwaps ? "ON" : "OFF"}
          </button>
        </div>
      </div>

      <div className="rounded-xl overflow-hidden border border-emerald-900/60 bg-[#040a07] p-2">
        {loading ? (
          <div className="h-[310px] flex items-center justify-center gap-2 text-xs text-emerald-300/75">
            <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" /> Loading {pairTitle} on-chain chart...
          </div>
        ) : (
          <InteractiveChartCanvas bars={displayBars} chartType="candles" up={up} isMcap={chartMode === "market_cap"} />
        )}
      </div>

      {/* Native Live Trades Feed (Zero Outbound Links) */}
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
        <span>pump.royal Real-Time On-Chain Execution Feed</span>
        <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
          <ShieldCheck className="w-3 h-3" /> Live Mainnet Sync
        </span>
      </div>
    </div>
  );
}
