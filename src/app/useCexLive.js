"use client";

// Live prices of exchange coins that Binance doesn't trade (Kaspa, Monero, OKB…): every few seconds the rows on
// screen are asked for in one call (/api/cex-live), from the exchange each coin trades on most. Coins on Binance
// move with Binance's own stream (useLiveExchangeStream.js); where that stream is blocked, they are asked for too.
import { useEffect, useRef } from "react";
import { isOnScreen } from "./browserSparklines";

export function useCexLive(rows, onTicks, binanceDown = false) {
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const cbRef = useRef(onTicks);
  cbRef.current = onTicks;
  const downRef = useRef(binanceDown);
  downRef.current = binanceDown;

  useEffect(() => {
    let stop = false;
    let busy = false;
    const started = Date.now();
    const skip = new Map(); // coin id -> no need to ask again before this time
    const phone = window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
    const run = async () => {
      if (stop || busy || document.visibilityState !== "visible") return;
      const down = downRef.current && Date.now() - started > 8000;
      const ids = [];
      for (const c of rowsRef.current || []) {
        const id = c?.baseToken?.address || "";
        if (!id || id.length >= 32 || c.chainId || !isOnScreen(id)) continue;
        if (c.cex?.live === "binance" && !down) continue;
        if ((skip.get(id) || 0) > Date.now()) continue;
        ids.push(id);
        if (ids.length >= 60) break;
      }
      if (!ids.length) return;
      busy = true;
      try {
        const r = await fetch(`/api/cex-live?ids=${encodeURIComponent(ids.join(","))}${down ? "&bn=1" : ""}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (stop || !d?.prices) return;
        const out = {};
        for (const id of ids) {
          const x = d.prices[id];
          if (x?.p > 0) out[id] = { price: x.p, pct24: x.c, at: x.at };
          // on Binance (its stream moves it), or no exchange here gives its price: not asked every time
          else skip.set(id, Date.now() + (x?.ex ? 20000 : 60000));
        }
        if (Object.keys(out).length) cbRef.current?.(out);
      } catch {
      } finally {
        busy = false;
      }
    };
    const first = setTimeout(run, 1200);
    const id = setInterval(run, phone ? 5000 : 3000);
    return () => {
      stop = true;
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
}
