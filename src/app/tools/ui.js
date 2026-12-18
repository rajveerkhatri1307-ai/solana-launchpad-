"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";

// Search and favourites across every tool: the Tools tab provides these, each card reads them
export const ToolFilter = createContext({ query: "", onlyFavs: false, favs: new Set(), toggleFav: () => {} });

export function ToolCard({ n, icon: Icon, iconCls = "text-emerald-400", title, desc, children, wide = false }) {
  const { query, onlyFavs, favs, toggleFav } = useContext(ToolFilter);
  const q = query.trim().toLowerCase();
  if (q && !`${n} ${title} ${desc || ""}`.toLowerCase().includes(q)) return null;
  if (onlyFavs && !favs.has(n)) return null;
  const fav = favs.has(n);
  return (
    <div className={`bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2.5 ${wide ? "md:col-span-2" : ""}`}>
      <div className="space-y-1">
        <h3 className="font-black text-white flex items-center gap-1.5">
          {Icon && <Icon className={`w-4 h-4 shrink-0 ${iconCls}`} />} <span className="flex-1 min-w-0">{n}. {title}</span>
          <button type="button" onClick={() => toggleFav(n)} title={fav ? "Remove from favourites" : "Add to favourites"} className={`shrink-0 text-base leading-none ${fav ? "text-amber-300" : "text-emerald-200/30 hover:text-amber-200"}`}>
            {fav ? "★" : "☆"}
          </button>
        </h3>
        {desc && <p className="text-[10.5px] text-emerald-200/60 leading-snug">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

export function Field({ label, ...props }) {
  const cls = "w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-white outline-none";
  return (
    <label className="block space-y-0.5">
      {label && <span className="text-[10px] text-emerald-200/60">{label}</span>}
      {props.rows ? <textarea {...props} className={`${cls} font-mono text-[11px]`} /> : <input {...props} className={cls} />}
    </label>
  );
}

export function RunButton({ busy, onClick, children, tone = "green", disabled }) {
  const tones = {
    green: "bg-emerald-500 hover:bg-emerald-400 text-black",
    red: "bg-red-500 hover:bg-red-400 text-white",
    yellow: "bg-yellow-400 hover:bg-yellow-300 text-black",
    ghost: "bg-[#040a07] border border-emerald-700/70 text-emerald-300 hover:text-white",
  };
  return (
    <button type="button" disabled={busy || disabled} onClick={onClick} className={`w-full inline-flex items-center justify-center gap-1.5 font-black py-2 rounded-lg disabled:opacity-60 transition ${tones[tone]}`}>
      {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {children}
    </button>
  );
}

export function Result({ state }) {
  if (!state) return null;
  if (state.status) return <p className="text-[11px] text-emerald-300 font-bold">{state.status}</p>;
  if (state.error) return <p className="text-[11px] text-red-300 font-bold bg-red-500/10 border border-red-500/30 rounded-lg p-2">{state.error}</p>;
  if (state.text)
    return (
      <div className="text-[11px] text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2 space-y-1">
        <p className="font-bold">{state.text}</p>
        {state.sig && (
          <a href={`https://solscan.io/tx/${state.sig}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-400 hover:text-white">
            View on Solscan <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    );
  return null;
}

// Runs an async tool action with busy/status/result state; confirm() guards irreversible actions
export function useRunner() {
  const [busy, setBusy] = useState("");
  const [results, setResults] = useState({});
  const run = async (key, fn, confirmText) => {
    if (confirmText && typeof window !== "undefined" && !window.confirm(confirmText)) return;
    setBusy(key);
    setResults((r) => ({ ...r, [key]: { status: "Working..." } }));
    try {
      const out = await fn((status) => setResults((r) => ({ ...r, [key]: { status } })));
      setResults((r) => ({ ...r, [key]: out?.text ? out : { text: "Done." } }));
    } catch (e) {
      const msg = String(e?.message || "Something went wrong.");
      setResults((r) => ({ ...r, [key]: { error: /User rejected|rejected the request/i.test(msg) ? "Cancelled in your wallet." : msg } }));
    } finally {
      setBusy("");
    }
  };
  return { busy, results, run };
}

// Real SOL/USD price (Binance, then CoinGecko, then DexScreener). 0 until loaded.
export function useSolPrice() {
  const [price, setPrice] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sources = [
        ["https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT", (d) => d?.price],
        ["https://data-api.binance.vision/api/v3/ticker/price?symbol=SOLUSDT", (d) => d?.price],
        ["https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", (d) => d?.solana?.usd],
        ["https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112", (d) => (d?.pairs || []).find((p) => p.quoteToken?.symbol === "USDC")?.priceUsd],
      ];
      for (const [url, pick] of sources) {
        try {
          const r = await fetch(url);
          const v = Number(pick(r.ok ? await r.json() : null));
          if (v > 0) {
            if (!cancelled) setPrice(v);
            return;
          }
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return price;
}

export const usd = (n, max = 2) => (Number.isFinite(n) ? "$" + n.toLocaleString("en-US", { maximumFractionDigits: max }) : "—");
export const short = (a) => (a ? `${a.slice(0, 4)}...${a.slice(-4)}` : "");
