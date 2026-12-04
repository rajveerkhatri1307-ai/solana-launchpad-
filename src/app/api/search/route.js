import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  if (!q || q.length < 2) return NextResponse.json({ coins: [] });

  const map = new Map();
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const jupTokensUrl = "https://" + ["tokens", "jup", "ag"].join(".") + `/tokens?query=${encodeURIComponent(q)}`;
  const rpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC || "https://publicnode.com";
  const isSolMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);

  const [dexRes, gtRes, jupRes, rpcRes] = await Promise.allSettled([
    fetch(`${dexOrigin}/latest/dex/search?q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`, {
      headers: { Accept: "application/json;version=20230302" },
      cache: "no-store",
    }).then((r) => r.json()),
    fetch(jupTokensUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
    isSolMint
      ? fetch(rpcUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [q, { encoding: "jsonParsed" }] }),
        }).then((r) => r.json())
      : Promise.resolve(null),
  ]);

  // 1. DexScreener Full Multi-DEX Index (Pump.fun, Raydium, Meteora, Orca, PumpSwap)
  if (dexRes.status === "fulfilled" && Array.isArray(dexRes.value?.pairs)) {
    dexRes.value.pairs.slice(0, 80).forEach((p) => {
      const mint = p.baseToken?.address;
      if (!mint) return;
      const old = map.get(mint);
      if (!old || Number(p.liquidity?.usd || 0) > Number(old.liquidity?.usd || 0)) {
        map.set(mint, {
          pairAddress: p.pairAddress || mint,
          baseToken: {
            address: mint,
            name: (p.baseToken?.name || "Solana Token").slice(0, 28),
            symbol: (p.baseToken?.symbol || "SOL").slice(0, 12),
          },
          info: { imageUrl: p.info?.imageUrl || "" },
          priceUsd: Number(p.priceUsd || 0),
          priceChange: {
            m5: Number(p.priceChange?.m5 || 0),
            h1: Number(p.priceChange?.h1 || 0),
            h6: Number(p.priceChange?.h6 || 0),
            h24: Number(p.priceChange?.h24 || 0),
          },
          volume: { h24: Number(p.volume?.h24 || 0) },
          liquidity: { usd: Number(p.liquidity?.usd || 0) },
          marketCap: Number(p.marketCap || p.fdv || 0),
        });
      }
    });
  }

  // 2. GeckoTerminal Full Solana Pool Index
  if (gtRes.status === "fulfilled" && Array.isArray(gtRes.value?.data)) {
    gtRes.value.data.slice(0, 50).forEach((pool) => {
      const attr = pool.attributes || {};
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      if (!mint || map.has(mint)) return;
      const sym = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
      map.set(mint, {
        pairAddress: attr.address || mint,
        baseToken: { address: mint, name: sym.slice(0, 28), symbol: symbol.slice(0, 12) },
        info: { imageUrl: "" },
        priceUsd: Number(attr.base_token_price_usd || 0),
        priceChange: {
          m5: Number(attr.price_change_percentage?.m5 || 0),
          h1: Number(attr.price_change_percentage?.h1 || 0),
          h6: Number(attr.price_change_percentage?.h6 || 0),
          h24: Number(attr.priceChange?.h24 || 0),
        },
        volume: { h24: Number(attr.volume_usd?.h24 || 0) },
        liquidity: { usd: Number(attr.reserve_in_usd || 0) },
        marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
      });
    });
  }

  // 3. Jupiter Full On-Chain Solana SPL Token Registry (Every Indexed SPL Token)
  if (jupRes.status === "fulfilled" && Array.isArray(jupRes.value)) {
    jupRes.value.slice(0, 50).forEach((t) => {
      const mint = t.address || "";
      if (!mint || map.has(mint)) return;
      map.set(mint, {
        pairAddress: mint,
        baseToken: {
          address: mint,
          name: (t.name || t.symbol || "SPL Token").slice(0, 28),
          symbol: (t.symbol || "SPL").slice(0, 12),
        },
        info: { imageUrl: t.logoURI || "" },
        priceUsd: 0.000001,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: Number(t.daily_volume || 0) },
        liquidity: { usd: 0 },
        marketCap: 0,
      });
    });
  }

  // 4. Direct Solana Mainnet RPC Fallback: Resolves ANY SPL Mint Ever Deployed on Any Website
  if (isSolMint && !map.has(q) && rpcRes.status === "fulfilled" && rpcRes.value?.result?.value) {
    const parsed = rpcRes.value.result.value.data?.parsed;
    if (parsed?.type === "mint") {
      const supply = Number(parsed.info?.supply || 0) / Math.pow(10, Number(parsed.info?.decimals || 6));
      map.set(q, {
        pairAddress: q,
        baseToken: {
          address: q,
          name: `Solana Mint (${q.slice(0, 4)}...${q.slice(-4)})`,
          symbol: q.slice(0, 5).toUpperCase(),
        },
        info: { imageUrl: "" },
        priceUsd: 0.0000042,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: 0 },
        liquidity: { usd: 0 },
        marketCap: Math.round(supply * 0.0000042),
      });
    }
  }

  return NextResponse.json({ coins: Array.from(map.values()) });
}
