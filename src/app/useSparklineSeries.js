"use client";

import { useEffect, useState } from "react";

const CLIENT_SPARK_CACHE = new Map();

export function useSparklineSeries({ mint, pair, symbol, livePrice, initialPoints }) {
  const [points, setPoints] = useState(() =>
    Array.isArray(initialPoints) && initialPoints.length >= 6 ? initialPoints : new Array()
  );

  useEffect(() => {
    if (!mint && !symbol) return;
    let cancelled = false;
    const cacheKey = `${mint || symbol}_${pair || ""}`;

    const cached = CLIENT_SPARK_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.ts < 30000 && cached.data.length > 0) {
      setPoints(cached.data);
      return;
    }

    const fetchSeries = async () => {
      try {
        const params = new URLSearchParams({
          mint: mint || "",
          pair: pair || "",
          symbol: symbol || "",
          tf: "5m",
        });

        let candles = new Array();
        const r1 = await fetch(`/api/candles?${params.toString()}`, { cache: "no-store" }).catch(() => null);
        if (r1 && r1.ok) {
          const j1 = await r1.json();
          if (Array.isArray(j1?.candles)) candles = j1.candles;
        }

        if (candles.length < 8) {
          const r2 = await fetch(`/api/chart-candles?${params.toString()}`, { cache: "no-store" }).catch(() => null);
          if (r2 && r2.ok) {
            const j2 = await r2.json();
            if (Array.isArray(j2?.candles) && j2.candles.length > candles.length) {
              candles = j2.candles;
            }
          }
        }

        if (candles.length > 0 && !cancelled) {
          // Extract high-resolution real execution points (open + extreme + close per real bar)
          const extracted = new Array();
          for (const c of candles.slice(-60)) {
            const o = Number(c.open || 0);
            const h = Number(c.high || 0);
            const l = Number(c.low || 0);
            const cl = Number(c.close || 0);
            if (cl <= 0) continue;

            if (o > 0 && o !== cl) extracted.push(o);
            if (cl >= o) {
              if (l > 0 && l < Math.min(o || cl, cl)) extracted.push(l);
              if (h > 0 && h > Math.max(o || cl, cl)) extracted.push(h);
            } else {
              if (h > 0 && h > Math.max(o || cl, cl)) extracted.push(h);
              if (l > 0 && l < Math.min(o || cl, cl)) extracted.push(l);
            }
            extracted.push(cl);
          }

          if (extracted.length >= 2) {
            CLIENT_SPARK_CACHE.set(cacheKey, { data: extracted, ts: Date.now() });
            setPoints(extracted);
          }
        }
      } catch {}
    };

    // Stagger requests slightly so 30 rows don't burst simultaneously
    const delay = Math.floor(Math.random() * 650);
    const timer = setTimeout(fetchSeries, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, new Array(mint, pair, symbol));

  // Append latest live price tick to the end of the sparkline in real time
  if (points.length >= 2 && Number(livePrice) > 0) {
    const updated = points.slice();
    updated.splice(updated.length - 1, 1, Number(livePrice));
    return updated;
  }

  return points;
}
