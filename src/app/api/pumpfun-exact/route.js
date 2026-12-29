import { observePrices } from "../priceObs";
import { withCheckedChanges, soundPrices } from "../priceBot";
import { oddQuote } from "../../feedTruth";
import { keepList } from "../firstScreen";
import { NextResponse } from "next/server";
import { applyCurveTruth } from "../curveState";
import { getSolUsd } from "../solUsd";
import { curveFigures, isGenuine } from "../../coinQuality";
import { isOtherCurve } from "../../curveDex";

export const dynamic = "force-dynamic";

let EXACT_PUMP_CACHE = null;
let EXACT_PUMP_TS = 0;

function cleanLogo(raw) {
  const s = String(raw || "").trim();
  if (!s || s.includes("missing")) return "";
  if (s.startsWith("ipfs://")) return "https://gateway.pinata.cloud/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  return s.startsWith("http") ? s : "";
}

async function freshList() {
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

      // pump.fun's own live figures for the coin (24h change in basis points, USD volume,
      // canonical pool liquidity). Missing ones stay null; never estimated.
      const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
      const graduated = Boolean(item?.complete);
      const vSol = Number(item?.virtual_sol_reserves || 0) / 1e9;
      const vTok = Number(item?.virtual_token_reserves || 0) / 1e6;
      const createdMs = Number(item?.created_timestamp || 0) || null;
      const f = graduated ? null : curveFigures({ vSol, vTok, realSol: 0, solUsd });
      const mcapUsd = num(item?.usd_market_cap) ?? num(item?.market_cap_usd) ?? f?.mcap ?? 0;
      const supply = num(item?.total_supply) ? Number(item.total_supply) / 10 ** Number(item?.base_decimals ?? 6) : 1e9;
      const price = num(item?.price_usd) || f?.priceUsd || (mcapUsd > 0 && supply > 0 ? mcapUsd / supply : 0);
      if (!price || price <= 0) return;
      const bps = num(item?.price_change_24h_bps);
      const liqUsd = num(item?.canonical_pool_liquidity_usd);

      map.set(mint, {
        pairAddress: item?.pool_address || item?.raydium_pool || item?.bonding_curve || mint,
        createdAt: createdMs,
        // pump.fun's figures are the coin's own, from its first trade (curve and pools): a coin younger
        // than a window gets its real change since launch for it (gateByAge keeps it, the table tags it)
        lifeStart: true,
        isPumpMarket: true,
        onCurve: !graduated,
        baseToken: {
          address: mint,
          name: String(item?.name || item?.symbol || "Pump Coin").slice(0, 28),
          symbol: String(item?.symbol || "PUMP").slice(0, 12),
        },
        info: { imageUrl: cleanLogo(item?.image_uri) },
        priceUsd: price,
        priceChange: { m5: null, h1: null, h6: null, h24: bps != null ? Number((bps / 100).toFixed(2)) : null },
        volume: { h24: num(item?.volume_24h_usd) },
        liquidity: { usd: liqUsd != null && liqUsd >= 1 ? Math.round(liqUsd) : null },
        marketCap: Math.round(mcapUsd),
        // pump.fun's own all-time-high market cap (USD), for the table's ATH bar
        athMcap: num(item?.ath_market_cap) != null && num(item?.ath_market_cap) > 0 ? Math.round(Number(item.ath_market_cap)) : null,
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
      // another launchpad's bonding curve: GeckoTerminal's "reserve" there is $0 or the unsold coins, no liquidity
      const otherCurve = isOtherCurve(pool.relationships?.dex?.data?.id);
      const liq = otherCurve ? 0 : Number(attr.reserve_in_usd || 0);
      const vol = Number(attr.volume_usd?.h24 || 0);
      const h24 = Number(attr.price_change_percentage?.h24 || 0);
      const mcap = Number(attr.market_cap_usd || attr.fdv_usd || 0);

      if (!mint || mint.length < 32 || !price) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      const existing = map.get(mint);

      if (!existing || liq >= Number(existing.liquidity?.usd || 0)) {
        map.set(mint, {
          pairAddress: attr.address || existing?.pairAddress || mint,
          createdAt: attr.pool_created_at || existing?.createdAt || null,
          isPumpMarket: mint.endsWith("pump"),
          onCurve: otherCurve,
          baseToken: {
            address: mint,
            name: (meta?.name || existing?.baseToken?.name || sym).slice(0, 28),
            symbol: sym.slice(0, 12),
          },
          info: { imageUrl: cleanLogo(meta?.image_url) || existing?.info?.imageUrl || "" },
          priceUsd: price,
          odd: oddQuote(pool) || undefined, // its dollar price is checked against Jupiter's (soundPrices)
          priceChange: {
            m5: Number(attr.price_change_percentage?.m5 || 0),
            h1: Number(attr.price_change_percentage?.h1 || 0),
            h6: Number(attr.price_change_percentage?.h6 || 0),
            h24,
          },
          volume: { h24: vol },
          liquidity: { usd: liq },
          txns: attr.transactions || undefined,
          marketCap: mcap || (mint.endsWith("pump") ? Math.round(price * 1e9) : 0), // pump.fun supply is 1B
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
      if (!mint || mint.length < 32 || !price) return;

      const existing = map.get(mint);
      if (!existing || liq >= Number(existing.liquidity?.usd || 0)) {
        map.set(mint, {
          pairAddress: p.pairAddress || existing?.pairAddress || mint,
          createdAt: p.pairCreatedAt || existing?.createdAt || null,
          isPumpMarket: mint.endsWith("pump"),
          onCurve: false,
          baseToken: {
            address: mint,
            name: (p.baseToken?.name || existing?.baseToken?.name || "SOL").slice(0, 28),
            symbol: (p.baseToken?.symbol || existing?.baseToken?.symbol || "SOL").slice(0, 12),
          },
          info: { imageUrl: cleanLogo(p.info?.imageUrl) || existing?.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: p.priceChange?.m5 ?? null, // missing stays null ("—"), never 0
            h1: p.priceChange?.h1 ?? null,
            h6: p.priceChange?.h6 ?? null,
            h24,
          },
          volume: { h24: Number(p.volume?.h24 || 0), h1: p.volume?.h1 ?? null },
          liquidity: { usd: liq },
          txns: p.txns || undefined,
          marketCap: mcap || (mint.endsWith("pump") ? Math.round(price * 1e9) : 0), // pump.fun supply is 1B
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
          const best = new Map(); // deepest pool per token
          (j?.pairs || []).forEach((p) => {
            if (p.chainId !== "solana" || !(Number(p.priceUsd) > 0)) return;
            const m = p.baseToken?.address;
            if (!best.has(m) || Number(p.liquidity?.usd || 0) > Number(best.get(m).liquidity?.usd || 0)) best.set(m, p);
          });
          best.forEach((p, mint) => {
            const price = Number(p.priceUsd || 0);
            const liq = Number(p.liquidity?.usd || 0);
            const mcap = Number(p.marketCap || p.fdv || 0);
            const existing = map.get(mint);
            if (!existing || !price) return;
            const onCurve = p.dexId === "pumpfun" || isOtherCurve(p.dexId);

            map.set(mint, {
              ...existing,
              pairAddress: p.pairAddress || existing.pairAddress,
              createdAt: p.pairCreatedAt || existing.createdAt,
              info: { imageUrl: cleanLogo(p.info?.imageUrl) || existing.info.imageUrl },
              priceUsd: price,
              onCurve,
              // DexScreener's own figures for this pool (null where it has none)
              priceChange: {
                m5: p.priceChange?.m5 ?? null,
                h1: p.priceChange?.h1 ?? null,
                h6: p.priceChange?.h6 ?? null,
                h24: p.priceChange?.h24 ?? existing.priceChange.h24 ?? null,
              },
              volume: { h24: p.volume?.h24 ?? null, h1: p.volume?.h1 ?? null },
              liquidity: { usd: liq || existing.liquidity.usd || null },
              txns: p.txns || undefined,
              marketCap: mcap || existing.marketCap,
            });
          });
        } catch {}
      })
    );
  }

  const list = withCheckedChanges((await applyCurveTruth(await soundPrices(Array.from(map.values())))).filter(isGenuine)).sort(
    (a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)
  );

  if (list.length > 0) {
    EXACT_PUMP_CACHE = list;
    observePrices(list);
    keepList("exact", list);
    EXACT_PUMP_TS = Date.now();
  }

  return NextResponse.json({ coins: list.length > 0 ? list : EXACT_PUMP_CACHE || [] });
}

// Stale-while-revalidate: visitors always get the last list at once; a refresh runs in the
// background when it is older than 15 s (a refresh can take seconds when sources are slow); a list
// older than 2 min waits up to 4 s for the fresh one
const SWR = { body: null, ts: 0, inflight: null };
function refreshList() {
  if (!SWR.inflight) {
    SWR.inflight = freshList()
      .then(async (res) => {
        try {
          const j = await res.json();
          if (Array.isArray(j?.coins) && j.coins.length) {
            SWR.body = j;
            SWR.ts = Date.now();
          }
        } catch {}
      })
      .catch(() => {})
      .finally(() => {
        SWR.inflight = null;
      });
  }
  return SWR.inflight;
}

export async function GET() {
  if (SWR.body) {
    const age = Date.now() - SWR.ts;
    if (age > 15000) {
      const job = refreshList();
      // after a quiet spell (no visitors for 2+ min) the kept list's prices are old: wait up to 4 s for
      // the fresh one rather than show them
      if (age > 120000) await Promise.race([job, new Promise((r) => setTimeout(r, 4000))]);
    }
    return NextResponse.json(SWR.body);
  }
  await refreshList();
  return NextResponse.json(SWR.body || { coins: [] });
}
