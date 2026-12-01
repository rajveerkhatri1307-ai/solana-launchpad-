import { NextResponse } from "next/server";

export const revalidate = 30;

export async function GET() {
  const dexHost = "https://" + ["api", "dexscreener", "com"].join(".");
  const items = new Array();

  try {
    const [boostRes, ctoRes] = await Promise.allSettled([
      fetch(`${dexHost}/token-boosts/latest/v1`, { next: { revalidate: 30 } }).then((r) => r.json()),
      fetch(`${dexHost}/community-takeovers/latest/v1`, { next: { revalidate: 30 } }).then((r) => r.json()),
    ]);

    const rawBoosts = boostRes.status === "fulfilled" && Array.isArray(boostRes.value) ? boostRes.value : new Array();
    const rawCtos = ctoRes.status === "fulfilled" && Array.isArray(ctoRes.value) ? ctoRes.value : new Array();

    const solBoosts = rawBoosts.filter((x) => x.chainId === "solana" && x.tokenAddress).slice(0, 15);
    const solCtos = rawCtos.filter((x) => x.chainId === "solana" && x.tokenAddress).slice(0, 10);

    const addrs = Array.from(new Set([...solCtos.map((c) => c.tokenAddress), ...solBoosts.map((b) => b.tokenAddress)])).slice(0, 25);

    const pairMap = new Map();
    if (addrs.length > 0) {
      const pRes = await fetch(`${dexHost}/latest/dex/tokens/${addrs.join(",")}`, { next: { revalidate: 30 } });
      if (pRes.ok) {
        const pJson = await pRes.json();
        (pJson.pairs || new Array()).forEach((p) => {
          const mint = p.baseToken?.address;
          if (mint && (!pairMap.has(mint) || Number(p.volume?.h24 || 0) > Number(pairMap.get(mint).volume?.h24 || 0))) {
            pairMap.set(mint, p);
          }
        });
      }
    }

    solCtos.forEach((cto) => {
      const p = pairMap.get(cto.tokenAddress);
      if (!p) return;
      items.push({
        id: "cto-" + cto.tokenAddress,
        source: "Community Takeover",
        tag: "CTO",
        text: (cto.description || `Community takeover active on Solana for $${p.baseToken?.symbol}.`).slice(0, 150),
        coin: {
          pairAddress: p.pairAddress || cto.tokenAddress,
          baseToken: { address: cto.tokenAddress, name: p.baseToken?.name || "Solana Token", symbol: p.baseToken?.symbol || "SOL" },
          info: { imageUrl: cto.icon || p.info?.imageUrl || "" },
          priceUsd: Number(p.priceUsd || 0),
          priceChange: p.priceChange || { h1: 0, h6: 0, h24: 0 },
          volume: p.volume || { h24: 0 },
          liquidity: p.liquidity || { usd: 0 },
          marketCap: Number(p.marketCap || p.fdv || 0),
        },
      });
    });

    solBoosts.forEach((b) => {
      const p = pairMap.get(b.tokenAddress);
      if (!p || items.some((x) => x.coin.baseToken.address === b.tokenAddress)) return;
      items.push({
        id: "boost-" + b.tokenAddress,
        source: "Solana Boost",
        tag: `${b.amount || 10}x BOOST`,
        text: (b.description || `Ecosystem visibility boost (${b.amount || 10}x) triggered for $${p.baseToken?.symbol}.`).slice(0, 150),
        coin: {
          pairAddress: p.pairAddress || b.tokenAddress,
          baseToken: { address: b.tokenAddress, name: p.baseToken?.name || "Solana Token", symbol: p.baseToken?.symbol || "SOL" },
          info: { imageUrl: b.icon || p.info?.imageUrl || "" },
          priceUsd: Number(p.priceUsd || 0),
          priceChange: p.priceChange || { h1: 0, h6: 0, h24: 0 },
          volume: p.volume || { h24: 0 },
          liquidity: p.liquidity || { usd: 0 },
          marketCap: Number(p.marketCap || p.fdv || 0),
        },
      });
    });
  } catch {}

  return NextResponse.json({ callouts: items });
}
