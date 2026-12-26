"use client";

// Older real candles from the same exchange as the chart's own (exchange coins): asked for a page at a time, when the
// visitor scrolls back (coin page, Chart Lab) or wants a test on more history. DEX coins have no older pages here.
import { useEffect, useMemo, useRef, useState } from "react";
import { binanceJson } from "./binance";

const MAX_BARS = 20000;

/** → [every candle, the function that loads the next older page (undefined: there is none), true while it loads] */
export function useOlderCandles({ id, sym, tf, source, candles }) {
  const [older, setOlder] = useState({ key: "", rows: [], done: false });
  const [busy, setBusy] = useState(false);
  const st = useRef({ key: "", busy: false, done: false });
  const before = useRef([]);
  // second candles (the coin page's short periods) cover a few minutes on purpose: no older pages for them
  const key = id && candles.length && !/^\d+s$/.test(tf || "") && (source === "binance" || source.startsWith("ex:")) ? `${id}:${tf}:${source}` : "";
  if (st.current.key !== key) st.current = { key, busy: false, done: false };
  const mine = older.key === key && key ? older.rows : null;
  // the chart's own window moves on with time: a candle that drops out of it is kept
  useEffect(() => {
    const first = candles[0]?.time;
    const last = mine?.at(-1)?.time;
    if (first > last) {
      const fell = before.current.filter((c) => c.time > last && c.time < first);
      if (fell.length) setOlder((o) => (o.key === key ? { ...o, rows: [...o.rows, ...fell] } : o));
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
    setBusy(true);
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
        if (!add.length) {
          s.done = true;
          setOlder((o) => (o.key === key ? { ...o, done: true } : { key, rows: [], done: true }));
        } else setOlder((o) => ({ key, rows: [...add, ...(o.key === key ? o.rows.filter((c) => c.time > add.at(-1).time) : [])], done: false }));
      })
      .catch(() => {})
      .finally(() => {
        setBusy(false);
        setTimeout(() => (s.busy = false), 400);
      });
  };
  return [all, key && !(older.key === key && older.done) && total < MAX_BARS ? more : undefined, busy];
}
