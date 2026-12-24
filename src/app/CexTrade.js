"use client";

// The exchange screen of a big coin (Bitcoin, Ethereum, Kaspa…), laid out like the Futures screen: a strip of live
// figures, the chart with candle sizes and periods in one row, a live order book / trades / depth panel, and under them
// the coin's price on every exchange, who is buying right now, its past performance and facts.
//
// Every figure is an exchange's or CoinGecko's own. Coins on Binance are followed over Binance's public stream straight
// from the browser (the whole order book is kept by Binance's own rules: a snapshot, then every change in order); others
// are read every 2 s through /api/cex-market from the exchange they trade on most.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Building2, Info, LineChart, TrendingUp, Waves } from "lucide-react";
import { binanceJson, BINANCE_WS_HOSTS } from "./binance";
import { bookLevels, withDepth, groupSteps } from "./bookMath";
import { formatExactPrice } from "./chartHelpers";
import { fmtPct } from "./pctFormat";
import { inr } from "./fx";

const UP = "#16c784";
const DOWN = "#ea3943";
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export const big = (v, sign = "$") => {
  const n = num(v);
  if (n == null) return "—";
  const a = Math.abs(n);
  const f = (d, s) => `${sign}${(n / d).toFixed(2)}${s}`;
  return a >= 1e12 ? f(1e12, "T") : a >= 1e9 ? f(1e9, "B") : a >= 1e6 ? f(1e6, "M") : a >= 1e3 ? `${sign}${(n / 1e3).toFixed(1)}K` : `${sign}${n.toFixed(a < 10 ? 2 : 0)}`;
};
const px = (v) => (v > 0 ? formatExactPrice(v) : "—");
const gapText = (v) => (v >= 0.0001 ? `$${Number(Number(v).toPrecision(3))}` : px(v));
const size = (v) => {
  const n = Number(v);
  if (!(n > 0)) return "—";
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e4) return `${(n / 1e3).toFixed(1)}K`;
  return n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 1 : n >= 1 ? 3 : 5 });
};
const clock = (t) => new Date(t).toLocaleTimeString([], { hour12: false });
const pctCls = (v) => (v == null ? "text-emerald-200/40" : v >= 0 ? "text-emerald-400" : "text-red-400");

/* ---------- the live market ---------- */
const MAX_TRADES = 3000;

// Binance's order book, trades and day figures of one pair. Returns a stop function.
function followBinance(pair, phone, onData, onSilent) {
  const s = pair.toLowerCase();
  let ws = null;
  let alive = true;
  let host = 0;
  let retry = null;
  let heard = Date.now();
  let bids = new Map();
  let asks = new Map();
  let edge = [0, Infinity]; // how far the snapshot reaches: past it the book isn't fully known
  let lastId = 0;
  let buffer = [];
  let loading = false;
  let trades = [];
  let tick = null;
  let dirty = false;
  const put = (side, rows) => {
    for (const [p, q] of rows) {
      const v = Number(q);
      if (v > 0) side.set(Number(p), v);
      else side.delete(Number(p));
    }
  };
  const snapshot = async () => {
    if (loading) return;
    loading = true;
    const d = await binanceJson(`/api/v3/depth?symbol=${pair}&limit=${phone ? 500 : 1000}`).catch(() => null);
    loading = false;
    if (!alive || !d?.lastUpdateId) return;
    bids = new Map();
    asks = new Map();
    put(bids, d.bids);
    put(asks, d.asks);
    edge = [Number(d.bids.at(-1)?.[0] || 0), Number(d.asks.at(-1)?.[0] || Infinity)];
    lastId = d.lastUpdateId;
    for (const e of buffer) {
      if (e.u <= lastId) continue;
      put(bids, e.b);
      put(asks, e.a);
      lastId = e.u;
    }
    buffer = [];
    dirty = true;
  };
  const connect = () => {
    if (!alive) return;
    let opened = false;
    try {
      ws = new WebSocket(`${BINANCE_WS_HOSTS[host]}/stream?streams=${s}@depth${phone ? "" : "@100ms"}/${s}@aggTrade/${s}@miniTicker`);
    } catch {
      return;
    }
    ws.onopen = () => {
      opened = true;
      lastId = 0;
      buffer = [];
      snapshot();
    };
    ws.onmessage = (ev) => {
      heard = Date.now();
      let j;
      try {
        j = JSON.parse(ev.data);
      } catch {
        return;
      }
      const d = j.data;
      if (d?.e === "depthUpdate") {
        if (!lastId) {
          buffer.push(d);
          if (buffer.length > 200) buffer.shift();
          if (!loading) snapshot();
          return;
        }
        if (d.u <= lastId) return;
        if (d.U > lastId + 1) {
          // an update was missed: read the whole book again rather than show a wrong one
          lastId = 0;
          buffer = [d];
          snapshot();
          return;
        }
        put(bids, d.b);
        put(asks, d.a);
        lastId = d.u;
        dirty = true;
      } else if (d?.e === "aggTrade") {
        trades.unshift({ id: d.a, t: d.T, price: Number(d.p), size: Number(d.q), side: d.m ? "sell" : "buy" });
        if (trades.length > MAX_TRADES) trades.length = MAX_TRADES;
        dirty = true;
      } else if (d?.e === "24hrMiniTicker") {
        tick = { last: Number(d.c), open: Number(d.o), high: Number(d.h), low: Number(d.l), vol: Number(d.q) };
        dirty = true;
      }
    };
    ws.onclose = () => {
      if (!alive) return;
      if (!opened) host = (host + 1) % BINANCE_WS_HOSTS.length;
      retry = setTimeout(connect, opened ? 2000 : 700);
    };
    ws.onerror = () => ws?.close();
  };
  connect();
  // the last thousand trades, so who is buying can be read at once
  binanceJson(`/api/v3/aggTrades?symbol=${pair}&limit=1000`)
    .then((list) => {
      if (!alive || !Array.isArray(list)) return;
      const have = new Set(trades.map((t) => t.id));
      const old = list.map((d) => ({ id: d.a, t: d.T, price: Number(d.p), size: Number(d.q), side: d.m ? "sell" : "buy" })).filter((t) => !have.has(t.id));
      trades = [...trades, ...old].sort((a, b) => b.id - a.id).slice(0, MAX_TRADES);
      dirty = true;
    })
    .catch(() => {});
  const flush = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - heard > 6000) onSilent();
    if (!dirty) return;
    dirty = false;
    const within = (m, asc) => [...m.entries()].filter(([p]) => (asc ? p <= edge[1] : p >= edge[0])).sort((a, b) => (asc ? a[0] - b[0] : b[0] - a[0]));
    const b = within(bids, false);
    const a = within(asks, true);
    if (b.length && a.length) {
      const mid = (b[0][0] + a[0][0]) / 2;
      // the price moved close to where the snapshot ends: a new one around the price now
      if (mid - edge[0] < (edge[1] - edge[0]) * 0.2 || edge[1] - mid < (edge[1] - edge[0]) * 0.2) snapshot();
    }
    onData({ book: b.length && a.length ? { bids: b, asks: a } : null, trades: trades.slice(), tick });
  }, phone ? 900 : 350);
  return () => {
    alive = false;
    clearInterval(flush);
    clearTimeout(retry);
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  };
}

const NONE = { id: "", book: null, trades: [], tick: null, name: "", live: false };

/** An exchange coin's market, live. `live`: the row's own note of where it trades ("binance" = Binance's pair by ticker). */
export function useCexMarket(id, sym, live, phone = false) {
  const [info, setInfo] = useState(null);
  const [m, setM] = useState(NONE);

  useEffect(() => {
    setInfo(null);
    setM(NONE);
    if (!id) return undefined;
    let stop = false;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/cex-market?id=${encodeURIComponent(id)}&venues=1`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !stop && d && setInfo({ ...d, id }))
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 20000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id]);

  const mine = info?.id === id ? info : null;
  // null = not known yet where it trades
  const pair = !id ? null : live === "binance" ? `${sym}USDT` : live ? "" : mine ? mine.stream || "" : null;

  useEffect(() => {
    if (!id) return undefined;
    let stop = false;
    let streaming = false;
    let polled = 0;
    const ask = () => {
      polled = Date.now();
      return fetch(`/api/cex-market?id=${encodeURIComponent(id)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (stop || !d || streaming) return;
          setM((prev) => {
            const old = prev.id === id ? prev.trades : [];
            const k = (t) => `${t.t}|${t.price}|${t.size}|${t.side}`;
            const have = new Set((d.trades || []).map(k));
            const trades = [...(d.trades || []), ...old.filter((t) => !have.has(k(t)))].sort((a, b) => b.t - a.t).slice(0, MAX_TRADES);
            return { id, book: d.book?.bids?.length && d.book?.asks?.length ? d.book : prev.id === id ? prev.book : null, trades, tick: null, name: d.name || "", live: true };
          });
        })
        .catch(() => {});
    };
    ask();
    if (pair === null) return () => (stop = true);
    if (!pair) {
      const t = setInterval(() => document.visibilityState === "visible" && ask(), phone ? 3000 : 2000);
      return () => {
        stop = true;
        clearInterval(t);
      };
    }
    const off = followBinance(
      pair,
      phone,
      (d) => {
        if (stop) return;
        if (d.book) streaming = true;
        setM((prev) => ({ id, name: "Binance", live: true, tick: d.tick || (prev.id === id ? prev.tick : null), book: d.book || (prev.id === id ? prev.book : null), trades: d.trades.length ? d.trades : prev.id === id ? prev.trades : [] }));
      },
      () => {
        // this network blocks Binance's stream: the server reads the same book instead
        streaming = false;
        if (Date.now() - polled > (phone ? 3000 : 2000)) ask();
      }
    );
    return () => {
      stop = true;
      off();
    };
  }, [id, pair, phone]);

  return { ...(m.id === id ? m : NONE), info: mine, pair: pair || "" };
}

/* ---------- the chart's periods and older history ---------- */
export const CEX_RANGES = {
  "1d": { label: "24h", tf: "15m", bars: 96 },
  "7d": { label: "7 days", tf: "1h", bars: 168 },
  "1mo": { label: "30 days", tf: "4h", bars: 180 },
  "3mo": { label: "90 days", tf: "1d", bars: 90 },
  "1y": { label: "1 year", tf: "1d", bars: 365 },
};
const MAX_BARS = 20000;

/** Older real candles from the same exchange as the chart's own, asked for when the visitor scrolls back. */
export function useOlderCandles({ id, sym, tf, source, candles }) {
  const [older, setOlder] = useState({ key: "", rows: [] });
  const st = useRef({ key: "", busy: false, done: false });
  const before = useRef([]);
  const key = id && candles.length && (source === "binance" || source.startsWith("ex:")) ? `${id}:${tf}:${source}` : "";
  if (st.current.key !== key) st.current = { key, busy: false, done: false };
  const mine = older.key === key && key ? older.rows : null;
  // the chart's own window moves on with time: a candle that drops out of it is kept
  useEffect(() => {
    const first = candles[0]?.time;
    const last = mine?.at(-1)?.time;
    if (first > last) {
      const fell = before.current.filter((c) => c.time > last && c.time < first);
      if (fell.length) setOlder((o) => (o.key === key ? { key, rows: [...o.rows, ...fell] } : o));
    }
    before.current = candles;
  }, [candles, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => (mine?.length && candles.length ? [...mine.filter((c) => c.time < candles[0].time), ...candles] : candles), [mine, candles]);
  const first = all[0]?.time;
  const total = all.length;
  const more = () => {
    const s = st.current;
    if (!key || s.busy || s.done || !(first > 0) || total >= MAX_BARS) return;
    s.busy = true;
    const ask =
      source === "binance"
        ? binanceJson(`/api/v3/klines?symbol=${sym}USDT&interval=${tf}&limit=1000&endTime=${first * 1000 - 1}`).then((rows) =>
            (Array.isArray(rows) ? rows : []).map((r) => ({ time: Math.floor(Number(r[0]) / 1000), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[7] || 0) }))
          )
        : fetch(`/api/cex-market?id=${encodeURIComponent(id)}&tf=${tf}&end=${first - 1}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => d?.candles || []);
    ask
      .then((rows) => {
        const add = rows.filter((c) => c.time > 0 && c.time < first && c.close > 0).sort((a, b) => a.time - b.time);
        if (st.current !== s) return; // another coin or candle size by now
        if (!add.length) s.done = true;
        else setOlder((o) => ({ key, rows: [...add, ...(o.key === key ? o.rows.filter((c) => c.time > add.at(-1).time) : [])] }));
      })
      .catch(() => {})
      .finally(() => setTimeout(() => (s.busy = false), 400));
  };
  return [all, key ? more : undefined];
}

/* ---------- the strip of live figures ---------- */
// How far below its all-time high the live price is (from the high's own price; CoinGecko's percentage without one)
const fromHigh = (coin, about, price) => {
  const ath = num(about?.ath) ?? num(coin.cex?.ath);
  if (ath > 0 && price > 0) return Math.min(0, (price / ath - 1) * 100);
  return num(about?.athPct) ?? num(coin.cex?.athPct);
};
// The day's low and high: the exchange's live figures, else CoinGecko's last reading, always holding the price now
const dayRange = (tick, about, price) => {
  const lo = tick?.low || about?.low;
  const hi = tick?.high || about?.high;
  return [lo > 0 && price > 0 ? Math.min(lo, price) : lo, hi > 0 && price > 0 ? Math.max(hi, price) : hi];
};
function Fig({ label, value, sub, cls = "text-white", title }) {
  return (
    <div className="min-w-0" title={title}>
      <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/45 whitespace-nowrap">{label}</p>
      <p className={`text-[12.5px] font-black font-mono whitespace-nowrap ${cls}`}>{value}</p>
      {sub && <p className="text-[10px] text-emerald-200/45 font-mono whitespace-nowrap">{sub}</p>}
    </div>
  );
}

export function CexStrip({ coin, market, price, h24, h1, rate }) {
  const a = market.info?.about || {};
  const t = market.tick;
  const supply = num(a.supply) ?? num(coin.cex?.supply);
  const athPct = fromHigh(coin, a, price);
  const mcap = supply > 0 && price > 0 && num(coin.marketCap) > 0 ? price * supply : num(coin.marketCap);
  const [low, high] = dayRange(t, a, price);
  return (
    <div className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3 grid grid-cols-3 gap-x-3 gap-y-2 md:flex md:items-center md:gap-x-6 md:overflow-x-auto no-scrollbar md:[&>*]:shrink-0">
      {rate > 0 && price > 0 && <Fig label="Price in rupees" value={inr(price, rate, 2)} sub={`$1 = ₹${rate.toFixed(2)}`} />}
      {h1 != null && <Fig label="1h change" value={fmtPct(h1)} cls={pctCls(h1)} />}
      {h24 != null && <Fig label="24h change" value={fmtPct(h24)} cls={pctCls(h24)} />}
      {high > 0 && <Fig label="24h high" value={px(high)} />}
      {low > 0 && <Fig label="24h low" value={px(low)} />}
      <Fig label="24h volume" value={big(a.vol ?? coin.volume?.h24)} sub="all exchanges" />
      <Fig label="Market cap" value={big(mcap)} sub={a.rank ? `rank ${a.rank}` : ""} />
      {supply > 0 && <Fig label="In circulation" value={big(supply, "")} sub={a.max > 0 ? `${Math.min(100, (supply / a.max) * 100).toFixed(1)}% of max` : coin.baseToken?.symbol} />}
      {athPct != null && <Fig label="From all-time high" value={athPct > -0.5 ? "At its high" : fmtPct(athPct)} cls={pctCls(athPct > -0.5 ? 1 : athPct)} />}
    </div>
  );
}

/* ---------- order book, trades, depth ---------- */
function BookRow({ l, max, ask, onPick }) {
  return (
    <button type="button" onClick={() => onPick?.(l.px)} className="relative w-full grid grid-cols-3 px-1 py-[1px] hover:bg-white/5 overflow-hidden">
      <span aria-hidden="true" className={`absolute inset-0 origin-right ${ask ? "bg-red-500/10" : "bg-emerald-500/10"}`} style={{ transform: `scaleX(${Math.min(1, l.cum / max)})` }} />
      <span className={`relative text-left ${ask ? "text-red-400" : "text-emerald-400"}`}>{px(l.px)}</span>
      <span className="relative text-right text-emerald-100/80">{size(l.sz)}</span>
      <span className="relative text-right text-emerald-200/50">{big(l.cumUsd)}</span>
    </button>
  );
}

// How much money waits at each distance from the price, both sides to the same scale
function DepthChart({ book, mid }) {
  const [at, setAt] = useState(null);
  const box = useRef(null);
  const d = useMemo(() => {
    if (!book || !(mid > 0)) return null;
    const reach = Math.min(mid - Number(book.bids.at(-1)[0]), Number(book.asks.at(-1)[0]) - mid);
    if (!(reach > 0)) return null;
    const side = (rows) => {
      let sum = 0;
      return rows.filter(([p]) => Math.abs(p - mid) <= reach).map(([p, q]) => ({ p: Number(p), sum: (sum += p * q) }));
    };
    const b = side(book.bids);
    const a = side(book.asks);
    const top = Math.max(b.at(-1)?.sum || 0, a.at(-1)?.sum || 0);
    if (!(top > 0)) return null;
    const x = (p) => 150 + ((p - mid) / reach) * 150;
    const y = (v) => 200 - (v / top) * 185;
    const path = (rows, end) => {
      let s = `M150,200`;
      let last = 200;
      for (const r of rows) {
        s += ` L${x(r.p).toFixed(1)},${last.toFixed(1)} L${x(r.p).toFixed(1)},${y(r.sum).toFixed(1)}`;
        last = y(r.sum);
      }
      return `${s} L${end},${last.toFixed(1)} L${end},200 Z`;
    };
    return { b, a, reach, bp: path(b, 0), ap: path(a, 300) };
  }, [book, mid]);
  if (!d) return <p className="p-3 text-center text-emerald-200/45 text-[12px]">Reading the order book…</p>;
  const move = (e) => {
    const r = box.current.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const p = mid + (f - 0.5) * 2 * d.reach;
    const rows = p < mid ? d.b : d.a;
    const hit = rows.filter((x) => (p < mid ? x.p >= p : x.p <= p)).at(-1);
    setAt({ f, p, sum: hit?.sum || 0, bid: p < mid });
  };
  const [bidSum, askSum] = [d.b.at(-1)?.sum || 0, d.a.at(-1)?.sum || 0];
  return (
    <div className="text-[11px]">
      <div ref={box} className="relative touch-none" onPointerMove={move} onPointerLeave={() => setAt(null)}>
        <svg viewBox="0 0 300 200" preserveAspectRatio="none" className="w-full h-64 block" role="img" aria-label="Order book depth">
          <path d={d.bp} fill="rgba(22,199,132,0.18)" stroke={UP} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          <path d={d.ap} fill="rgba(234,57,67,0.18)" stroke={DOWN} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          <line x1="150" x2="150" y1="0" y2="200" stroke="rgba(167,243,208,0.25)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          {at && <line x1={at.f * 300} x2={at.f * 300} y1="0" y2="200" stroke="rgba(255,255,255,0.4)" vectorEffect="non-scaling-stroke" />}
        </svg>
        {at && (
          <div className={`absolute top-1 ${at.f > 0.5 ? "left-1" : "right-1"} rounded-md bg-black/70 border border-emerald-900/70 px-2 py-1 font-mono pointer-events-none`}>
            <p className="text-white">{px(at.p)} <span className="text-emerald-200/50">{fmtPct((at.p / mid - 1) * 100)}</span></p>
            <p className={at.bid ? "text-emerald-400" : "text-red-400"}>{big(at.sum)} {at.bid ? "of buy orders above" : "of sell orders below"}</p>
          </div>
        )}
      </div>
      <div className="flex justify-between font-mono text-emerald-200/45 mt-1"><span>{px(mid - d.reach)}</span><span>{px(mid)}</span><span>{px(mid + d.reach)}</span></div>
      <p className="mt-2 text-emerald-200/60">
        Waiting within {((d.reach / mid) * 100).toFixed(2)}% of the price: <b className="text-emerald-400">{big(bidSum)}</b> to buy, <b className="text-red-400">{big(askSum)}</b> to sell.
      </p>
    </div>
  );
}

export function CexBook({ market, sym, price, phone = false, rows = 14, onPick }) {
  const [tab, setTab] = useState("book");
  const [view, setView] = useState("both");
  const [picked, setPicked] = useState(null); // price grouping chosen by the visitor; null = the first step that fits the price
  const { book, trades } = market;
  const mid = book?.bids?.[0] && book?.asks?.[0] ? (Number(book.bids[0][0]) + Number(book.asks[0][0])) / 2 : price;
  const steps = useMemo(() => groupSteps(mid), [Math.floor(Math.log10(mid > 0 ? mid : 1))]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = steps.includes(picked) ? picked : steps[1] || 0;
  const lv = useMemo(() => bookLevels(book, view === "both" ? rows : rows * 2, step), [book, view, step, rows]);
  const asks = view === "bids" ? [] : withDepth(lv.asks);
  const bids = view === "asks" ? [] : withDepth(lv.bids);
  const max = Math.max(1e-12, asks.at(-1)?.cum || 0, bids.at(-1)?.cum || 0);
  const ask = lv.asks[0]?.px || 0;
  const bid = lv.bids[0]?.px || 0;
  const bestAsk = Number(book?.asks?.[0]?.[0] || 0);
  const bestBid = Number(book?.bids?.[0]?.[0] || 0);
  const up = trades[0] ? trades[0].side === "buy" : null;
  const sum = (a) => a.reduce((s, l) => s + l.sz, 0);
  const share = ask && bid ? Math.round((sum(lv.bids) / Math.max(1e-12, sum(lv.bids) + sum(lv.asks))) * 100) : 50;
  return (
    <section className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-2 min-w-0">
      <div className="flex gap-1 border-b border-emerald-900/50 pb-1 mb-1.5">
        {[["book", "Order book"], ["trades", "Trades"], ["depth", "Depth"]].map(([id, l]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black whitespace-nowrap ${tab === id ? "bg-white/10 text-white" : "text-emerald-200/55"}`}>{l}</button>
        ))}
        {market.name && <span className="ml-auto self-center text-[10px] font-mono text-emerald-200/40">{market.name}</span>}
      </div>
      {tab === "book" && (
        <div className="text-[11.5px] font-mono">
          <div className="flex items-center gap-1 mb-1">
            {[["both", "Bids and asks"], ["bids", "Bids only"], ["asks", "Asks only"]].map(([v, t]) => (
              <button key={v} type="button" title={t} aria-label={t} onClick={() => setView(v)} className={`w-6 h-6 rounded-md flex flex-col justify-center gap-[2px] px-1 ${view === v ? "bg-white/10" : "opacity-60 hover:opacity-100"}`}>
                {v !== "bids" && <span className="h-[3px] rounded-sm" style={{ background: DOWN }} />}
                {v === "asks" && <span className="h-[3px] rounded-sm" style={{ background: DOWN }} />}
                {v !== "asks" && <span className="h-[3px] rounded-sm" style={{ background: UP }} />}
                {v === "bids" && <span className="h-[3px] rounded-sm" style={{ background: UP }} />}
              </button>
            ))}
            <select value={step} onChange={(e) => setPicked(Number(e.target.value))} aria-label="Price grouping" className="ml-auto bg-black/40 text-[11px] text-emerald-100 rounded px-1 py-0.5 outline-none">
              {steps.map((s) => (
                <option key={s} value={s}>{s ? `Group $${Number(s).toLocaleString("en-US", { maximumSignificantDigits: 3 })}` : "No grouping"}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 text-[10px] text-emerald-200/40 px-1 pb-0.5"><span>Price</span><span className="text-right">Size ({sym})</span><span className="text-right">Total ($)</span></div>
          {[...asks].reverse().map((l) => <BookRow key={`a${l.px}`} l={l} max={max} ask onPick={onPick} />)}
          <div className="px-1 py-1 my-0.5 border-y border-emerald-900/50 flex items-center justify-between text-[12px]">
            <span className={`font-black flex items-center gap-0.5 ${up == null ? "text-white" : up ? "text-emerald-400" : "text-red-400"}`}>
              {up != null && (up ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />)}
              {px(trades[0]?.price || mid)}
            </span>
            {bestAsk > 0 && bestBid > 0 && <span className="text-emerald-200/45 text-[10.5px]" title={`The gap between the best buy and sell price: ${(((bestAsk - bestBid) / mid) * 100).toFixed(4)}%`}>spread {gapText(bestAsk - bestBid)}</span>}
          </div>
          {bids.map((l) => <BookRow key={`b${l.px}`} l={l} max={max} onPick={onPick} />)}
          {!book && <p className="p-3 text-center text-emerald-200/45 font-sans">Reading the order book…</p>}
          {book && view === "both" && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-black" title="Size waiting to buy vs to sell on the levels shown">
              <span style={{ color: UP }}>B {share}%</span>
              <div className="relative flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: DOWN }}>
                <span className="absolute inset-0 origin-left" style={{ background: UP, transform: `scaleX(${share / 100})` }} />
              </div>
              <span style={{ color: DOWN }}>{100 - share}% S</span>
            </div>
          )}
        </div>
      )}
      {tab === "trades" && (
        <div className={`text-[11.5px] font-mono overflow-y-auto ${phone ? "max-h-80" : "max-h-[560px]"}`}>
          <div className="grid grid-cols-3 text-[10px] text-emerald-200/40 px-1 pb-0.5"><span>Price</span><span className="text-right">Size ({sym})</span><span className="text-right">Time</span></div>
          {trades.slice(0, 60).map((t, i) => (
            <div key={t.id || `${t.t}-${i}`} className="grid grid-cols-3 px-1 py-[1px]">
              <span className={t.side === "buy" ? "text-emerald-400" : "text-red-400"}>{px(t.price)}</span>
              <span className={`text-right ${t.price * t.size >= 50000 ? "text-amber-300 font-black" : "text-emerald-100/80"}`} title={big(t.price * t.size)}>{size(t.size)}</span>
              <span className="text-right text-emerald-200/45">{clock(t.t)}</span>
            </div>
          ))}
          {!trades.length && <p className="p-3 text-center text-emerald-200/45 font-sans">Waiting for trades…</p>}
        </div>
      )}
      {tab === "depth" && <DepthChart book={book} mid={mid} />}
    </section>
  );
}

/* ---------- under the chart ---------- */
function Box({ icon: Icon, title, right, children }) {
  return (
    <section className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3.5 min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h3 className="flex items-center gap-1.5 text-[12px] font-black text-emerald-100"><Icon className="w-3.5 h-3.5 text-emerald-400" />{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

// The coin's price on every exchange that lists it, against the busiest one (all read in the same minute). The Indian
// exchanges show rupees.
function Venues({ venues, main, rate, sym }) {
  if (!venues.length) return null;
  const lead = venues.find((v) => v.ex === main && v.price > 0) || venues.find((v) => v.price > 0);
  const rows = venues.map((v) => {
    // a rupee price against the world price at today's bank rate: what India pays extra for the same coin
    const usd = v.price > 0 ? v.price : v.inr > 0 && rate > 0 ? v.inr / rate : 0;
    const cmp = v.inr > 0 && rate > 0 ? v.inr / rate : usd;
    return { ...v, usd, gap: lead && v.ex !== lead.ex && cmp > 0 && Math.abs(v.at - lead.at) < 120000 ? (cmp / lead.price - 1) * 100 : null };
  });
  const old = (t) => {
    const s = Math.round((Date.now() - t) / 1000);
    return s < 90 ? "" : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
  };
  return (
    <Box icon={Building2} title={`${sym} on every exchange`} right={lead && venues.length > 1 ? <span className="text-[10.5px] text-emerald-200/45">gap to {lead.name}</span> : null}>
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-[12px] font-mono min-w-[360px]">
          <thead><tr className="text-[10px] text-emerald-200/40 text-right"><th className="text-left font-bold py-1">Exchange</th><th className="font-bold">Price</th><th className="font-bold">24h</th><th className="font-bold">Volume 24h</th><th className="font-bold">Gap</th></tr></thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.ex} className="border-t border-emerald-900/40 text-right">
                <td className="py-1.5 text-left font-sans font-bold text-white whitespace-nowrap">{v.name}{v.ex === main && <span className="ml-1 text-[9.5px] font-black text-emerald-300 bg-emerald-500/10 rounded px-1">busiest</span>}</td>
                <td className="text-white whitespace-nowrap" title={old(v.at)}>
                  {v.inr > 0 ? <>₹{Number(v.inr).toLocaleString("en-IN", { maximumFractionDigits: v.inr >= 1000 ? 0 : v.inr >= 1 ? 2 : 6 })}</> : px(v.price)}
                  {v.inr > 0 && v.price > 0 && <span className="block text-[10px] text-emerald-200/45">{px(v.price)}</span>}
                </td>
                <td className={pctCls(v.pct)}>{v.pct == null ? "—" : fmtPct(v.pct)}</td>
                <td className="text-emerald-100/70" title={!v.vol && v.ex === "coindcx" ? "CoinDCX trades this coin on another exchange's order book, so it has no volume of its own to show" : undefined}>{big(v.vol)}</td>
                <td className={v.gap == null || Math.abs(v.gap) < 0.05 ? "text-emerald-200/45" : v.gap > 0 ? "text-amber-300" : "text-sky-300"}>{v.gap == null ? "—" : `${v.gap >= 0 ? "+" : ""}${v.gap.toFixed(2)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.some((v) => v.inr > 0) && rate > 0 && <p className="mt-2 text-[11px] text-emerald-200/50">Rupee prices are compared at today's bank rate ($1 = ₹{rate.toFixed(2)}). A plus means that exchange charges more than {lead?.name || "the world price"}.</p>}
    </Box>
  );
}

// Buyers against sellers: who took the other side's order. Coins on Binance: its own candles say how much of the volume
// buyers took, over 5 minutes to 24 hours; the rest from the live trades this page has seen.
function Flow({ trades, pair }) {
  const [k, setK] = useState({ pair: "", rows: [] });
  useEffect(() => {
    if (!pair) return undefined;
    let stop = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const [m1, m5] = await Promise.all([
        binanceJson(`/api/v3/klines?symbol=${pair}&interval=1m&limit=60`).catch(() => null),
        binanceJson(`/api/v3/klines?symbol=${pair}&interval=5m&limit=288`).catch(() => null),
      ]);
      if (stop || !Array.isArray(m1) || !Array.isArray(m5)) return;
      const sum = (rows, label) => {
        const all = rows.reduce((t, r) => t + Number(r[7]), 0);
        const b = rows.reduce((t, r) => t + Number(r[10]), 0);
        return all > 0 ? { label, b, s: all - b, share: (b / all) * 100 } : null;
      };
      setK({ pair, rows: [sum(m1.slice(-5), "Last 5 min"), sum(m1, "Last hour"), sum(m5.slice(-48), "Last 4 hours"), sum(m5, "Last 24 hours")].filter(Boolean) });
    };
    load();
    const t = setInterval(load, 20000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [pair]);
  const f = useMemo(() => {
    if (trades.length < 5) return null;
    let b = 0;
    let s = 0;
    for (const t of trades) {
      if (t.side === "buy") b += t.price * t.size;
      else s += t.price * t.size;
    }
    const secs = Math.max(1, Math.round((trades[0].t - trades.at(-1).t) / 1000));
    const row = { label: `Last ${secs < 120 ? `${secs} s` : secs < 5400 ? `${Math.round(secs / 60)} min` : `${Math.round(secs / 3600)} h`}`, b, s, share: (b / (b + s)) * 100 };
    return { row, big: [...trades].sort((a, z) => z.price * z.size - a.price * a.size).slice(0, 6) };
  }, [trades]);
  const rows = pair && k.pair === pair && k.rows.length ? k.rows : f && f.row.b + f.row.s > 0 ? [f.row] : [];
  if (!rows.length) return null;
  return (
    <Box icon={Waves} title="Buyers and sellers" right={<span className="text-[10.5px] text-emerald-200/45">{pair && k.pair === pair ? "Binance volume" : "from the live trades"}</span>}>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex justify-between text-[11px] font-mono mb-0.5">
              <span className="text-emerald-400">{big(r.b)} bought</span>
              <span className="text-emerald-200/50 font-sans font-bold">{r.label}</span>
              <span className="text-red-400">{big(r.s)} sold</span>
            </div>
            <div className="relative h-2 rounded-full overflow-hidden" style={{ background: DOWN }}>
              <span className="absolute inset-0 origin-left" style={{ background: UP, transform: `scaleX(${r.share / 100})` }} />
            </div>
          </div>
        ))}
      </div>
      {f?.big.length > 0 && (
        <>
          <p className="mt-3 mb-1 text-[11px] font-bold text-emerald-200/60">Biggest trades in the {f.row.label.toLowerCase()}</p>
          <div className="font-mono text-[11.5px]">
            {f.big.map((t, i) => (
              <div key={i} className="grid grid-cols-3 py-[2px]">
                <span className={t.side === "buy" ? "text-emerald-400" : "text-red-400"}>{t.side === "buy" ? "Bought" : "Sold"} {big(t.price * t.size)}</span>
                <span className="text-right text-emerald-100/75">{px(t.price)}</span>
                <span className="text-right text-emerald-200/45">{clock(t.t)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </Box>
  );
}

function RangeBar({ label, low, high, now }) {
  if (!(high > low) || !(now > 0)) return null;
  const f = Math.max(0, Math.min(1, (now - low) / (high - low)));
  return (
    <div>
      <div className="flex justify-between text-[11px] font-mono text-emerald-200/60"><span>{px(low)}</span><span className="font-sans font-bold">{label}</span><span>{px(high)}</span></div>
      <div className="relative h-1.5 mt-1 rounded-full bg-gradient-to-r from-red-500/70 via-amber-400/70 to-emerald-500/70">
        <span className="absolute -ml-1.5 -top-[3px] w-3 h-3 rounded-full bg-white border-2 border-[#08130e]" style={{ left: `${f * 100}%` }} />
      </div>
    </div>
  );
}

// Moves over past periods and the year's range, from the coin's real daily candles
function Performance({ id, price, tick, about }) {
  const [days, setDays] = useState({ id: "", c: [] });
  useEffect(() => {
    let stop = false;
    fetch(`/api/chart-candles?cg=${encodeURIComponent(id)}&tf=1d`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !stop && setDays({ id, c: d?.candles || [] }))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [id]);
  const p = useMemo(() => {
    const c = days.id === id ? days.c : [];
    if (c.length < 8 || !(price > 0)) return null;
    // the close N days before today's candle: only when the history really goes back that far
    const ago = (n) => (c.length > n ? (price / c[c.length - 1 - n].close - 1) * 100 : null);
    const year = c.slice(-365);
    const jan = c.find((x) => new Date(x.time * 1000).getUTCFullYear() === new Date().getUTCFullYear());
    const moves = c.slice(-31).map((x, i, a) => (i ? Math.abs(x.close / a[i - 1].close - 1) * 100 : null)).filter((v) => v != null);
    const steps = year.map((x, i, a) => (i ? { v: (x.close / a[i - 1].close - 1) * 100, t: x.time } : null)).filter(Boolean);
    const best = steps.reduce((m, x) => (!m || x.v > m.v ? x : m), null);
    const worst = steps.reduce((m, x) => (!m || x.v < m.v ? x : m), null);
    return {
      chips: [["7 days", ago(7)], ["30 days", ago(30)], ["90 days", ago(90)], ["180 days", ago(180)], ["1 year", ago(365)], ["This year", jan && c[0].time < jan.time ? (price / jan.open - 1) * 100 : null]].filter((x) => x[1] != null),
      low: Math.min(...year.map((x) => x.low)),
      high: Math.max(...year.map((x) => x.high), price),
      full: c.length >= 365,
      since: c[0].time,
      daily: moves.length >= 20 ? moves.reduce((a, b) => a + b, 0) / moves.length : null,
      best,
      worst,
    };
  }, [days, id, price]);
  if (!p) return null;
  const date = (t) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const [low, high] = dayRange(tick, about, price);
  return (
    <Box icon={LineChart} title="Past performance">
      <div className="grid grid-cols-3 gap-1.5 mb-3">
        {p.chips.map(([l, v]) => (
          <div key={l} className="rounded-lg bg-black/25 border border-emerald-900/50 px-2 py-1.5">
            <p className="text-[10px] font-bold text-emerald-200/45">{l}</p>
            <p className={`text-[12.5px] font-black font-mono ${pctCls(v)}`}>{fmtPct(v)}</p>
          </div>
        ))}
      </div>
      <div className="space-y-2.5">
        <RangeBar label="24 hours" low={low} high={high} now={price} />
        <RangeBar label={p.full ? "1 year" : `Since ${date(p.since)}`} low={p.low} high={p.high} now={price} />
      </div>
      <p className="mt-3 text-[11.5px] text-emerald-200/60">
        {p.daily != null && <>On a usual day it moves {p.daily.toFixed(1)}% (last 30 days). </>}
        {p.best && <>Best day: <b className="text-emerald-400">{fmtPct(p.best.v)}</b> on {date(p.best.t)}. Worst: <b className="text-red-400">{fmtPct(p.worst.v)}</b> on {date(p.worst.t)}.</>}
      </p>
    </Box>
  );
}

function About({ coin, about, price }) {
  const a = about || {};
  const supply = num(a.supply) ?? num(coin.cex?.supply);
  const top = num(a.ath) ?? num(coin.cex?.ath);
  const ath = top > 0 ? Math.max(top, price || 0) : null;
  const mcap = supply > 0 ? supply * price : num(a.mcap);
  const vol = num(a.vol) ?? num(coin.volume?.h24);
  const born = typeof coin.createdAt === "number" ? coin.createdAt : Date.parse(coin.createdAt || "");
  const day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const sym = coin.baseToken?.symbol;
  const rows = [
    a.rank && ["Rank by market cap", `${a.rank}`],
    mcap > 0 && ["Market cap", big(mcap)],
    a.max > 0 && price > 0 && ["Value if all coins existed", big(a.max * price)],
    supply > 0 && ["Coins in circulation", `${big(supply, "")} ${sym}`],
    a.max > 0 && ["Most there will ever be", `${big(a.max, "")} ${sym}`],
    vol > 0 && mcap > 0 && ["Traded per day / market cap", `${((vol / mcap) * 100).toFixed(1)}%`],
    ath > 0 && ["All-time high", `${px(ath)}${a.athAt && ath === top ? ` · ${day(a.athAt)}` : ""}`],
    born > 0 && [coin.firstTrade ? "First traded" : "Launched", day(born)],
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <Box icon={Info} title={`About ${coin.baseToken?.name || sym}`}>
      <dl className="text-[12.5px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 py-1.5 border-t first:border-t-0 border-emerald-900/40"><dt className="text-emerald-200/60">{k}</dt><dd className="font-mono font-bold text-white text-right">{v}</dd></div>
        ))}
      </dl>
    </Box>
  );
}

export function CexInfo({ coin, id, market, price, rate }) {
  const sym = coin.baseToken?.symbol || "";
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 items-start">
      <div className="space-y-2 min-w-0">
        <Venues venues={market.info?.venues || []} main={market.info?.main} rate={rate} sym={sym} />
        <Flow trades={market.trades} pair={market.pair} />
      </div>
      <div className="space-y-2 min-w-0">
        <Performance id={id} price={price} tick={market.tick} about={market.info?.about} />
        <About coin={coin} about={market.info?.about} price={price} />
      </div>
    </div>
  );
}

// The same coin with leverage: opens Trade → Futures on its market (Lighter, 0% fees)
export function FuturesCard({ futures, sym }) {
  if (!futures) return null;
  const open = () => {
    window.__prOpenTrade = { tab: "futures", market: futures.sym, at: Date.now() };
    window.dispatchEvent(new CustomEvent("pr:goto", { detail: "trade" }));
    window.dispatchEvent(new CustomEvent("pr:trade"));
  };
  return (
    <section className="rounded-2xl border border-emerald-900/70 bg-[#08130e] p-3.5">
      <h3 className="flex items-center gap-1.5 text-[12.5px] font-black text-white"><TrendingUp className="w-4 h-4 text-emerald-400" /> {sym} futures</h3>
      <p className="mt-1 text-[12px] text-emerald-200/65">Go long or short with up to {futures.maxLev}× leverage, 0% fees. {futures.vol > 0 ? `${big(futures.vol)} traded there in 24h.` : ""}</p>
      <button type="button" onClick={open} className="mt-2.5 w-full rounded-xl py-2.5 text-[13px] font-black text-black bg-emerald-500 hover:brightness-110">Open {sym} futures</button>
      <p className="mt-1.5 text-[11px] text-emerald-200/45">Leverage can lose your whole margin quickly.</p>
    </section>
  );
}
