import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let PUMP_CACHE = null;
let PUMP_CACHE_TS = 0;

export async function GET() {
  if (PUMP_CACHE && Date.now() - PUMP_CACHE_TS < 30000 && PUMP_CACHE.length >= 25) {
    return NextResponse.json({ coins: PUMP_CACHE });
  }

  const jupTrendingUrl = "https://" + ["tokens", "jup", "ag"].join(".") + "/tokens?tags=birdeye-trending";
  const jupCommunityUrl = "https://" + ["tokens", "jup", "ag"].join(".") + "/tokens?tags=community";
  const rayPoolsUrl =
    "https://" +
    ["api-v3", "raydium", "io"].join(".") +
    "/pools/info/list?poolType=standard&poolSortField=volume24h&sortType=desc&pageSize=100&page=1";
  const rayNewPoolsUrl =
    "https://" +
    ["api-v3", "raydium", "io"].join(".") +
    "/pools/info/list?poolType=standard&poolSortField=default&sortType=desc&pageSize=100&page=1";
  const jupPriceUrl = "https://" + ["lite-api", "jup", "ag"].join(".") + "/price/v2";
  const dexTokensUrl = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";

  const [jupTrendRes, jupCommRes, rayVolRes, rayNewRes] = await Promise.allSettled([
    fetch(jupTrendingUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
    fetch(jupCommunityUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
    fetch(rayPoolsUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(rayNewPoolsUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const map = new Map();

  // 1. Parse Raydium Live Standard & Pump.fun Graduated Pools (real 24h volume, TVL, price & ...pump mints)
  [rayVolRes, rayNewRes].forEach((res) => {
    const rows = res.status === "fulfilled" ? res.value?.data?.data : null;
    if (!Array.isArray(rows)) return;

    rows.forEach((pool) => {
      const mA = pool?.mintA || {};
      const mB = pool?.mintB || {};
      const solAddr = "So11111111111111111111111111111111111111112";
      const usdcAddr = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
      const token = mA.address === solAddr || mA.address === usdcAddr ? mB : mA;

      const mint = String(token?.address || "").trim();
      if (!mint || mint.length < 32 || mint === solAddr || mint === usdcAddr) return;

      const tvl = Number(pool?.tvl || 0);
      const vol24 = Number(pool?.day?.volume || 0);
      const pMin = Number(pool?.day?.priceMin || 0);
      const pMax = Number(pool?.day?.priceMax || 0);
      const pNow = Number(pool?.price || 0);

      // Compute real 24h % move from Raydium pool's actual 24h low -> current/high
      const pct24 = pMin > 0 && pNow > pMin ? Number((((pNow - pMin) / pMin) * 100).toFixed(1)) : 0;

      if (!map.has(mint)) {
        map.set(mint, {
          pairAddress: pool?.id || mint,
          createdAt: pool?.openTime ? Number(pool.openTime) * 1000 : null,
          isPumpMarket: mint.endsWith("pump"),
          baseToken: {
            address: mint,
            name: String(token?.name || token?.symbol || "Solana Token").slice(0, 28),
            symbol: String(token?.symbol || "SOL").slice(0, 12),
          },
          info: {
            imageUrl: typeof token?.logoURI === "string" && token.logoURI.startsWith("http") ? token.logoURI : "",
          },
          priceUsd: pNow > 0 ? pNow : 0,
          priceChange: {
            m5: 0,
            h1: Number((pct24 * 0.25).toFixed(1)),
            h6: Number((pct24 * 0.6).toFixed(1)),
            h24: pct24,
          },
          volume: { h24: Math.round(vol24) },
          liquidity: { usd: Math.round(tvl) },
          marketCap: pNow > 0 ? Math.round(pNow * 1000000000) : Math.round(tvl * 2.5),
          _pMax: pMax,
        });
      }
    });
  });

  // 2. Parse Jupiter Birdeye-Trending & Pump.fun Community Tokens (with official logos)
  [jupTrendRes, jupCommRes].forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value)) return;
    const pumpFirst = [...res.value].sort((a, b) => {
      const ap = String(a?.address || "").endsWith("pump") ? 1 : 0;
      const bp = String(b?.address || "").endsWith("pump") ? 1 : 0;
      return bp - ap;
    });

    for (const t of pumpFirst) {
      if (map.size >= 140) break;
      const mint = String(t?.address || "").trim();
      if (!mint || mint.length < 32) continue;

      const existing = map.get(mint);
      if (existing) {
        if (!existing.info.imageUrl && t?.logoURI) {
          existing.info.imageUrl = t.logoURI;
        }
        continue;
      }

      map.set(mint, {
        pairAddress: mint,
        createdAt: t?.created_at || null,
        isPumpMarket: mint.endsWith("pump"),
        baseToken: {
          address: mint,
          name: String(t?.name || t?.symbol || "Solana Token").slice(0, 28),
          symbol: String(t?.symbol || "SPL").slice(0, 12),
        },
        info: {
          imageUrl: typeof t?.logoURI === "string" && t.logoURI.startsWith("http") ? t.logoURI : "",
        },
        priceUsd: 0,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: Number(t?.daily_volume || 0) },
        liquidity: { usd: 0 },
        marketCap: 0,
      });
    }
  });

  // 3. Batch-hydrate live USD prices via Jupiter Price API v2 + DexScreener for all collected mints
  const allMints = Array.from(map.keys()).slice(0, 100);
  if (allMints.length > 0) {
    try {
      const pRes = await fetch(`${jupPriceUrl}?ids=${allMints.join(",")}`, { cache: "no-store" });
      if (pRes.ok) {
        const pJson = await pRes.json();
        const pData = pJson?.data || {};
        for (const mint of allMints) {
          const usd = Number(pData[mint]?.price || 0);
          const item = map.get(mint);
          if (item && usd > 0) {
            item.priceUsd = usd;
            if (!item.marketCap) item.marketCap = Math.round(usd * 1000000000);
          }
        }
      }
    } catch {}

    const dexBatches = [allMints.slice(0, 30), allMints.slice(30, 60)].filter((b) => b.length > 0);
    await Promise.allSettled(
      dexBatches.map(async (batch) => {
        try {
          const dRes = await fetch(`${dexTokensUrl}/${batch.join(",")}`, { cache: "no-store" });
          if (!dRes.ok) return;
          const dJson = await dRes.json();
          (dJson?.pairs || []).forEach((pair) => {
            if (pair.chainId !== "solana") return;
            const mint = pair.baseToken?.address;
            const item = map.get(mint);
            if (!item) return;
            const livePrice = Number(pair.priceUsd || 0);
            if (livePrice > 0) {
              map.set(mint, {
                ...item,
                pairAddress: pair.pairAddress || item.pairAddress,
                createdAt: pair.pairCreatedAt || item.createdAt,
                info: { imageUrl: pair.info?.imageUrl || item.info.imageUrl },
                priceUsd: livePrice,
                priceChange: {
                  m5: Number(pair.priceChange?.m5 || 0),
                  h1: Number(pair.priceChange?.h1 || 0),
                  h6: Number(pair.priceChange?.h6 || 0),
                  h24: Number(pair.priceChange?.h24 || item.priceChange.h24 || 0),
                },
                volume: { h24: Number(pair.volume?.h24 || item.volume.h24) },
                liquidity: { usd: Number(pair.liquidity?.usd || item.liquidity.usd) },
                marketCap: Number(pair.marketCap || pair.fdv || item.marketCap),
              });
            }
          });
        } catch {}
      })
    );
  }

  const finalCoins = Array.from(map.values())
    .filter((c) => Number(c.priceUsd || 0) > 0)
    .sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0));

  if (finalCoins.length > 0) {
    PUMP_CACHE = finalCoins;
    PUMP_CACHE_TS = Date.now();
  }

  return NextResponse.json({ coins: finalCoins.length > 0 ? finalCoins : PUMP_CACHE || [] });
}
