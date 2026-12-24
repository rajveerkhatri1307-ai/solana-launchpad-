"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useVerifyStatus } from "./priceVerifier";

// Small line above the coin table: when the prices, market caps, liquidity and 24h gains on screen were
// last checked by the server's price robot (see priceVerifier.js, api/priceBot.js)
export default function PriceVerifiedBadge() {
  const st = useVerifyStatus();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!st.checkedAt) return null;
  const ago = Math.max(0, Math.round((now - st.checkedAt) / 1000));
  return (
    <div
      className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300/80 mb-1.5 pl-1"
      title="The price robot checks every price, market cap, liquidity and 24h gain on screen every few seconds: coins still on a bonding curve against the curve on-chain (exact), others against the newest real trades in their most-traded pool, Jupiter and DexScreener. A figure that is off is replaced with the verified one."
    >
      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
      <span>Prices &amp; gains verified {ago < 2 ? "just now" : `${ago}s ago`}</span>
      {st.fixed > 0 && <span className="text-emerald-200/50">· {st.fixed} corrected</span>}
    </div>
  );
}
