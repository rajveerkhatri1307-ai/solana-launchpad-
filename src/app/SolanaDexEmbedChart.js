"use client";

import React, { useState } from "react";
import { Search, CandlestickChart, ExternalLink } from "lucide-react";

const FEATURED_POOLS = [
  { label: "SOL / USDC", pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE" },
  { label: "WIF / SOL", pool: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx" },
  { label: "BONK / SOL", pool: "8QaXeHBrShJTdtN1rWCccBxpSVvKksQ2pcu5nufb2zbk" },
  { label: "POPCAT / SOL", pool: "FRhB8L7Y9Qq41qZXYLtC2nw8An1RJfLLxRF2x9RwLLMo" },
];

export default function SolanaDexEmbedChart() {
  const [poolAddr, setPoolAddr] = useState(FEATURED_POOLS[0].pool);
  const [query, setQuery] = useState("");
  const [resolving, setResolving] = useState(false);

  const handleSearch = async (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    // If user pasted a pool or token mint address, resolve the top Solana pool via GeckoTerminal
    setResolving(true);
    try {
      const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
      const isAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
      const url = isAddr
        ? `${gtOrigin}/api/v2/networks/solana/tokens/${encodeURIComponent(q)}/pools?page=1`
        : `${gtOrigin}/api/v2/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`;

      const res = await fetch(url, { headers: { Accept: "application/json;version=20230302" } });
      if (res.ok) {
        const json = await res.json();
        const foundPool = json?.data?.at(0)?.attributes?.address;
        if (foundPool) {
          setPoolAddr(foundPool);
          setResolving(false);
          return;
        }
      }
      if (isAddr) setPoolAddr(q);
    } catch {
      if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)) setPoolAddr(q);
    } finally {
      setResolving(false);
    }
  };

  const embedUrl = `https://geckoterminal.com{encodeURIComponent(poolAddr)}?embed=1&info=0&swaps=1&grayscale=0&light_chart=0&chart_type=price&resolution=15m`;

  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl overflow-hidden shadow-xl space-y-2.5 p-3">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-black text-xs text-emerald-400 mr-1">
            <CandlestickChart className="w-4 h-4" /> Live Solana DEX Chart:
          </span>
          {FEATURED_POOLS.map((item) => (
            <button
              key={item.pool}
              type="button"
              onClick={() => setPoolAddr(item.pool)}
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

      <div className="rounded-xl overflow-hidden border border-emerald-900/60 bg-[#040a07] h-[440px] w-full">
        <iframe
          key={poolAddr}
          src={embedUrl}
          title="GeckoTerminal Live Solana DEX Chart"
          className="w-full h-full border-0"
          allow="clipboard-write"
        />
      </div>

      <div className="flex items-center justify-between text-[10px] text-emerald-200/60 px-1">
        <span>Powered by Official GeckoTerminal On-Chain Solana Feed (Real Trades &amp; Candlesticks)</span>
        <a
          href={`https://geckoterminal.com{encodeURIComponent(poolAddr)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-emerald-400 hover:underline font-bold"
        >
          <span>Full Terminal</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}
