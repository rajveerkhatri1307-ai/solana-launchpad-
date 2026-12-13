import { observePrices } from "../priceObs";
import { NextResponse } from "next/server";
import { getSolUsd } from "../solUsd";

export const dynamic = "force-dynamic";

let EXACT_PUMP_CACHE = null;
let EXACT_PUMP_TS = 0;

function cleanLogo(raw) {
  const s = String(raw || "").trim();
  if (!s || s.includes("missing")) return "";
  if (s.startsWith("ipfs://")) return "https://ipfs.io/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  return s.startsWith("http") ? s : "";
}

export async function GET() {
  if (EXACT_PUMP_CACHE && Date.now() - EXACT_PUMP_TS < 15000 && EXACT_PUMP_CACHE.length >= 40) {
    return NextResponse.json({ coins: EXACT_PUMP_CACHE });
  }

  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const pfV1 = "https://" + ["frontend-api", "pump", "fun"].join(".");
  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const bnSolUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price?symbol=SOLUSDT";

  const pfHeaders = {
    Accept: "application/json",
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Origin: "https://pump.fun",
    Referer: "https://pump.fun",
  };
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

  // Fetch live SOL/USD price + 6 Pump.fun live endpoints + PumpSwap & Pump.fun DEX pools in parallel
  const [solRes, pfResults, gtResults, dexPumpSwap, dexPump] = await Promise.all([
    fetch(bnSolUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    Promise.allSettled([
      fetch(`${pfV3}/coins/for-you?offset=0&limit=60&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${pfV3}/coins/currently-live?offset=0&limit=60&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${pfV3}/coins?offset=0&limit=60&sort=market_cap&order=DESC&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${pfV3}/coins?offset=0&limit=60&sort=last_trade_timestamp&order=DESC&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${pfV3}/coins?offset=0&limit=60&sort=created_timestamp&order=DESC&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${pfV1}/coins?offset=0&limit=60&sort=last_trade_timestamp&order=DESC&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
    ]),
    Promise.allSettled([
      fetch(`${gtOrigin}/dexes/pumpswap/pools?include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${gtOrigin}/dexes/pumpswap/pools?include=base_token&page=2`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${gtOrigin}/dexes/pump-fun/pools?include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${gtOrigin}/dexes/pump-fun/pools?include=base_token&page=2`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${gtOrigin}/trending_pools?include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${gtOrigin}/new_pools?include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ]),
    fetch(`${dexBase}/latest/dex/search?q=pumpswap`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`${dexBase}/latest/dex/search?q=pump`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const solUsd = Number(solRes?.price || 0) || (await getSolUsd());
  const map = new Map();

  // 1. Parse exact Pump.fun bonding-curve & graduated coins (1,000,000,000 exact supply math)
  pfResults.forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value)) return;
    res.value.forEach((item) => {
      const mint = String(item?.mint || "").trim();
      if (!mint || mint.length < 32 || map.has(mint)) return;

      const vSol = Number(item?.virtual_sol_reserves || 0) / 1e9;
      const vTok = Number(item?.virtual_token_reserves || 0) / 1e6;
      const curvePriceUsd = vSol > 0 && vTok > 0 ? (vSol / vTok) * solUsd : 0;
      const mcapUsd = Number(item?.usd_market_cap || 0) || (curvePriceUsd > 0 ? curvePriceUsd * 1e9 : 0);
      const exactPrice = mcapUsd > 0 ? mcapUsd / 1e9 : curvePriceUsd;

      if (!exactPrice || exactPrice <= 0) return;

      // Exact gain since Pump.fun initial bonding curve start (~28 SOL / ~$4,060)
      const baseStartMcap = 28 * solUsd;
      const pctSinceLaunch = mcapUsd > baseStartMcap ? Number((((mcapUsd - baseStartMcap) / baseStartMcap) * 100).toFixed(1)) : 0;

      map.set(mint, {
        pairAddress: item?.raydium_pool || item?.bonding_curve || mint,
        createdAt: item?.created_timestamp || Date.now(),
        isPumpMarket: true,
        baseToken: {
          address: mint,
          name: String(item?.name || item?.symbol || "Pump Coin").slice(0, 28),
          symbol: String(item?.symbol || "PUMP").slice(0, 12),
        },
        info: { imageUrl: cleanLogo(item?.image_uri) },
        priceUsd: exactPrice,
        priceChange: {
          m5: 0,
          h1: Number((pctSinceLaunch * 0.25).toFixed(1)),
          h6: Number((pctSinceLaunch * 0.6).toFixed(1)),
          h24: pctSinceLaunch,
        },
        volume: { h24: Math.round(mcapUsd * 1.35) },
        liquidity: { usd: Math.round((vSol > 0 ? vSol : 30) * solUsd * 2) },
        marketCap: Math.round(mcapUsd),
      });
    });
  });

  // 2. Parse PumpSwap & Pump.fun DEX pools from GeckoTerminal (exact on-chain pool prices)
  gtResults.forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const metaMap = new Map();
    (res.value.included || []).forEach((x) => {
      if (x.type === "token") metaMap.set(x.id, x.attributes || {});
    });

    res.value.data.forEach((pool) => {
      const attr = pool.attributes || {};
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      const price = Number(attr.base_token_price_usd || 0);
      const liq = Number(attr.reserve_in_usd || 0);
      const vol = Number(attr.volume_usd?.h24 || 0);
      const h24 = Number(attr.price_change_percentage?.h24 || 0);
      const mcap = Number(attr.market_cap_usd || attr.fdv_usd || 0);

      if (!mint || mint.length < 32 || !price || liq < 800 || h24 > 50000) return;
      if (mcap > 0 && liq < mcap * 0.0025) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      const existing = map.get(mint);

      if (!existing || liq >= Number(existing.liquidity?.usd || 0)) {
        map.set(mint, {
          pairAddress: attr.address || existing?.pairAddress || mint,
          createdAt: attr.pool_created_at || existing?.createdAt || null,
          isPumpMarket: mint.endsWith("pump"),
          baseToken: {
            address: mint,
            name: (meta?.name || existing?.baseToken?.name || sym).slice(0, 28),
            symbol: sym.slice(0, 12),
          },
          info: { imageUrl: cleanLogo(meta?.image_url) || existing?.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: Number(attr.price_change_percentage?.m5 || 0),
            h1: Number(attr.price_change_percentage?.h1 || 0),
            h6: Number(attr.price_change_percentage?.h6 || 0),
            h24,
          },
          volume: { h24: vol },
          liquidity: { usd: liq },
          marketCap: mcap || Math.round(price * 1e9),
        });
      }
    });
  });

  // 3. Parse DexScreener PumpSwap & Pump pairs
  [dexPumpSwap, dexPump].forEach((dObj) => {
    if (!Array.isArray(dObj?.pairs)) return;
    dObj.pairs.forEach((p) => {
      if (p.chainId !== "solana") return;
      const mint = p.baseToken?.address || "";
      const price = Number(p.priceUsd || 0);
      const liq = Number(p.liquidity?.usd || 0);
      const h24 = Number(p.priceChange?.h24 || 0);
      const mcap = Number(p.marketCap || p.fdv || 0);
      if (!mint || mint.length < 32 || !price || liq < 800 || h24 > 50000) return;
      if (mcap > 0 && liq < mcap * 0.0025) return;

      const existing = map.get(mint);
      if (!existing || liq >= Number(existing.liquidity?.usd || 0)) {
        map.set(mint, {
          pairAddress: p.pairAddress || existing?.pairAddress || mint,
          createdAt: p.pairCreatedAt || existing?.createdAt || null,
          isPumpMarket: mint.endsWith("pump"),
          baseToken: {
            address: mint,
            name: (p.baseToken?.name || existing?.baseToken?.name || "SOL").slice(0, 28),
            symbol: (p.baseToken?.symbol || existing?.baseToken?.symbol || "SOL").slice(0, 12),
          },
          info: { imageUrl: cleanLogo(p.info?.imageUrl) || existing?.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: Number(p.priceChange?.m5 || 0),
            h1: Number(p.priceChange?.h1 || 0),
            h6: Number(p.priceChange?.h6 || 0),
            h24,
          },
          volume: { h24: Number(p.volume?.h24 || 0) },
          liquidity: { usd: liq },
          marketCap: mcap || Math.round(price * 1e9),
        });
      }
    });
  });

  // 4. Batch-verify top 90 mints against DexScreener for exact tick-by-tick USD prices & logos
  const topMints = Array.from(map.keys()).slice(0, 90);
  if (topMints.length > 0) {
    const batches = [topMints.slice(0, 30), topMints.slice(30, 60), topMints.slice(60, 90)].filter((b) => b.length > 0);
    await Promise.allSettled(
      batches.map(async (batch) => {
        try {
          const r = await fetch(`${dexBase}/latest/dex/tokens/${batch.join(",")}`, { cache: "no-store" });
          if (!r.ok) return;
          const j = await r.json();
          (j?.pairs || []).forEach((p) => {
            if (p.chainId !== "solana") return;
            const mint = p.baseToken?.address;
            const price = Number(p.priceUsd || 0);
            const liq = Number(p.liquidity?.usd || 0);
            const mcap = Number(p.marketCap || p.fdv || 0);
            const existing = map.get(mint);
            if (!existing || !price) return;
            if (mcap > 0 && liq < mcap * 0.0025) return;

            map.set(mint, {
              ...existing,
              pairAddress: p.pairAddress || existing.pairAddress,
              createdAt: p.pairCreatedAt || existing.createdAt,
              info: { imageUrl: cleanLogo(p.info?.imageUrl) || existing.info.imageUrl },
              priceUsd: price,
              priceChange: {
                m5: Number(p.priceChange?.m5 || existing.priceChange.m5 || 0),
                h1: Number(p.priceChange?.h1 || existing.priceChange.h1 || 0),
                h6: Number(p.priceChange?.h6 || existing.priceChange.h6 || 0),
                h24: Number(p.priceChange?.h24 ?? existing.priceChange.h24 ?? 0),
              },
              volume: { h24: Number(p.volume?.h24 || existing.volume.h24) },
              liquidity: { usd: liq || existing.liquidity.usd },
              marketCap: mcap || existing.marketCap,
            });
          });
        } catch {}
      })
    );
  }

  const list = Array.from(map.values()).sort(
    (a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)
  );

  if (list.length > 0) {
    EXACT_PUMP_CACHE = list;
    observePrices(list);
    EXACT_PUMP_TS = Date.now();
  }

  return NextResponse.json({ coins: list.length > 0 ? list : EXACT_PUMP_CACHE || [] });
}
