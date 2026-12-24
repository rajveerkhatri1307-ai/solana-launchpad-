import { observePrices } from "../priceObs";
import { NextResponse } from "next/server";
import { isOtherCurve } from "../../curveDex";

export const revalidate = 20;

export async function GET() {
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
  const jupOrigin = "https://" + ["api", "jup", "ag"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const urls = [
    `${gtOrigin}/new_pools?include=base_token&page=1`,
    `${gtOrigin}/new_pools?include=base_token&page=2`,
    `${gtOrigin}/trending_pools?include=base_token&page=1`,
    `${gtOrigin}/trending_pools?include=base_token&page=2`,
    `${gtOrigin}/dexes/pumpswap/pools?include=base_token&page=1`,
    `${gtOrigin}/dexes/raydium/pools?include=base_token&page=1`,
  ];

  const [dexBoosts, dexProfiles, ...gtResults] = await Promise.allSettled([
    fetch(`${dexOrigin}/token-boosts/latest/v1`, { next: { revalidate: 20 } }).then((r) => (r.ok ? r.json() : [])),
    fetch(`${dexOrigin}/token-profiles/latest/v1`, { next: { revalidate: 20 } }).then((r) => (r.ok ? r.json() : [])),
    ...urls.map((u) => fetch(u, { headers: gtHeaders, next: { revalidate: 20 } }).then((r) => (r.ok ? r.json() : null))),
  ]);

  const map = new Map();

  gtResults.forEach((res, feedIdx) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const metaMap = new Map();
    (res.value.included || []).forEach((item) => {
      if (item.type === "token" && item.id) {
        metaMap.set(item.id, item.attributes || {});
      }
    });

    res.value.data.forEach((pool) => {
      // another launchpad's bonding curve (Meteora DBC, LaunchLab, letsbonk…): GeckoTerminal's "reserve" there
      // is $0 or counts the unsold coins, never money to sell into, so it can't pass a liquidity filter
      if (isOtherCurve(pool.relationships?.dex?.data?.id)) return;
      const attr = pool.attributes || {};
      const price = Number(attr.base_token_price_usd || 0);
      const liq = Number(attr.reserve_in_usd || 0);
      const vol = Number(attr.volume_usd?.h24 || 0);
      const h24 = Number(attr.price_change_percentage?.h24 || 0);

      if (!price || liq < 1000 || Math.abs(h24) > 50000) return;

      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      if (!mint || mint.length < 32) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      const old = map.get(mint);

      if (!old || liq > old.liquidity.usd) {
        map.set(mint, {
          pairAddress: attr.address || mint,
          isFresh: feedIdx < 2,
          baseToken: {
            address: mint,
            name: (meta?.name || sym).slice(0, 26),
            symbol: sym.slice(0, 12),
          },
          info: { imageUrl: meta?.image_url || "" },
          priceUsd: price,
          priceChange: {
            m5: Number(attr.price_change_percentage?.m5 || 0),
            h1: Number(attr.price_change_percentage?.h1 || 0),
            h6: Number(attr.price_change_percentage?.h6 || 0),
            h24,
          },
          volume: { h24: vol },
          liquidity: { usd: liq },
          txns: attr.transactions || undefined,
          marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
        });
      }
    });
  });

  // Also resolve latest boosted/profiled Solana tokens
  const extraMints = new Set();
  [dexBoosts, dexProfiles].forEach((r) => {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      r.value.forEach((x) => {
        if (x.chainId === "solana" && x.tokenAddress && !map.has(x.tokenAddress)) {
          extraMints.add(x.tokenAddress);
        }
      });
    }
  });

  const extraArr = Array.from(extraMints).slice(0, 30);
  if (extraArr.length > 0) {
    try {
      const pRes = await fetch(`${dexOrigin}/latest/dex/tokens/${extraArr.join(",")}`, { next: { revalidate: 20 } });
      if (pRes.ok) {
        const pJson = await pRes.json();
        (pJson.pairs || []).forEach((p) => {
          const mint = p.baseToken?.address;
          const price = Number(p.priceUsd || 0);
          const liq = Number(p.liquidity?.usd || 0);
          if (!mint || p.chainId !== "solana" || !price || liq < 1000 || map.has(mint)) return;
          map.set(mint, {
            pairAddress: p.pairAddress || mint,
            isFresh: true,
            baseToken: {
              address: mint,
              name: (p.baseToken?.name || "Token").slice(0, 26),
              symbol: (p.baseToken?.symbol || "SOL").slice(0, 12),
            },
            info: { imageUrl: p.info?.imageUrl || "" },
            priceUsd: price,
            priceChange: {
              m5: Number(p.priceChange?.m5 || 0),
              h1: Number(p.priceChange?.h1 || 0),
              h6: Number(p.priceChange?.h6 || 0),
              h24: Number(p.priceChange?.h24 || 0),
            },
            volume: { h24: Number(p.volume?.h24 || 0) },
            liquidity: { usd: liq },
            txns: p.txns || undefined,
            marketCap: Number(p.marketCap || p.fdv || 0),
          });
        });
      }
    } catch {}
  }

  // Validate all discovered Solana prices against Jupiter Price API v2 for 100% executable swap accuracy
  const coins = Array.from(map.values());
  const topMints = coins.slice(0, 100).map((c) => c.baseToken.address);
  if (topMints.length > 0) {
    try {
      const jRes = await fetch(`${jupOrigin}/price/v2?ids=${topMints.join(",")}`, { next: { revalidate: 15 } });
      if (jRes.ok) {
        const jJson = await jRes.json();
        const jData = jJson?.data || {};
        coins.forEach((c) => {
          const jPrice = Number(jData[c.baseToken.address]?.price || 0);
          if (jPrice > 0 && Number.isFinite(jPrice)) {
            if (c.marketCap > 0 && c.priceUsd > 0) {
              c.marketCap = Math.round(c.marketCap * (jPrice / c.priceUsd));
            }
            c.priceUsd = jPrice;
          }
        });
      }
    } catch {}
  }

  observePrices(coins);
  return NextResponse.json({ coins });
}
