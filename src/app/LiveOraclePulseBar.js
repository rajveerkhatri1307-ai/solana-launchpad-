"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, RefreshCw } from "lucide-react";

const PYTH_FEEDS = [
  { symbol: "SOL", id: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", decimals: 2 },
  { symbol: "BTC", id: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43", decimals: 2 },
  { symbol: "ETH", id: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace", decimals: 2 },
  { symbol: "JUP", id: "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996", decimals: 4 },
  { symbol: "BONK", id: "72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419", decimals: 7 },
  { symbol: "WIF", id: "4ca4beeca86f0d164160323817a4e42b10010a724c2217c6ee41b54cd4cc61fc", decimals: 4 },
];

export default function LiveOraclePulseBar() {
  const [prices, setPrices] = useState({});
  const [prevPrices, setPrevPrices] = useState({});
  const [lastSync, setLastSync] = useState("");

  useEffect(() => {
    const fetchOracle = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      try {
        const hermesHost = ["https://hermes", "pyth", "network"].join(".");
        const query = PYTH_FEEDS.map((f) => `ids[]=${f.id}`).join("&");
        const res = await fetch(`${hermesHost}/v2/updates/price/latest?${query}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        const parsed = json?.parsed || [];
        const nextMap = {};

        parsed.forEach((item) => {
          const feed = PYTH_FEEDS.find((f) => f.id === item.id);
          if (!feed || !item.price) return;
          const val = Number(item.price.price) * Math.pow(10, Number(item.price.expo));
          if (val > 0 && Number.isFinite(val)) {
            nextMap[feed.symbol] = val;
          }
        });

        if (Object.keys(nextMap).length > 0) {
          setPrices((old) => {
            setPrevPrices(old);
            return nextMap;
          });
          setLastSync(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
        }
      } catch {}
    };

    fetchOracle();
    const timer = setInterval(fetchOracle, 4000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-lg">
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="inline-flex items-center gap-1 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-black text-[10px] px-2 py-0.5 rounded-md">
          <ShieldCheck className="w-3 h-3 text-emerald-400" /> ROYAL ORACLE LIVE
        </span>
        {lastSync && (
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-emerald-200/60 font-mono">
            <RefreshCw className="w-2.5 h-2.5 text-emerald-400 animate-spin" /> {lastSync}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
        {PYTH_FEEDS.map((f) => {
          const val = prices[f.symbol];
          const old = prevPrices[f.symbol];
          const flash =
            val && old && val !== old
              ? val > old
                ? "text-emerald-300 bg-emerald-500/20"
                : "text-red-300 bg-red-500/20"
              : "text-white bg-[#040a07]";

          return (
            <div
              key={f.symbol}
              className={`px-2.5 py-1 rounded-lg border border-emerald-900/70 flex items-center gap-1.5 shrink-0 transition-colors duration-300 ${flash}`}
            >
              <span className="font-black text-[11px] text-emerald-400">{f.symbol}</span>
              <span className="font-mono font-bold text-[11px]">
                {val ? `$${val.toLocaleString("en-US", { minimumFractionDigits: f.decimals, maximumFractionDigits: f.decimals })}` : "Syncing..."}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
