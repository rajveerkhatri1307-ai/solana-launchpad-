"use client";

// Live prices for the callouts on screen: Solana coins through the per-second feed (curve coins straight from the
// chain), exchange coins from /api/cex-live every 3 s. Prices go into the shared quote store (liveQuotes.js), and
// the returned number changes with every new price, so a callout's P/L moves the moment its coin does.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEverySecondPrices, computeLiveGrowthRates } from "./useEverySecondPrices";
import { putQuotes, keptPrice, liveQuote } from "./liveQuotes";
import { isOnScreen } from "./browserSparklines";
import { stakeOf, cs, curCode, groupNum, shortNum } from "./currency";

// rows: [{ a: address or exchange id, c: chain ("" = exchange coin), y: ticker, p: last price }]
export function useLiveCallPrices(rows) {
  const [v, setV] = useState(0);
  const [seen, setSeen] = useState("");
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // which callouts are on screen (their cards carry data-addr and are watched by watchRow)
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const on = [];
      for (const r of rowsRef.current || []) if (r?.a && isOnScreen(r.a) && !on.includes(r.a)) on.push(r.a);
      const key = on.slice(0, 40).join(",");
      setSeen((s) => (s === key ? s : key));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const onScreen = useMemo(() => {
    const want = new Set(seen ? seen.split(",") : []);
    const byA = new Map();
    for (const r of rows || []) if (want.has(r.a) && !byA.has(r.a)) byA.set(r.a, r);
    return [...byA.values()];
  }, [rows, seen]);
  const sol = useMemo(
    () => onScreen.filter((r) => r.c === "solana").map((r) => ({ chainId: "solana", baseToken: { address: r.a, symbol: r.y || "" }, priceUsd: r.p })),
    [onScreen]
  );
  const cexIds = useMemo(() => onScreen.filter((r) => !r.c && String(r.a).length < 32).map((r) => r.a).slice(0, 40).join(","), [onScreen]);

  const onSecond = useCallback((updates) => {
    const out = {};
    for (const [mint, d0] of Object.entries(updates)) {
      const { keepPrice, ...d } = keptPrice(d0, liveQuote(mint)?.priceUsd);
      const g = computeLiveGrowthRates(mint, d.priceUsd, d.h24 ?? null, d.h1 ?? null);
      out[mint] = { ...d, h24: g.h24, h1: g.h1 };
    }
    putQuotes(out);
    setV((x) => x + 1);
  }, []);
  useEverySecondPrices(sol, onSecond);

  useEffect(() => {
    if (!cexIds) return undefined;
    let dead = false;
    let busy = false;
    const run = async () => {
      if (dead || busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const r = await fetch(`/api/cex-live?ids=${encodeURIComponent(cexIds)}&bn=1`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (dead || !d?.prices) return;
        const out = {};
        for (const [id, x] of Object.entries(d.prices)) if (x?.p > 0) out[id] = { priceUsd: x.p };
        if (Object.keys(out).length) {
          putQuotes(out);
          setV((x) => x + 1);
        }
      } catch {
      } finally {
        busy = false;
      }
    };
    run();
    const id = setInterval(run, 3000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [cexIds]);

  return v;
}

// P/L of a stake put in at the call, in the visitor's currency: stake × (price now ÷ price at the call − 1). A coin that died =
// the whole stake. The stake is a round amount of about ten dollars there (₹1,000, $10, €10, ¥2,000: stakeOf in currency.js).
export const stake = () => stakeOf();
export const stakeText = () => `${cs()}${groupNum(stakeOf(), 0, 0)}`;
export function inrPnl(v) {
  const a = Math.abs(v);
  const sign = v >= 0.005 * stakeOf() ? "+" : v <= -0.005 * stakeOf() ? "−" : "";
  const t = curCode() === "INR" && a >= 1e5 ? shortNum(a) : a >= 1e7 ? shortNum(a) : groupNum(a, 0, a >= 100 ? 0 : 2);
  return `${sign}${cs()}${t}`;
}

// The P/L figure itself: green or red, and it flashes when a new price moves it
export function LivePnl({ ratio, dead = false, className = "" }) {
  const v = dead ? -stakeOf() : Number.isFinite(ratio) && ratio > 0 ? stakeOf() * (ratio - 1) : null;
  const prev = useRef(v);
  const [flash, setFlash] = useState("");
  useEffect(() => {
    if (v == null || prev.current == null) {
      prev.current = v;
      return undefined;
    }
    if (Math.abs(v - prev.current) < 0.5) return undefined;
    setFlash(v > prev.current ? "pnl-up" : "pnl-down");
    prev.current = v;
    const t = setTimeout(() => setFlash(""), 700);
    return () => clearTimeout(t);
  }, [v]);
  if (v == null) return <span className={className}>—</span>;
  const tone = v >= 0.5 ? "text-emerald-400" : v <= -0.5 ? "text-red-400" : "text-white/80";
  return <span className={`inline-block rounded px-0.5 tabular-nums ${tone} ${flash} ${className}`}>{inrPnl(v)}</span>;
}
