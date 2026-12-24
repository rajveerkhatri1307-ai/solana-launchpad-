import { NextResponse } from "next/server";
import { getSolUsd } from "../solUsd";
import { gtTradePrice } from "../../sparkMath";
import { PublicKey } from "@solana/web3.js";
import { freshTrades, tradesFor, inPumpFeed, ageFor } from "../tradeStore";

export const dynamic = "force-dynamic";

const TRADES_CACHE = new Map();
const keep = (key, trades) => {
  TRADES_CACHE.set(key, { data: trades, ts: Date.now() });
  while (TRADES_CACHE.size > 600) TRADES_CACHE.delete(TRADES_CACHE.keys().next().value);
};
const PF_CHAIN = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"; // Solana mainnet, as pump.fun names it
const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const WSOL_MINT = "So11111111111111111111111111111111111111112";
const RPC_ENDPOINTS = new Array(
  "https://" + new Array("solana-rpc", "publicnode", "com").join("."),
  "https://" + new Array("api", "mainnet-beta", "solana", "com").join(".")
);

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

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const poolParam = String(searchParams.get("pool") || "").trim();

  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ trades: new Array() });
  }

  // Charts ask for every recent trade (n=300) to build real 15s/30s/1m candles; the tape needs 30
  const want = Math.min(300, Math.max(1, Number(searchParams.get("n")) || 30));
  const cacheKey = `${mint}_${poolParam}_${want}`;
  const cached = TRADES_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5000) {
    return NextResponse.json({ trades: cached.data });
  }

  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const pfV3 = "https://" + new Array("frontend-api-v3", "pump", "fun").join(".");

  try {
    const solPricePromise = getSolUsd();

    let poolAddr = poolParam && poolParam !== mint ? poolParam : "";
    if (!poolAddr) {
      const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" }).catch(() => null);
      if (dRes && dRes.ok) {
        const dj = await dRes.json();
        const pairs = Array.isArray(dj?.pairs) ? dj.pairs : new Array();
        const best = pairs
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))
          .at(0);
        if (best?.pairAddress) poolAddr = best.pairAddress;
      }
    }

    // 0. A pump.fun coin (bonding curve or PumpSwap): the server's shared trade store, the same real
    // trades the chart and the chart robot use, re-read at most every 3 s for everyone together
    if (inPumpFeed(mint)) {
      const c = await freshTrades(mint, { prio: "chart", maxAgeMs: ageFor(3000) }).catch(() => null);
      const list = c ? tradesFor(c, poolAddr) : [];
      if (list.length) {
        const trades = new Array();
        for (let i = list.length - 1; i >= 0 && trades.length < want; i--) {
          const t = list[i];
          trades.push({ sig: t.k.split(":")[0], side: t.side === "b" ? "BUY" : "SELL", usd: t.usd, tokens: t.tokens, price: t.price, time: t.time });
        }
        keep(cacheKey, trades);
        return NextResponse.json({ trades });
      }
    }

    // 1. Graduated DEX Pool Trades (GeckoTerminal)
    if (poolAddr && poolAddr !== mint) {
      const tRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/trades?trade_volume_in_usd_greater_than=0.05`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      ).catch(() => null);

      if (tRes && tRes.ok) {
        const tJson = await tRes.json();
        const rows = Array.isArray(tJson?.data) ? tJson.data : new Array();
        if (rows.length > 0) {
          const trades = rows.slice(0, want).map((r) => {
            const a = r.attributes || {};
            // The coin can be either side of the pool: a trade that received it is a buy
            const gotCoin = a.to_token_address === mint;
            const gaveCoin = a.from_token_address === mint;
            const isBuy = gotCoin || gaveCoin ? gotCoin : a.kind === "buy";
            if (a.is_anomalous) return null;
            return {
              sig: a.tx_hash || r.id,
              side: isBuy ? "BUY" : "SELL",
              usd: Number(a.volume_in_usd || 0),
              tokens: Number(isBuy ? a.to_token_amount : a.from_token_amount) || 0,
              price: gtTradePrice(a, mint),
              time: a.block_timestamp ? Math.floor(Date.parse(a.block_timestamp) / 1000) || 0 : 0,
            };
          }).filter((t) => t && t.price > 0);
          keep(cacheKey, trades);
          return NextResponse.json({ trades });
        }
      }
    }

    // 2. pump.fun's trade feed: every swap of a pump.fun coin (bonding curve and the pools it
    // graduated to), each with pump.fun's own USD price. 100 per page, older pages by cursor.
    {
      const rows = [];
      let cursor = "";
      for (let page = 0; page < 3 && rows.length < want; page++) {
        const url = `${pfV3}/trades/${PF_CHAIN}/${encodeURIComponent(mint)}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
        const r = await fetch(url, { headers: { Accept: "application/json", Origin: "https://pump.fun", "x-pr-prio": "chart" }, cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
        if (!r || !r.ok) break;
        const j = await r.json().catch(() => null);
        const list = Array.isArray(j?.trades) ? j.trades : [];
        rows.push(...list);
        cursor = j?.cursor || "";
        if (!cursor || list.length < 100) break;
      }
      const trades = rows
        .slice(0, want)
        .map((r) => {
          const dec = Number(r.baseAmount?.decimals ?? 6);
          return {
            sig: String(r.txId || ""),
            side: r.side === "buy" ? "BUY" : "SELL",
            usd: Number(r.valueUsd) || 0,
            tokens: Number(r.baseAmount?.raw || 0) / 10 ** dec,
            price: Number(r.priceUsd) || 0,
            time: Math.floor(Number(r.blockTimeMs || 0) / 1000),
          };
        })
        .filter((t) => t.price > 0 && t.time > 0);
      if (trades.length > 0) {
        keep(cacheKey, trades);
        return NextResponse.json({ trades });
      }
    }

    const solUsd = await solPricePromise;
    // Without a real SOL price, SOL-denominated trades cannot be priced honestly
    if (!(solUsd > 0)) return NextResponse.json({ trades: new Array() });

    // 3. Direct Solana Mainnet RPC Transaction Parser Fallback
    const mintPk = new PublicKey(mint);
    const pdaRes = PublicKey.findProgramAddressSync(
      new Array(Buffer.from("bonding-curve"), mintPk.toBuffer()),
      PUMP_PROGRAM_ID
    );
    const target = poolAddr || pdaRes.at(0).toBase58();

    const sigsRes = await rpcPost({
      jsonrpc: "2.0",
      id: 1,
      method: "getSignaturesForAddress",
      params: new Array(target, { limit: 25 }),
    });

    const sigList = Array.isArray(sigsRes?.result) ? sigsRes.result : new Array();
    const sigs = sigList.filter((s) => !s.err && s.blockTime).slice(0, 15);
    if (sigs.length === 0) return NextResponse.json({ trades: new Array() });

    const txList = await Promise.all(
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
    for (const item of txList) {
      const tx = item?.result;
      if (!tx || !tx.blockTime || tx.meta?.err) continue;

      const preBals = Array.isArray(tx.meta?.preBalances) ? tx.meta.preBalances : new Array();
      const postBals = Array.isArray(tx.meta?.postBalances) ? tx.meta.postBalances : new Array();
      let solDiff = (Number(postBals.at(0) || 0) - Number(preBals.at(0) || 0)) / 1e9;

      const preToks = Array.isArray(tx.meta?.preTokenBalances) ? tx.meta.preTokenBalances : new Array();
      const postToks = Array.isArray(tx.meta?.postTokenBalances) ? tx.meta.postTokenBalances : new Array();

      const preWsol = preToks.filter((b) => b.mint === WSOL_MINT).at(0);
      const postWsol = postToks.filter((b) => b.mint === WSOL_MINT).at(0);
      if (postWsol) {
        const wDiff = Number(postWsol.uiTokenAmount?.uiAmount || 0) - Number(preWsol?.uiTokenAmount?.uiAmount || 0);
        if (Math.abs(wDiff) > Math.abs(solDiff)) solDiff = -wDiff;
      }

      if (Math.abs(solDiff) < 0.001) continue;

      const preTok = preToks.find((b) => b.mint === mint);
      const postTok = postToks.find((b) => b.mint === mint);
      const tokDiff = Number(postTok?.uiTokenAmount?.uiAmount || 0) - Number(preTok?.uiTokenAmount?.uiAmount || 0);

      if (Math.abs(tokDiff) > 0) {
        const isBuy = solDiff < 0;
        const absSol = Math.abs(solDiff);
        const absTok = Math.abs(tokDiff);
        const sigsArr = Array.isArray(tx.transaction?.signatures) ? tx.transaction.signatures : new Array();
        trades.push({
          sig: sigsArr.at(0) || "",
          side: isBuy ? "BUY" : "SELL",
          usd: absSol * solUsd,
          tokens: absTok,
          price: (absSol / absTok) * solUsd,
          time: Number(tx.blockTime),
        });
      }
    }

    if (trades.length > 0) {
      keep(cacheKey, trades);
    }
    return NextResponse.json({ trades });
  } catch {
    return NextResponse.json({ trades: new Array() });
  }
}
