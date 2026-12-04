"use client";

import React, { useState } from "react";
import { Search, CandlestickChart, ExternalLink, Layers } from "lucide-react";

const FEATURED_POOLS = [
  { label: "SOL / USDC", mint: "So11111111111111111111111111111111111111112", pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE" },
  { label: "WIF / SOL", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", pool: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx" },
  { label: "BONK / SOL", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", pool: "8QaXeHBrShJTdtN1rWCccBxpSVvKksQ2pcu5nufb2zbk" },
  { label: "POPCAT / SOL", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", pool: "FRhB8L7Y9Qq41qZXYLtC2nw8An1RJfLLxRF2x9RwLLMo" },
];

const RESOLUTIONS = ["1m", "5m", "15m", "1h", "4h", "1d"];

export default function SolanaDexEmbedChart() {
  const [poolAddr, setPoolAddr] = useState(FEATURED_POOLS[0].pool);
  const [tokenMint, setTokenMint] = useState(FEATURED_POOLS[0].mint);
  const [resolution, setResolution] = useState("15m");
  const [chartMode, setChartMode] = useState("price");
  const [engine, setEngine] = useState("gecko");
  const [showSwaps, setShowSwaps] = useState(true);
  const [query, setQuery] = useState("");
  const [resolving, setResolving] = useState(false);

  const handleSearch = async (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setResolving(true);
    const isAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
    if (isAddr) setTokenMint(q);

    try {
      const gtApi = ["https://api", "geckoterminal", "com"].join(".") + "/api/v2";
      const url = isAddr
        ? `${gtApi}/networks/solana/tokens/${encodeURIComponent(q)}/pools?page=1`
        : `${gtApi}/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`;

      const res = await fetch(url, { headers: { Accept: "application/json;version=20230302" } });
      if (res.ok) {
        const json = await res.json();
        const top = json?.data?.at(0);
        const foundPool = top?.attributes?.address;
        const foundMint = top?.relationships?.base_token?.data?.id?.replace("solana_", "");
        if (foundPool) setPoolAddr(foundPool);
        if (foundMint) setTokenMint(foundMint);
        if (foundPool) {
          setResolving(false);
          return;
        }
      }
      if (isAddr) setPoolAddr(q);
    } catch {
      if (isAddr) setPoolAddr(q);
    } finally {
      setResolving(false);
    }
  };

  const gtHost = ["https://www", "geckoterminal", "com"].join(".");
  const beHost = ["https://birdeye", "so"].join(".");

  const embedUrl =
    engine === "birdeye"
      ? `${beHost}/tv-widget/${encodeURIComponent(tokenMint)}?chain=solana&viewMode=pair&chartInterval=${resolution.toUpperCase()}&chartType=CANDLE&chartTimezone=Asia%2FKolkata&chartLeftToolbar=show&theme=dark`
      : `${gtHost}/solana/pools/${encodeURIComponent(poolAddr)}?embed=1&info=0&swaps=${showSwaps ? 1 : 0}&grayscale=0&light_chart=0&chart_type=${chartMode}&resolution=${resolution}`;

  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl overflow-hidden shadow-xl space-y-2.5 p-3">
      {/* Row 1: Quick Pairs + CA Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-black text-xs text-emerald-400 mr-1">
            <CandlestickChart className="w-4 h-4" /> Solana DEX Pro Chart:
          </span>
          {FEATURED_POOLS.map((item) => (
            <button
              key={item.pool}
              type="button"
              onClick={() => {
                setPoolAddr(item.pool);
                setTokenMint(item.mint);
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
              placeholder="Paste any Solana / Pump.fun CA..."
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

      {/* Row 2: Timeframes + Price/MCap + Engine Switcher */}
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

        <div className="flex flex-wrap items-center gap-1.5">
          {engine === "gecko" && (
            <>
              <button
                type="button"
                onClick={() => setChartMode((m) => (m === "price" ? "market_cap" : "price"))}
                className="px-2 py-0.5 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300 font-bold"
              >
                Mode: {chartMode === "price" ? "USD Price" : "Market Cap"}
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
            </>
          )}

          <div className="inline-flex items-center bg-[#08130e] border border-emerald-900/70 rounded p-0.5">
            <button
              type="button"
              onClick={() => setEngine("gecko")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-black ${
                engine === "gecko" ? "bg-emerald-500 text-black" : "text-gray-400"
              }`}
            >
              <Layers className="w-2.5 h-2.5" /> GeckoTerminal
            </button>
            <button
              type="button"
              onClick={() => setEngine("birdeye")}
              className={`px-2 py-0.5 rounded font-black ${
                engine === "birdeye" ? "bg-emerald-500 text-black" : "text-gray-400"
              }`}
            >
              Birdeye TV
            </button>
          </div>
        </div>
      </div>

      {/* Main Chart Frame */}
      <div className="rounded-xl overflow-hidden border border-emerald-900/60 bg-[#040a07] h-[460px] w-full">
        <iframe
          key={`${engine}-${poolAddr}-${tokenMint}-${resolution}-${chartMode}-${showSwaps}`}
          src={embedUrl}
          title="Live Solana DEX Candlestick Chart"
          className="w-full h-full border-0"
          allow="clipboard-write"
        />
      </div>

      <div className="flex items-center justify-between text-[10px] text-emerald-200/60 px-1">
        <span>Real-Time On-Chain Solana Execution Feed • Zero Synthetic Candles</span>
        <a
          href={`${gtHost}/solana/pools/${encodeURIComponent(poolAddr)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-emerald-400 hover:underline font-bold"
        >
          <span>Open Full Pool</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}
