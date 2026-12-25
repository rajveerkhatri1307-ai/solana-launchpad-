"use client";

// Data for the Pro Hub's pages: one shared copy per address (two panels asking for the same thing share one
// request), refreshed while the page is open and looked at; live prices of the coins on screen; and the coins the
// visitor picked for comparing (kept in this browser).
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLiveExchangeStream } from "../useLiveExchangeStream";
import { useCexLive } from "../useCexLive";
import { useEverySecondPrices } from "../useEverySecondPrices";
import { putQuotes, keptPrice, liveQuote } from "../liveQuotes";
import { coinChain } from "../chains";

/* ---------- shared requests ---------- */
const CACHE = new Map();
export function useShared(url, every = 60000, soon = null) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!url) return;
    let e = CACHE.get(url);
    if (!e) CACHE.set(url, (e = { data: null, err: null, at: 0, job: null, subs: new Set() }));
    const poke = () => bump((n) => n + 1);
    e.subs.add(poke);
    const load = () => {
      if (e.job || (document.visibilityState !== "visible" && e.data)) return;
      const wait = !e.data || (soon && soon(e.data)) ? 6000 : every;
      if (Date.now() - e.at < wait * 0.95) return;
      e.job = fetch(url, { cache: "no-store" })
        .then(async (r) => {
          const j = await r.json().catch(() => null);
          if (!r.ok || !j) throw new Error(j?.error || "This isn't answering right now.");
          e.data = j;
          e.err = null;
        })
        .catch((x) => (e.err = x.message))
        .finally(() => {
          e.at = Date.now();
          e.job = null;
          e.subs.forEach((f) => f());
        });
    };
    load();
    const id = setInterval(load, 3000);
    return () => {
      clearInterval(id);
      e.subs.delete(poke);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, every]);
  const e = url ? CACHE.get(url) : null;
  return { data: e?.data || null, err: e?.err || null, at: e?.at || 0 };
}
/** One kind of market-wide figures from the market desk robot: "world", "themes", "chains", "apps", "stables", "odds". */
export function useDesk(kind) {
  const { data, err } = useShared(`/api/hub-data?k=${kind}`, 60000, (d) => d[kind]?.error);
  const d = data?.[kind];
  return { d: d && !d.error ? d : null, err: err || d?.error || null };
}
/** Every big coin's trend, strength and outlook (the market brain robot). */
export function useBoard() {
  const { data, err } = useShared("/api/market-brain?board=1", 60000, (d) => (d.loading || 0) > 30);
  return { rows: data?.rows?.length ? data.rows : null, loading: data?.loading || 0, err };
}
/** A board row as the coin row the rest of the site uses (opens the coin's page, feeds the pickers). */
export const boardCoin = (r) => ({
  cgId: r.id,
  pairAddress: `${r.sym}USDT`,
  baseToken: { address: r.id, symbol: r.sym, name: r.name },
  info: { imageUrl: r.img },
  priceUsd: r.p,
  priceChange: { m5: null, h1: r.h1, h6: null, h24: r.h24 },
  volume: { h24: r.vol },
  marketCap: r.mcap,
  cex: { live: r.live, on: [] },
});

/* ---------- live prices ---------- */
const LIVE = new Map(); // coin address -> { p, h24, at }
const SUBS = new Map(); // coin address -> Set of listeners
function push(addr, p, h24) {
  if (!(p > 0)) return;
  const old = LIVE.get(addr);
  if (old && old.p === p && old.h24 === h24) return;
  LIVE.set(addr, { p, h24: h24 ?? old?.h24 ?? null, at: Date.now() });
  SUBS.get(addr)?.forEach((f) => f());
}
export const livePrice = (addr) => {
  const l = LIVE.get(addr);
  return l && Date.now() - l.at < 180000 ? l : null;
};
export function useLive(addr) {
  const sub = useCallback(
    (f) => {
      if (!addr) return () => {};
      if (!SUBS.has(addr)) SUBS.set(addr, new Set());
      SUBS.get(addr).add(f);
      return () => SUBS.get(addr)?.delete(f);
    },
    [addr]
  );
  return useSyncExternalStore(sub, () => LIVE.get(addr) || null, () => null);
}
/** Keeps the prices of these coins moving while they are on screen (their elements call watchRow with data-addr). */
export function useHubFeed(coins) {
  const list = useMemo(() => (coins || []).filter((c) => c?.baseToken?.address), [coins]);
  const bySym = useMemo(() => {
    const m = new Map();
    for (const c of list) if (!c.chainId && c.cex?.live === "binance") m.set(String(c.baseToken.symbol).toUpperCase(), c.baseToken.address);
    return m;
  }, [list]);
  const symRef = useRef(bySym);
  symRef.current = bySym;
  const up = useLiveExchangeStream((t) => {
    for (const [sym, addr] of symRef.current) if (t[sym]) push(addr, t[sym].price, t[sym].pct24);
  });
  const cex = useMemo(() => list.filter((c) => !coinChain(c)), [list]);
  useCexLive(cex, (t) => Object.entries(t).forEach(([id, x]) => push(id, x.price, x.pct24)), !up);
  const dex = useMemo(() => list.filter((c) => coinChain(c)), [list]);
  useEverySecondPrices(dex, (u) => {
    const out = {};
    for (const [addr, x] of Object.entries(u || {})) {
      const q = keptPrice(x, LIVE.get(addr)?.p || liveQuote(addr)?.priceUsd);
      if (!(Number(q?.priceUsd) > 0)) continue;
      out[addr] = q;
      push(addr, Number(q.priceUsd), q.h24 ?? null);
    }
    putQuotes(out);
  });
}

/* ---------- picked coins, kept in this browser ---------- */
/** Only what is needed to load a coin again: never a saved price or chart. */
export const slim = (c) => ({
  pairAddress: c.pairAddress || "",
  chainId: c.chainId || undefined,
  dexId: c.dexId || undefined,
  onCurve: c.onCurve || undefined,
  createdAt: c.createdAt || c.pairCreatedAt || undefined,
  cgId: c.cgId || undefined,
  baseToken: { address: c.baseToken.address, symbol: c.baseToken.symbol, name: c.baseToken.name },
  info: { imageUrl: c.info?.imageUrl || "" },
  cex: c.cex ? { live: c.cex.live || null, on: c.cex.on || [] } : undefined,
});
export const readSaved = (key, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
export const save = (key, v) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
};
const major = (id, sym, name) => ({ cgId: id, pairAddress: `${sym}USDT`, baseToken: { address: id, symbol: sym, name }, info: { imageUrl: "" }, cex: { live: "binance", on: [] } });
export const MAJORS = [major("bitcoin", "BTC", "Bitcoin"), major("ethereum", "ETH", "Ethereum"), major("solana", "SOL", "Solana"), major("binancecoin", "BNB", "BNB"), major("ripple", "XRP", "XRP"), major("dogecoin", "DOGE", "Dogecoin"), major("cardano", "ADA", "Cardano"), major("chainlink", "LINK", "Chainlink"), major("tron", "TRX", "TRON")];

const BASKET_KEY = "pr_hub_cmp_v1";
let basket = null;
const basketSubs = new Set();
// each coin keeps the colour it was given when it was added (slot), whatever is removed around it
const slotted = (l) => {
  const used = new Set(l.map((c) => c.slot).filter((s) => s != null));
  return l.map((c) => {
    if (c.slot != null) return c;
    const slot = [0, 1, 2, 3, 4, 5].find((k) => !used.has(k));
    used.add(slot);
    return { ...c, slot };
  });
};
const FIRST = slotted(MAJORS.slice(0, 3));
const readBasket = () => (basket ||= slotted(readSaved(BASKET_KEY, null) || FIRST).slice(0, 6));
const setBasket = (v) => {
  basket = slotted(v);
  save(BASKET_KEY, basket);
  basketSubs.forEach((f) => f());
};
/** The coins being compared (6 at most), shared by every "+ Compare" button in the hub. */
export function useBasket() {
  const list = useSyncExternalStore(
    (f) => {
      basketSubs.add(f);
      return () => basketSubs.delete(f);
    },
    readBasket,
    () => FIRST
  );
  const inIt = (c) => list.some((x) => x.baseToken.address === c.baseToken?.address);
  return {
    list,
    inIt,
    full: list.length >= 6,
    add: (c) => !inIt(c) && list.length < 6 && setBasket([...list, slim(c)]),
    remove: (c) => setBasket(list.filter((x) => x.baseToken.address !== c.baseToken.address)),
    set: (l) => setBasket(l.slice(0, 6).map(slim)),
  };
}
