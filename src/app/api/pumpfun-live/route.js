import { observePrices } from "../priceObs";
import { NextResponse } from "next/server";
import { isGenuine } from "../../coinQuality";

export const dynamic = "force-dynamic";

let GAINERS_CACHE = null;
let GAINERS_CACHE_TS = 0;

function normalizeLogoUrl(raw) {
  const s = String(raw || "").trim();
  if (!s || s.includes("missing")) return "";
  if (s.startsWith("ipfs://")) {
    return "https://ipfs.io/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  }
  return s.startsWith("http") ? s : "";
}

// A source's figure, or null when it has none (never a made-up 0)
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

async function freshList() {
  if (GAINERS_CACHE && Date.now() - GAINERS_CACHE_TS < 25000 && GAINERS_CACHE.length >= 60) {
    return NextResponse.json({ coins: GAINERS_CACHE });
  }

  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

  // Directly query PumpSwap DEX, Pump.fun DEX, Trending Pools, Newly Generated Daily Pools, and Top 24H Gainers
  const gtUrls = [
    `${gtOrigin}/dexes/pumpswap/pools?include=base_token&page=1`,
    `${gtOrigin}/dexes/pumpswap/pools?include=base_token&page=2`,
    `${gtOrigin}/dexes/pumpswap/pools?include=base_token&page=3`,
    `${gtOrigin}/dexes/pump-fun/pools?include=base_token&page=1`,
    `${gtOrigin}/dexes/pump-fun/pools?include=base_token&page=2`,
    `${gtOrigin}/trending_pools?include=base_token&page=1`,
    `${gtOrigin}/trending_pools?include=base_token&page=2`,
    `${gtOrigin}/new_pools?include=base_token&page=1`,
    `${gtOrigin}/new_pools?include=base_token&page=2`,
    `${gtOrigin}/new_pools?include=base_token&page=3`,
    // GeckoTerminal no longer sorts by price change; the most-traded pools are where real runners are
    `${gtOrigin}/pools?sort=h24_volume_usd_desc&include=base_token&page=1`,
    `${gtOrigin}/pools?sort=h24_volume_usd_desc&include=base_token&page=2`,
    `${gtOrigin}/pools?sort=h24_tx_count_desc&include=base_token&page=1`,
  ];

  const dexQueries = [
    "pumpswap", "pump", "raydium", "meteora", "bonk", "pepe",
    "doge", "inu", "cat", "ai", "moon", "wif",
    "trump", "elon", "chad", "frog", "baby", "king",
    "gold", "ape", "wojak", "based", "meme", "sol",
  ];

  const feed = (path) => fetch(`${dexBase}/${path}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const [gtResults, dexResults, boostsRes, profilesRes, boostsNew, adsRes, ctoRes] = await Promise.all([
    Promise.allSettled(
      gtUrls.map((u) =>
        fetch(u, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      )
    ),
    Promise.allSettled(
      dexQueries.map((q) =>
        fetch(`${dexBase}/latest/dex/search?q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        )
      )
    ),
    fetch(`${dexBase}/token-boosts/top/v1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch(`${dexBase}/token-profiles/latest/v1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    feed("token-boosts/latest/v1"),
    feed("ads/latest/v1"),
    feed("community-takeovers/latest/v1"),
  ]);

  const map = new Map();

  // 1. Parse all PumpSwap, Pump.fun, Trending, New Daily Pools & Top 24H Gainers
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
      const gtDex = pool.relationships?.dex?.data?.id || "";
      const price = Number(attr.base_token_price_usd || 0);
      const liq = Number(attr.reserve_in_usd || 0);
      const vol = Number(attr.volume_usd?.h24 || 0);
      const h24 = num(attr.price_change_percentage?.h24);
      const mcap = Number(attr.market_cap_usd || attr.fdv_usd || 0);

      if (!mint || mint.length < 32 || !(price > 0)) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      const existing = map.get(mint);
      if (!existing || liq >= Number(existing.liquidity?.usd || 0)) {
        map.set(mint, {
          dexId: gtDex === "pump-fun" ? "pumpfun" : gtDex,
          onCurve: gtDex === "pump-fun",
          pairAddress: attr.address || existing?.pairAddress || mint,
          createdAt: attr.pool_created_at || existing?.createdAt || null,
          isPumpMarket: mint.endsWith("pump"),
          baseToken: {
            address: mint,
            name: (meta?.name || existing?.baseToken?.name || sym).slice(0, 28),
            symbol: sym.slice(0, 12),
          },
          info: { imageUrl: normalizeLogoUrl(meta?.image_url) || existing?.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: num(attr.price_change_percentage?.m5),
            h1: num(attr.price_change_percentage?.h1),
            h6: num(attr.price_change_percentage?.h6),
            h24,
          },
          volume: { h24: vol, h1: num(attr.volume_usd?.h1) },
          liquidity: { usd: liq },
          txns: attr.transactions || undefined,
          marketCap: mcap,
        });
      }
    });
  });

  // 2. Parse DexScreener PumpSwap & Solana Pairs
  const upsertPair = (p) => {
    if (!p || p.chainId !== "solana") return;
    const mint = p.baseToken?.address || "";
    const price = Number(p.priceUsd || 0);
    const liq = Number(p.liquidity?.usd || 0);
    const vol = Number(p.volume?.h24 || 0);
    const h24 = num(p.priceChange?.h24);
    const mcap = Number(p.marketCap || p.fdv || 0);

    if (!mint || mint.length < 32 || !(price > 0)) return;

    const existing = map.get(mint);
    if (!existing || liq >= Number(existing.liquidity?.usd || 0)) {
      map.set(mint, {
        dexId: p.dexId || null,
        onCurve: p.dexId === "pumpfun",
        pairAddress: p.pairAddress || existing?.pairAddress || mint,
        createdAt: p.pairCreatedAt || existing?.createdAt || null,
        isPumpMarket: mint.endsWith("pump"),
        baseToken: {
          address: mint,
          name: (p.baseToken?.name || existing?.baseToken?.name || "SOL").slice(0, 28),
          symbol: (p.baseToken?.symbol || existing?.baseToken?.symbol || "SOL").slice(0, 12),
        },
        info: { imageUrl: normalizeLogoUrl(p.info?.imageUrl) || existing?.info?.imageUrl || "" },
        priceUsd: price,
        priceChange: {
          m5: num(p.priceChange?.m5),
          h1: num(p.priceChange?.h1),
          h6: num(p.priceChange?.h6),
          h24,
        },
        volume: { h24: vol },
        liquidity: { usd: liq },
        txns: p.txns || undefined,
        marketCap: mcap,
      });
    }
  };

  dexResults.forEach((res) => {
    if (res.status === "fulfilled" && Array.isArray(res.value?.pairs)) {
      res.value.pairs.forEach(upsertPair);
    }
  });

  // 3. Batch-verify top gainers + latest boosted & newly profiled Pump.fun tokens via DexScreener
  const preSorted = Array.from(map.values())
    .sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0))
    .slice(0, 60)
    .map((c) => c.baseToken.address);

  const boostMints = [boostsRes, profilesRes, boostsNew, adsRes, ctoRes]
    .flatMap((x) => (Array.isArray(x) ? x : []))
    .filter((x) => x?.chainId === "solana" && x?.tokenAddress)
    .map((x) => x.tokenAddress);

  const verifyMints = Array.from(new Set([...boostMints, ...preSorted])).slice(0, 150);

  if (verifyMints.length > 0) {
    const batches = [];
    for (let i = 0; i < verifyMints.length; i += 30) batches.push(verifyMints.slice(i, i + 30));

    await Promise.allSettled(
      batches.map(async (batch) => {
        try {
          const r = await fetch(`${dexBase}/latest/dex/tokens/${batch.join(",")}`, { cache: "no-store" });
          if (r.ok) {
            const j = await r.json();
            (j?.pairs || []).forEach(upsertPair);
          }
        } catch {}
      })
    );
  }

  const list = Array.from(map.values()).filter(isGenuine).sort(
    (a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)
  );

  if (list.length > 0) {
    GAINERS_CACHE = list;
    observePrices(list);
    GAINERS_CACHE_TS = Date.now();
  }

  return NextResponse.json({ coins: list.length > 0 ? list : GAINERS_CACHE || [] });
}

// Stale-while-revalidate: visitors always get the last list at once; a refresh runs in the
// background when it is older than 15 s (a refresh can take seconds when sources are slow)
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
    if (Date.now() - SWR.ts > 15000) refreshList();
    return NextResponse.json(SWR.body);
  }
  await refreshList();
  return NextResponse.json(SWR.body || { coins: [] });
}
