"use client";
import { BINANCE_SOLANA_MINTS } from "./genuineMints";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";
import { binanceJson } from "./binance";

import { useEffect, useRef } from "react";
import { normalizeRealCandles } from "./chartNormalization";
import { sound, doubtful, badPool, noteBadPool } from "./feedTruth";
import { cgRangeFor, cgRowsToCandles } from "./cgOhlc";
import { buildCandlesFromRealTrades } from "./tradeCandles";
import { chartKey, recallChart, rememberChart } from "./chartMemory";
import { takeEarly } from "./earlyLink";
import { openTf, rowBorn, bornMs } from "./chartOpen";
import { gtNetworkOf } from "./chains";

// 1s and 5s exist only for the coin pages' short periods (1 min, 5 min); menus of candle sizes leave them out (`short`)
export const TIMEFRAMES = new Array(
  { id: "1s", label: "1s", bnInt: "1m", short: true },
  { id: "5s", label: "5s", bnInt: "1m", short: true },
  { id: "15s", label: "15s", bnInt: "1m" },
  { id: "30s", label: "30s", bnInt: "1m" },
  { id: "1m", label: "1m", bnInt: "1m" },
  { id: "5m", label: "5m", bnInt: "5m" },
  { id: "15m", label: "15m", bnInt: "15m" },
  { id: "1h", label: "1H", bnInt: "1h" },
  { id: "4h", label: "4H", bnInt: "4h" },
  { id: "1d", label: "1D", bnInt: "1d" }
);

export { BINANCE_SOLANA_MINTS };

// Binance spot klines; data-api.binance.vision is Binance's public mirror for places that block api.binance.com
export async function fetchBinanceKlines(pair, interval, limit = 500) {
  const rows = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${interval}&limit=${limit}`);
  return Array.isArray(rows) ? rows : [];
}

// Binance's real 1s klines (up to ~50 min, 1-3 pages of 1,000 seconds) as 1s candles or grouped into 5s / 15s / 30s ones.
// Each bucket's open/high/low/close/volume come straight from the real seconds inside it.
export const SUB_MIN = { "1s": 1, "5s": 5, "15s": 15, "30s": 30 };
export async function fetchBinanceSecondKlines(pair, bucketSec, pages = 3) {
  let all = [];
  let endTime = "";
  for (let page = 0; page < pages; page++) {
    const rows = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=1s&limit=1000${endTime}`).catch(() => null);
    if (!Array.isArray(rows) || !rows.length) break;
    all = rows.concat(all);
    endTime = `&endTime=${Number(rows[0][0]) - 1}`;
    if (rows.length < 1000) break;
  }
  if (!all.length) return [];
  const buckets = new Map();
  for (const r of all) {
    if (!(Number(r[8]) > 0)) continue; // Binance repeats the last price for seconds with no trades: skip them
    const ms = Number(r[0]);
    const key = Math.floor(ms / 1000 / bucketSec) * bucketSec * 1000;
    const o = Number(r[1]), h = Number(r[2]), l = Number(r[3]), c = Number(r[4]), v = Number(r[7] || 0);
    const b = buckets.get(key);
    if (!b) buckets.set(key, [key, o, h, l, c, 0, 0, v, ms]);
    else {
      if (ms < b[8]) { b[1] = o; b[8] = ms; }
      b[2] = Math.max(b[2], h);
      b[3] = Math.min(b[3], l);
      b[4] = c; // rows are in time order, so the last one sets the close
      b[7] += v;
    }
  }
  const out = [...buckets.values()].sort((x, y) => x[0] - y[0]).map((b) => [b[0], b[1], b[2], b[3], b[4], 0, 0, b[7]]);
  out.subSec = true;
  return out;
}

// Each coin's last real candles, kept in this browser so reopening a chart draws at once while
// fresh candles load (at most 20 coin/timeframes, only shown when saved in the last 10 minutes).
const CANDLE_STORE = "pr_cndl_v1:";
function readCandleCache(key) {
  // held in this page's memory first (charts sent ahead by the server, see chartMemory.js)
  const mem = recallChart(key);
  if (mem) return mem;
  try {
    const v = JSON.parse(localStorage.getItem(CANDLE_STORE + key) || "null");
    if (v && Date.now() - v.t < 6 * 3600e3 && Array.isArray(v.c) && v.c.length) return v;
  } catch {}
  return null;
}
function writeCandleCache(key, tf, candles, rank) {
  rememberChart(key, tf, candles, rank);
  try {
    localStorage.setItem(CANDLE_STORE + key, JSON.stringify({ t: Date.now(), tf, rank, c: candles.slice(-500) }));
    const idxKey = CANDLE_STORE + "idx";
    const idx = JSON.parse(localStorage.getItem(idxKey) || "[]").filter((k) => k !== key);
    idx.push(key);
    while (idx.length > 20) localStorage.removeItem(CANDLE_STORE + idx.shift());
    localStorage.setItem(idxKey, JSON.stringify(idx));
  } catch {}
}

// One request per chart: the row's hover/touch prefetch, the coin page's first ask and its pool-less early ask all share
// the same answer (they used to send two or three identical requests, and the page started its own ~150 ms after the tap
// instead of using the one the touch had already begun). Kept 15 s, so the page's 20 s refresh always asks again.
const SERVER_ASKS = new Map(); // mint|pair|tf|net -> { t, p }
export function askServerChart({ mint, pair = "", symbol = "", tf, born = 0, net = "" }) {
  const key = `${mint}|${pair}|${tf}|${net}`;
  const hit = SERVER_ASKS.get(key);
  if (hit && Date.now() - hit.t < 15000) return hit.p;
  const q = new URLSearchParams({ mint, pair, symbol, tf });
  if (born > 0) q.set("born", String(Math.floor(born)));
  if (net) q.set("net", net);
  const p = fetch(`/api/chart-candles?${q}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  SERVER_ASKS.set(key, { t: Date.now(), p });
  while (SERVER_ASKS.size > 60) SERVER_ASKS.delete(SERVER_ASKS.keys().next().value);
  p.then((j) => { if (!j) SERVER_ASKS.delete(key); });
  return p;
}
// The birth time the coin page sends with its chart request (ms)
const pageBorn = (c) => bornMs(c?.pairCreatedAt || c?.createdAt || 0);

// Starts a coin's chart before its page opens (row hover or touch): the server's real candles are
// fetched once and kept in the browser cache the chart reads first, so the chart draws at once.
// Only real candles from /api/chart-candles are stored; nothing is estimated.
const PREFETCHED = new Map();
export function prefetchChart(c, tf = "") {
  try {
    tf ||= openTf(rowBorn(c));
    const addr = c?.baseToken?.address || "";
    if (!addr || BINANCE_SOLANA_MINTS[addr] || c?.cex) return;
    const chain = c?.chainId ? String(c.chainId) : "solana";
    const net = chain === "solana" ? "" : gtNetworkOf(chain);
    if (chain !== "solana" && !net) return;
    const pool = c?.pairAddress && c.pairAddress !== addr ? c.pairAddress : "";
    if (net && !pool) return;
    const key = `${addr}:${pool}:${tf}`;
    const last = PREFETCHED.get(key) || 0;
    if (Date.now() - last < 60e3) return;
    PREFETCHED.set(key, Date.now());
    if (PREFETCHED.size > 200) PREFETCHED.delete(PREFETCHED.keys().next().value);
    const hit = readCandleCache(key);
    if (hit && Date.now() - hit.t < 60e3) return;
    const get = (t) => {
      return askServerChart({ mint: addr, pair: pool, symbol: c?.baseToken?.symbol || "", tf: t, born: pageBorn(c), net })
        .then((j) => {
          const main = normalizeRealCandles(Array.isArray(j?.candles) ? j.candles : []);
          const alt = normalizeRealCandles(j?.alt?.candles || []);
          if (alt.length > main.length && main.length < 8) alt.tf = j.alt.tf;
          return alt.tf ? alt : main;
        })
        .catch(() => []);
    };
    get(tf).then(async (rows) => {
      let useTf = rows.tf || tf, out = rows;
      if (rows.length < 8 && tf !== "5m" && !rows.tf) {
        const five = await get("5m");
        if (five.length > rows.length) { useTf = "5m"; out = five; }
      }
      // rank 1: the chart still replaces it with any fresher real series
      if (out.length >= 2) writeCandleCache(key, useTf, out, 1);
    });
  } catch {}
}

export function useChartHistory({
  coin,
  addr,
  sym,
  tf,
  activePool,
  isSolana,
  network = isSolana ? "solana" : "", // GeckoTerminal network of the coin's DEX pools
  useBinanceSource,
  setResolvedPool,
  setCandles,
  setLoadingChart,
  setEffectiveTf,
  setSource, // optional: told "binance" or "dex" once real candles arrive
  setCheck, // optional: the chart robot's last check of this coin ({ at, ok, diffPct, ref })
}) {
  const activeAddrRef = useRef(addr);
  activeAddrRef.current = addr;
  const gtPoolRef = useRef("");
  const fewBarsRef = useRef({}); // remembers which coin/timeframes lacked history
  const shownRef = useRef({}); // coin:timeframe -> rank*100000 + bars of the series on screen
  const shownTfRef = useRef({}); // coin:timeframe -> timeframe of the series on screen
  const gtAtRef = useRef({}); // coin:pool:timeframe -> when this browser last asked GeckoTerminal

  useEffect(() => {
    if (!coin || !addr) return;
    let cancelled = false;
    // queued GeckoTerminal requests of this chart leave the browser's queue when the visitor moves on
    const gtAbort = new AbortController();
    let loads = 0;
    const requestedAddr = addr;
    if (gtPoolRef.addr !== addr) {
      gtPoolRef.addr = addr;
      gtPoolRef.current = "";
    }
    setLoadingChart(true);
    // an exchange coin's chart doesn't depend on a pool
    const showKey = useBinanceSource ? chartKey(coin?.cgId || addr, "", tf) : chartKey(addr, activePool, tf);
    {
      const hit = readCandleCache(showKey);
      if (hit) {
        const clean = normalizeRealCandles(hit.c);
        // only a copy from the last 10 minutes is shown while fresh candles load, and any fresh
        // real series replaces it (a refresh always ends on new data, never on the saved copy)
        if (clean.length && Date.now() - hit.t < 10 * 60e3) {
          shownRef.current[showKey] = 0;
          if (typeof setEffectiveTf === "function") setEffectiveTf(hit.tf || tf);
          setCandles(clean);
          setLoadingChart(false);
        }
      }
    }
    // A coin opened by its link: the page's first script already asked for this chart (layout.js), so its
    // answer is usually here before the first request below
    const earlyLink = takeEarly(requestedAddr, "chart", tf);
    let bnDrawn = false; // Binance's own answer is on screen: the early copy is no longer needed
    if (useBinanceSource && earlyLink) {
      earlyLink.then((j) => {
        const rows = normalizeRealCandles(j?.candles || []);
        if (cancelled || bnDrawn || rows.length < 2 || activeAddrRef.current !== requestedAddr) return;
        if (typeof setSource === "function") setSource("binance");
        if (typeof setEffectiveTf === "function") setEffectiveTf(tf);
        setCandles((prev) => (prev.length > rows.length ? prev : rows));
        setLoadingChart(false);
      });
    }

    const tfMeta = TIMEFRAMES.find((x) => x.id === tf) || TIMEFRAMES.at(-1);

    // when the coin was created (ms), so the server knows whether pump.fun's trades cover its whole life
    const bornRaw = coin?.pairCreatedAt || coin?.createdAt || 0;
    const bornNum = typeof bornRaw === "number" ? bornRaw : Number(bornRaw) || Date.parse(bornRaw) || 0;
    const born = bornNum > 0 && bornNum < 1e12 ? bornNum * 1000 : bornNum;
    // The server's answer: real candles for the timeframe, `alt` (the same real trades in 5m or 1m
    // candles when this timeframe has few), the pool they come from, and the chart robot's check
    const fetchServerJson = async (targetTf, poolStr) => {
      if (!isSolana && !network) return null; // an exchange coin's candles come from Binance (?cg=), never by an address
      return askServerChart({ mint: requestedAddr, pair: poolStr || "", symbol: sym, tf: targetTf, born, net: isSolana ? "" : network });
    };
    const fetchServerCandles = async (targetTf, poolStr) => {
      const json = await fetchServerJson(targetTf, poolStr);
      return Array.isArray(json?.candles) ? json.candles : new Array();
    };

    const load = async () => {
      loads += 1;
      const refresh = loads > 1; // the 20s refresh of a chart already on screen
      try {
        if (cancelled || activeAddrRef.current !== requestedAddr) return;

        // 1. Big Market Cap Coins -> Direct Binance Spot Klines
        if (useBinanceSource) {
          const bnSym = BINANCE_SOLANA_MINTS[requestedAddr] || sym;
          const subMin = Boolean(SUB_MIN[tf]);
          // 1s / 5s / 15s / 30s: Binance's real 1-second candles, as they are or grouped into 5s, 15s or 30s buckets
          // (a 1-second chart covers a few minutes, so one page of 1,000 seconds is enough there)
          let rows = subMin ? await fetchBinanceSecondKlines(`${bnSym}USDT`, SUB_MIN[tf], { "1s": 1, "5s": 2 }[tf] || 3) : [];
          if (!rows.length) rows = await fetchBinanceKlines(`${bnSym}USDT`, tfMeta.bnInt);
          const gotSubMin = subMin && rows.length && rows.subSec;
          // Same ticker, different coin? (Binance's "M" or "BTT" isn't always CoinGecko's.)
          // Only use Binance when its latest price agrees with the coin's real price.
          const knownPrice = Number(coin?.priceUsd || 0);
          const bnLast = rows.length ? Number(rows.at(-1).at(4)) : 0;
          const mapped = Boolean(BINANCE_SOLANA_MINTS[requestedAddr]);
          // A different coin with the same ticker (Binance's LIT, BTT...): prices must agree
          if (!mapped && !(knownPrice > 0)) rows = [];
          if (knownPrice > 0 && bnLast > 0 && Math.abs(bnLast / knownPrice - 1) > 0.1) rows = [];
          // A delisted pair (e.g. XMR) still returns its old candles: the last one must be current
          const stepMs = { "1m": 60e3, "5m": 300e3, "15m": 900e3, "1h": 3600e3, "4h": 14400e3, "1d": 86400e3 }[tfMeta.bnInt] || 60e3;
          if (rows.length && !rows.subSec && Date.now() - Number(rows.at(-1).at(0)) > stepMs * 3 + 120e3) rows = [];
          if (rows.subSec && rows.length && Date.now() - Number(rows.at(-1).at(0)) > 600e3) rows = [];
          if (!cancelled && activeAddrRef.current === requestedAddr) {
            if (rows.length > 0) {
              const rawBn = rows.map((row) => ({
                time: Math.floor(Number(row.at(0)) / 1000),
                open: Number(row.at(1)),
                high: Number(row.at(2)),
                low: Number(row.at(3)),
                close: Number(row.at(4)),
                volume: Number(row.at(7) || 0), // USDT volume, like DEX candles and live ticks
              }));
              const bnSeries = normalizeRealCandles(rawBn);
              if (bnSeries.length > 0) {
                bnDrawn = true;
                if (typeof setSource === "function") setSource("binance");
                if (typeof setEffectiveTf === "function") setEffectiveTf(gotSubMin ? tf : tfMeta.bnInt === "1m" ? "1m" : tf);
                rememberChart(showKey, gotSubMin ? tf : tfMeta.bnInt === "1m" ? "1m" : tf, bnSeries, 4);
                // Binance's own candles are the truth: the fetched last candle (exact open/high/low/close
                // right now) replaces the shown one. Keeping the shown close froze the chart wherever the
                // live stream didn't get through. A newer live candle (opened after this fetch) stays.
                setCandles((prev) => {
                  const lastFetched = bnSeries.at(-1);
                  const newer = prev.filter((c) => c.time > lastFetched.time);
                  return newer.length ? bnSeries.concat(newer) : bnSeries;
                });
                setLoadingChart(false);
                return;
              }
            }
          }
          // Binance had nothing (not listed, or blocked here): a Solana coin still has its real DEX pools
          if (cancelled || activeAddrRef.current !== requestedAddr) return;
          // A big coin Binance doesn't list (Monero, Kaspa, LEO, OKB...): CoinGecko's real OHLC
          const cgId = coin?.cgId || (!isSolana && /^[a-z0-9-]+$/.test(requestedAddr) ? requestedAddr : "");
          if (!network && cgId) {
            // the exchange it trades on most (OKX, KuCoin, Gate…): that pair's own candles, every timeframe
            const xr = await fetch(`/api/chart-candles?cg=${encodeURIComponent(cgId)}&tf=${encodeURIComponent(tf)}`, { cache: "no-store" }).catch(() => null);
            const xj = xr && xr.ok ? await xr.json().catch(() => null) : null;
            if (cancelled || activeAddrRef.current !== requestedAddr) return;
            const xs = normalizeRealCandles(xj?.candles || []);
            if (xs.length >= 2) {
              const xtf = SUB_MIN[tf] ? "1m" : tf;
              if (typeof setSource === "function") setSource(`ex:${xj.via || "exchange"}`);
              if (typeof setEffectiveTf === "function") setEffectiveTf(xtf);
              rememberChart(showKey, xtf, xs, 4);
              setCandles((prev) => {
                const newer = refresh ? prev.filter((c) => c.time > xs.at(-1).time) : [];
                return newer.length ? xs.concat(newer) : xs;
              });
              setLoadingChart(false);
              return;
            }
            const cRes = await fetch(`/api/cg-ohlc?id=${encodeURIComponent(cgId)}&tf=${encodeURIComponent(tf)}`, { cache: "no-store" }).catch(() => null);
            let cj = cRes && cRes.ok ? await cRes.json().catch(() => null) : null;
            if (!cj?.candles?.length) {
              // Server's CoinGecko allowance used up: this visitor's browser asks CoinGecko itself
              const range = cgRangeFor(tf);
              const raw = await fetch(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(cgId)}/ohlc?vs_currency=usd&days=${range.days}`)
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null);
              const got = cgRowsToCandles(raw, range);
              if (got.length) cj = { tf: range.tf, candles: got };
            }
            if (cancelled || activeAddrRef.current !== requestedAddr) return;
            const cgSeries = normalizeRealCandles(cj?.candles || []);
            if (cgSeries.length > 0) {
              if (typeof setSource === "function") setSource("coingecko");
              if (typeof setEffectiveTf === "function") setEffectiveTf(cj.tf || tf);
              setCandles(cgSeries);
              setLoadingChart(false);
              return;
            }
          }
          if (!network) {
            setLoadingChart(false);
            return;
          }
        }

        // 2. Resolve exact Solana DEX pool first if not yet cached. The server picks the same pool
        // itself, so it is asked at once (its answer is drawn as soon as it arrives)
        let poolToUse = activePool;
        const early = isSolana && !poolToUse && !SUB_MIN[tf] ? fetchServerJson(tf, "").catch(() => null) : null;
        if (isSolana && !poolToUse) {
          const pRes = await fetch(`/api/pool-resolver?mint=${encodeURIComponent(requestedAddr)}`, { cache: "no-store" }).catch(() => null);
          if (pRes && pRes.ok) {
            const pj = await pRes.json();
            if (pj?.pool) {
              poolToUse = pj.pool;
              if (!cancelled && typeof setResolvedPool === "function") {
                setResolvedPool(pj.pool);
              }
            }
          }
        }

        const fetchTradeCandles = async (bucketSec) => {
          if (!isSolana) return new Array();
          const tRes = await fetch(
            `/api/live-trades?n=300&mint=${encodeURIComponent(requestedAddr)}&pool=${encodeURIComponent(poolToUse || "")}`,
            { cache: "no-store" }
          ).catch(() => null);
          if (!tRes || !tRes.ok) return new Array();
          const tj = await tRes.json().catch(() => null);
          const list = tj?.trades || new Array();
          const built = buildCandlesFromRealTrades(list, bucketSec);
          // a full page means older trades exist: the first candle may have begun before the oldest
          // trade here, so its open/high/low aren't known and it is left out
          return list.length >= 300 ? built.slice(1) : built;
        };

        // Real GeckoTerminal candles fetched by this browser. The server's own GeckoTerminal
        // allowance is shared by every visitor (and Hostinger's shared IP is often rate-limited),
        // so the chart asks directly too and keeps whichever real series is longer.
        const GT_TF = { "1m": ["minute", 1], "5m": ["minute", 5], "15m": ["minute", 15], "1h": ["hour", 1], "4h": ["hour", 4], "1d": ["day", 1] };
        const gtBase = `https://api.geckoterminal.com/api/v2/networks/${network || "solana"}`;
        const gtOnce = (url) => gtQueue(url, GT_PRIORITY.CHART, gtAbort.signal);
        // One retry: a busy moment (429, which browsers report as a network error) often clears fast
        const gtGet = async (url) => (await gtOnce(url)) || (await new Promise((r) => setTimeout(r, 2500)).then(() => gtOnce(url)));
        const browserCandles = async (wantTf) => {
          if (!network || !GT_TF[wantTf]) return new Array();
          // A chart on screen refreshes from the server every 20s (its copy is kept fresh by the chart
          // robot); this browser's own GeckoTerminal allowance is spent on it at most once a minute,
          // so a chart opened next never waits behind refreshes
          const gk = `${requestedAddr}:${poolToUse || ""}:${wantTf}`;
          if (refresh && isSolana && Date.now() - (gtAtRef.current[gk] || 0) < 60000) return new Array();
          gtAtRef.current[gk] = Date.now();
          let pool = poolToUse || gtPoolRef.current;
          if (!pool) {
            const pj = await gtGet(`${gtBase}/tokens/${encodeURIComponent(requestedAddr)}/pools?page=1`);
            pool = pj?.data?.[0]?.attributes?.address || "";
            gtPoolRef.current = pool;
          }
          if (!pool || badPool(pool)) return new Array();
          const [type, agg] = GT_TF[wantTf];
          const sec = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 }[wantTf];
          const oj = await gtGet(`${gtBase}/pools/${encodeURIComponent(pool)}/ohlcv/${type}?aggregate=${agg}&limit=1000&token=${encodeURIComponent(requestedAddr)}`);
          const rows = oj?.data?.attributes?.ohlcv_list;
          if (!Array.isArray(rows)) return new Array();
          // a feed that jumps between two prices isn't this coin's chart (feedTruth.js): the coin's real trades are used
          if (doubtful(rows, pool, sec)) sound((await gtGet(`${gtBase}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=15&limit=300&token=${encodeURIComponent(requestedAddr)}`))?.data?.attributes?.ohlcv_list, pool, 900);
          if (!sound(rows, pool, sec).length) return new Array();
          return rows.map((r) => ({ time: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5] || 0) }));
        };
        // The browser answer usually arrives in about a second; the server (often rate-limited
        // on shared hosting) is only waited for when the browser got too few bars, and at most 12s
        const bothSources = async (wantTf) => {
          const srvP = Promise.race([
            fetchServerCandles(wantTf, poolToUse).catch(() => new Array()),
            new Promise((res) => setTimeout(() => res(new Array()), 12000)),
          ]);
          const gt = await browserCandles(wantTf).catch(() => new Array());
          if (gt.length >= 30) return gt;
          const srv = await srvP;
          return gt.length > srv.length ? gt : srv;
        };

        // Every real source is asked at once and the chart draws the best answer so far, instead of
        // waiting for all of them. Best = the asked timeframe with 8+ bars, then 5m, then 1m, then any.
        let loadBest = 0;
        const rankOf = (sTf, n) => (sTf === tf && n >= 8 ? 4 : sTf === "5m" && n >= 8 ? 3 : sTf === "1m" && n >= 8 ? 2 : 1);
        const loadRank = () => Math.floor(loadBest / 100000);
        const offer = (series, sTf) => {
          if (cancelled || activeAddrRef.current !== requestedAddr) return;
          const cleanSeries = normalizeRealCandles(series || new Array());
          if (!cleanSeries.length) return;
          const rank = rankOf(sTf, cleanSeries.length);
          const score = rank * 100000 + Math.min(cleanSeries.length, 99999);
          const prevRank = Math.floor((shownRef.current[showKey] || 0) / 100000);
          if (rank < prevRank || score <= loadBest) return;
          loadBest = score;
          shownRef.current[showKey] = score;
          // the same timeframe as on screen: earlier real candles the new answer doesn't reach are
          // kept, so a refresh never cuts the chart's history short
          const sameTf = refresh && shownTfRef.current[showKey] === sTf;
          shownTfRef.current[showKey] = sTf;
          if (rank >= 2) writeCandleCache(showKey, sTf, cleanSeries, rank);
          if (typeof setEffectiveTf === "function") setEffectiveTf(sTf);
          if (typeof setSource === "function") setSource("dex");
          setCandles((prev) => {
            const lastFetched = cleanSeries.at(-1);
            // Keep live-stream candles that are newer than the fetched history
            const liveNewer = prev.filter((c) => c.time > lastFetched.time);
            const liveSame = prev.find((c) => c.time === lastFetched.time);
            const older = sameTf && prev.length ? prev.filter((c) => c.time < cleanSeries[0].time) : [];
            const merged = older.concat(cleanSeries);
            if (liveSame) {
              merged.splice(merged.length - 1, 1, Object.assign({}, lastFetched, {
                close: liveSame.close,
                high: Math.max(lastFetched.high, liveSame.high),
                low: Math.min(lastFetched.low, liveSame.low),
              }));
            }
            return merged.concat(liveNewer).slice(-1000);
          });
          setLoadingChart(false);
        };
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const offerServer = (json, sTf) => {
          if (!json || cancelled || activeAddrRef.current !== requestedAddr) return;
          if (json.bad) noteBadPool(json.pool);
          if (json.check && typeof setCheck === "function") setCheck(json.check);
          offer(json.candles, sTf);
          if (json.alt?.candles?.length && json.alt.tf) offer(json.alt.candles, json.alt.tf);
        };
        if (early) early.then((j) => offerServer(j, tf));
        if (earlyLink && !refresh) earlyLink.then((j) => offerServer(j, tf));

        if (SUB_MIN[tf]) {
          // Sub-minute timeframes: only real swaps can produce true second candles
          const trades = await fetchTradeCandles(SUB_MIN[tf]);
          offer(trades, tf);
          if (normalizeRealCandles(trades).length < 2) offer(await bothSources("1m"), "1m");
        } else {
          // Young coin: a long timeframe may have too few real bars, so the real 5m bars are
          // fetched at the same time and used instead when needed
          const macro = tf === "1d" || tf === "4h" || tf === "1h" || tf === "15m";
          const needFiner = macro && (fewBarsRef.current[`${requestedAddr}:${tf}`] ?? true);
          let mainLen = 0;
          const gtMain = browserCandles(tf)
            .catch(() => new Array())
            .then((rows) => {
              mainLen = rows.length;
              offer(rows, tf);
            });
          const gtFive = needFiner ? browserCandles("5m").catch(() => new Array()).then((rows) => offer(rows, "5m")) : Promise.resolve();
          // The server answers from its cache (or pump.fun's real trades when GeckoTerminal has no
          // candles), so it is asked at once too
          const server = wait(0).then(async () => {
            if (cancelled || loadRank() >= 3) return;
            await Promise.all([
              fetchServerJson(tf, poolToUse).then((j) => offerServer(j, tf)).catch(() => {}),
              needFiner ? fetchServerJson("5m", poolToUse).then((j) => offerServer(j, "5m")).catch(() => {}) : null,
            ]);
          });
          // Brand-new coin: 1m candles straight from individual on-chain swaps. A coin under 15 hours old opens on
          // 1-minute candles (chartOpen.js), where its trades are the main source, so they are asked for at once;
          // older coins give GeckoTerminal and the server a second first
          const trades = isSolana
            ? wait(tf === "1m" ? 0 : 1000).then(async () => {
                if (cancelled || loadRank() >= 2) return;
                offer(await fetchTradeCandles(60), "1m");
              })
            : Promise.resolve();
          await Promise.all([gtMain, gtFive]);
          if (macro) fewBarsRef.current[`${requestedAddr}:${tf}`] = mainLen < 8;
          if (macro && loadRank() < 2 && !cancelled) offer(await browserCandles("1m").catch(() => new Array()), "1m");
          await Promise.all([server, trades]);
        }
      } catch {} finally {
        if (!cancelled && activeAddrRef.current === requestedAddr) {
          setLoadingChart(false);
        }
      }
    };

    // Live ticks update the last candle every second; history refreshes every 15s,
    // never overlapping a refresh that is still running
    let busy = false;
    const guarded = async () => {
      if (busy) return;
      busy = true;
      try {
        await load();
      } finally {
        busy = false;
      }
    };
    guarded();
    const timer = setInterval(guarded, 20000);
    return () => {
      cancelled = true;
      gtAbort.abort();
      clearInterval(timer);
    };
  }, new Array(coin, addr, activePool, sym, tf, isSolana, network, useBinanceSource, setResolvedPool, setCandles, setLoadingChart, setEffectiveTf));
}
