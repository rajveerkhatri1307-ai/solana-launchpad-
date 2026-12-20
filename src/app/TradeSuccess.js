"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Wallet, X } from "lucide-react";

// Success screen shown after a buy, sell or limit order goes through. Real figures only: what the
// trade paid and received, as the trade reported them. Animation moves only transform/opacity.
export default function TradeSuccess({ data, onClose }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!data) return;
    setCopied(false);
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data, onClose]);
  if (!data) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.signature);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  const toWallet = () => {
    onClose?.();
    window.dispatchEvent(new CustomEvent("pr:goto", { detail: "portfolio" }));
  };
  const sell = data.side === "sell";

  return (
    <div className="fixed inset-0 z-[95] bg-black/75 flex items-end sm:items-center justify-center p-3" onClick={onClose}>
      <div className="trade-success-card w-full max-w-sm bg-[#07120d] border border-emerald-500/60 rounded-2xl p-5 text-center" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end -mt-2 -mr-2">
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-emerald-200/60 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <div className="relative mx-auto w-16 h-16 mb-3">
          <span className="trade-success-ring absolute inset-0 rounded-full bg-emerald-400/30" />
          <span className="trade-success-check absolute inset-0 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-500/30">
            <Check className="w-9 h-9 text-black" strokeWidth={3} />
          </span>
        </div>
        <p className="font-black text-white text-lg">{data.title}</p>
        {data.subtitle && <p className="text-[12px] text-emerald-200/80 mt-1">{data.subtitle}</p>}

        {data.lines?.length > 0 && (
          <div className="mt-4 space-y-1.5 text-left bg-black/30 rounded-xl p-3 text-[12px]">
            {data.lines.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <span className="text-emerald-200/60">{k}</span>
                <span className="font-bold text-white text-right">{v}</span>
              </div>
            ))}
          </div>
        )}
        {data.note && <p className="mt-3 text-[11px] text-emerald-200/70">{data.note}</p>}

        {data.signature && (
          <button type="button" onClick={copy} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-300 hover:text-white">
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : `Transaction ${data.signature.slice(0, 6)}…${data.signature.slice(-4)}`}
          </button>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={toWallet} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-700 text-emerald-200 font-black text-xs py-2.5 hover:bg-emerald-950/60">
            <Wallet className="w-4 h-4" /> My wallet
          </button>
          <button type="button" onClick={onClose} className={`rounded-xl font-black text-xs py-2.5 text-black ${sell ? "bg-red-400 hover:bg-red-300" : "bg-emerald-500 hover:bg-emerald-400"}`}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
