"use client";

// Watches the visitor's price alerts (set on a coin's page or in the AI Analyst's plan) while the site is open, in any
// tab of the browser, and says so on the page and with a browser notification when a coin gets there. Prices come from
// the site's own checked sources: the exchange robot, the price robot, and the main pool of another chain's coin.
import { useEffect, useRef, useState } from "react";
import { BellRing, X } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { pickTradingPool } from "./pickPool";
import TgAlertsButton from "./TgAlertsButton";
import { localNotify, useTgLink, usePushLink } from "./tgAlerts";

const EVERY = 12000;
const FAST = 6000; // while a trailing stop is waiting: memecoins move fast
const isMint = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
const json = (url, opts) => fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000), ...opts }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

/** The price now of every coin with a waiting alert: { addr: price }. */
async function pricesOf(alerts) {
  const addrs = [...new Set(alerts.map((a) => a.addr))];
  const chainOf = Object.fromEntries(alerts.map((a) => [a.addr, a.chain]));
  const cex = addrs.filter((a) => a.length < 32).slice(0, 60);
  const sol = addrs.filter((a) => isMint(a) && (!chainOf[a] || chainOf[a] === "solana")).slice(0, 30);
  const other = addrs.filter((a) => a.length >= 32 && !sol.includes(a) && chainOf[a]).slice(0, 8);
  const [c, s, ...o] = await Promise.all([
    cex.length ? json(`/api/cex-live?bn=1&ids=${cex.join(",")}`) : null,
    sol.length ? json("/api/verify-prices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coins: sol.map((mint) => ({ mint })) }) }) : null,
    ...other.map((a) => json(`https://api.dexscreener.com/token-pairs/v1/${chainOf[a]}/${a}`)),
  ]);
  const out = {};
  for (const [id, x] of Object.entries(c?.prices || {})) if (x.p > 0) out[id] = x.p;
  // two sources that don't agree are no reason to wake anybody
  for (const [m, x] of Object.entries(s?.results || {})) if (x?.price > 0 && x.status !== "conflict") out[m] = x.price;
  other.forEach((a, i) => {
    const p = Array.isArray(o[i]) ? Number(pickTradingPool(o[i], a, chainOf[a])?.priceUsd) : 0;
    if (p > 0) out[a] = p;
  });
  return out;
}

/** Asks once for browser notifications, when an alert is first set. */
export function askPermission() {
  if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
}

export default function PriceAlerts({ alerts = [], onHit, onOpen, onRaise }) {
  const [shown, setShown] = useState([]);
  const waiting = useRef([]);
  waiting.current = alerts.filter((a) => !a.triggered && a.addr && a.target > 0);
  const on = waiting.current.length > 0;
  const fast = waiting.current.some((a) => a.trail);
  useEffect(() => {
    if (!on) return undefined;
    let stop = false;
    let busy = false;
    const look = async () => {
      if (busy || stop || !waiting.current.length) return;
      busy = true;
      try {
        const now = await pricesOf(waiting.current);
        if (stop) return;
        // a trailing stop follows the coin's highest checked price since it was set, and goes off that many % below it
        const raised = waiting.current
          .filter((a) => a.trail && now[a.addr] > (a.trail.high || 0))
          .map((a) => ({ id: a.id, high: now[a.addr], target: now[a.addr] * (1 - a.trail.pct / 100) }));
        if (raised.length) onRaise?.(raised);
        const hits = waiting.current.filter((a) => now[a.addr] > 0 && (a.direction === "above" ? now[a.addr] >= a.target : now[a.addr] <= a.target)).map((a) => ({ ...a, hitPrice: now[a.addr], hitAt: Date.now() }));
        if (!hits.length) return;
        onHit(hits);
        setShown((l) => [...hits, ...l].slice(0, 3));
        // through the service worker where there is one (phones show notifications only that way); the card on the page shows anyway
        for (const h of hits)
          localNotify(
            h.trail ? `${h.symbol} fell ${h.trail.pct}% from its high` : `${h.symbol} is ${h.direction} ${formatExactPrice(h.target)}`,
            h.trail ? `Now ${formatExactPrice(h.hitPrice)}. Your trailing stop on CreateCrypto: open it to sell.` : `Now ${formatExactPrice(h.hitPrice)}. Your alert on CreateCrypto.`,
            `/?coin=${encodeURIComponent(h.addr)}`,
            h.id
          );
      } finally {
        busy = false;
      }
    };
    look();
    const id = setInterval(look, fast ? FAST : EVERY);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [on, fast]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown.length) return null;
  const close = (id) => setShown((l) => l.filter((x) => x.id !== id));
  return (
    <div role="status" className="fixed z-[1000] top-3 left-3 right-3 sm:left-auto sm:right-4 sm:top-20 sm:w-[340px] space-y-2 pointer-events-none">
      {shown.map((h) => (
        <div key={h.id} className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-amber-400/50 bg-[#0c1a12] p-3 shadow-2xl">
          <TokenLogo src={h.img} mint={h.addr} symbol={h.symbol} sizeClass="w-9 h-9" />
          <button type="button" onClick={() => (close(h.id), onOpen?.(h))} className="min-w-0 flex-1 text-left">
            <b className="flex items-center gap-1.5 text-[14px] text-white leading-tight"><BellRing className="w-3.5 h-3.5 text-amber-300" /> {h.trail ? `${h.symbol} fell ${h.trail.pct}% from its high` : `${h.symbol} is ${h.direction} ${formatExactPrice(h.target)}`}</b>
            <span className="block text-[12.5px] text-emerald-100/70">{h.trail ? `Now ${formatExactPrice(h.hitPrice)}. Tap to sell ${h.trail.share}%: your wallet confirms.` : `Now ${formatExactPrice(h.hitPrice)}. Tap for its chart.`}</span>
          </button>
          <button type="button" aria-label="Close" onClick={() => close(h.id)} className="p-1 text-emerald-200/60 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  );
}

/** The visitor's alerts, waiting and reached. */
export function MyAlerts({ alerts = [], onDelete }) {
  const tg = useTgLink();
  const dev = usePushLink();
  if (!alerts.length) return null;
  return (
    <section className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 sm:p-4">
      <h3 className="text-[15px] font-black text-white leading-tight">Your price alerts</h3>
      <p className="text-[12px] text-emerald-200/60 mt-0.5 mb-2">{tg || dev ? "Checked all day: they reach you even when CreateCrypto is closed." : "Checked every few seconds while CreateCrypto is open in your browser."}</p>
      <div className="mb-2 max-w-sm"><TgAlertsButton compact /></div>
      <ul className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
        {alerts.slice(0, 30).map((a) => (
          <li key={a.id} className="flex items-center gap-2 py-1.5 border-b border-emerald-900/40 text-[13px]">
            <TokenLogo src={a.img} mint={a.addr} symbol={a.symbol} sizeClass="w-6 h-6" />
            <b className="text-white">{a.symbol}</b>
            <span className="min-w-0 flex-1 truncate text-emerald-100/75 tabular-nums">{a.trail ? `trailing stop ${a.trail.pct}% · now at ${formatExactPrice(a.target)}` : `${a.direction} ${formatExactPrice(a.target)}`}</span>
            {a.triggered && <span className="text-[12px] font-bold text-amber-300">reached</span>}
            <button type="button" onClick={() => onDelete(a.id)} aria-label={`Delete the ${a.symbol} alert`} className="p-1 text-emerald-200/50 hover:text-white"><X className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
