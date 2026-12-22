"use client";

import React, { useMemo, useState } from "react";
import { Search, Loader2, ShieldCheck } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { coinChain, chainLabel } from "./chains";
import { isGenuine } from "./coinQuality";
import { useCoinSearch } from "./HubChartLab";

// Spot trading: an exchange-style market list. Buy / Sell open the coin's own page (real chart, the
// Jupiter or cross-chain trade box) already switched to that side. Every figure is the coin list's own.
const LONG = "#16c784", SHORT = "#ea3943";
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const usd = (n) => (!n ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const STABLE = /^(USD|EUR|DAI|FDUSD|TUSD|PYUSD|BUSD|USDE)/i;
// Leave out dollar stablecoins (price pinned near $1) and wash-traded or collapsed coins
// (24h volume over 50× the market cap, or down 95%+), which nobody should be pointed at
const tradeable = (c) => {
  const p = num(c.priceUsd), mc = num(c.marketCap) || num(c.fdv), vol = num(c.volume?.h24), chg = Number(c.priceChange?.h24);
  if (STABLE.test(c.baseToken?.symbol || "") || (p > 0.97 && p < 1.03 && Math.abs(chg || 0) < 1)) return false;
  if (!(mc > 0) || vol > mc * 50) return false;
  return !(Number.isFinite(chg) && chg <= -95);
};
const ageText = (t) => {
  const m = Math.max(0, (Date.now() - t) / 60000);
  return m < 60 ? `${Math.floor(m)}m` : m < 1440 ? `${Math.floor(m / 60)}h` : m < 525600 ? `${Math.floor(m / 1440)}d` : `${Math.floor(m / 525600)}y`;
};
const keyOf = (c) => `${coinChain(c) || "cex"}:${c?.baseToken?.address || ""}`;
// Categories like the home market table. Every list holds only coins that passed the safety check
// (coinSafety.js, applied to the coin list before it reaches this page) and the quality check.
const FILTERS = [
  ["trending", "Trending"],
  ["new", "New"],
  ["gainers", "Top gainers"],
  ["movers", "Movers 1h"],
  ["volume", "Top volume"],
  ["losers", "Top losers"],
  ["big", "Big market cap"],
  ["chains", "Other chains"],
];
const born = (c) => {
  const t = c.createdAt || c.pairCreatedAt;
  return Number(t) || Date.parse(t || "") || 0;
};
const pctOf = (c, k) => {
  const v = c.priceChange?.[k];
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null;
};
const mcapOf = (c) => num(c.marketCap) || num(c.fdv);

export default function TradeSpot({ coins = [], onChart }) {
  const [filter, setFilter] = useState(() => {
    try {
      const v = localStorage.getItem("pr_spot_cat_v1");
      return FILTERS.some(([id]) => id === v) ? v : "trending";
    } catch {
      return "trending";
    }
  });
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(60);
  const { results, busy } = useCoinSearch(q, coins);

  const list = useMemo(() => {
    if (q.trim()) return results;
    const seen = new Set();
    const out = coins.filter((c) => {
      const a = c?.baseToken?.address;
      if (!a || !(num(c.priceUsd) > 0)) return false;
      const ch = coinChain(c);
      let ok;
      if (filter === "big") ok = (!ch && !STABLE.test(c.baseToken?.symbol || "")) || (ch === "solana" && isGenuine(c) && tradeable(c) && mcapOf(c) >= 1e6);
      else if (filter === "chains") ok = ch && ch !== "solana" && tradeable(c);
      else ok = ch === "solana" && isGenuine(c) && tradeable(c);
      if (ok && filter === "movers") ok = pctOf(c, "h1") != null;
      if (ok && (filter === "gainers" || filter === "losers")) ok = pctOf(c, "h24") != null;
      if (ok && filter === "new") ok = born(c) > 0;
      if (!ok) return false;
      const k = keyOf(c);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const by = {
      // most real trades in 24h, then volume: where the action is right now
      trending: (x, y) => num(y.txns?.h24?.buys) + num(y.txns?.h24?.sells) - (num(x.txns?.h24?.buys) + num(x.txns?.h24?.sells)) || num(y.volume?.h24) - num(x.volume?.h24),
      new: (x, y) => born(y) - born(x),
      gainers: (x, y) => pctOf(y, "h24") - pctOf(x, "h24"),
      losers: (x, y) => pctOf(x, "h24") - pctOf(y, "h24"),
      movers: (x, y) => Math.abs(pctOf(y, "h1")) - Math.abs(pctOf(x, "h1")),
      volume: (x, y) => num(y.volume?.h24) - num(x.volume?.h24),
      big: (x, y) => mcapOf(y) - mcapOf(x),
      chains: (x, y) => num(y.volume?.h24) - num(x.volume?.h24),
    }[filter];
    return out.sort(by);
  }, [coins, filter, q, results]);

  const open = (c, side) => onChart?.({ ...c, tradeSide: side });

  return (
    <div className="space-y-3">
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 flex flex-col md:flex-row md:items-center gap-2">
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {FILTERS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id);
                try {
                  localStorage.setItem("pr_spot_cat_v1", id);
                } catch {}
                setQ("");
                setShown(60);
              }}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-black ${!q && filter === id ? "bg-emerald-500 text-black" : "text-emerald-200/70 border border-emerald-900/70 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="relative flex-1">
          <Search className="w-4 h-4 text-emerald-300/70 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search any coin to trade: name, ticker or contract address"
            className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl pl-9 pr-9 py-2 text-xs text-white outline-none"
          />
          {busy && <Loader2 className="w-4 h-4 text-emerald-300 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />}
        </label>
      </div>

      <div className="flex items-start gap-2 text-[11px] text-emerald-100/60 px-1">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0 mt-0.5" />
        <span>
          Spot trades run from your own wallet: Solana coins through Jupiter with 0% CreateCrypto brokerage, other chains and real BTC/ETH through LI.FI.
          Every trade is test-run before your wallet signs, and you see the exact price first. Coins that can&apos;t be sold, have a freeze or mint switch left on, or are flagged as scams are never listed.
        </span>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl overflow-x-auto">
        <table className="w-full text-[12px] min-w-[640px]">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wide text-emerald-200/50 border-b border-emerald-950">
              <th className="py-2.5 pl-3">Coin</th>
              <th>Price</th>
              <th>{filter === "new" ? "Age" : "1h"}</th>
              <th>24h</th>
              <th className="hidden sm:table-cell">Volume 24h</th>
              <th className="hidden sm:table-cell">Market cap</th>
              <th className="text-right pr-3">Trade</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, shown).map((c) => {
              const b = c.baseToken || {};
              const ch = coinChain(c);
              const chg = c.priceChange?.h24;
              const has = chg != null && Number.isFinite(Number(chg));
              return (
                <tr key={keyOf(c)} className="border-b border-emerald-950/70 hover:bg-emerald-500/5 cursor-pointer" onClick={() => open(c, "buy")}>
                  <td className="py-2 pl-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <TokenLogo src={c.info?.imageUrl} mint={b.address} symbol={b.symbol} sizeClass="w-8 h-8 rounded-lg text-[10px] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-black text-white truncate max-w-[180px]">{b.symbol || "?"}</p>
                        <p className="text-[10.5px] text-emerald-200/45 truncate max-w-[180px]">
                          {b.name || ""}
                          {ch && ch !== "solana" ? ` · ${chainLabel(ch)}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="font-mono text-white">{num(c.priceUsd) > 0 ? formatExactPrice(num(c.priceUsd)) : "—"}</td>
                  {filter === "new" ? (
                    <td className="text-white/80">{born(c) ? ageText(born(c)) : "—"}</td>
                  ) : (
                    <td className={`font-black ${pctOf(c, "h1") == null ? "text-emerald-200/40" : pctOf(c, "h1") >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pctOf(c, "h1") == null ? "—" : `${pctOf(c, "h1") >= 0 ? "+" : ""}${pctOf(c, "h1").toFixed(2)}%`}</td>
                  )}
                  <td className={`font-black ${!has ? "text-emerald-200/40" : Number(chg) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{has ? `${Number(chg) >= 0 ? "+" : ""}${Number(chg).toFixed(2)}%` : "—"}</td>
                  <td className="hidden sm:table-cell text-white/80">{usd(num(c.volume?.h24))}</td>
                  <td className="hidden sm:table-cell text-white/80">{usd(num(c.marketCap) || num(c.fdv))}</td>
                  <td className="pr-3">
                    <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => open(c, "buy")} className="px-3 py-1.5 rounded-lg text-[11px] font-black text-white" style={{ background: LONG }}>
                        Buy
                      </button>
                      <button type="button" onClick={() => open(c, "sell")} className="px-3 py-1.5 rounded-lg text-[11px] font-black text-white" style={{ background: SHORT }}>
                        Sell
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!list.length && <p className="text-xs text-emerald-200/50 p-4">{q.trim() ? (busy ? "Searching…" : "No coin found (coins that fail the safety check aren't shown).") : filter === "chains" ? "Search above for any coin on Ethereum, Base, BNB Chain and more: coins with $50K+ liquidity and a pool at least 3 days old are shown." : "Loading coins…"}</p>}
        {list.length > shown && (
          <button type="button" onClick={() => setShown((n) => n + 60)} className="w-full py-2.5 text-xs font-black text-emerald-300 hover:text-white">
            Show more
          </button>
        )}
      </div>
    </div>
  );
}
