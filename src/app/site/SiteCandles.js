"use client";
// The coin website's candle chart: the coin's real candles from CreateCrypto's chart feed (/api/chart-candles: GeckoTerminal's
// candles of its pool, continued by its real trades), drawn in the site's own colours. Nothing is drawn where there is no data:
// a coin that hasn't traded yet shows a note, never a made-up chart. Loaded only on the Chart page (next/dynamic).
import { useEffect, useMemo, useRef, useState } from "react";
import { createChart, ColorType, CrosshairMode, LineStyle } from "lightweight-charts";
import { money } from "../currency";
import { fmtPct } from "../pctFormat";
import s from "./site.module.css";

// a stretch of time and the candle size that fills it (the owner's rule: a young coin opens on its last hour)
const PERIODS = [
  ["1H", "1m", 3600],
  ["24H", "15m", 86400],
  ["7D", "1h", 7 * 86400],
  ["30D", "4h", 30 * 86400],
  ["All", "1d", 0],
];
const UP = "#16c784";
const DOWN = "#ea3943";
const clean = (list) =>
  (Array.isArray(list) ? list : [])
    .map((c) => ({ time: Number(c.time), open: +c.open, high: +c.high, low: +c.low, close: +c.close, volume: +c.volume || 0 }))
    .filter((c) => c.time > 0 && [c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v) && v > 0))
    .sort((a, b) => a.time - b.time)
    .filter((c, i, a) => i === 0 || c.time !== a[i - 1].time);

// The coin's real trades as candles, when the candle feed has none yet (a young coin GeckoTerminal hasn't charted): each
// candle is the trades of one stretch (first, highest, lowest, last price; money traded). Stretches with no trade have no candle.
const SIZES = [
  [60, "1m"],
  [300, "5m"],
  [900, "15m"],
  [3600, "1h"],
  [14400, "4h"],
  [86400, "1d"],
];
function fromTrades(trades) {
  const list = (trades || []).filter((t) => t && t.time > 0 && t.price > 0).sort((a, b) => a.time - b.time);
  if (list.length < 2) return null;
  const span = Math.max(60, list[list.length - 1].time - list[0].time);
  const [size, tf] = SIZES.find(([sec]) => span / sec <= 90) || SIZES[SIZES.length - 1];
  const out = [];
  for (const t of list) {
    const at = Math.floor(t.time / size) * size;
    const last = out[out.length - 1];
    if (last && last.time === at) {
      last.high = Math.max(last.high, t.price);
      last.low = Math.min(last.low, t.price);
      last.close = t.price;
      last.volume += Number(t.usd) || 0;
    } else out.push({ time: at, open: t.price, high: t.price, low: t.price, close: t.price, volume: Number(t.usd) || 0 });
  }
  return { list: out, tf, trades: list.length };
}

const rootColor = (name, fallback) => {
  try {
    const v = getComputedStyle(document.querySelector("[data-design]") || document.documentElement).getPropertyValue(name).trim();
    return v ? `rgb(${v})` : fallback;
  } catch {
    return fallback;
  }
};
const clock = (t, withDay) =>
  new Date(t * 1000).toLocaleString(undefined, withDay ? { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } : { hour: "numeric", minute: "2-digit" });

export default function SiteCandles({ coin, mounted, trades = null }) {
  const born = coin.launchedAt ? coin.launchedAt * 1000 : 0;
  const young = born && Date.now() - born < 15 * 3600e3;
  const [period, setPeriod] = useState(young ? "1H" : "24H");
  const [data, setData] = useState({ list: null, tf: "" });
  const [hover, setHover] = useState(null);
  const el = useRef(null);
  const chart = useRef(null);
  const series = useRef({});
  const pool = coin.dammPool || coin.pool || "";
  const [, tf, span] = PERIODS.find((p) => p[0] === period) || PERIODS[1];

  // the candles of that size, read again every 20 s (the server answers from its cache at once)
  useEffect(() => {
    let stop = false;
    const read = async () => {
      try {
        const q = new URLSearchParams({ mint: coin.mint, pair: pool, tf, ...(born ? { born: String(born) } : {}) });
        const r = await fetch(`/api/chart-candles?${q}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        let list = clean(d?.candles);
        let used = tf;
        // few candles of this size: the same real trades as smaller candles, when the server has them
        if (list.length < 8 && d?.alt?.candles?.length) {
          const alt = clean(d.alt.candles);
          if (alt.length > list.length) {
            list = alt;
            used = d.alt.tf || "";
          }
        }
        if (!stop) setData({ list, tf: used });
      } catch {
        if (!stop) setData((x) => (x.list ? x : { list: [], tf }));
      }
    };
    setData({ list: null, tf });
    read();
    const id = setInterval(read, 20_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [coin.mint, pool, tf, born]);

  const view = useMemo(() => {
    if (data.list === null || data.list.length) return data;
    const built = fromTrades(trades);
    return built ? { list: built.list, tf: built.tf, fromTrades: built.trades } : data;
  }, [data, trades]);

  // the chart itself, once
  useEffect(() => {
    if (!el.current) return undefined;
    const line = rootColor("--c2", "#a78bfa");
    const c = createChart(el.current, {
      width: el.current.clientWidth || 600,
      height: el.current.clientHeight || 380,
      layout: { background: { type: ColorType.Solid, color: "rgba(0,0,0,0)" }, textColor: "rgba(255,255,255,0.62)", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.05)" } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "rgba(255,255,255,0.3)", style: LineStyle.Dashed }, horzLine: { color: "rgba(255,255,255,0.3)", style: LineStyle.Dashed } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.1)", scaleMargins: { top: 0.08, bottom: 0.24 } },
      timeScale: { borderColor: "rgba(255,255,255,0.1)", timeVisible: true, secondsVisible: false, rightOffset: 3, barSpacing: 8, minBarSpacing: 2, tickMarkFormatter: (t) => clock(t, false) },
      localization: { priceFormatter: (p) => (p > 0 ? money(p, { price: true }) : ""), timeFormatter: (t) => clock(t, true) },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true },
    });
    series.current.candle = c.addCandlestickSeries({ upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, borderVisible: false, priceLineColor: line, priceLineStyle: LineStyle.Dotted });
    series.current.vol = c.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    c.subscribeCrosshairMove((p) => {
      const d = p?.seriesData?.get(series.current.candle);
      setHover(d && p.time ? { ...d, time: p.time } : null);
    });
    chart.current = c;
    const ro = new ResizeObserver(() => el.current && c.applyOptions({ width: el.current.clientWidth, height: el.current.clientHeight }));
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.remove();
      chart.current = null;
    };
  }, []);

  // real candles in, and the view set to the period pressed
  useEffect(() => {
    const c = chart.current;
    const list = view.list;
    if (!c || !list) return;
    series.current.candle.setData(list.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    series.current.vol.setData(list.map((k) => ({ time: k.time, value: k.volume, color: k.close >= k.open ? "rgba(22,199,132,0.35)" : "rgba(234,57,67,0.35)" })));
    if (!list.length) return;
    const last = list[list.length - 1].time;
    const from = span ? last - span : list[0].time;
    const firstIn = list.findIndex((k) => k.time >= from);
    const n = list.length;
    const start = firstIn < 0 ? 0 : firstIn;
    // at least 20 candles in view, never stretched wide (few candles sit at the right edge)
    c.timeScale().setVisibleLogicalRange({ from: Math.min(start, Math.max(0, n - 20)) - 0.5, to: n + 2 });
  }, [view, span]);

  const list = view.list || [];
  const inView = (() => {
    if (!list.length) return null;
    const last = list[list.length - 1];
    const from = span ? last.time - span : list[0].time;
    const first = list.find((k) => k.time >= from) || list[0];
    return first.open > 0 ? (last.close / first.open - 1) * 100 : null;
  })();
  const shown = hover || (list.length ? list[list.length - 1] : null);

  return (
    <div className={s.candleWrap}>
      <div className={s.chartHead}>
        <div className={s.candleRead}>
          {shown && mounted ? (
            <>
              <b>{money(shown.close, { price: true })}</b>
              <span>
                O {money(shown.open, { price: true })} · H {money(shown.high, { price: true })} · L {money(shown.low, { price: true })}
              </span>
              {!hover && inView != null && <i className={inView >= 0 ? s.up : s.down}>{fmtPct(inView)} {period === "All" ? "since its first candle" : `in ${period}`}</i>}
            </>
          ) : (
            <span>{view.list === null ? "Loading its real candles…" : ""}</span>
          )}
        </div>
        <div className={s.rangeChips} role="group" aria-label="Period">
          {PERIODS.map(([k]) => (
            <button key={k} type="button" className={period === k ? s.chipOn : ""} onClick={() => setPeriod(k)} aria-pressed={period === k}>
              {k}
            </button>
          ))}
        </div>
      </div>
      <div className={s.candleBox}>
        <div ref={el} className={s.candleCanvas} />
        {view.list && !list.length && (
          <p className={s.chartEmpty}>
            No trades to chart yet. ${coin.symbol}&apos;s candles appear here with its first trades; nothing is drawn before that.
          </p>
        )}
      </div>
      {view.tf && list.length > 0 && (
        <p className={s.chartSub}>
          {view.fromTrades
            ? `${view.tf} candles made of its ${view.fromTrades} latest real trades (the candle feed has none yet)`
            : `${view.tf} candles · real trades of its ${coin.dammPool ? "Meteora pool" : "bonding curve"}`}
        </p>
      )}
    </div>
  );
}
