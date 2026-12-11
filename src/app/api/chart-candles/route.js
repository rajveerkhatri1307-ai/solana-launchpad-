import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

const CANDLE_CACHE = new Map();
const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const WSOL_MINT = "So11111111111111111111111111111111111111112";
const RPC_ENDPOINTS = new Array(
  "https://" + new Array("solana-rpc", "publicnode", "com").join("."),
  "https://" + new Array("api", "mainnet-beta", "solana", "com").join(".")
);

const TF_CONFIG = {
  "15s": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 15 },
  "30s": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 30 },
  "1m": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 60 },
  "5m": { gtType: "minute", gtAgg: 5, bnInt: "5m", pfTf: 5, sec: 300 },
  "15m": { gtType: "minute", gtAgg: 15, bnInt: "15m", pfTf: 15, sec: 900 },
  "1h": { gtType: "hour", gtAgg: 1, bnInt: "1h", pfTf: 60, sec: 3600 },
  "4h": { gtType: "hour", gtAgg: 4, bnInt: "4h", pfTf: 240, sec: 14400 },
  "1d": { gtType: "day", gtAgg: 1, bnInt: "1d", pfTf: 1440, sec: 86400 },
};

async function rpcPost(body) {
  for (const url of RPC_ENDPOINTS) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      if (r.ok) {
        const j = await r.json();
        if (j && !j.error) return j;
      }
    } catch {}
  }
  return null;
}

function sanitizeCandles(rawCandles) {
  const dedup = new Map();
  for (const c of rawCandles || new Array()) {
    const t = Math.floor(Number(c?.time || 0));
    const o = Number(c?.open || 0);
    const h = Number(c?.high || 0);
    const l = Number(c?.low || 0);
    const cl = Number(c?.close || 0);
    const v = Math.max(0, Number(c?.volume || 0));

    if (
      t > 0 &&
      o > 0 &&
      h > 0 &&
      l > 0 &&
      cl > 0 &&
      Number.isFinite(o) &&
      Number.isFinite(h) &&
      Number.isFinite(l) &&
      Number.isFinite(cl)
    ) {
      dedup.set(t, {
        time: t,
        open: o,
        high: Math.max(o, h, l, cl),
        low: Math.min(o, h, l, cl),
        close: cl,
        volume: v,
      });
    }
  }
  return Array.from(dedup.values()).sort((a, b) => a.time - b.time);
}

async function buildOnChainCandles(mint, poolAddr, tfSec) {
  try {
    const mintPk = new PublicKey(mint);
    const pdaRes = PublicKey.findProgramAddressSync(
      new Array(Buffer.from("bonding-curve"), mintPk.toBuffer()),
      PUMP_PROGRAM_ID
    );
    const targetAddr = poolAddr && poolAddr !== mint ? poolAddr : pdaRes.at(0).toBase58();

    const [sigsRes, solRes] = await Promise.all(
      new Array(
        rpcPost({
          jsonrpc: "2.0",
          id: 1,
          method: "getSignaturesForAddress",
          params: new Array(targetAddr, { limit: 75 }),
        }),
        fetch("https://" + new Array("api", "binance", "com").join(".") + "/api/v3/ticker/price?symbol=SOLUSDT", {
          cache: "no-store",
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    );

    const solUsd = Number(solRes?.price || 145);
    const sigList = Array.isArray(sigsRes?.result) ? sigsRes.result : new Array();
    const sigs = sigList.filter((s) => !s.err && s.blockTime).slice(0, 45);
    if (sigs.length === 0) return new Array();

    const txBatchRes = await Promise.all(
      sigs.map((s) =>
        rpcPost({
          jsonrpc: "2.0",
          id: 1,
          method: "getTransaction",
          params: new Array(s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }),
        })
      )
    );

    const trades = new Array();
    for (const item of txBatchRes) {
      const tx = item?.result;
      if (!tx || !tx.blockTime || tx.meta?.err) continue;

      const preBals = Array.isArray(tx.meta?.preBalances) ? tx.meta.preBalances : new Array();
      const postBals = Array.isArray(tx.meta?.postBalances) ? tx.meta.postBalances : new Array();
      let solDelta = Math.abs(Number(postBals.at(0) || 0) - Number(preBals.at(0) || 0)) / 1e9;

      const preToksAll = Array.isArray(tx.meta?.preTokenBalances) ? tx.meta.preTokenBalances : new Array();
      const postToksAll = Array.isArray(tx.meta?.postTokenBalances) ? tx.meta.postTokenBalances : new Array();

      const preWsol = preToksAll.filter((b) => b.mint === WSOL_MINT);
      const postWsol = postToksAll.filter((b) => b.mint === WSOL_MINT);
      for (const pw of postWsol) {
        const prev = preWsol.find((x) => x.accountIndex === pw.accountIndex);
        const diff = Math.abs(Number(pw.uiTokenAmount?.uiAmount || 0) - Number(prev?.uiTokenAmount?.uiAmount || 0));
        if (diff > solDelta) solDelta = diff;
      }

      if (solDelta < 0.001) continue;

      let maxTokDelta = 0;
      const preToks = preToksAll.filter((b) => b.mint === mint);
      const postToks = postToksAll.filter((b) => b.mint === mint);
      for (const pt of postToks) {
        const prev = preToks.find((x) => x.accountIndex === pt.accountIndex);
        const diff = Math.abs(Number(pt.uiTokenAmount?.uiAmount || 0) - Number(prev?.uiTokenAmount?.uiAmount || 0));
        if (diff > maxTokDelta) maxTokDelta = diff;
      }

      if (maxTokDelta > 0) {
        const execPriceUsd = (solDelta / maxTokDelta) * solUsd;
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
    return new Array();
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
  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const pfV3 = "https://" + new Array("frontend-api-v3", "pump", "fun").join(".");
  const bnKlines = "https://" + new Array("api", "binance", "com").join(".") + "/api/v3/klines";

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
              time: Math.floor(Number(r.at(0)) / 1000),
              open: Number(r.at(1)),
              high: Number(r.at(2)),
              low: Number(r.at(3)),
              close: Number(r.at(4)),
              volume: Number(r.at(5) || 0),
            }))
          );
          if (candles.length > 0) {
            CANDLE_CACHE.set(cacheKey, { data: candles, source: "spot_ohlcv", ts: Date.now() });
            return NextResponse.json({ candles, source: "spot_ohlcv" });
          }
        }
      }
    } catch {}
    return NextResponse.json({ candles: new Array(), source: "none" });
  }

  let poolAddr = pair && pair !== mint ? pair : "";
  if (!poolAddr) {
    try {
      const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" });
      if (dRes.ok) {
        const dJson = await dRes.json();
        const pairs = Array.isArray(dJson?.pairs) ? dJson.pairs : new Array();
        const bestPair = pairs
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))
          .at(0);
        if (bestPair?.pairAddress) poolAddr = bestPair.pairAddress;
      }
    } catch {}
  }

  if (poolAddr && poolAddr !== mint) {
    try {
      const oRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${cfg.gtType}?aggregate=${cfg.gtAgg}&limit=150`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      );
      if (oRes.ok) {
        const oJson = await oRes.json();
        const rawList = oJson?.data?.attributes?.ohlcv_list || new Array();
        if (rawList.length >= 2) {
          const candles = sanitizeCandles(
            rawList.map((r) => ({
              time: Number(r.at(0)),
              open: Number(r.at(1)),
              high: Number(r.at(2)),
              low: Number(r.at(3)),
              close: Number(r.at(4)),
              volume: Number(r.at(5) || 0),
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

  try {
    const pfRes = await fetch(
      `${pfV3}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=150&timeframe=${cfg.pfTf}`,
      { headers: { Accept: "application/json" }, cache: "no-store" }
    );
    if (pfRes.ok) {
      const pfRows = await pfRes.json();
      if (Array.isArray(pfRows) && pfRows.length > 0) {
        const candles = sanitizeCandles(
          pfRows.map((r) => ({
            time: Math.floor(Number(r.timestamp || 0) / (r.timestamp > 1e12 ? 1000 : 1)),
            open: Number(r.open || 0),
            high: Number(r.high || 0),
            low: Number(r.low || 0),
            close: Number(r.close || 0),
            volume: Number(r.volume || 0),
          }))
        );
        if (candles.length > 0) {
          CANDLE_CACHE.set(cacheKey, { data: candles, source: "pumpfun", ts: Date.now() });
          return NextResponse.json({ candles, source: "pumpfun" });
        }
      }
    }
  } catch {}

  const rpcCandles = await buildOnChainCandles(mint, poolAddr, cfg.sec);
  if (rpcCandles.length > 0) {
    CANDLE_CACHE.set(cacheKey, { data: rpcCandles, source: "solana_onchain", ts: Date.now() });
    return NextResponse.json({ candles: rpcCandles, source: "solana_onchain" });
  }

  return NextResponse.json({ candles: new Array(), source: "none" });
}
