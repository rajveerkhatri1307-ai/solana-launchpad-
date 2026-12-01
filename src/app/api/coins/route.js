import { NextResponse } from "next/server";

export async function GET() {
  const map = new Map();
  const gtBase = ["https:", "", "://geckoterminal.com", "api", "v2", "networks", "solana"].join("/");
  const dexBase = ["https:", "", "://dexscreener.com", "latest", "dex", "search"].join("/");

  const gtPages = Array.from({ length: 6 }, (_, i) => i + 1);
  const gtUrls = [
    ...gtPages.map((p) => `${gtBase}/trending_pools?include=base_token&page=${p}`),
    ...gtPages.map((p) => `${gtBase}/new_pools?include=base_token&page=${p}`),
  ];

  const dexTerms = [
    "SOL", "USDC", "JUP", "RAY", "BONK", "WIF", "POPCAT", "BOME", "MEW", "PYTH",
    "RENDER", "AI", "MEME", "PEPE", "DOGE", "CAT", "MOON", "AGENT", "DAO", "DEFI",
  ];

  const [gtResults, dexResults] = await Promise.allSettled([
    Promise.allSettled(gtUrls.map((u) => fetch(u, { headers: { Accept: "application/json" } }).then((r) => r.json()))),
    Promise.allSettled(dexTerms.map((q) => fetch(`${dexBase}?q=${q}`).then((r) => r.json()))),
  ]);

  if (gtResults.status === "fulfilled") {
    gtResults.value.forEach((res) => {
      if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;

      const imgMap = new Map();
      (res.value.included || new Array()).forEach((inc) => {
        if (inc.type === "token" && inc.id && inc.attributes?.image_url) {
          imgMap.set(inc.id, { img: inc.attributes.image_url, name: inc.attributes.name });
        }
      });

      res.value.data.forEach((pool) => {
        const attr = pool.attributes || {};
        const baseId = pool.relationships?.base_token?.data?.id || "";
        const mint = baseId.replace("solana_", "");
        if (!mint || mint.length < 32) return;

        const meta = imgMap.get(baseId);
        const symbol = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
        const item = {
          chainId: "solana",
          pairAddress: attr.address || mint,
          baseToken: { address: mint, name: meta?.name || symbol, symbol },
          info: { imageUrl: meta?.img || "" },
          priceUsd: Number(attr.base_token_price_usd || 0),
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
  }

  if (dexResults.status === "fulfilled") {
    dexResults.value.forEach((res) => {
      if (res.status !== "fulfilled" || !Array.isArray(res.value?.pairs)) return;
      res.value.pairs.forEach((p) => {
        const addr = p.baseToken?.address;
        if (p.chainId === "solana" && addr && (p.liquidity?.usd || 0) > 500) {
          const prev = map.get(addr);
          if (!prev) {
            map.set(addr, {
              ...p,
              priceUsd: Number(p.priceUsd || 0),
              marketCap: Number(p.marketCap || p.fdv || 0),
            });
          } else if (p.info?.imageUrl && !prev.info?.imageUrl) {
            prev.info = { imageUrl: p.info.imageUrl };
            if (p.baseToken?.name) prev.baseToken.name = p.baseToken.name;
          }
        }
      });
    });
  }

  return NextResponse.json({ coins: Array.from(map.values()) });
}
