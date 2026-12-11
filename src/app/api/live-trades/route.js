import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

const TRADES_CACHE = new Map();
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

  const cacheKey = `${mint}_${poolParam}`;
  const cached = TRADES_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5000) {
    return NextResponse.json({ trades: cached.data });
  }

  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const pfV3 = "https://" + new Array("frontend-api-v3", "pump", "fun").join(".");

  try {
    const solPricePromise = fetch(
      "https://" + new Array("api", "binance", "com").join(".") + "/api/v3/ticker/price?symbol=SOLUSDT",
      { cache: "no-store" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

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
          const trades = rows.slice(0, 30).map((r) => {
            const a = r.attributes || {};
            const isBuy = a.kind === "buy";
            return {
              sig: a.tx_hash || r.id,
              side: isBuy ? "BUY" : "SELL",
              usd: Number(a.volume_in_usd || 0),
              tokens: Number(isBuy ? a.to_token_amount : a.from_token_amount) || 0,
              price: Number(isBuy ? a.price_to_in_usd : a.price_from_in_usd) || 0,
              time: a.block_timestamp ? Math.floor(Date.parse(a.block_timestamp) / 1000) : Math.floor(Date.now() / 1000),
            };
          });
          TRADES_CACHE.set(cacheKey, { data: trades, ts: Date.now() });
          return NextResponse.json({ trades });
        }
      }
    }

    const solRes = await solPricePromise;
    const solUsd = Number(solRes?.price || 145);

    // 2. Ungraduated Pump.fun Bonding Curve Trades (Pump.fun Native Feed)
    const pfRes = await fetch(`${pfV3}/trades/all/${encodeURIComponent(mint)}?limit=30&offset=0`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    }).catch(() => null);

    if (pfRes && pfRes.ok) {
      const pfRows = await pfRes.json();
      if (Array.isArray(pfRows) && pfRows.length > 0) {
        const trades = pfRows.slice(0, 30).map((r) => {
          const solAmt = Number(r.sol_amount || 0) / 1e9;
          const tokAmt = Number(r.token_amount || 0) / 1e6;
          const usdVal = solAmt * solUsd;
          const pxUsd = tokAmt > 0 ? usdVal / tokAmt : 0;
          const ts = Number(r.timestamp || 0);
          return {
            sig: String(r.signature || ""),
            side: r.is_buy ? "BUY" : "SELL",
            usd: usdVal,
            tokens: tokAmt,
            price: pxUsd,
            time: ts > 1e12 ? Math.floor(ts / 1000) : ts || Math.floor(Date.now() / 1000),
          };
        });
        TRADES_CACHE.set(cacheKey, { data: trades, ts: Date.now() });
        return NextResponse.json({ trades });
      }
    }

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
      TRADES_CACHE.set(cacheKey, { data: trades, ts: Date.now() });
    }
    return NextResponse.json({ trades });
  } catch {
    return NextResponse.json({ trades: new Array() });
  }
}
