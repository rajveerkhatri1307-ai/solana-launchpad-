"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, LayoutGrid, List, Star, Flame, Crown, Zap, Sparkles, Rocket } from "lucide-react";
import { isGenuine, fakeReason } from "./coinQuality";
import { fromDexPair, rankSearch } from "./searchMappers";
import { useLiveExchangeStream } from "./useLiveExchangeStream";
import { useEverySecondPrices, computeLiveGrowthRates } from "./useEverySecondPrices";
import { markRows } from "./speedWatch";
import { putQuotes, withLiveQuote, useLiveQuotesVersion, keptPrice } from "./liveQuotes";
import MarketPulseBar from "./MarketPulseBar";
import KingSpotlight from "./KingSpotlight";
import CoinTable, { prefetchSparks } from "./CoinTable";
import CoinGrid from "./CoinGrid";
import PriceVerifiedBadge from "./PriceVerifiedBadge";
import { usePriceVerifier } from "./priceVerifier";
import { binanceJson } from "./binance";
import { useSafeCoins } from "./coinSafety";
import { coinChain, chainName } from "./chains";

const FILTERS = [
  { id: "trending", label: "Trending", icon: Flame },
  { id: "new", label: "New", icon: Sparkles },
  { id: "mcap", label: "Big Market Cap", icon: Crown },
  { id: "movers", label: "Movers (1H)", icon: Zap },
  { id: "watchlist", label: "Watchlist", icon: Star },
];

// addr -> last merged row, reused while its live figures are unchanged
const MERGED_ROWS = new Map();

// Same seed, same order: rows only move when the tick changes, not on every price update
function shuffleInBlocks(list, size, seed) {
  if (!seed) return list;
  let x = (seed * 2654435761) >>> 0;
  const rnd = () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [];
  for (let i = 0; i < list.length; i += size) {
    const block = list.slice(i, i + size);
    for (let k = block.length - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      [block[k], block[j]] = [block[j], block[k]];
    }
    out.push(...block);
  }
  return out;
}

export default function MarketTerminal({
  allCoins = [],
  loading,
  refreshing,
  onRefresh,
  onChart,
  watchlist = [],
  onToggleWatch,
  discovery = null,
}) {
  const [filter, setFilter] = useState("trending");
  // One chain or all of them (Trending, New and Movers; saved in this browser)
  const [chainSel, setChainSel] = useState("all");
  useEffect(() => {
    try {
      const v = localStorage.getItem("pr_chain_v1");
      if (v) setChainSel(v);
    } catch {}
  }, []);
  const pickChain = (v) => {
    setChainSel(v);
    try {
      localStorage.setItem("pr_chain_v1", v);
    } catch {}
  };
  const [view, setView] = useState("table");
  const [query, setQuery] = useState("");
  const [liveMap, setLiveMap] = useState({});
  const [shuffleTick, setShuffleTick] = useState(0);
  useEffect(() => {
    if (filter !== "trending") return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setShuffleTick((t) => t + 1);
    }, 6000);
    return () => clearInterval(id);
  }, [filter]);
  const [secondPriceMap, setSecondPriceMap] = useState({});
  // Row order is kept between re-sorts: every live tick used to move rows around the table,
  // which rebuilt their DOM (and restarted their chart animations) many times a second
  const orderRef = useRef({ key: "", pos: new Map() });
  const [localListedPools, setLocalListedPools] = useState([]);
  const [remoteHitsAll, setRemoteHits] = useState([]);
  // search hits and old local pools pass the same safety check as every other list
  const remoteHits = useSafeCoins(remoteHitsAll);
  const [searchingRemote, setSearchingRemote] = useState(false);
  // Rows shown: the list keeps growing as the visitor scrolls (100 more each time), no limit
  const [shownRows, setShownRows] = useState(100);
  const setPage = () => setShownRows(100);

  const handleTicks = useCallback((updates) => {
    setLiveMap((prev) => ({ ...prev, ...updates }));
  }, []);
  useLiveExchangeStream(handleTicks);

  const earliest = (a, b) => {
    const t = (v) => (typeof v === "number" ? v : Date.parse(v || "") || 0);
    const x = t(a), y = t(b);
    if (x > 0 && y > 0) return x <= y ? a : b;
    return x > 0 ? a : y > 0 ? b : null;
  };

  const handleSecondTicks = useCallback((updates) => {
    setSecondPriceMap((prev) => {
      const next = { ...prev };
      const published = {};
      for (const [mint, data0] of Object.entries(updates)) {
        const existing = next[mint] || {};
        // the checker's corrections of other figures never put back an older price (keepPrice)
        const { keepPrice, ...data } = keptPrice(data0, existing.priceUsd);
        const growth = computeLiveGrowthRates(
          mint,
          data.priceUsd,
          data.no24h ? null : data.h24 ?? existing.h24 ?? null,
          data.h1 ?? existing.h1 ?? null
        );
        next[mint] = {
          ...existing,
          ...data,
          h24: growth.h24,
          h1: growth.h1,
        };
        published[mint] = next[mint];
      }
      putQuotes(published);
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_listed_pools") || "[]");
      if (Array.isArray(saved)) setLocalListedPools(saved);
    } catch {}
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setRemoteHits([]);
      setSearchingRemote(false);
      return;
    }
    setSearchingRemote(true);
    const id = setTimeout(async () => {
      try {
        // The server searches every source; the browser also asks DexScreener directly, so a
        // blocked or rate-limited server never hides a real coin.
        const enc = encodeURIComponent(q);
        const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
        const isAddr = isMint || /^0x[a-fA-F0-9]{40}$/.test(q);
        const [srv, dex] = await Promise.all([
          fetch(`/api/search?q=${enc}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null),
          // every chain: a name or ticker, or a contract address on any chain
          fetch(isAddr ? `https://api.dexscreener.com/latest/dex/tokens/${enc}` : `https://api.dexscreener.com/latest/dex/search?q=${enc}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        const map = new Map();
        const put = (c) => {
          const mint = c?.baseToken?.address;
          if (!mint || !(c.priceUsd > 0)) return;
          const key = `${c.chainId || "solana"}:${mint.toLowerCase()}`;
          const prev = map.get(key);
          // keep the deepest pool; pump.fun's own figures win for coins on the curve
          if (!prev || (!prev.onCurve && (c.liquidity?.usd || 0) > (prev.liquidity?.usd || 0))) map.set(key, prev ? { ...c, info: { imageUrl: c.info?.imageUrl || prev.info?.imageUrl } } : c);
        };
        (Array.isArray(srv?.coins) ? srv.coins : []).forEach(put);
        const pairs = Array.isArray(dex) ? dex : Array.isArray(dex?.pairs) ? dex.pairs : [];
        pairs.filter((p) => p.chainId && (!isAddr || String(p.baseToken?.address || "").toLowerCase() === q.toLowerCase())).forEach((p) => put(fromDexPair(p)));
        const hits = rankSearch(
          Array.from(map.values()).map((c) => {
            const why = fakeReason(c);
            return why ? { ...c, suspect: why } : { ...c, suspect: undefined };
          }),
          q
        ).slice(0, 150);
        setRemoteHits(hits);
      } catch {} finally {
        setSearchingRemote(false);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [query]);

  const safeLocalPools = useSafeCoins(localListedPools);
  const baseCoins = useMemo(() => {
    const map = new Map();
    const upsert = (c) => {
      const addr = c?.baseToken?.address || "";
      const sym = (c?.baseToken?.symbol || "").toUpperCase();
      if (!addr) return;
      const key = addr.length >= 32 ? addr : `GLOBAL_${sym || addr}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, c);
      } else {
        map.set(key, {
          ...existing,
          ...c,
          createdAt: c.createdAt || existing.createdAt || null,
          priceUsd: Number(c.priceUsd || 0) > 0 ? c.priceUsd : existing.priceUsd,
          priceChange: Number(c.priceUsd || 0) > 0 ? c.priceChange : existing.priceChange,
          isRoyalVerified: Boolean(c.isRoyalVerified || existing.isRoyalVerified),
          info: { imageUrl: c.info?.imageUrl || existing.info?.imageUrl || "" },
          sparkline: c.sparkline || existing.sparkline,
        });
      }
    };

    safeLocalPools.forEach((c) => upsert({ ...c, isLocalPool: true }));
    allCoins.forEach(upsert);
    // A Solana token that is an exchange coin's own Solana version (USDC, JUP, RENDER… from
    // Jupiter or a pool) is listed once, as the exchange coin: same ticker and the same price
    const globalPrice = new Map();
    for (const [k, c] of map) if (k.startsWith("GLOBAL_")) globalPrice.set(k.slice(7), Number(c.priceUsd || 0));
    const out = [];
    for (const [k, c] of map) {
      if (!k.startsWith("GLOBAL_") && !c.isLocalPool && !c.isRoyalVerified) {
        const gp = globalPrice.get(String(c.baseToken?.symbol || "").toUpperCase());
        const p = Number(c.priceUsd || 0);
        if (gp > 0 && p > 0 && Math.abs(p / gp - 1) < 0.03) continue;
      }
      out.push(c);
    }
    return out;
  }, [safeLocalPools, allCoins]);

  const quotesVersion = useLiveQuotesVersion();
  const pricedCoinsOnly = useMemo(
    () => baseCoins.map(withLiveQuote).filter((c) => Number(c.priceUsd || 0) > 0 && (isGenuine(c) || c.isRoyalVerified || c.isLocalPool)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseCoins, quotesVersion]
  );

  // SOL/USD for pricing bonding curves on-chain: Binance's live stream, else Binance's REST price
  // every 10 s (a browser that can't open the stream), never an old list price
  const [restSolUsd, setRestSolUsd] = useState(0);
  const haveStreamSol = liveMap.SOL?.price > 0;
  useEffect(() => {
    if (haveStreamSol) return;
    let stop = false;
    const load = () =>
      binanceJson("/api/v3/ticker/price?symbol=SOLUSDT")
        .then((d) => {
          if (!stop && Number(d?.price) > 0) setRestSolUsd(Number(d.price));
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 10000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [haveStreamSol]);
  const liveSolUsd = haveStreamSol ? liveMap.SOL.price : restSolUsd;

  const getTrueMcap = useCallback(
    (c) => {
      const addr = c?.baseToken?.address || "";
      const tick = secondPriceMap[addr];
      if (tick && tick.mcap > 0) return Number(tick.mcap);
      return Number(c?.marketCap || c?.fdv || 0);
    },
    [secondPriceMap]
  );

  // The chains the lists hold right now (Solana first), for the chain picker
  const chainsHere = useMemo(() => {
    const seen = new Set();
    for (const c of baseCoins) {
      const ch = coinChain(c);
      if (ch) seen.add(ch);
    }
    return [...seen].sort((a, b) => (a === "solana" ? -1 : b === "solana" ? 1 : chainName(a).localeCompare(chainName(b))));
  }, [baseCoins]);
  // a saved chain the lists don't hold (yet) shows every chain, never an empty table
  const chainOn = chainSel !== "all" && chainsHere.includes(chainSel) ? chainSel : "all";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const watchSet = new Set(watchlist);

    if (q) {
      const localMatches = baseCoins.filter(
        (c) =>
          (c.baseToken?.name || "").toLowerCase().includes(q) ||
          (c.baseToken?.symbol || "").toLowerCase().includes(q) ||
          (c.baseToken?.address || "").toLowerCase().includes(q)
      );
      const merged = new Map();
      const keyOf = (c) => `${c.chainId || "solana"}:${String(c.baseToken?.address || "").toLowerCase()}`;
      localMatches.forEach((c) => merged.set(keyOf(c), c));
      remoteHits.forEach((c) => {
        if (c.baseToken?.address && !merged.has(keyOf(c))) merged.set(keyOf(c), c);
      });
      // the real coin first: exact ticker/name, then by real trading
      return rankSearch(Array.from(merged.values()), q);
    }

    if (filter === "watchlist") {
      return baseCoins.filter((c) => watchSet.has(c.baseToken?.address));
    }

    const active = [];
    const inactive = [];
    const oneChain = chainOn !== "all" && filter !== "mcap";
    for (let i = 0; i < baseCoins.length; i++) {
      const c = baseCoins[i];
      if (oneChain && coinChain(c) !== chainOn) continue;
      const priced = Number(c.priceUsd || 0) > 0;
      if (c.isRoyalVerified || c.isLocalPool || (priced && isGenuine(c))) {
        active.push(c);
      } else if (!priced) {
        inactive.push(c);
      } // priced but not genuine (market cap not backed by liquidity/trading): not listed
    }

    if (filter === "trending") {
      active.sort((a, b) => {
        if (a.isRoyalVerified && !b.isRoyalVerified) return -1;
        if (!a.isRoyalVerified && b.isRoyalVerified) return 1;
        return Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0);
      });
    } else if (filter === "new") {
      active.sort((a, b) => {
        const ta = a.createdAt ? (typeof a.createdAt === "number" ? a.createdAt : Date.parse(a.createdAt)) : 0;
        const tb = b.createdAt ? (typeof b.createdAt === "number" ? b.createdAt : Date.parse(b.createdAt)) : 0;
        return tb - ta;
      });
    } else if (filter === "mcap") {
      active.sort((a, b) => getTrueMcap(b) - getTrueMcap(a));
    } else if (filter === "movers") {
      active.sort((a, b) => Math.abs(Number(b.priceChange?.h1 || 0)) - Math.abs(Number(a.priceChange?.h1 || 0)));
    }

    return [...active, ...inactive];
  }, [baseCoins, remoteHits, filter, query, watchlist, getTrueMcap, chainOn]);

  // Every tab's first rows get their real 24h lines in the background, so switching tabs
  // shows each mini chart at once (one request per 120 coins to the server's line cache)
  const prefetchRef = useRef({ coins: baseCoins, mcap: getTrueMcap });
  prefetchRef.current = { coins: baseCoins, mcap: getTrueMcap };
  const hasCoins = (baseCoins?.length || 0) > 0;
  useEffect(() => {
    if (!hasCoins) return undefined;
    const run = () => {
      const { coins, mcap } = prefetchRef.current;
      const live = (coins || []).filter((c) => Number(c.priceUsd || 0) > 0 && (c.isRoyalVerified || c.isLocalPool || isGenuine(c)));
      const ts = (c) => (c.createdAt ? (typeof c.createdAt === "number" ? c.createdAt : Date.parse(c.createdAt)) : 0);
      const top = (arr, f) => [...arr].sort(f).slice(0, 60);
      prefetchSparks([
        ...top(live, (a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)),
        ...top(live, (a, b) => ts(b) - ts(a)),
        ...top(live, (a, b) => Math.abs(Number(b.priceChange?.h1 || 0)) - Math.abs(Number(a.priceChange?.h1 || 0))),
        ...top(live, (a, b) => mcap(b) - mcap(a)),
      ]);
    };
    const first = setTimeout(run, 800);
    const id = setInterval(run, 30000); // new coins keep arriving: their lines load ahead too
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [hasCoins]);

  const pageSlice = filtered.slice(0, shownRows);
  const hasMoreRows = filtered.length > shownRows;
  // Endless list: 100 more rows load when the bottom of the table comes near the screen
  const moreRef = useRef(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || !hasMoreRows || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setShownRows((n) => n + 100);
      },
      { rootMargin: "900px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMoreRows, shownRows]);

  useEffect(() => {
    if (pageSlice.length) markRows(); // for the speed guard: how soon the first real rows were there
  }, [pageSlice.length]);

  // Every-second prices; coins on their bonding curve also move live with each trade on-chain (curveStream.js)
  useEverySecondPrices(pageSlice, handleSecondTicks);

  const visible = useMemo(() => {
    const updated = pageSlice.map((c) => {
      const addr = c.baseToken?.address || "";
      const sym = (c.baseToken?.symbol || "").toUpperCase();

      const solTick = secondPriceMap[addr];
      if (solTick && solTick.priceUsd > 0) {
        // Same coin and same live figures as last second: reuse the row object, so the
        // (memoized) table row doesn't re-render
        const sig = `${solTick.priceUsd}|${solTick.h24}|${solTick.h1}|${solTick.liq}|${solTick.liqExact}|${solTick.vol}|${solTick.mcap}|${solTick.onCurve}|${solTick.createdAt}|${solTick.imageUrl}`;
        const prev = MERGED_ROWS.get(addr);
        if (prev && prev.src === c && prev.sig === sig) return prev.out;
        const liveGrowth = computeLiveGrowthRates(
          addr,
          solTick.priceUsd,
          solTick.h24 ?? c.priceChange?.h24 ?? null,
          solTick.h1 ?? c.priceChange?.h1 ?? null
        );
        const merged = {
          ...c,
          // the coin's age: the earlier of its list date and its live pool's opening (a graduated
          // coin's new pool opened after the coin itself)
          createdAt: earliest(c.createdAt, solTick.createdAt),
          info: { imageUrl: solTick.imageUrl || c.info?.imageUrl || "" },
          priceUsd: solTick.priceUsd,
          priceChange: {
            ...c.priceChange,
            h1: liveGrowth.h1,
            h24: liveGrowth.h24,
          },
          // exact (a bonding curve read on-chain: real SOL x 2, 0 when it holds none) or a pool's figure
          liquidity: solTick.liqExact ? { usd: Number(solTick.liq) || 0 } : solTick.liq ? { usd: solTick.liq } : c.liquidity,
          volume: solTick.vol != null ? { h24: Number(solTick.vol) } : c.volume,
          onCurve: solTick.onCurve ?? c.onCurve,
          // a tick with no market cap of its own (priced by the robot or a trade): the row's market cap moves
          // with the price (same supply), never left at the list's figure for an older price
          marketCap:
            solTick.mcap > 0
              ? solTick.mcap
              : Number(c.marketCap) > 0 && Number(c.priceUsd) > 0
                ? Number(c.marketCap) * (solTick.priceUsd / Number(c.priceUsd))
                : c.marketCap,
        };
        MERGED_ROWS.set(addr, { src: c, sig, out: merged });
        return merged;
      }

      const tick = liveMap[sym];
      // Binance ticks only for the same coin: a ticker shared by two coins shows a price far
      // from this coin's own (CoinGecko) price, and is ignored
      const ref = Number(c.priceUsd || 0);
      if (tick && addr.length < 32 && tick.price > 0 && ref > 0 && Math.abs(tick.price / ref - 1) < 0.1) {
        const sig = `${tick.price}|${tick.pct24}|${tick.vol}`;
        const prev = MERGED_ROWS.get(addr);
        if (prev && prev.src === c && prev.sig === sig) return prev.out;
        const merged = {
          ...c,
          priceUsd: tick.price,
          // 1h moves with the live price from CoinGecko's own 1h figure (its reference price is
          // the list price / (1 + 1h change)); no 1h figure from the source stays unknown
          priceChange: {
            ...c.priceChange,
            h24: Number(tick.pct24.toFixed(2)),
            h1: c.priceChange?.h1 != null && Number(c.priceChange.h1) > -100
              ? Number(((tick.price / (ref / (1 + Number(c.priceChange.h1) / 100)) - 1) * 100).toFixed(2))
              : c.priceChange?.h1 ?? null,
          },
          // volume stays CoinGecko's all-exchange figure; Binance's stream only counts its own pair
        };
        MERGED_ROWS.set(addr, { src: c, sig, out: merged });
        return merged;
      }

      return c;
    });

    // Live prices can change a row's figures after it was listed (e.g. a pool drained to $1):
    // check again so a coin whose numbers stopped being genuine leaves the table
    // A search shows every hit (risky ones carry a badge) in its relevance order
    if (query.trim()) return updated;
    const shown = updated.filter((c) => c.isRoyalVerified || c.isLocalPool || !(Number(c.priceUsd) > 0) || isGenuine(c));

    const keyOf = (c) => c.baseToken?.address || "";
    const order = (fresh, key) => {
      const o = orderRef.current;
      if (o.key === key) {
        // Same ordering window: keep each row where it was, new rows go after it
        const known = shown.filter((c) => o.pos.has(keyOf(c))).sort((a, b) => o.pos.get(keyOf(a)) - o.pos.get(keyOf(b)));
        const fresh2 = shown.filter((c) => !o.pos.has(keyOf(c)));
        return known.length ? known.concat(fresh2) : fresh();
      }
      const out = fresh();
      orderRef.current = { key, pos: new Map(out.map((c, i) => [keyOf(c), i])) };
      return out;
    };
    const window15 = Math.floor(Date.now() / 15000);
    if (filter === "mcap") {
      return order(() => [...shown].sort((a, b) => Number(b.marketCap || b.fdv || 0) - Number(a.marketCap || a.fdv || 0)), `mcap|${window15}|${pageSlice.length}`);
    } else if (filter === "trending") {
      // Ordered by the live 24h figures (they can differ from the list's), re-ranked each shuffle.
      // Places rotate inside each block of 4 (1-4, 5-8, 9-12, ...) every few seconds, so the
      // board feels live while every coin stays in its own band of the ranking
      return order(() => {
        const sorted = [...shown].sort((a, b) => {
          if (a.isRoyalVerified !== b.isRoyalVerified) return a.isRoyalVerified ? -1 : 1;
          return Number(b.priceChange?.h24 ?? -Infinity) - Number(a.priceChange?.h24 ?? -Infinity);
        });
        return shuffleInBlocks(sorted, 4, shuffleTick);
      }, `trending|${shuffleTick}|${pageSlice.length}`);
    }
    return shown;
  }, [pageSlice, secondPriceMap, liveMap, filter, query, shuffleTick]);

  // Every few seconds the shown prices and 24h gains are checked against independent real
  // sources (/api/verify-prices); any figure they contradict is corrected
  usePriceVerifier(visible, handleSecondTicks);


  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e12) return "$" + (val / 1e12).toFixed(2) + "T";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  // A search shows its results as soon as any arrive, even while the market list is still loading
  const isBusy = query.trim() ? searchingRemote && filtered.length === 0 : loading && baseCoins.length === 0;

  return (
    <div className="space-y-3">
      <MarketPulseBar allCoins={pricedCoinsOnly} />
      <KingSpotlight allCoins={pricedCoinsOnly} onChart={onChart} />

      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
          {FILTERS.map((f) => {
            const Icon = f.icon;
            const active = filter === f.id;
            const label = f.id === "watchlist" ? `Watchlist (${watchlist.length})` : f.label;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-black whitespace-nowrap transition ${
                  active
                    ? "bg-emerald-500 text-black"
                    : "bg-[#040a07] border border-emerald-900/60 text-emerald-200/75 hover:text-white"
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
          {filter !== "mcap" && filter !== "watchlist" && chainsHere.length > 1 && (
            <select
              value={chainOn}
              onChange={(e) => {
                pickChain(e.target.value);
                setPage(1);
              }}
              title="Show one blockchain's coins"
              aria-label="Blockchain"
              className="shrink-0 bg-[#040a07] border border-emerald-900/60 rounded-lg px-2 py-1 sm:py-1.5 text-[10px] sm:text-xs font-black text-emerald-200/90 outline-none focus:border-emerald-400"
            >
              <option value="all">All chains</option>
              {chainsHere.map((ch) => (
                <option key={ch} value={ch}>
                  {chainName(ch)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onRefresh && onRefresh()}
            title="Refresh live markets"
            className="p-1.5 sm:p-2 rounded-lg bg-[#040a07] border border-emerald-900/60 text-emerald-300 hover:text-white shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#040a07] border border-emerald-900/60 rounded-lg p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setView("grid")}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[9px] sm:text-[11px] font-bold ${
                view === "grid" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"
              }`}
            >
              <LayoutGrid className="w-3 h-3" /> Cards
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[9px] sm:text-[11px] font-bold ${
                view === "table" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"
              }`}
            >
              <List className="w-3 h-3" /> Terminal
            </button>
          </div>

          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-emerald-300/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search any coin on any chain, or paste a contract address..."
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg pl-8 pr-2.5 py-1 sm:py-1.5 text-[10px] sm:text-xs text-white outline-none"
            />
          </div>
        </div>
      </div>

      {isBusy ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-10 text-center text-xs text-emerald-300/70 min-h-[75vh]">
          {query.trim() ? "Searching every chain..." : "Loading live markets..."}
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-8 text-center text-xs text-emerald-200/60">
          No coins matched your filter.
        </div>
      ) : (
        <div>
          {!query.trim() && <PriceVerifiedBadge />}
          {view === "grid" ? (
            <CoinGrid list={visible} formatMoney={formatMoney} onChart={onChart} watchlist={watchlist} onToggleWatch={onToggleWatch} />
          ) : (
            <CoinTable
              list={visible}
              formatMoney={formatMoney}
              onChart={onChart}
              watchlist={watchlist}
              onToggleWatch={onToggleWatch}
              show1h={filter === "movers" || filter === "new" || filter === "mcap"}
              show24
              cexCols={filter === "mcap"}
            />
          )}
        </div>
      )}

      {/* Endless list: more rows load as the visitor nears the bottom (no page numbers, no count) */}
      {!loading && pageSlice.length > 0 && (hasMoreRows || (discovery && discovery.done < discovery.total && !query.trim())) && (
        <div ref={moreRef} className="flex items-center justify-center gap-2 py-3 text-xs text-emerald-300/80">
          <RefreshCw className="w-3 h-3 animate-spin" />
          {hasMoreRows ? "Loading more coins…" : "Finding more coins…"}
          {hasMoreRows && (
            <button type="button" onClick={() => setShownRows((n) => n + 100)} className="ml-1 px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-black">
              Show more
            </button>
          )}
        </div>
      )}
    </div>
  );
}
