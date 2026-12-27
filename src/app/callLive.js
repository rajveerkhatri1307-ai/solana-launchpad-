"use client";

// Live prices for the callouts on screen: Solana coins through the per-second feed (curve coins straight from the
// chain), exchange coins from /api/cex-live every 3 s. Prices go into the shared quote store (liveQuotes.js), and
// the returned number changes with every new price, so a callout's P/L moves the moment its coin does.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEverySecondPrices, computeLiveGrowthRates } from "./useEverySecondPrices";
import { putQuotes, keptPrice, liveQuote } from "./liveQuotes";
import { isOnScreen } from "./browserSparklines";
import { stakeOf, cs, curCode, groupNum, shortNum, moneyShort } from "./currency";
import { formatExactPrice } from "./chartHelpers";
import { fmtPct, pctTitle } from "./pctFormat";
import { ArrowRight, Skull } from "lucide-react";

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

// A call from then to now: what the coin (or the caller's holding) was worth when it was called, an arrow, what it is worth
// now (moving and flashing with each real price), and the money gained or lost in between. `cap` = money amounts (market cap
// or a holding), else prices. A coin nothing trades any more = "Gone".
export function CallMove({ then, now, cap = true, dead = false, labels = ["At call", "Now"], title, className = "" }) {
  const prev = useRef(now);
  const [flash, setFlash] = useState("");
  useEffect(() => {
    if (!(now > 0) || !(prev.current > 0)) {
      prev.current = now;
      return undefined;
    }
    if (Math.abs(now / prev.current - 1) < 0.0005) return undefined;
    setFlash(now > prev.current ? "pnl-up" : "pnl-down");
    prev.current = now;
    const t = setTimeout(() => setFlash(""), 700);
    return () => clearTimeout(t);
  }, [now]);
  if (!(then > 0)) return null;
  const write = (v) => (cap ? moneyShort(v) : formatExactPrice(v));
  const ch = now > 0 ? now / then - 1 : null;
  const tone = dead ? "red" : ch == null || Math.abs(ch) < 0.002 ? "flat" : ch > 0 ? "up" : "down";
  const text = { up: "text-emerald-400", down: "text-red-400", red: "text-red-400", flat: "text-white/80" }[tone];
  const box = { up: "border-emerald-500/35 bg-emerald-500/[0.07]", down: "border-red-500/35 bg-red-500/[0.07]", red: "border-red-500/35 bg-red-500/[0.07]", flat: "border-purple-500/25 bg-white/[0.03]" }[tone];
  const diff = now > 0 ? now - then : 0;
  return (
    <div className={`flex items-stretch rounded-xl border ${box} ${className}`} title={title}>
      <div className="flex-1 sm:flex-none px-2.5 py-1.5 text-left sm:text-right">
        <p className="text-[10px] font-black uppercase tracking-wide text-purple-100/45">{labels[0]}</p>
        <p className="font-black text-white/85 text-[14px] sm:text-[15px] tabular-nums whitespace-nowrap">{write(then)}</p>
      </div>
      <div className="flex items-center px-0.5">
        <ArrowRight className={`w-4 h-4 ${text}`} aria-hidden="true" />
      </div>
      <div className="flex-1 sm:flex-none px-2.5 py-1.5 text-right">
        <p className="text-[10px] font-black uppercase tracking-wide text-purple-100/45">{labels[1]}</p>
        {dead ? (
          <p className="inline-flex items-center gap-1 font-black text-[14px] text-red-400"><Skull className="w-3.5 h-3.5" /> Gone</p>
        ) : (
          <p className={`font-black text-[15px] sm:text-[16px] tabular-nums whitespace-nowrap rounded px-0.5 ${text} ${flash}`}>{now > 0 ? write(now) : "—"}</p>
        )}
        {cap && !dead && tone !== "flat" && <p className={`text-[10.5px] font-black tabular-nums whitespace-nowrap ${text}`}>{diff > 0 ? "+" : "−"}{moneyShort(Math.abs(diff))}</p>}
      </div>
    </div>
  );
}

// A robot's callout: nobody bought anything, so the card shows the coin's real gain since the call (big, green or red, flashing
// on each move) with its real price then and now under it. Never a made-up amount of money.
export function CallGain({ ratio, p0, now, dead = false, className = "" }) {
  const ch = dead ? -100 : Number.isFinite(ratio) && ratio > 0 ? (ratio - 1) * 100 : null;
  const prev = useRef(ch);
  const [flash, setFlash] = useState("");
  useEffect(() => {
    if (ch == null || prev.current == null) {
      prev.current = ch;
      return undefined;
    }
    if (Math.abs(ch - prev.current) < 0.05) return undefined;
    setFlash(ch > prev.current ? "pnl-up" : "pnl-down");
    prev.current = ch;
    const t = setTimeout(() => setFlash(""), 700);
    return () => clearTimeout(t);
  }, [ch]);
  if (ch == null) return null;
  const tone = dead || ch <= -0.2 ? "down" : ch >= 0.2 ? "up" : "flat";
  const text = { up: "text-emerald-400", down: "text-red-400", flat: "text-white/80" }[tone];
  const box = { up: "border-emerald-500/35 bg-emerald-500/[0.07]", down: "border-red-500/35 bg-red-500/[0.07]", flat: "border-purple-500/25 bg-white/[0.03]" }[tone];
  return (
    <div className={`rounded-xl border px-3 py-1.5 text-right ${box} ${className}`} title={dead ? "The coin lost its market after it was called" : `${pctTitle(ch)} since it was called, from the real price then (${formatExactPrice(p0)}) and now`}>
      <p className="text-[10px] font-black uppercase tracking-wide text-purple-100/45">Since called</p>
      {dead ? (
        <p className="inline-flex items-center gap-1 font-black text-[16px] text-red-400"><Skull className="w-3.5 h-3.5" /> Gone</p>
      ) : (
        <p className={`font-black text-[18px] sm:text-[20px] leading-tight tabular-nums whitespace-nowrap rounded px-0.5 ${text} ${flash}`}>{fmtPct(ch)}</p>
      )}
      {p0 > 0 && !dead && (
        <p className="text-[10.5px] font-bold tabular-nums whitespace-nowrap text-purple-100/50">
          {formatExactPrice(p0)} → {now > 0 ? formatExactPrice(now) : "—"}
        </p>
      )}
    </div>
  );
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
