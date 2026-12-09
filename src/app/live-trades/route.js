import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

const TRADES_CACHE = new Map();
const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const SOL_RPC = "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const poolParam = String(searchParams.get("pool") || "").trim();

  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ trades: [] });
  }

  const cacheKey = `${mint}_${poolParam}`;
  const cached = TRADES_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5000) {
    return NextResponse.json({ trades: cached.data });
  }

  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";

  try {
    let poolAddr = poolParam && poolParam !== mint ? poolParam : "";

    if (!poolAddr) {
      const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" }).catch(() => null);
      if (dRes && dRes.ok) {
        const dj = await dRes.json();
        const best = (dj?.pairs || [])
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
        if (best?.pairAddress) poolAddr = best.pairAddress;
      }
    }

    if (poolAddr) {
      const tRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/trades?trade_volume_in_usd_greater_than=0.1`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      ).catch(() => null);

      if (tRes && tRes.ok) {
        const tJson = await tRes.json();
        const rows = Array.isArray(tJson?.data) ? tJson.data : [];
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

    // Direct Solana Mainnet RPC Transaction Parser fallback
    const mintPk = new PublicKey(mint);
    const [pda] = PublicKey.findProgramAddressSync(
      [Buffer.from("bonding-curve"), mintPk.toBuffer()],
      PUMP_PROGRAM_ID
    );
    const target = poolAddr || pda.toBase58();

    const [sigsRes, solRes] = await Promise.all([
      fetch(SOL_RPC, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getSignaturesForAddress",
          params: [target, { limit: 30 }],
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
    const sigs = (sigsRes?.result || []).filter((s) => !s.err && s.blockTime).slice(0, 22);
    if (sigs.length === 0) return NextResponse.json({ trades: [] });

    const batch = sigs.map((s, idx) => ({
      jsonrpc: "2.0",
      id: idx + 1,
      method: "getTransaction",
      params: [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }],
    }));

    const txList = await fetch(SOL_RPC, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(batch),
      cache: "no-store",
    }).then((r) => (r.ok ? r.json() : []));

    const trades = [];
    for (const item of Array.isArray(txList) ? txList : []) {
      const tx = item?.result;
      if (!tx || !tx.blockTime || tx.meta?.err) continue;

      const preSol = Number(tx.meta?.preBalances?.[0] || 0);
      const postSol = Number(tx.meta?.postBalances?.[0] || 0);
      const solDiff = (postSol - preSol) / 1e9;
      if (Math.abs(solDiff) < 0.001) continue;

      const signer = tx.transaction?.message?.accountKeys?.[0]?.pubkey;
      const preTok = (tx.meta?.preTokenBalances || []).find((b) => b.mint === mint && b.owner === signer);
      const postTok = (tx.meta?.postTokenBalances || []).find((b) => b.mint === mint && b.owner === signer);
      const tokDiff = Number(postTok?.uiTokenAmount?.uiAmount || 0) - Number(preTok?.uiTokenAmount?.uiAmount || 0);

      if (Math.abs(tokDiff) > 0) {
        const isBuy = tokDiff > 0;
        const absSol = Math.abs(solDiff);
        const absTok = Math.abs(tokDiff);
        trades.push({
          sig: tx.transaction?.signatures?.[0] || "",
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
    return NextResponse.json({ trades: [] });
  }
}
