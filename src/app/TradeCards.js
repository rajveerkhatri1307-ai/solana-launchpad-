"use client";

// Says what became of a trade or a limit order when its own box can't any more (it was closed, another coin is open, or
// Solana took long): a card at the top of the page and, where allowed, a browser notification.
import { useEffect, useState } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import { isHeld, startWatching } from "./tradeWatch";
import { fmtCoins } from "./TradeDesk";

export default function TradeCards() {
  const [cards, setCards] = useState([]);
  useEffect(() => startWatching(), []);
  useEffect(() => {
    const show = (c) => {
      setCards((l) => [c, ...l.filter((x) => x.id !== c.id)].slice(0, 3));
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible")
        try {
          new Notification(c.title, { body: c.text, tag: c.id });
        } catch {} // phones only allow notifications from a service worker: the card still shows
    };
    const onReceipt = (e) => {
      const { trade: t, state, why, receipt: r, sig } = e.detail;
      if (isHeld(sig)) return; // its own box is open and says so itself
      const buy = t.side === "buy";
      if (state === "landed")
        show({ id: sig, ok: true, title: `Your ${t.symbol} ${buy ? "purchase" : "sale"} went through`, text: r?.mint ? (buy ? `${fmtCoins(r.coins)} ${t.symbol} for ${fmtCoins(r.sol)} SOL` : `${fmtCoins(r.coins)} ${t.symbol} sold for ${fmtCoins(r.sol)} SOL`) : "It is in your wallet's activity." });
      else show({ id: sig, ok: false, title: `Your ${t.symbol} ${buy ? "purchase" : "sale"} didn't happen`, text: why || "Nothing was spent." });
    };
    const onLimit = (e) => {
      const o = e.detail;
      const buy = o.side === "buy";
      const coins = `${fmtCoins(buy ? o.got : o.paid)} ${o.symbol}`;
      const sol = `${fmtCoins(buy ? o.paid : o.got)} SOL`;
      if (o.status === "filled" || o.status === "part") show({ id: o.order, ok: true, title: `Limit ${o.side} ${o.status === "part" ? "partly filled" : "filled"}: ${o.symbol}`, text: buy ? `You got ${coins} for ${sol}.` : `You sold ${coins} for ${sol}.` });
      else if (o.status === "expired") show({ id: o.order, ok: false, title: `Your limit ${o.side} of ${o.symbol} expired`, text: "The price didn't get there in time. What you put in is back in your wallet." });
    };
    window.addEventListener("pr:receipt", onReceipt);
    window.addEventListener("pr:limit", onLimit);
    return () => {
      window.removeEventListener("pr:receipt", onReceipt);
      window.removeEventListener("pr:limit", onLimit);
    };
  }, []);
  if (!cards.length) return null;
  return (
    <div role="status" className="fixed z-[1000] top-3 left-3 right-3 sm:right-auto sm:left-4 sm:top-20 sm:w-[340px] space-y-2 pointer-events-none">
      {cards.map((c) => (
        <div key={c.id} className={`pointer-events-auto flex items-start gap-3 rounded-2xl border bg-[#0c1a12] p-3 shadow-2xl ${c.ok ? "border-emerald-400/60" : "border-amber-400/60"}`}>
          <span className={`grid place-items-center w-8 h-8 rounded-full shrink-0 ${c.ok ? "bg-emerald-500 text-black" : "bg-amber-400 text-black"}`}>{c.ok ? <Check className="w-4 h-4" strokeWidth={3} /> : <AlertTriangle className="w-4 h-4" />}</span>
          <span className="min-w-0 flex-1">
            <b className="block text-[14px] text-white leading-tight">{c.title}</b>
            <span className="block text-[12.5px] text-emerald-100/75">{c.text}</span>
          </span>
          <button type="button" aria-label="Close" onClick={() => setCards((l) => l.filter((x) => x.id !== c.id))} className="p-1 text-emerald-200/60 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
