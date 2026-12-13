"use client";

import { useEffect, useState } from "react";

const CLIENT_SPARK_CACHE = new Map();
const PENDING_QUEUE = new Map();
let FLUSH_TIMER = null;

function scheduleBatchFetch(mint, pair, symbol, onDone) {
  const key = mint || symbol;
  if (!key) return;

  if (!PENDING_QUEUE.has(key)) {
    PENDING_QUEUE.set(key, { mint, pair, symbol, listeners: new Array() });
  }
  PENDING_QUEUE.get(key).listeners.push(onDone);

  if (!FLUSH_TIMER) {
    FLUSH_TIMER = setTimeout(async () => {
      const batchItems = Array.from(PENDING_QUEUE.values());
      PENDING_QUEUE.clear();
      FLUSH_TIMER = null;

      try {
        const res = await fetch("/api/sparklines-batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            coins: batchItems.map((b) => ({ mint: b.mint, pair: b.pair, symbol: b.symbol })),
          }),
          cache: "no-store",
        });

        if (res.ok) {
          const json = await res.json();
          const map = json?.sparklines || {};
          for (const item of batchItems) {
            const k = item.mint || item.symbol;
            const pts = Array.isArray(map[k]) ? map[k] : new Array();
            if (pts.length >= 2) {
              CLIENT_SPARK_CACHE.set(k, { data: pts, ts: Date.now() });
            }
            for (const fn of item.listeners) fn(pts);
          }
        }
      } catch {}
    }, 120);
  }
}

export function useSparklineSeries({ mint, pair, symbol, livePrice, initialPoints }) {
  const [points, setPoints] = useState(() =>
    Array.isArray(initialPoints) && initialPoints.length >= 8 ? initialPoints : new Array()
  );

  useEffect(() => {
    const key = mint || symbol;
    if (!key) return;
    let cancelled = false;

    // Never keep showing the previous coin's line while this one loads
    setPoints(Array.isArray(initialPoints) && initialPoints.length >= 8 ? initialPoints : new Array());

    const cached = CLIENT_SPARK_CACHE.get(key);
    if (cached && Date.now() - cached.ts < 25000 && cached.data.length >= 2) {
      setPoints(cached.data);
      return;
    }

    scheduleBatchFetch(mint, pair, symbol, (pts) => {
      if (!cancelled && Array.isArray(pts) && pts.length >= 2) {
        setPoints(pts);
      }
    });

    return () => {
      cancelled = true;
    };
  }, new Array(mint, pair, symbol));

  if (points.length >= 2 && Number(livePrice) > 0) {
    const updated = points.slice();
    updated.splice(updated.length - 1, 1, Number(livePrice));
    return updated;
  }

  return points;
}
