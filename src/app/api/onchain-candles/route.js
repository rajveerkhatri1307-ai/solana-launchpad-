import { NextResponse } from "next/server";
import { getSolUsd } from "../solUsd";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const SOL_RPC = "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");
const ONCHAIN_CANDLE_CACHE = new Map();

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const pool = String(searchParams.get("pool") || "").trim();
  const tfSec = Math.max(60, Number(searchParams.get("tfSec") || 300));

  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ candles: [] });
  }

  const cacheKey = `${mint}_${pool}_${tfSec}`;
  const cached = ONCHAIN_CANDLE_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 12000) {
    return NextResponse.json({ candles: cached.data });
  }

  try {
    let targetAddr = pool && pool !== mint ? pool : "";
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
          params: [targetAddr, { limit: 60 }],
        }),
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
      fetch("https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price?symbol=SOLUSDT", {
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const solUsd = Number(solRes?.price || 0) || (await getSolUsd());
    if (!(solUsd > 0)) return NextResponse.json({ candles: [] });
    const sigs = (sigsRes?.result || []).filter((s) => !s.err && s.blockTime).slice(0, 40);

    if (sigs.length === 0) {
      return NextResponse.json({ candles: [] });
    }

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

    const candles = Array.from(buckets.values()).sort((a, b) => a.time - b.time);
    for (let i = 1; i < candles.length; i++) {
      candles[i].open = candles[i - 1].close;
      candles[i].high = Math.max(candles[i].high, candles[i].open, candles[i].close);
      candles[i].low = Math.min(candles[i].low, candles[i].open, candles[i].close);
    }

    if (candles.length > 0) {
      ONCHAIN_CANDLE_CACHE.set(cacheKey, { data: candles, ts: Date.now() });
    }

    return NextResponse.json({ candles });
  } catch {
    return NextResponse.json({ candles: [] });
  }
}
