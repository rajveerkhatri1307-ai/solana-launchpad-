"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Search, Loader2, ShieldCheck } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { coinChain, chainLabel, gtNetworkOf } from "./chains";
import { InteractiveMiniSparkline } from "./CoinTable";
import { storedSparks, rememberSparks } from "./sparkStore";
import { queueBrowserSparks } from "./browserSparklines";
import { isGenuine } from "./coinQuality";
import { useCoinSearch } from "./HubChartLab";
import { withLiveQuote, useLiveQuotesVersion } from "./liveQuotes";
import { jupStats, jupChange, jupVolume24, jupBorn, useSpotStats } from "./spotStats";

// Spot trading: an exchange-style market list. Buy / Sell open the coin's own page (real chart, the
// Jupiter or cross-chain trade box) already switched to that side. Figures are the coin list's own (with the table's live price), else Jupiter's own record
// of the coin (spotStats.js); a row missing any figure isn't shown, so the list never has a blank cell.
const LONG = "#16c784", SHORT = "#ea3943";
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : n >= 10 ? `$${n.toFixed(0)}` : `$${n.toFixed(2)}`);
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
const HOUR = 3600_000;
// each category shows its top 30; every other coin is reached by search
const CAT_MAX = 30;

// Every figure a Spot row shows, from the coin list (with the table's live per-second price), else
// Jupiter's own record of the coin. A coin younger than 24h has no 24h change: it shows its change
// over the longest real window it has lived through (6h, 1h or 5m), tagged with that window.
// Returns null when any shown figure is missing, and the row is left out (never a blank cell).
function figures(raw) {
  const ch = coinChain(raw);
  const c = ch === "solana" ? withLiveQuote(raw) : raw;
  const j = ch === "solana" ? jupStats(raw.baseToken?.address) : undefined;
  const price = num(c.priceUsd);
  const age = born(c) || jupBorn(j);
  const ageH = age ? (Date.now() - age) / HOUR : null;
  const pick = (win, key) => pctOf(c, key) ?? jupChange(j, win);
  let h1 = null;
  if (ageH == null || ageH >= 1) {
    const v = pick("1h", "h1");
    if (v != null) h1 = { v, w: "1h" };
  } else {
    const v = pick("5m", "m5");
    if (v != null) h1 = { v, w: "5m" };
  }
  let h24 = null;
  const own24 = pctOf(c, "h24");
  if (own24 != null && (ageH == null || ageH >= 24)) h24 = { v: own24, w: "24h" };
  else if (ageH != null && ageH >= 24) {
    const v = jupChange(j, "24h");
    if (v != null) h24 = { v, w: "24h" };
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
  return { c, price, h1, h24, vol, mcap, age };
}

const Pct = ({ x, full }) => (
  <span title={x.w !== full ? `This coin is younger than ${full}, so this is its real change over the last ${x.w}` : undefined}>
    <span className={`font-black ${x.v >= 0 ? "text-emerald-400" : "text-red-400"}`}>
      {x.v >= 0 ? "+" : ""}
      {Math.abs(x.v) >= 1000 ? Math.round(x.v).toLocaleString("en-US") : x.v.toFixed(2)}%
    </span>
    {x.w !== full && <span className="ml-1 px-1 rounded bg-white/10 text-[9.5px] font-bold text-white/60">{x.w}</span>}
  </span>
);

// Real 24h lines for the rows on screen: the server's shared line cache (recorded prices, pump.fun
// trades, GeckoTerminal 5m candles, Binance for exchange coins), the same lines the market table draws;
// other-chain coins from GeckoTerminal in this browser. Lines saved in this browser show at once and
// the fresh ones replace them. A coin with no real line yet shows a loading bar, never a made-up one.
function useSpotSparks(rows) {
  const [sparks, setSparks] = useState(() => storedSparks());
  const have = React.useRef(sparks);
  have.current = sparks;
  const key = rows.map((f) => keyOf(f.c)).join(",");
  useEffect(() => {
    if (!key) return undefined;
    let dead = false;
    const server = [], other = [];
    for (const f of rows) {
      const c = f.c, ch = coinChain(c), addr = c.baseToken.address;
      if (!ch || ch === "solana") server.push({ addr, sym: c.baseToken.symbol || "", pair: c.pairAddress || "", sol: ch === "solana" });
      else if (gtNetworkOf(ch)) other.push({ addr, pair: c.pairAddress || "", net: gtNetworkOf(ch) });
    }
    const missing = (addr) => !(have.current[addr]?.length >= 2);
    const fromBrowser = (list) =>
      queueBrowserSparks(list, (addr) => !dead && missing(addr), (addr, pts) => {
        if (dead || !Array.isArray(pts) || pts.length < 2) return;
        setSparks((p) => ({ ...p, [addr]: pts }));
        rememberSparks({ [addr]: pts });
      });
    let round = 0;
    const load = async () => {
      round++;
      try {
        if (server.length) {
          const r = await fetch("/api/sparklines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: server.map(({ sol, ...x }) => x) }) });
          const j = r.ok ? await r.json() : null;
          if (!dead && j?.sparks) {
            setSparks((p) => ({ ...p, ...j.sparks }));
            rememberSparks(j.sparks);
            Object.assign(have.current, j.sparks);
          }
        }
      } catch {}
      // Solana coins the server has no line for yet (brand-new ones): the coin's own pool candles
      // from GeckoTerminal, read by this browser, like the market table does
      if (!dead && round >= 2) fromBrowser(server.filter((x) => x.sol && missing(x.addr)).map((x) => ({ addr: x.addr, pair: x.pair, net: "solana" })));
    };
    load();
    if (other.length) fromBrowser(other);
    // the server fills lines it didn't have in the background: ask again soon, then every minute
    const t1 = setTimeout(load, 6000);
    const t2 = setTimeout(load, 15000);
    const id = setInterval(load, 60000);
    return () => {
      dead = true;
      clearTimeout(t1);
      clearTimeout(t2);
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return sparks;
}

const DAY_S = 86400;
function SpotSpark({ pts }) {
  // only the coin's own recorded points from the last 24h
  const now = Date.now() / 1000;
  const day = Array.isArray(pts) ? pts.filter((p) => Array.isArray(p) && p[0] >= now - DAY_S && Number(p[1]) > 0) : [];
  if (day.length < 2) return <div className="w-[110px] h-[34px] rounded bg-emerald-950/40 spark-shimmer" title="Loading the real 24h line" />;
  return <InteractiveMiniSparkline w={110} h={34} points={day.map((p) => p[1])} times={day.map((p) => p[0])} up={day.at(-1)[1] >= day[0][1]} />;
}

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
        if (filter === "big") ok = (!ch && !STABLE.test(c.baseToken?.symbol || "")) || (ch === "solana" && isGenuine(c) && tradeable(c) && mcapOf(c) >= 1e6);
        else if (filter === "chains") ok = ch && ch !== "solana" && tradeable(c);
        else ok = ch === "solana" && isGenuine(c) && tradeable(c);
      }
      if (!ok) return false;
      const k = keyOf(c);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [coins, filter, q, results]);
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

  const list = useMemo(() => {
    const rows = [];
    for (const c of cands) {
      const f = figures(c);
      if (!f) continue;
      if (!q.trim()) {
        if (filter === "movers" && f.h1.w !== "1h") continue;
        if ((filter === "gainers" || filter === "losers") && f.h24.w !== "24h") continue;
        if (filter === "new" && !f.age) continue;
      }
      rows.push(f);
    }
    if (q.trim()) return rows;
    const trades = (f) => num(f.c.txns?.h24?.buys) + num(f.c.txns?.h24?.sells);
    const by = {
      // most real trades in 24h, then volume: where the action is right now
      trending: (x, y) => trades(y) - trades(x) || y.vol - x.vol,
      new: (x, y) => y.age - x.age,
      gainers: (x, y) => y.h24.v - x.h24.v,
      losers: (x, y) => x.h24.v - y.h24.v,
      movers: (x, y) => Math.abs(y.h1.v) - Math.abs(x.h1.v),
      volume: (x, y) => y.vol - x.vol,
      big: (x, y) => y.mcap - x.mcap,
      chains: (x, y) => y.vol - x.vol,
    }[filter];
    return rows.sort(by);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cands, filter, q, statsV, quotesV]);

  const open = (c, side) => onChart?.({ ...c, tradeSide: side });
  const onScreen = useMemo(() => list.slice(0, q.trim() ? 60 : CAT_MAX), [list, q]);
  const sparks = useSpotSparks(onScreen);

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
          Every trade is test-run before your wallet signs, and you see the exact price first. Coins that can&apos;t be sold, have a freeze or mint switch left on, or are flagged as scams are never listed. Every figure is real; a small 6h/1h/5m tag means the coin is younger than the column&apos;s window, so it shows its change over that shorter time.
        </span>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl overflow-x-auto">
        <table className="w-full text-[12px] min-w-[760px]">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wide text-emerald-200/50 border-b border-emerald-950">
              <th className="py-2.5 pl-3">Coin</th>
              <th>Price</th>
              <th>{filter === "new" && !q.trim() ? "Age" : "1h"}</th>
              <th>24h</th>
              <th className="hidden sm:table-cell">Volume 24h</th>
              <th className="hidden sm:table-cell">Market cap</th>
              <th>Last 24h</th>
              <th className="text-right pr-3">Trade</th>
            </tr>
          </thead>
          <tbody>
            {onScreen.map((f) => {
              const c = f.c;
              const b = c.baseToken || {};
              const ch = coinChain(c);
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
                  <td className="font-mono text-white">{formatExactPrice(f.price)}</td>
                  {filter === "new" && !q.trim() ? <td className="text-white/80">{ageText(f.age)}</td> : <td><Pct x={f.h1} full="1h" /></td>}
                  <td><Pct x={f.h24} full="24h" /></td>
                  <td className="hidden sm:table-cell text-white/80">{usd(f.vol)}</td>
                  <td className="hidden sm:table-cell text-white/80">{usd(f.mcap)}</td>
                  <td className="py-1.5 pr-2">
                    <SpotSpark pts={sparks[f.c.baseToken.address]} />
                  </td>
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
        {!list.length && <p className="text-xs text-emerald-200/50 p-4">{q.trim() ? (busy || cands.length ? "Searching…" : "No coin found (coins that fail the safety check or have no verified figures yet aren't shown).") : filter === "chains" ? "Search above for any coin on Ethereum, Base, BNB Chain and more: coins with $50K+ liquidity and a pool at least 3 days old are shown." : "Loading coins…"}</p>}
        {!q.trim() && list.length > 0 && (
          <p className="px-3 py-2.5 text-[11px] text-emerald-200/50 border-t border-emerald-950">
            Top {Math.min(list.length, CAT_MAX)} in this list. Looking for another coin? Search any name, ticker or address above.
          </p>
        )}
      </div>
    </div>
  );
}
