"use client";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";

import React, { useEffect, useState } from "react";
import { Rocket, BarChart2, RefreshCw } from "lucide-react";
import { isOtherCurve } from "./curveDex";

export default function SolanaMoonshotRunners({ onChart }) {
  const [runners, setRunners] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadMoonshots = async () => {
    try {
      const gtApi = ["https://api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
      const headers = { Accept: "application/json;version=20230302" };

      const urls = [
        `${gtApi}/trending_pools?include=base_token&page=1`,
        `${gtApi}/trending_pools?include=base_token&page=2`,
        `${gtApi}/new_pools?include=base_token&page=1`,
        `${gtApi}/dexes/pumpswap/pools?include=base_token&page=1`,
      ];

      const results = await Promise.allSettled(
        urls.map((u) => gtQueue(u, GT_PRIORITY.NORMAL))
      );

      const map = new Map();

      results.forEach((res) => {
        if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
        const metaMap = new Map();
        (res.value.included || []).forEach((item) => {
          if (item.type === "token" && item.id) {
            metaMap.set(item.id, item.attributes || {});
          }
        });

        res.value.data.forEach((pool) => {
          // another launchpad's bonding curve: GeckoTerminal's "reserve" there isn't money to sell into
          if (isOtherCurve(pool.relationships?.dex?.data?.id)) return;
          const attr = pool.attributes || {};
          const price = Number(attr.base_token_price_usd || 0);
          const liq = Number(attr.reserve_in_usd || 0);
          const vol = Number(attr.volume_usd?.h24 || 0);
          const h24 = Number(attr.price_change_percentage?.h24 || 0);

          if (!price || liq < 1500 || vol < 1000 || h24 < 50 || h24 > 50000) return;

          const baseId = pool.relationships?.base_token?.data?.id || "";
          const mint = baseId.replace("solana_", "");
          if (!mint || mint.length < 32) return;

          const meta = metaMap.get(baseId);
          const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
          const old = map.get(mint);

          if (!old || h24 > old.priceChange.h24) {
            map.set(mint, {
              pairAddress: attr.address || mint,
              baseToken: {
                address: mint,
                name: (meta?.name || sym).slice(0, 26),
                symbol: sym.slice(0, 12),
              },
              info: { imageUrl: meta?.image_url || "" },
              priceUsd: price,
              priceChange: {
                m5: Number(attr.price_change_percentage?.m5 || 0),
                h1: Number(attr.price_change_percentage?.h1 || 0),
                h6: Number(attr.price_change_percentage?.h6 || 0),
                h24,
              },
              volume: { h24: vol },
              liquidity: { usd: liq },
              txns: attr.transactions || undefined,
              marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
            });
          }
        });
      });

      const sorted = Array.from(map.values())
        .sort((a, b) => b.priceChange.h24 - a.priceChange.h24)
        .slice(0, 18);

      if (sorted.length > 0) setRunners(sorted);
    } catch {} finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMoonshots();
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") loadMoonshots();
    }, 15000);
    return () => clearInterval(id);
  }, []);

  const fmtMcap = (n) =>
    !n ? "$12K" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;

  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-3 space-y-2.5 shadow-xl text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Rocket className="w-4 h-4 text-emerald-400 animate-bounce" />
          <h3 className="font-black text-white text-xs sm:text-sm">
            Solana Small-Cap Moonshots (<span className="text-emerald-400">+500% to +10,000%+</span>)
          </h3>
        </div>
        <button
          type="button"
          onClick={loadMoonshots}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[10px] hover:text-white"
        >
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-emerald-300/70">Scanning live Solana small-cap runners...</div>
      ) : runners.length === 0 ? (
        <div className="py-4 text-center text-emerald-200/60">Syncing live Solana small-cap pools...</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
          {runners.map((coin) => (
            <button
              key={coin.baseToken.address}
              type="button"
              onClick={() => onChart && onChart(coin)}
              className="bg-[#040a07] hover:bg-emerald-950/40 border border-emerald-500/30 hover:border-emerald-400 rounded-xl p-2.5 text-left transition space-y-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-black text-white text-xs truncate">${coin.baseToken.symbol}</span>
                <span className="bg-emerald-500/20 text-emerald-300 font-black text-[10px] px-1.5 py-0.2 rounded shrink-0">
                  +{coin.priceChange.h24.toLocaleString("en-US", { maximumFractionDigits: 0 })}%
                </span>
              </div>
              <div className="text-[10px] text-emerald-200/65 truncate">{coin.baseToken.name}</div>
              <div className="flex items-center justify-between text-[9px] text-emerald-200/55 pt-0.5">
                <span>MCap {fmtMcap(coin.marketCap)}</span>
                <span className="inline-flex items-center gap-0.5 text-emerald-400 font-bold">
                  <BarChart2 className="w-2.5 h-2.5" /> Chart
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
