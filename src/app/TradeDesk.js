"use client";

// What the trade robot shows in a review screen, up to the last tap: the live price (every move), how it changed since the
// screen opened, and the robot's checks. Used by the Solana box (TradePanel.js) and the cross-chain box (CrossChainPanel.js).
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Bot, Check, Loader2, X } from "lucide-react";
import { priceWith } from "./currency";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
export const fmtPrice = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "—";
  if (v >= 1000) return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (v >= 0.0001) return v.toLocaleString("en-US", { maximumSignificantDigits: v >= 1 ? 6 : 5, minimumSignificantDigits: 4 });
  const s = v.toFixed(20).split(".")[1];
  const z = s.match(/^0*/)[0].length;
  return `0.0${String(z).split("").map((c) => SUB[c]).join("")}${s.slice(z, z + 4)}`;
};
export const fmtCoins = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1000) return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return v.toLocaleString("en-US", { maximumSignificantDigits: 6 });
};

/** The robot's live check of one coin, every 2 seconds while `on` (every 45 s for the box's small line) */
export function useDesk(mint, on, every = 2000) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!on || !mint) return undefined;
    let off = false;
    let t = null;
    const run = async () => {
      if (document.visibilityState === "visible" || every < 5000) {
        const j = await fetch(`/api/trade-bot?mint=${mint}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!off && j) setD({ ...j, mint, got: Date.now() });
      }
      if (!off) t = setTimeout(run, every);
    };
    run();
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [mint, on, every]);
  return d?.mint === mint ? d : null;
}
/** Redraws every second while `on`, for "2 s ago" */
export function useTick(on) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const id = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [on]);
}

/** The price right now, big, with every move flashed and the change since the screen opened */
export function LivePrice({ usd, sol, side, since, label = "Live price", sinceText = "since you opened this" }) {
  const last = useRef(usd);
  const [flash, setFlash] = useState(null); // { up, n }
  useEffect(() => {
    if (usd > 0 && last.current > 0 && usd !== last.current) setFlash((f) => ({ up: usd > last.current, n: (f?.n || 0) + 1 }));
    if (usd > 0) last.current = usd;
  }, [usd]);
  const ch = since > 0 && usd > 0 ? (usd / since - 1) * 100 : 0;
  const good = side === "buy" ? ch <= 0 : ch >= 0;
  return (
    <div className="relative overflow-hidden rounded-xl border border-emerald-500/40 bg-[#040a07] px-3 py-2.5 mb-2.5" aria-live="off">
      {flash && <span key={flash.n} aria-hidden="true" className={`trade-flash absolute inset-0 ${flash.up ? "bg-emerald-400/25" : "bg-red-500/25"}`} />}
      <div className="relative flex items-center justify-between text-[10.5px] text-emerald-200/60">
        <span className="flex items-center gap-1.5 font-bold">
          <span className="relative flex w-2 h-2">
            <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
            <span className="relative w-2 h-2 rounded-full bg-emerald-400" />
          </span>
          {label}
        </span>
        {Math.abs(ch) >= 0.005 && (
          <span className={`font-bold tabular-nums ${good ? "text-emerald-300" : "text-red-300"}`}>
            {ch > 0 ? "+" : ""}
            {ch.toFixed(2)}% {sinceText}
          </span>
        )}
      </div>
      <p className="relative flex items-baseline gap-2 mt-0.5">
        <b className="text-[22px] leading-tight text-white tabular-nums" data-live-price={usd > 0 ? usd : ""}>
          {usd > 0 ? priceWith(fmtPrice, usd) : "…"}
        </b>
        {sol > 0 && <span className="text-[11.5px] text-emerald-200/60 tabular-nums">{fmtPrice(sol)} SOL</span>}
      </p>
    </div>
  );
}

const ICON = { ok: <Check className="w-3 h-3" strokeWidth={3} />, warn: <AlertTriangle className="w-3 h-3" />, bad: <X className="w-3 h-3" strokeWidth={3} />, run: <Loader2 className="w-3 h-3 animate-spin" />, wait: <span className="w-1.5 h-1.5 rounded-full bg-current" /> };
const TONE = { ok: "bg-emerald-500/20 text-emerald-300", warn: "bg-amber-400/20 text-amber-300", bad: "bg-red-500/20 text-red-300", run: "bg-sky-400/15 text-sky-300", wait: "bg-white/10 text-emerald-200/50" };
/** The robot's checks: [[state, text]] */
export function RobotChecks({ list }) {
  return (
    <div className="mt-2 rounded-xl border border-emerald-900/60 bg-[#040a07] px-2.5 py-2">
      <p className="flex items-center gap-1.5 text-[10.5px] font-black text-emerald-300 mb-1">
        <Bot className="w-3.5 h-3.5" /> Trade robot
      </p>
      <ul className="space-y-1">
        {list.filter(Boolean).map(([state, text], i) => (
          <li key={i} className="flex items-start gap-2 text-[11px] leading-snug text-emerald-100/85">
            <span className={`shrink-0 mt-px grid place-items-center w-4 h-4 rounded-full ${TONE[state]}`}>{ICON[state]}</span>
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The price check in words, from the robot's answer and the live price shown (real: Jupiter's own trade price) */
export function priceCheck(desk, shown, real = false) {
  if (!desk) return ["run", "Checking the price…"];
  if (!desk.price) return real ? ["ok", "Live price: what it really trades at now, from Jupiter"] : ["warn", "No second source has this price right now; compare it yourself."];
  const gap = shown > 0 ? Math.abs(shown / desk.price - 1) * 100 : 0;
  if (desk.status === "conflict") return ["warn", "Price sources don't agree right now. Look at the price twice."];
  if (gap > 3) return ["warn", `The robot's own price is $${fmtPrice(desk.price)}, ${gap.toFixed(1)}% from the one above. It is moving fast.`];
  if (real) return ["ok", `Live price is what it really trades at now (Jupiter); ${desk.status === "exact" ? "its own curve on Solana agrees" : desk.sources > 1 ? `${desk.sources} other sources agree` : "the robot's own price agrees"}`];
  if (desk.status === "exact") return ["ok", "Price read straight from the coin's own curve on Solana"];
  if (desk.status === "verified") return ["ok", desk.sources > 1 ? `Price checked: ${desk.sources} sources agree` : "Price checked"];
  return ["ok", "Price read from its market just now"];
}
