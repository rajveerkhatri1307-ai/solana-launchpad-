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
          const jupUrl = "https://" + ["api", "jup", "ag"].join(".") + `/price/v2?ids=${encodeURIComponent(mint)}`;
          const res = await fetch(jupUrl, { cache: "no-store" });
          if (res.ok) {
            const json = await res.json();
            const p = Number(json?.data?.[mint]?.price || 0);
            if (p > 0 && Number.isFinite(p)) setLivePrice(p);
          }
        } else if (sym && /^[A-Z0-9]{2,10}$/.test(sym)) {
          const bnUrl = "https://" + ["api", "binance", "com"].join(".") + `/api/v3/ticker/price?symbol=${sym}USDT`;
          const res = await fetch(bnUrl, { cache: "no-store" });
          if (res.ok) {
            const json = await res.json();
            const p = Number(json?.price || 0);
            if (p > 0 && Number.isFinite(p)) setLivePrice(p);
          }
        }
      } catch {}
    };

    const id = setInterval(fetchTick, 5000);
    return () => clearInterval(id);
  }, [coin]);

  return livePrice || basePrice;
}
