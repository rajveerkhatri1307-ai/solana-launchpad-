"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Search, Loader2, ShieldCheck, TrendingUp, Flame, Zap, Sparkles, Info, X } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { coinChain } from "./chains";
import CoinTable from "./CoinTable";
import { useWallet } from "@solana/wallet-adapter-react";
import { isDollarCoin } from "./coinQuality";
import { useCoinSearch } from "./useCoinSearch";
import { withLiveQuote, useLiveQuotesVersion, putQuotes, keptPrice, liveQuote, genuineNow } from "./liveQuotes";
import { useEverySecondPrices, computeLiveGrowthRates } from "./useEverySecondPrices";
import { usePriceVerifier } from "./priceVerifier";
import { useLiveExchangeStream } from "./useLiveExchangeStream";
import { useCexLive } from "./useCexLive";
import { jupStats, jupChange, jupVolume24, jupBorn, useSpotStats } from "./spotStats";
import { fmtPct } from "./pctFormat";
import { moneyShort, cs as curSym } from "./currency";

// in the visitor's currency (currency.js)
const fmtMoney = (n) => (Number(n) ? moneyShort(Number(n)) : `${curSym()}0`);

// Spot trading: the Market page's own table (CoinTable, with Change 1h and Change 24h, real 24h lines,
// ATH bar, age, liquidity, trades) with Buy / Sell buttons. Buy / Sell open the coin's own page (real chart, the
// Jupiter or cross-chain trade box) already switched to that side. Figures are the coin list's own (with the table's live price), else Jupiter's own record
// of the coin (spotStats.js); a row missing any figure isn't shown, so the list never has a blank cell.
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pctTxt = (v) => fmtPct(v);
// Leave out dollar stablecoins (price pinned near $1) and wash-traded or collapsed coins
// (24h volume over 50× the market cap, or down 95%+), which nobody should be pointed at
const tradeable = (c) => {
  const p = num(c.priceUsd), mc = num(c.marketCap) || num(c.fdv), vol = num(c.volume?.h24), chg = Number(c.priceChange?.h24);
  if (isDollarCoin(c) || (p > 0.97 && p < 1.03 && Math.abs(chg || 0) < 1)) return false;
  if (!(mc > 0) || vol > mc * 50) return false;
  return !(Number.isFinite(chg) && chg <= -95);
};
const keyOf = (c) => `${coinChain(c) || "cex"}:${c?.baseToken?.address || ""}`;
// Categories like the home market table. Every list holds only coins that passed the safety check
// (coinSafety.js, applied to the coin list before it reaches this page) and the quality check.
const FILTERS = [
  ["gainers", "Top gainers"],
  ["new", "New"],
  ["movers", "Movers 1h"],
  ["losers", "Top losers"],
  ["big", "Big market cap"],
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
const HOUR = 3600_000;
// a coin's age as the table shows it ("49m", "19h"): the window its since-launch change covers
const ageTxt = (t) => {
  const m = Math.max(1, Math.floor((Date.now() - t) / 60000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
};
// each category shows its top 35, New its 60 newest (the owner's choice); every other coin is reached by search
const CAT_MAX = 35;
const NEW_MAX = 60;
const catMax = (filter) => (filter === "new" ? NEW_MAX : CAT_MAX);

// Every figure a Spot row shows, from the coin list (with the table's live per-second price), else
// Jupiter's own record of the coin. A coin younger than 24h has no 24h change: it shows its change
// over the longest real window it has lived through (6h, 1h or 5m), tagged with that window.
// Returns null when any shown figure is missing, and the row is left out (never a blank cell).
// Binance's live ticks for exchange coins (the Market page's own feed), by ticker
const CEX_TICKS = (globalThis.__ccSpotTicks ||= {});
function withCexTick(c) {
  // by coin id: the exchange it trades on most (useCexLive.js), else Binance's stream by ticker
  const t = CEX_TICKS[`id:${c.baseToken?.address}`] || CEX_TICKS[(c.baseToken?.symbol || "").toUpperCase()];
  const ref = num(c.priceUsd);
  // only the same coin: a shared ticker far from this coin's own price is ignored
  if (!t || !(t.price > 0) || !(ref > 0) || Math.abs(t.price / ref - 1) >= 0.1) return c;
  const h1 = c.priceChange?.h1 != null && Number(c.priceChange.h1) > -100 ? Number(((t.price / (ref / (1 + Number(c.priceChange.h1) / 100)) - 1) * 100).toFixed(2)) : null;
  const mcap = num(c.marketCap);
  return { ...c, priceUsd: t.price, marketCap: mcap > 0 ? mcap * (t.price / ref) : c.marketCap, priceChange: { ...c.priceChange, h24: t.pct24 == null ? c.priceChange?.h24 ?? null : Number(Number(t.pct24).toFixed(2)), h1 } };
}

function figures(raw) {
  const ch = coinChain(raw);
  const c = ch === "solana" ? withLiveQuote(raw) : !ch ? withCexTick(raw) : raw;
  const j = ch === "solana" ? jupStats(raw.baseToken?.address) : undefined;
  const price = num(c.priceUsd);
  const age = born(c) || jupBorn(j);
  const ageH = age ? (Date.now() - age) / HOUR : null;
  const pick = (win, key) => pctOf(c, key) ?? jupChange(j, win);
  // A coin younger than a window: its change since its first trade is its real change over that window
  // (it had no price before), tagged with its age (`life`), like pump.fun's 24h change of a new coin
  let h1 = null;
  if (ageH == null || ageH >= 1) {
    const v = pick("1h", "h1");
    if (v != null) h1 = { v, w: "1h" };
  } else {
    const v = pick("1h", "h1");
    const v5 = v == null ? pick("5m", "m5") : null;
    if (v != null) h1 = { v, w: ageTxt(age), life: true };
    else if (v5 != null) h1 = { v: v5, w: "5m" };
  }
  let h24 = null;
  const own24 = pctOf(c, "h24");
  if (own24 != null && (ageH == null || ageH >= 24)) h24 = { v: own24, w: "24h" };
  else if (ageH != null && ageH >= 24) {
    const v = jupChange(j, "24h");
    if (v != null) h24 = { v, w: "24h" };
  } else if (ageH != null && (own24 != null || jupChange(j, "24h") != null)) {
    h24 = { v: own24 ?? jupChange(j, "24h"), w: ageTxt(age), life: true };
  } else if (ageH != null) {
    for (const [win, key, need] of [["6h", "h6", 6], ["1h", "h1", 1], ["5m", "m5", 0]]) {
      if (ageH < need) continue;
      const v = pick(win, key);
      if (v != null) {
        h24 = { v, w: win };
        break;
      }
    }
  }
  const vol = num(c.volume?.h24) || jupVolume24(j);
  const mcap = mcapOf(c) || num(j?.mcap);
  if (!(price > 0) || !h1 || !h24 || !(vol > 0) || !(mcap > 0)) return null;
  let liq = 0, tx = null;
  if (ch) {
    // the table's Age, Liquidity and Trades 24h columns: the list's own figures, else Jupiter's
    if (!age) return null;
    liq = num(c.liquidity?.usd) || num(j?.liquidity);
    if (!(liq > 0) && !c.onCurve && c.dexId !== "pumpfun") return null;
    const own = c.txns?.h24 ? num(c.txns.h24.buys) + num(c.txns.h24.sells) : 0;
    if (own > 0) tx = c.txns.h24;
    else if (j?.stats24h && num(j.stats24h.numBuys) + num(j.stats24h.numSells) > 0) tx = { buys: num(j.stats24h.numBuys), sells: num(j.stats24h.numSells) };
    else return null;
  } else {
    if (!(c.cex?.supply > 0)) return null; // exchange coins: Supply column
    const t = CEX_AGES.get(raw.baseToken?.address);
    if (!(t > 0)) return null; // launch date not known (yet): no blank Age cell
    return { c, price, h1, h24, vol, mcap, age: t, liq, tx };
  }
  return { c, price, h1, h24, vol, mcap, age, liq, tx };
}

// Exchange coins' real launch dates (/api/coin-ages: CoinPaprika, CoinGecko, first trade day). 0 = no
// source publishes one: such a coin isn't listed in Spot (its Age cell would be blank).
const CEX_AGES = (globalThis.__ccSpotAges ||= new Map());
function useCexAges(coins) {
  const [v, setV] = useState(0);
  const key = coins
    .filter((c) => !coinChain(c) && !CEX_AGES.has(c.baseToken.address))
    .slice(0, 120)
    .map((c) => `${c.baseToken.address}|${c.baseToken.symbol || ""}|${c.baseToken.name || ""}`)
    .join(",");
  useEffect(() => {
    if (!key) return undefined;
    let dead = false, timer = 0;
    const ask = () => {
      const list = key.split(",").map((x) => {
        const [id, symbol, name] = x.split("|");
        return { id, symbol, name };
      }).filter((c) => !CEX_AGES.has(c.id));
      if (!list.length) return;
      fetch("/api/coin-ages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coins: list }) })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (dead || !d) return;
          for (const [id, t] of Object.entries(d.ages || {})) CEX_AGES.set(id, Number(t) > 0 ? Number(t) : 0);
          setV((n) => n + 1);
          if (d.pending > 0) timer = setTimeout(ask, 6000);
        })
        .catch(() => {
          if (!dead) timer = setTimeout(ask, 20000);
        });
    };
    ask();
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [key]);
  return v;
}

// The row the Market table draws: the coin with the verified figures filled in. A change over a shorter
// window than the column's (young coins) carries its window, shown as a tag.
const toRow = (f) => ({
  ...f.c,
  priceUsd: f.price,
  priceChange: { ...f.c.priceChange, h1: f.h1.v, h24: f.h24.v },
  pcWin: { h1: f.h1.w !== "1h" ? f.h1.w : null, h24: f.h24.w !== "24h" ? f.h24.w : null },
  volume: { ...f.c.volume, h24: f.vol },
  marketCap: f.mcap,
  liquidity: f.liq > 0 ? { ...f.c.liquidity, usd: f.liq } : f.c.liquidity,
  txns: f.tx ? { ...f.c.txns, h24: f.tx } : f.c.txns,
  createdAt: f.c.createdAt || (f.age ? f.age : undefined),
});

export default function TradeSpot({ coins = [], onChart, watchlist = [], onToggleWatch }) {
  // the coins the connected wallet holds: Sell shows only on those (read every 30 s while the page is open)
  const { publicKey } = useWallet();
  const [owned, setOwned] = useState(null);
  useEffect(() => {
    if (!publicKey) {
      setOwned(null);
      return undefined;
    }
    let off = false;
    const read = async () => {
      try {
        const r = await fetch(`/api/wallet-tokens?owner=${publicKey.toBase58()}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (!off && Array.isArray(d?.tokens)) {
          const set = new Set(d.tokens.filter((t) => Number(t.amount) > 0).map((t) => t.mint));
          // the wallet's own SOL: the Solana row (exchange id "solana") can be sold for ETH or BNB on its page
          if (Number(d.sol) > 0.01) set.add("solana");
          setOwned(set);
        }
      } catch {}
    };
    read();
    const id = setInterval(read, 30000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [publicKey]);
  const [filter, setFilter] = useState(() => {
    try {
      const v = localStorage.getItem("pr_spot_cat_v1");
      return FILTERS.some(([id]) => id === v) ? v : "gainers";
    } catch {
      return "gainers";
    }
  });
  const [q, setQ] = useState("");
  const { results, busy } = useCoinSearch(q, coins);

  const quotesV = useLiveQuotesVersion();
  // the coins of this tab (or search) that pass the category's rules, before figures are checked
  const cands = useMemo(() => {
    const seen = new Set();
    const src = q.trim() ? results : coins;
    return src.filter((c) => {
      const a = c?.baseToken?.address;
      if (!a || !(num(c.priceUsd) > 0)) return false;
      const ch = coinChain(c);
      let ok = true;
      if (!q.trim()) {
        if (filter === "big") ok = (!ch && !isDollarCoin(c)) || (ch === "solana" && genuineNow(c) && tradeable(withLiveQuote(c)) && mcapOf(c) >= 1e6);
        else ok = ch === "solana" && genuineNow(c) && tradeable(withLiveQuote(c));
      }
      if (!ok) return false;
      const k = keyOf(c);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [coins, filter, q, results, quotesV]);
  // Solana coins near the top that miss a figure ask Jupiter for its own record
  const askMints = useMemo(() => {
    const out = [];
    for (const c of cands) {
      if (coinChain(c) !== "solana") continue;
      const pc = c.priceChange || {};
      if (pc.h1 == null || pc.h24 == null || !num(c.volume?.h24) || !mcapOf(c) || !born(c)) out.push(c.baseToken.address);
      if (out.length >= 300) break;
    }
    return out;
  }, [cands]);
  const statsV = useSpotStats(askMints);
  const agesV = useCexAges(cands);
  // Live prices like the Market page: every second for the Solana rows on screen (DexScreener, shared
  // through liveQuotes so the price/1h/24h cells flash green or red on each real move), Binance's
  // stream for exchange coins
  const [tickV, setTickV] = useState(0);
  const onCexTicks = React.useCallback((u) => {
    Object.assign(CEX_TICKS, u);
    setTickV((n) => n + 1);
  }, []);
  const bnUp = useLiveExchangeStream(onCexTicks);
  const onSecond = React.useCallback((updates) => {
    const out = {};
    for (const [mint, d0] of Object.entries(updates)) {
      const { keepPrice, ...d } = keptPrice(d0, liveQuote(mint)?.priceUsd);
      const g = computeLiveGrowthRates(mint, d.priceUsd, d.h24 ?? null, d.h1 ?? null);
      out[mint] = { ...d, h24: g.h24, h1: g.h1 };
    }
    putQuotes(out);
  }, []);

  const list = useMemo(() => {
    const rows = [];
    for (const c of cands) {
      const f = figures(c);
      if (!f) continue;
      if (!q.trim()) {
        if (filter === "movers" && f.h1.w !== "1h" && !f.h1.life) continue;
        if ((filter === "gainers" || filter === "losers") && f.h24.w !== "24h" && !f.h24.life) continue;
        if (filter === "new" && !f.age) continue;
      }
      rows.push(f);
    }
    if (q.trim()) return rows;
    const by = {
      new: (x, y) => y.age - x.age,
      gainers: (x, y) => y.h24.v - x.h24.v,
      losers: (x, y) => x.h24.v - y.h24.v,
      movers: (x, y) => Math.abs(y.h1.v) - Math.abs(x.h1.v),
      big: (x, y) => y.mcap - x.mcap,
    }[filter];
    return rows.sort(by);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cands, filter, q, statsV, quotesV, agesV, tickV]);

  const rows = useMemo(() => list.slice(0, q.trim() ? 60 : catMax(filter)).map(toRow), [list, q, filter]);
  const liveCoins = useMemo(() => rows.filter((c) => coinChain(c) === "solana"), [rows]);
  // Overview cards above the list, from every listed Solana coin (whatever tab is open): the biggest true
  // 24h gain, the most money traded, the biggest 1h rise and the newest coin. Real figures only; a card
  // with no coin yet isn't drawn.
  const highlights = useMemo(() => {
    let gain = null, vol = null, hot = null, fresh = null;
    for (const c of coins) {
      if (coinChain(c) !== "solana" || !genuineNow(c) || !tradeable(withLiveQuote(c))) continue;
      const f = figures(c);
      if (!f) continue;
      if ((f.h24.w === "24h" || f.h24.life) && (!gain || f.h24.v > gain.h24.v)) gain = f;
      if (!vol || f.vol > vol.vol) vol = f;
      if ((f.h1.w === "1h" || f.h1.life) && f.h1.v > 0 && (!hot || f.h1.v > hot.h1.v)) hot = f;
      if (f.age && (!fresh || f.age > fresh.age)) fresh = f;
    }
    return [
      gain && { id: "gain", label: "Top gainer 24h", Icon: TrendingUp, f: gain, stat: pctTxt(gain.h24.v), up: gain.h24.v >= 0 },
      hot && { id: "hot", label: "Hottest 1h", Icon: Flame, f: hot, stat: pctTxt(hot.h1.v), up: true },
      vol && { id: "vol", label: "Most traded 24h", Icon: Zap, f: vol, stat: fmtMoney(vol.vol), up: null },
      fresh && { id: "new", label: "Newest", Icon: Sparkles, f: fresh, stat: `${pctTxt(fresh.h24.v)} ${fresh.h24.w}`, up: fresh.h24.v >= 0 },
    ].filter(Boolean);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coins, statsV, quotesV, agesV]);
  const [showInfo, setShowInfo] = useState(false);
  useEverySecondPrices(liveCoins, onSecond);
  const onCexLive = React.useCallback((u) => {
    for (const [id, t] of Object.entries(u)) CEX_TICKS[`id:${id}`] = t;
    setTickV((n) => n + 1);
  }, []);
  useCexLive(rows, onCexLive, !bnUp);
  // the Market page's checker: the price robot's verified price, market cap, liquidity and the 24h/1h
  // changes checked against the coins' real price history
  usePriceVerifier(liveCoins, onSecond);

  return (
    <div className="space-y-3">
      {highlights.length > 0 && (
        <div className="flex md:grid md:grid-cols-4 gap-2 overflow-x-auto no-scrollbar snap-x -mx-1 px-1">
          {highlights.map(({ id, label, Icon, f, stat, up }) => {
            const sym = f.c.baseToken?.symbol || "";
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChart?.(toRow(f))}
                className="snap-start shrink-0 w-[240px] md:w-auto text-left bg-[#08130e] hover:bg-[#0b1a13] border border-emerald-900/70 hover:border-emerald-500/50 rounded-2xl p-3 transition-colors"
              >
                <span className="flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wide text-emerald-200/50">
                  <Icon className="w-3.5 h-3.5 text-emerald-300" /> {label}
                </span>
                <span className="mt-2 flex items-center gap-2.5">
                  <TokenLogo src={f.c.info?.imageUrl} mint={f.c.baseToken?.address} symbol={sym} sizeClass="w-9 h-9 rounded-lg text-xs shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-black text-white truncate">{f.c.baseToken?.name || sym}</span>
                    <span className="block text-[11.5px] font-mono text-emerald-100/60 truncate">{formatExactPrice(f.price)}</span>
                  </span>
                  <span className={`shrink-0 text-[14px] font-black font-mono ${up == null ? "text-white" : up ? "text-emerald-400" : "text-red-400"}`}>{stat}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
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

      <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px] font-bold text-emerald-100/70 px-1">
        <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-emerald-300" /> 0% brokerage</span>
        <span className="text-emerald-900">•</span>
        <span>Scam &amp; honeypot checked</span>
        <span className="text-emerald-900">•</span>
        <span>Real live figures</span>
        <span className="text-emerald-900">•</span>
        <span>Your own wallet</span>
        <button type="button" onClick={() => setShowInfo((v) => !v)} className="inline-flex items-center gap-1 text-emerald-300/80 hover:text-white">
          {showInfo ? <X className="w-3.5 h-3.5" /> : <Info className="w-3.5 h-3.5" />} {showInfo ? "Close" : "How it works"}
        </button>
      </div>
      {showInfo && (
        <p className="text-[11px] leading-relaxed text-emerald-100/60 px-1 -mt-1">
          Spot trades run from your own wallet: Solana coins through Jupiter with 0% CreateCrypto brokerage, other chains and real BTC/ETH through LI.FI.
          Every trade is test-run before your wallet signs, and you see the exact price first. Coins that can&apos;t be sold, have a freeze or mint switch left on, or are flagged as scams are never listed. Every figure is real; a small 6h/1h/5m tag means the coin is younger than the column&apos;s window, so it shows its change over that shorter time.
        </p>
      )}

      <div>
        {rows.length > 0 && (
          <CoinTable
            list={rows}
            formatMoney={fmtMoney}
            onChart={onChart}
            watchlist={watchlist}
            onToggleWatch={onToggleWatch}
            // each list shows the change it is ranked by: gainers/losers the 24h, New and Movers the 1h; Big market cap and search both
            show1h={Boolean(q.trim()) || !["gainers", "losers"].includes(filter)}
            show24={Boolean(q.trim()) || !["new", "movers"].includes(filter)}
            cexCols={!q.trim() && filter === "big"}
            owned={owned}
            trade
          />
        )}
        {!list.length && <p className="text-xs text-emerald-200/50 p-4">{q.trim() ? (busy || cands.length ? "Searching…" : "No coin found (coins that fail the safety check or have no verified figures yet aren't shown).") : "Loading coins…"}</p>}
        {!q.trim() && list.length > 0 && (
          <p className="px-3 py-2.5 text-[11px] text-emerald-200/50 border-t border-emerald-950">
            Top {Math.min(list.length, catMax(filter))} in this list. Looking for another coin? Search any name, ticker or address above.
          </p>
        )}
      </div>
    </div>
  );
}
