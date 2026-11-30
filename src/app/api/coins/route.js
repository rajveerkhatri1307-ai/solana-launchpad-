import { NextResponse } from "next/server";

const GT_BASE = "https://geckoterminal.com";

export async function GET() {
  try {
    const pages = Array.from({ length: 12 }, (_, i) => i + 1);
    const urls = [
      ...pages.map((p) => `${GT_BASE}/trending_pools?page=${p}`),
      ...pages.slice(0, 8).map((p) => `${GT_BASE}/pools?page=${p}`),
    ];

    const results = await Promise.allSettled(
      urls.map((u) => fetch(u, { headers: { Accept: "application/json" }, next: { revalidate: 30 } }).then((r) => r.json()))
    );

    const map = new Map();
    results.forEach((res) => {
      if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
      res.value.data.forEach((pool) => {
        const attr = pool.attributes || {};
        const rel = pool.relationships || {};
        const baseId = rel.base_token?.data?.id || "";
        const mint = baseId.replace("solana_", "");
        if (!mint || mint.length < 32) return;

        const rawName = attr.name || "Solana Token / SOL";
        const symbol = rawName.split("/").at(0)?.trim() || "TOKEN";
        const item = {
          chainId: "solana",
          pairAddress: attr.address || mint,
          baseToken: { address: mint, name: symbol, symbol },
          priceUsd: attr.base_token_price_usd || "0",
          priceChange: {
            m5: Number(attr.price_change_percentage?.m5 || 0),
            h1: Number(attr.price_change_percentage?.h1 || 0),
            h6: Number(attr.price_change_percentage?.h6 || 0),
            h24: Number(attr.price_change_percentage?.h24 || 0),
          },
          volume: { h24: Number(attr.volume_usd?.h24 || 0) },
          liquidity: { usd: Number(attr.reserve_in_usd || 0) },
          marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
          fdv: Number(attr.fdv_usd || 0),
        };

        const prev = map.get(mint);
        if (!prev || item.volume.h24 > prev.volume.h24) map.set(mint, item);
      });
    });

    return NextResponse.json({ coins: Array.from(map.values()) });
  } catch {
    return NextResponse.json({ coins: new Array() });
  }
}
