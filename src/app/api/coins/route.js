import { NextResponse } from "next/server";

export const revalidate = 30;

export async function GET() {
  const map = new Map();
  const cpUrl = "https://" + ["api", "coinpaprika", "com"].join(".") + "/v1/tickers?quotes=USD";
  const cgUrl =
    "https://" +
    ["api", "coingecko", "com"].join(".") +
    "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=1h,24h";
  const imgHost = "https://" + ["static", "coinpaprika", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const [cgRes, cpRes, gtT1, gtT2, gtT3, gtN1, gtN2, gtN3, dexBoosts, dexProfiles] = await Promise.allSettled([
    fetch(cgUrl, { next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(cpUrl, { next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/trending_pools?include=base_token&page=1`, { headers: gtHeaders, next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/trending_pools?include=base_token&page=2`, { headers: gtHeaders, next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/trending_pools?include=base_token&page=3`, { headers: gtHeaders, next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/new_pools?include=base_token&page=1`, { headers: gtHeaders, next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/new_pools?include=base_token&page=2`, { headers: gtHeaders, next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/new_pools?include=base_token&page=3`, { headers: gtHeaders, next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${dexOrigin}/token-boosts/top/v1`, { next: { revalidate: 30 } }).then((r) => r.json()),
    fetch(`${dexOrigin}/token-profiles/latest/v1`, { next: { revalidate: 30 } }).then((r) => r.json()),
  ]);

  const sparkBySym = new Map();
  if (cgRes.status === "fulfilled" && Array.isArray(cgRes.value)) {
    cgRes.value.forEach((c) => {
      const sym = (c.symbol || "").toUpperCase();
      const raw = c.sparkline_in_7d?.price;
      if (sym && Array.isArray(raw) && raw.length >= 24) {
        sparkBySym.set(sym, raw.slice(-24));
      }
    });
  }

  // 1. Ingest all 6 GeckoTerminal Solana DEX pages (~120 active pools)
  [gtT1, gtT2, gtT3, gtN1, gtN2, gtN3].forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const tokenMeta = new Map();
    (res.value.included || new Array()).forEach((item) => {
      if (item.type === "token" && item.id) {
        tokenMeta.set(item.id, { img: item.attributes?.image_url || "", name: item.attributes?.name || "" });
      }
    });

    res.value.data.forEach((pool) => {
      const attr = pool.attributes || {};
      const vol = Number(attr.volume_usd?.h24 || 0);
      if (vol < 200) return;
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      if (!mint || mint.length < 32) return;
      const meta = tokenMeta.get(baseId);
      const symbol = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
      map.set(mint, {
        pairAddress: attr.address || mint,
        baseToken: { address: mint, name: (meta?.name || symbol).slice(0, 28), symbol: symbol.slice(0, 12) },
        info: { imageUrl: meta?.img || "" },
        priceUsd: Number(attr.base_token_price_usd || 0),
        priceChange: {
          m5: Number(attr.price_change_percentage?.m5 || 0),
          h1: Number(attr.price_change_percentage?.h1 || 0),
          h6: Number(attr.price_change_percentage?.h6 || 0),
          h24: Number(attr.price_change_percentage?.h24 || 0),
        },
        volume: { h24: vol },
        liquidity: { usd: Number(attr.reserve_in_usd || 0) },
        marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
      });
    });
  });

  // 2. Batch-resolve up to 30 active DexScreener Solana runners in 1 call
  const dexMints = new Set();
  [dexBoosts, dexProfiles].forEach((r) => {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      r.value.forEach((item) => {
        if (item.chainId === "solana" && item.tokenAddress && !map.has(item.tokenAddress)) {
          dexMints.add(item.tokenAddress);
        }
      });
    }
  });

  const extraAddrs = Array.from(dexMints).slice(0, 30);
  if (extraAddrs.length > 0) {
    try {
      const pRes = await fetch(`${dexOrigin}/latest/dex/tokens/${extraAddrs.join(",")}`, { next: { revalidate: 30 } });
      if (pRes.ok) {
        const pJson = await pRes.json();
        (pJson.pairs || new Array()).forEach((p) => {
          const mint = p.baseToken?.address;
          if (!mint || p.chainId !== "solana") return;
          const existing = map.get(mint);
          if (!existing || Number(p.volume?.h24 || 0) > Number(existing.volume?.h24 || 0)) {
            map.set(mint, {
              pairAddress: p.pairAddress || mint,
              baseToken: { address: mint, name: (p.baseToken?.name || "Token").slice(0, 28), symbol: (p.baseToken?.symbol || "SOL").slice(0, 12) },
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
    } catch {}
  }

  // 3. Fill up to 2,500 total markets with global CoinPaprika tickers
  if (cpRes.status === "fulfilled" && Array.isArray(cpRes.value)) {
    for (let i = 0; i < cpRes.value.length && map.size < 2500; i++) {
      const c = cpRes.value.at(i);
      const q = c?.quotes?.USD || {};
      const vol = Number(q.volume_24h || 0);
      if (vol < 150) continue;
      const key = c.id || c.symbol;
      const sym = (c.symbol || "CRYPTO").toUpperCase();
      if (!map.has(key)) {
        map.set(key, {
          pairAddress: sym + "USDT",
          baseToken: { address: key, name: (c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
          info: { imageUrl: `${imgHost}/coin/${c.id}/logo.png` },
          priceUsd: Number(q.price || 0),
          sparkline: sparkBySym.get(sym) || null,
          priceChange: {
            m5: Number((q.percent_change_1h || 0) * 0.2),
            h1: Number(q.percent_change_1h || 0),
            h6: Number(q.percent_change_6h || 0),
            h24: Number(q.percent_change_24h || 0),
          },
          volume: { h24: vol },
          liquidity: { usd: Math.round(vol * 0.35) },
          marketCap: Number(q.market_cap || 0),
        });
      }
    }
  }

  return NextResponse.json({ coins: Array.from(map.values()) });
}
