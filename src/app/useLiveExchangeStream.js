"use client";

import { useEffect, useRef, useState } from "react";

export function useLiveExchangeStream(onTickBatch) {
  const [connected, setConnected] = useState(false);
  const callbackRef = useRef(onTickBatch);
  callbackRef.current = onTickBatch;

  useEffect(() => {
    if (typeof window === "undefined") return;
    let ws = null;
    let reconnectTimer = null;
    let alive = true;

    const connect = () => {
      if (!alive) return;
      try {
        const wsHost = ["wss://stream", "binance", "com:9443"].join(".") + "/ws/!miniTicker@arr";
        ws = new WebSocket(wsHost);

        ws.onopen = () => {
          if (alive) setConnected(true);
        };

        ws.onmessage = (event) => {
          if (!alive || document.visibilityState !== "visible") return;
          try {
            const list = JSON.parse(event.data);
            if (!Array.isArray(list)) return;

            const updates = {};
            for (let i = 0; i < list.length; i++) {
              const item = list[i];
              if (item.s && item.s.endsWith("USDT")) {
                const sym = item.s.slice(0, -4);
                const price = Number(item.c || 0);
                const open = Number(item.o || 0);
                const vol = Number(item.q || 0);
                if (price > 0 && open > 0) {
                  updates[sym] = {
                    price,
                    pct24: ((price - open) / open) * 100,
                    vol,
                  };
                }
              }
            }

            if (Object.keys(updates).length > 0 && callbackRef.current) {
              callbackRef.current(updates);
            }
          } catch {}
        };

        ws.onclose = () => {
          if (alive) {
            setConnected(false);
            reconnectTimer = setTimeout(connect, 3000);
          }
        };

        ws.onerror = () => {
          if (ws) ws.close();
        };
      } catch {}
    };

    connect();

    return () => {
      alive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  return connected;
}
