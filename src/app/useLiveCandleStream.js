"use client";

import { useEffect, useRef } from "react";
import { PublicKey } from "@solana/web3.js";
import { pickTradingPool } from "./pickPool";
import { binanceJson, BINANCE_WS_HOSTS } from "./binance";

const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");

export const TF_SECONDS = {
  "1s": 1,
  "5s": 5,
  "15s": 15,
  "30s": 30,
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
  "4d": 345600,
};

function readU64LE(bytes, offset) {
  let val = 0n;
  for (let i = 0; i < 8; i++) {
    val |= BigInt(bytes[offset + i]) << BigInt(8 * i);
  }
  return Number(val);
}

export function applyLiveTickToCandles(prevCandles, price, tf = "1m", volumeDelta = 0) {
  const p = Number(price || 0);
  if (p <= 0 || !Number.isFinite(p)) return prevCandles;

  const bucketSec = TF_SECONDS[tf] || 60;
  const nowSec = Math.floor(Date.now() / 1000);
  const currentBucket = Math.floor(nowSec / bucketSec) * bucketSec;

  // Live prices only extend real history: with none loaded yet the chart keeps its loading state
  if (!Array.isArray(prevCandles) || prevCandles.length === 0) return prevCandles;

  const copy = [...prevCandles];
  const last = { ...copy[copy.length - 1] };

  if (currentBucket > last.time) {
    // A polled price that has not moved is not a trade: no flat candle for a quiet minute
    if (p === last.close && !(volumeDelta > 0)) return prevCandles;
    // A new candle starts at the first price seen in it (not the previous close)
    const openPrice = p;
    copy.push({
      time: currentBucket,
      open: openPrice,
      high: Math.max(openPrice, p),
      low: Math.min(openPrice, p),
      close: p,
      volume: Math.max(0, Number(volumeDelta || 0)),
    });
    if (copy.length > 1000) copy.shift();
  } else {
    last.close = p;
    if (p > last.high) last.high = p;
    if (p < last.low) last.low = p;
    if (volumeDelta > 0) last.volume = (last.volume || 0) + Number(volumeDelta);
    copy[copy.length - 1] = last;
  }

  return copy;
}

export function useLiveCandleStream({ addr, symbol, pair, isSolana, cexId = "", onTick }) {
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;

  useEffect(() => {
    if (!addr) return;
    let closed = false;
    let ws = null;
    let solUsd = 0; // never price trades with a guessed SOL rate

    if (isSolana) {
      const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${addr}`;
      // The coin's pump.fun bonding curve account (DexScreener lists it as the coin's "pumpfun" pair)
      let curvePair = null;
      try {
        curvePair = PublicKey.findProgramAddressSync(
          [Buffer.from("bonding-curve"), new PublicKey(addr).toBuffer()],
          PUMP_PROGRAM_ID
        )[0].toBase58();
      } catch {}
      // When the coin's exact on-chain curve price last came in (this WebSocket or the server's price
      // robot): meanwhile DexScreener's copy of the curve, often behind, gives no price ticks
      let exactAt = 0;
      // When the robot last gave the price of the newest real trades in the pool shown here (pump.fun's own trade
      // feed): DexScreener's copy of a pool can trail them by several seconds, 1-3% on a fast coin
      let tradeAt = 0;
      const showsCurve = () => !pair || !curvePair || pair === curvePair;

      if (addr.endsWith("pump")) {
        try {
          const wsUrl = "wss://" + ["api", "mainnet-beta", "solana", "com"].join(".");
          ws = new WebSocket(wsUrl);
          ws.onopen = () => {
            if (closed) return;
            try {
              const mintPk = new PublicKey(addr);
              const [pda] = PublicKey.findProgramAddressSync(
                [Buffer.from("bonding-curve"), mintPk.toBuffer()],
                PUMP_PROGRAM_ID
              );
              ws.send(
                JSON.stringify({
                  jsonrpc: "2.0",
                  id: 1,
                  method: "accountSubscribe",
                  params: [pda.toBase58(), { encoding: "base64", commitment: "processed" }],
                })
              );
            } catch {}
          };

          ws.onmessage = (evt) => {
            if (closed) return;
            try {
              const msg = JSON.parse(evt.data);
              const b64 = msg?.params?.result?.value?.data?.[0];
              if (!b64) return;
              const bin = atob(b64);
              if (bin.length < 49) return;
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              // A curve priced in another token (pump.fun custom pair) is not SOL: skip it here
              if (bytes.length >= 115 && bytes.subarray(83, 115).some((x) => x !== 0)) return;
              // Only when the chart shows this curve: a graduated coin's chart is another pool
              if (pair && curvePair && pair !== curvePair) return;
              const vTok = readU64LE(bytes, 8) / 1e6;
              const vSol = readU64LE(bytes, 16) / 1e9;
              const realSol = readU64LE(bytes, 32) / 1e9;
              const complete = bytes[48] === 1;
              if (solUsd > 0 && !complete && vTok > 0 && vSol > 0 && typeof onTickRef.current === "function") {
                const p = (vSol / vTok) * solUsd;
                exactAt = Date.now();
                onTickRef.current({
                  price: p,
                  mcap: Math.round(p * (readU64LE(bytes, 40) / 1e6 || 1e9)),
                  // real SOL in the curve x 2, like pools are reported (0: it holds none)
                  liq: realSol > 0 ? Math.round(realSol * solUsd * 2) : 0,
                  exact: true,
                });
              }
            } catch {}
          };
        } catch {}
      }

      const poll = async () => {
        if (closed) return;
        try {
          const [dRes, sj] = await Promise.all([
            fetch(dexApi, { cache: "no-store" }).catch(() => null),
            binanceJson("/api/v3/ticker/price?symbol=SOLUSDT", 5000),
          ]);
          if (closed) return; // another coin is open now: this answer is the last coin's price and pool
          if (Number(sj?.price) > 0) solUsd = Number(sj.price);
          if (dRes && dRes.ok) {
            const j = await dRes.json();
            if (closed) return;
            const pairs = Array.isArray(j?.pairs) ? j.pairs : [];
            // The pool the chart shows, so live prices match its candles; else the deepest one
            const best = (pair && pairs.find((p) => p.pairAddress === pair)) || pickTradingPool(pairs, addr);

            const p = Number(best?.priceUsd || 0);
            // Real SOL/USD from the pool itself when Binance is unreachable
            const native = Number(best?.priceNative || 0);
            if (p > 0 && native > 0 && String(best?.quoteToken?.symbol || "").toUpperCase() === "SOL") {
              solUsd = p / native;
            }
            const stats = {
              vol24: Number(best?.volume?.h24 || 0),
              liq: Number(best?.liquidity?.usd || 0),
              buys24: Number(best?.txns?.h24?.buys || 0),
              sells24: Number(best?.txns?.h24?.sells || 0),
            };
            // The curve's exact on-chain price came in the last 10 s: DexScreener adds only its pool
            // figures (volume, trades), not its own, often older, price
            const curveExact = Date.now() - exactAt < 10000 && (best?.dexId === "pumpfun" || best?.pairAddress === curvePair) && showsCurve();
            const tradeNow = Date.now() - tradeAt < 8000 && (!pair || best?.pairAddress === pair);
            if ((curveExact || tradeNow) && typeof onTickRef.current === "function") {
              onTickRef.current({ poolAddress: best?.pairAddress || "", stats });
            } else if (p > 0 && typeof onTickRef.current === "function") {
              onTickRef.current({
                price: p,
                poolAddress: best?.pairAddress || "",
                mcap: Number(best?.marketCap || best?.fdv || 0),
                h24: best?.priceChange?.h24 !== undefined ? Number(best.priceChange.h24) : undefined,
                stats,
              });
            }
          }
        } catch {}
      };

      // The server's price robot (/api/quote): a coin still on its bonding curve gets its exact
      // on-chain price, market cap and liquidity (re-read every 2.5 s); every coin gets the robot's
      // verdict (the "Price verified" chip)
      const pollQuote = async () => {
        if (closed || (typeof document !== "undefined" && document.visibilityState !== "visible")) return;
        try {
          const r = await fetch(`/api/quote?mint=${addr}`, { cache: "no-store" });
          const d = r.ok ? await r.json() : null;
          const q = d?.quote;
          if (closed || !q || !(q.price > 0) || typeof onTickRef.current !== "function") return;
          if (q.src === "curve" && q.onCurve && showsCurve()) {
            exactAt = Date.now();
            onTickRef.current({ price: q.price, mcap: q.mcap, liq: q.liq, exact: true, h24: q.pc?.h24 ?? undefined, quote: q });
          } else if (q.src === "trades" && q.priceAt > 0 && (d.checkedAt || Date.now()) - q.priceAt < 20000 && (!pair || q.pool === pair)) {
            tradeAt = Date.now();
            onTickRef.current({ price: q.price, mcap: q.mcap > 0 ? q.mcap : undefined, h24: q.pc?.h24 ?? undefined, quote: q });
          } else onTickRef.current({ quote: q });
        } catch {}
      };

      poll();
      const id = setInterval(poll, 2000);
      const phoneQ = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
      const first = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr) ? setTimeout(pollQuote, 300) : null;
      const qid = first ? setInterval(pollQuote, phoneQ ? 4000 : 3000) : null;
      return () => {
        closed = true;
        clearInterval(id);
        if (first) clearTimeout(first);
        if (qid) clearInterval(qid);
        try {
          if (ws && ws.readyState === WebSocket.OPEN) ws.close();
        } catch {}
      };
    } else if (cexId) {
      // An exchange coin Binance doesn't trade: its live price on the exchange it trades on most
      const poll = async () => {
        if (closed || (typeof document !== "undefined" && document.hidden)) return;
        const d = await fetch(`/api/cex-live?ids=${encodeURIComponent(cexId)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const x = d?.prices?.[cexId];
        if (!closed && x?.p > 0 && typeof onTickRef.current === "function") onTickRef.current({ price: x.p, volDelta: 0, h24: x.c ?? undefined });
      };
      poll();
      const id = setInterval(poll, 2500);
      return () => {
        closed = true;
        clearInterval(id);
      };
    } else {
      const sym = String(pair || `${symbol}USDT`).toLowerCase();
      let lastMsg = 0;
      let retry = null;
      // Binance's trade stream; where stream.binance.com is blocked, its official mirror. A dropped
      // stream (network change, phone asleep, Binance's daily cut) reconnects after a few seconds.
      const connect = (hostIdx) => {
        if (closed) return;
        if (hostIdx >= BINANCE_WS_HOSTS.length) {
          retry = setTimeout(() => connect(0), 15000);
          return;
        }
        let gotData = false;
        let sock;
        try {
          sock = ws = new WebSocket(`${BINANCE_WS_HOSTS[hostIdx]}/ws/${sym}@trade`);
        } catch {
          connect(hostIdx + 1);
          return;
        }
        sock.onerror = () => {
          if (!gotData) {
            sock.onclose = null;
            connect(hostIdx + 1);
          }
        };
        sock.onclose = () => {
          if (!closed && gotData && ws === sock) retry = setTimeout(() => connect(hostIdx), 3000);
        };
        sock.onmessage = (evt) => {
          if (closed) return;
          gotData = true;
          lastMsg = Date.now();
          try {
            const d = JSON.parse(evt.data);
            const p = Number(d?.p || 0);
            const q = Number(d?.q || 0);
            if (p > 0 && typeof onTickRef.current === "function") {
              onTickRef.current({ price: p, volDelta: p * q });
            }
          } catch {}
        };
      };
      connect(0);
      // Backup: while the stream is silent (blocked network, reconnecting), Binance's REST price
      // every 2 s keeps the last candle moving with the real price
      const sym2 = sym.toUpperCase();
      const poll = setInterval(async () => {
        if (closed || Date.now() - lastMsg < 4000) return;
        if (typeof document !== "undefined" && document.hidden) return;
        const d = await binanceJson(`/api/v3/ticker/price?symbol=${sym2}`, 4000).catch(() => null);
        const p = Number(d?.price || 0);
        if (!closed && p > 0 && Date.now() - lastMsg >= 4000 && typeof onTickRef.current === "function") {
          onTickRef.current({ price: p, volDelta: 0 });
        }
      }, 2000);

      return () => {
        closed = true;
        clearInterval(poll);
        clearTimeout(retry);
        try {
          if (ws) {
            ws.onclose = null;
            if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
          }
        } catch {}
      };
    }
  }, [addr, symbol, pair, isSolana, cexId]);
}
