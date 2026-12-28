"use client";

// "Lock in profits" in the trade box, for a coin the wallet holds:
//  - take-profit presets: one tap fills a Jupiter limit SELL order (Trigger API) at 2x / 3x / 5x of the visitor's own
//    average buy price (pnlLedger.js, from trades made here; else from the price now, and it says so) and opens the
//    usual review screen. Jupiter fills it when the price gets there, also while the site is closed.
//  - trailing stop: Jupiter's limit orders only sell ABOVE the price, so a stop below it can't be left with Jupiter
//    while the site holds no keys. It is a watch in this browser (PriceAlerts.js, every 6 s, checked prices): when the
//    coin falls the chosen % from its highest price since the stop was set, an alert shows and the trade box opens on
//    Sell with the share filled in; the wallet confirms. The box says exactly that.
//  - the open profit of the holding, with its profit card (flexCard.js).
import { useEffect, useMemo, useState } from "react";
import { Share2, ShieldCheck, Target, TrendingDown, X } from "lucide-react";
import { ledger } from "./pnlLedger";
import { savedTrades } from "./jupiterSwap";
import { MIN_ORDER_USD } from "./jupiterLimit";
import { askPermission } from "./PriceAlerts";
import { openFlex } from "./flexCard";
import { refLink } from "./referral";
import { fmtPct } from "./pctFormat";
import { money } from "./currency";

const PRESETS = [
  { pct: 50, x: 2, name: "Money back", sub: "Sell 50% at 2x" },
  { pct: 25, x: 3, name: "Take profit", sub: "Sell 25% at 3x" },
  { pct: 25, x: 5, name: "Moon bag", sub: "Sell 25% at 5x" },
];
const DROPS = [10, 15, 25];
const SHARES = [50, 100];

function useStops(mint) {
  const read = () => (typeof window === "undefined" ? [] : (window.__prAlerts || []).filter((a) => a.trail && a.addr === mint && !a.triggered));
  const [list, setList] = useState(read);
  useEffect(() => {
    const on = () => setList(read());
    on();
    window.addEventListener("pr:alerts", on);
    return () => window.removeEventListener("pr:alerts", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mint]);
  return list;
}

export default function ProfitLock({ owner, mint, symbol, tokUi = 0, curUsd = 0, solUsd = 0, onPreset, trades }) {
  const book = useMemo(() => (owner ? ledger(savedTrades(owner))[mint] : null), [owner, mint, trades]); // eslint-disable-line react-hooks/exhaustive-deps
  const avgUsd = book?.qty > 0 && book.cost > 0 ? book.cost / book.qty : 0;
  const base = avgUsd || curUsd;
  const openPct = avgUsd > 0 && curUsd > 0 ? (curUsd / avgUsd - 1) * 100 : null;
  const heldHere = Math.min(tokUi, book?.qty || 0);
  const openUsd = openPct != null && heldHere > 0 ? (curUsd - avgUsd) * heldHere : null;
  const stops = useStops(mint);
  const [drop, setDrop] = useState(15);
  const [share, setShare] = useState(100);
  const [done, setDone] = useState("");

  if (!(tokUi > 0) || !(curUsd > 0)) return null;

  const startStop = () => {
    askPermission();
    window.dispatchEvent(
      new CustomEvent("pr:addAlert", {
        detail: {
          id: `trail_${mint}_${Date.now()}`,
          addr: mint,
          chain: "solana",
          symbol,
          name: symbol,
          direction: "below",
          target: curUsd * (1 - drop / 100),
          trail: { pct: drop, high: curUsd, share, at: Date.now() },
          triggered: false,
        },
      })
    );
    setDone(`Trailing stop on: ${share}% if ${symbol} falls ${drop}% from its high`);
    setTimeout(() => setDone(""), 4000);
  };
  const flex = () =>
    openFlex({
      kind: "holding",
      symbol,
      name: symbol,
      mint,
      pct: openPct,
      profitUsd: openUsd,
      fromUsd: avgUsd,
      toUsd: curUsd,
      fromLabel: "Bought at",
      toLabel: "Now",
      label: "Open profit",
      link: refLink(owner, { coin: mint }),
      ref: Boolean(owner),
      at: Date.now(),
    });

  return (
    <section className="mt-3 rounded-xl border border-emerald-900/70 bg-black/30 p-2.5" aria-label="Lock in profits">
      <div className="flex items-center gap-1.5">
        <ShieldCheck className="w-4 h-4 text-emerald-400" />
        <h4 className="text-[12.5px] font-black text-white flex-1">Lock in profits</h4>
        {openPct != null && (
          <span className={`text-[12px] font-black tabular-nums ${openPct >= 0 ? "text-emerald-300" : "text-red-300"}`} title="Your average buy price from trades made on CreateCrypto, against the price now">
            {fmtPct(openPct)}
            {openUsd != null && Math.abs(openUsd) >= 0.01 ? ` · ${money(openUsd, { sign: true })}` : ""}
          </span>
        )}
      </div>
      <p className="mt-0.5 text-[10.5px] text-emerald-200/55">
        {avgUsd > 0 ? <>Your average buy: <b className="text-emerald-100">{money(avgUsd, { price: true })}</b> · now {money(curUsd, { price: true })}</> : <>No buy of {symbol} on CreateCrypto in this browser, so targets count from the price now.</>}
      </p>
      {openPct > 0 && openUsd > 0 && (
        <button type="button" onClick={flex} className="mt-1.5 w-full inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11.5px] font-black text-emerald-200 border border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20">
          <Share2 className="w-3.5 h-3.5" /> Share profit card
        </button>
      )}

      {/* take-profit presets */}
      <p className="mt-2 flex items-center gap-1 text-[10.5px] font-black uppercase tracking-wide text-emerald-200/60">
        <Target className="w-3 h-3" /> Take profit {avgUsd > 0 ? "(from your buy price)" : "(from the price now)"}
      </p>
      <div className="mt-1 grid grid-cols-3 gap-1.5">
        {PRESETS.map((p) => {
          const target = base * p.x;
          const coins = (tokUi * p.pct) / 100;
          const past = target <= curUsd * 1.005;
          const worth = coins * (past ? curUsd : target);
          const small = worth < MIN_ORDER_USD;
          return (
            <button
              key={p.sub}
              type="button"
              disabled={small || !(solUsd > 0)}
              title={small ? `Under Jupiter's ${money(MIN_ORDER_USD)} minimum for an order` : past ? `Already past ${p.x}x: sells ${p.pct}% at the market price` : `A limit order: Jupiter sells ${p.pct}% when the price reaches ${money(target, { price: true })}`}
              onClick={() => onPreset(past ? { kind: "market", pct: p.pct } : { kind: "limit", pct: p.pct, priceSol: target / solUsd })}
              className="rounded-lg border border-emerald-900/70 bg-emerald-500/5 hover:bg-emerald-500/15 hover:border-emerald-500/60 px-1 py-1.5 text-center disabled:opacity-40"
            >
              <span className="block text-[11.5px] font-black text-white leading-tight">{past ? `Sell ${p.pct}% now` : p.sub}</span>
              <span className="block text-[9.5px] text-emerald-200/60 leading-tight mt-0.5">{past ? `past ${p.x}x` : `${p.name} · ${money(target, { price: true })}`}</span>
            </button>
          );
        })}
      </div>

      {/* trailing stop */}
      <p className="mt-2.5 flex items-center gap-1 text-[10.5px] font-black uppercase tracking-wide text-emerald-200/60">
        <TrendingDown className="w-3 h-3" /> Trailing stop
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
        <span className="text-emerald-200/60">If it falls</span>
        {DROPS.map((d) => (
          <button key={d} type="button" onClick={() => setDrop(d)} className={`px-2 py-0.5 rounded-md border font-black ${drop === d ? "border-red-400/70 bg-red-500/15 text-red-200" : "border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
            {d}%
          </button>
        ))}
        <span className="text-emerald-200/60">from its high, sell</span>
        {SHARES.map((s) => (
          <button key={s} type="button" onClick={() => setShare(s)} className={`px-2 py-0.5 rounded-md border font-black ${share === s ? "border-red-400/70 bg-red-500/15 text-red-200" : "border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
            {s}%
          </button>
        ))}
      </div>
      <button type="button" onClick={startStop} className="mt-1.5 w-full rounded-lg py-1.5 text-[11.5px] font-black text-red-100 border border-red-500/50 bg-red-500/10 hover:bg-red-500/20">
        Start trailing stop · goes off at {money(curUsd * (1 - drop / 100), { price: true })} now
      </button>
      {done && <p className="mt-1 text-[10.5px] font-bold text-emerald-300">{done}</p>}
      {stops.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {stops.map((a) => (
            <li key={a.id} className="flex items-center gap-1.5 text-[10.5px] text-emerald-100/80">
              <TrendingDown className="w-3 h-3 text-red-300 shrink-0" />
              <span className="flex-1 min-w-0 truncate tabular-nums">
                {a.trail.share}% at −{a.trail.pct}% · high {money(a.trail.high, { price: true })} · goes off at {money(a.target, { price: true })}
              </span>
              <button type="button" aria-label="Stop this trailing stop" onClick={() => window.dispatchEvent(new CustomEvent("pr:delAlert", { detail: a.id }))} className="p-0.5 text-emerald-200/50 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-[9.5px] leading-snug text-emerald-200/45">
        Take-profit orders sit with Jupiter and fill even when CreateCrypto is closed (Jupiter charges 0.1% when one fills). A trailing stop is watched in this browser while
        CreateCrypto is open, every 6 seconds: when it goes off you get an alert and the sale opens, and your wallet confirms it. CreateCrypto never holds your coins, so it can't sell
        on its own.
      </p>
    </section>
  );
}
