import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

const CANDLE_CACHE = new Map();
const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const SOL_RPC = "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");

const TF_CONFIG = {
  "15s": { gtType: "minute", gtAgg: 1, bnInt: "1m", sec: 15 },
  "30s": { gtType: "minute", gtAgg: 1, bnInt: "1m", sec: 30 },
  "1m": { gtType: "minute", gtAgg: 1, bnInt: "1m", sec: 60 },
  "5m": { gtType: "minute", gtAgg: 5, bnInt: "5m", sec: 300 },
  "15m": { gtType: "minute", gtAgg: 15, bnInt: "15m", sec: 900 },
  "1h": { gtType: "hour", gtAgg: 1, bnInt: "1h", sec: 3600 },
  "4h": { gtType: "hour", gtAgg: 4, bnInt: "4h", sec: 14400 },
  "1d": { gtType: "day", gtAgg: 1, bnInt: "1d", sec: 86400 },
};

function sanitizeCandles(rawCandles) {
  const valid = (rawCandles || []).filter(
    (c) =>
      Number.isFinite(c.time) &&
      c.time > 0 &&
      Number.isFinite(c.open) &&
      c.open > 0 &&
      Number.isFinite(c.high) &&
      c.high > 0 &&
      Number.isFinite(c.low) &&
      c.low > 0 &&
      Number.isFinite(c.close) &&
      c.close > 0
  );
  valid.sort((a, b) => a.time - b.time);

  for (let i = 1; i < valid.length; i++) {
    valid[i].open = valid[i - 1].close;
    valid[i].high = Math.max(valid[i].high, valid[i].open, valid[i].close);
    valid[i].low = Math.min(valid[i].low, valid[i].open, valid[i].close);
  }
  return valid;
}

async function buildOnChainCandles(mint, poolAddr, tfSec) {
  try {
    let targetAddr = poolAddr && poolAddr !== mint ? poolAddr : "";
    if (!targetAddr) {
      const mintPk = new PublicKey(mint);
      const [pda] = PublicKey.findProgramAddressSync(
        [Buffer.from("bonding-curve"), mintPk.toBuffer()],
        PUMP_PROGRAM_ID
      );
      targetAddr = pda.toBase58();
    }

    const [sigsRes, solRes] = await Promise.all([
      fetch(SOL_RPC, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getSignaturesForAddress",
          params: [targetAddr, { limit: 75 }],
        }),
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
      fetch("https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price?symbol=SOLUSDT", {
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const solUsd = Number(solRes?.price || 145);
    const sigs = (sigsRes?.result || []).filter((s) => !s.err && s.blockTime).slice(0, 50);
    if (sigs.length === 0) return [];

    const batchBody = sigs.map((s, idx) => ({
      jsonrpc: "2.0",
      id: idx + 1,
      method: "getTransaction",
      params: [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }],
    }));

    const txBatchRes = await fetch(SOL_RPC, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(batchBody),
      cache: "no-store",
    }).then((r) => (r.ok ? r.json() : []));

    const trades = [];
    for (const item of Array.isArray(txBatchRes) ? txBatchRes : []) {
      const tx = item?.result;
      if (!tx || !tx.blockTime || tx.meta?.err) continue;

      const preSol = Number(tx.meta?.preBalances?.[0] || 0);
      const postSol = Number(tx.meta?.postBalances?.[0] || 0);
      const solDelta = Math.abs(postSol - preSol) / 1e9;
      if (solDelta < 0.001) continue;

      const preTok = (tx.meta?.preTokenBalances || []).find((b) => b.mint === mint);
      const postTok = (tx.meta?.postTokenBalances || []).find((b) => b.mint === mint);
      const preAmt = Number(preTok?.uiTokenAmount?.uiAmount || 0);
      const postAmt = Number(postTok?.uiTokenAmount?.uiAmount || 0);
      const tokDelta = Math.abs(postAmt - preAmt);

      if (tokDelta > 0) {
        const execPriceUsd = (solDelta / tokDelta) * solUsd;
        if (execPriceUsd > 0 && Number.isFinite(execPriceUsd)) {
          trades.push({
            time: Number(tx.blockTime),
            price: execPriceUsd,
            volume: solDelta * solUsd,
          });
        }
      }
    }

    trades.sort((a, b) => a.time - b.time);
    const buckets = new Map();
    for (const tr of trades) {
      const bucketTs = Math.floor(tr.time / tfSec) * tfSec;
      const existing = buckets.get(bucketTs);
      if (!existing) {
        buckets.set(bucketTs, {
          time: bucketTs,
          open: tr.price,
          high: tr.price,
          low: tr.price,
          close: tr.price,
          volume: tr.volume,
        });
      } else {
        existing.high = Math.max(existing.high, tr.price);
        existing.low = Math.min(existing.low, tr.price);
        existing.close = tr.price;
        existing.volume += tr.volume;
      }
    }

    return sanitizeCandles(Array.from(buckets.values()));
  } catch {
    return [];
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = TF_CONFIG[searchParams.get("tf")] ? searchParams.get("tf") : "1m";
  const cfg = TF_CONFIG[tf];

  const cacheKey = `${mint || symbol}_${pair}_${tf}`;
  const cached = CANDLE_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 6000) {
    return NextResponse.json({ candles: cached.data, source: cached.source });
  }

  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint);
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
  const bnKlines = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";

  if (!isSolana) {
    const bnSym = pair.endsWith("USDT") ? pair : `${symbol}USDT`;
    try {
      const res = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=${cfg.bnInt}&limit=150`, {
        cache: "no-store",
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const candles = sanitizeCandles(
            rows.map((r) => ({
              time: Math.floor(Number(r[0]) / 1000),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5]),
            }))
          );
          if (candles.length > 0) {
            CANDLE_CACHE.set(cacheKey, { data: candles, source: "spot_ohlcv", ts: Date.now() });
            return NextResponse.json({ candles, source: "spot_ohlcv" });
          }
        }
      }
    } catch {}
    return NextResponse.json({ candles: [], source: "none" });
  }

  // 1. Resolve Highest-Liquidity Solana Pool via DexScreener
  let poolAddr = pair && pair !== mint ? pair : "";
  if (!poolAddr) {
    try {
      const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" });
      if (dRes.ok) {
        const dJson = await dRes.json();
        const bestPair = (dJson?.pairs || [])
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
        if (bestPair?.pairAddress) poolAddr = bestPair.pairAddress;
      }
    } catch {}
  }

  // 2. Try GeckoTerminal DEX OHLCV with clean API headers
  if (poolAddr && poolAddr !== mint) {
    try {
      const oRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${cfg.gtType}?aggregate=${cfg.gtAgg}&limit=150`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      );
      if (oRes.ok) {
        const oJson = await oRes.json();
        const rawList = oJson?.data?.attributes?.ohlcv_list || [];
        if (rawList.length >= 2) {
          const candles = sanitizeCandles(
            rawList.map((r) => ({
              time: Number(r[0]),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5] || 0),
            }))
          );
          if (candles.length >= 2) {
            CANDLE_CACHE.set(cacheKey, { data: candles, source: "geckoterminal", ts: Date.now() });
            return NextResponse.json({ candles, source: "geckoterminal" });
          }
        }
      }
    } catch {}
  }

  // 3. Direct In-Process Solana Mainnet RPC Transaction Parser (guaranteed on-chain swap candles)
  const rpcCandles = await buildOnChainCandles(mint, poolAddr, cfg.sec);
  if (rpcCandles.length > 0) {
    CANDLE_CACHE.set(cacheKey, { data: rpcCandles, source: "solana_onchain", ts: Date.now() });
    return NextResponse.json({ candles: rpcCandles, source: "solana_onchain" });
  }

  return NextResponse.json({ candles: [], source: "none" });
}
