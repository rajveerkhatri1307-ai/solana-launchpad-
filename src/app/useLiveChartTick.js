"use client";

import { useEffect, useState } from "react";

export function useLiveChartTick(coin) {
  const basePrice = Number(coin?.priceUsd || 0);
  const [livePrice, setLivePrice] = useState(basePrice);

  useEffect(() => {
    setLivePrice(Number(coin?.priceUsd || 0));
    if (!coin) return;

    const mint = coin.baseToken?.address || "";
    const sym = (coin.baseToken?.symbol || "").toUpperCase();
    const isSolana = mint.length >= 32;

    const fetchTick = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      try {
        if (isSolana) {
          const dexUrl = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${encodeURIComponent(mint)}`;
          const res = await fetch(dexUrl, { cache: "no-store" });
          if (res.ok) {
            const json = await res.json();
            const pairs = (json.pairs || []).filter((p) => p.chainId === "solana");
            pairs.sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
            const p = Number(pairs.at(0)?.priceUsd || 0);
            if (p > 0) setLivePrice(p);
          }
        } else if (sym && /^[A-Z0-9]{2,10}$/.test(sym)) {
          const bnUrl = "https://" + ["api", "binance", "com"].join(".") + `/api/v3/ticker/price?symbol=${sym}USDT`;
          const res = await fetch(bnUrl, { cache: "no-store" });
          if (res.ok) {
            const json = await res.json();
            const p = Number(json.price || 0);
            if (p > 0) setLivePrice(p);
          }
        }
      } catch {}
    };

    const id = setInterval(fetchTick, 6000);
    return () => clearInterval(id);
  }, [coin]);

  return livePrice || basePrice;
}
