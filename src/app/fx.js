"use client";

import { useEffect, useState } from "react";

// Live USD -> INR rate (open.er-api.com), kept 30 min and shared by every page. No rate -> $ only (never a made-up rate).
let FX = { rate: 0, at: 0 };
let pending = null;
export async function usdInr() {
  if (FX.rate > 0 && Date.now() - FX.at < 30 * 60_000) return FX.rate;
  if (!pending) {
    pending = (async () => {
      try {
        const d = await (await fetch("https://open.er-api.com/v6/latest/USD")).json();
        const r = Number(d?.rates?.INR);
        if (r > 0) FX = { rate: r, at: Date.now() };
      } catch {}
      pending = null;
      return FX.rate;
    })();
  }
  return pending;
}

export function useUsdInr() {
  const [rate, setRate] = useState(FX.rate);
  useEffect(() => {
    let dead = false;
    usdInr().then((r) => !dead && r > 0 && setRate(r));
    return () => {
      dead = true;
    };
  }, []);
  return rate;
}

// "₹3,74,210" (Indian grouping); "" when there's no rate
export function inr(usd, rate, digits = 0) {
  if (!(rate > 0) || !Number.isFinite(usd)) return "";
  const v = usd * rate;
  const d = Math.abs(v) < 10 ? Math.max(digits, 2) : digits;
  return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}
