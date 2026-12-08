import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SERVER_SPARK_CACHE = new Map();

export async function POST(request) {
  try {
    const body = await request.json();
    const items = Array.isArray(body?.items) ? body.items.slice(0, 40) : [];
    if (items.length === 0) {
      return NextResponse.json({ sparks: {} });
    }

    const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
    const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
    const bnKlines = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";
    const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

    const sparks = {};
    const toFetch = [];

    for (const item of items) {
      const addr = String(item?.addr || "").trim();
      if (!addr) continue;
      const cached = SERVER_SPARK_CACHE.get(addr);
      if (cached && Date.now() - cached.ts < 300000) {
        sparks[addr] = cached.pts;
      } else {
        toFetch.push(item);
      }
    }

    // Batch-resolve missing Solana pool addresses via DexScreener first (1 single call for up to 30 mints!)
    const solMintsWithoutPool = toFetch
      .filter((x) => x.addr.length >= 32 && (!x.pair || x.pair === x.addr))
      .map((x) => x.addr)
      .slice(0, 30);

    const resolvedPools = new Map();
    if (solMintsWithoutPool.length > 0) {
      try {
        const dRes = await fetch(`${dexOrigin}/${solMintsWithoutPool.join(",")}`, { cache: "no-store" });
        if (dRes.ok) {
          const dJson = await dRes.json();
          (dJson?.pairs || []).forEach((p) => {
            if (p.chainId !== "solana") return;
            const m = p.baseToken?.address;
            if (m && p.pairAddress && !resolvedPools.has(m)) {
              resolvedPools.set(m, p.pairAddress);
            }
          });
        }
      } catch {}
    }

    // Fetch 24h candles in parallel across all uncached items
    await Promise.allSettled(
      toFetch.map(async (item) => {
        const addr = String(item.addr || "").trim();
        const sym = String(item.sym || "").toUpperCase();
        const pair = String(item.pair || "");

        // 1. Global Spot Coin -> Binance 1H Klines (24 candles)
        if (addr.length < 32) {
          const bnSym = pair.endsWith("USDT") ? pair : `${sym}USDT`;
          try {
            const kRes = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=1h&limit=24`, { cache: "no-store" });
            if (kRes.ok) {
              const rows = await kRes.json();
              if (Array.isArray(rows) && rows.length >= 4) {
                const closes = rows.map((r) => Number(r[4])).filter((v) => v > 0);
                if (closes.length >= 4) {
                  SERVER_SPARK_CACHE.set(addr, { pts: closes, ts: Date.now() });
                  sparks[addr] = closes;
                }
              }
            }
          } catch {}
          return;
        }

        // 2. Solana SPL Token -> GeckoTerminal 15m (with 1m fallback for brand-new pools)
        let pool = resolvedPools.get(addr) || (pair && pair !== addr ? pair : "");
        if (!pool) {
          try {
            const pRes = await fetch(`${gtOrigin}/tokens/${encodeURIComponent(addr)}/pools?page=1`, { headers: gtHeaders, cache: "no-store" });
            if (pRes.ok) {
              const pJson = await pRes.json();
              pool = pJson?.data?.[0]?.attributes?.address || "";
            }
          } catch {}
        }

        if (!pool || pool === addr) return;

        try {
          let oRes = await fetch(
            `${gtOrigin}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=15&limit=48`,
            { headers: gtHeaders, cache: "no-store" }
          );
          let rows = oRes.ok ? (await oRes.json())?.data?.attributes?.ohlcv_list || [] : [];

          if (rows.length < 5) {
            const oRes1m = await fetch(
              `${gtOrigin}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=1&limit=48`,
              { headers: gtHeaders, cache: "no-store" }
            );
            if (oRes1m.ok) {
              rows = (await oRes1m.json())?.data?.attributes?.ohlcv_list || [];
            }
          }

          if (rows.length >= 4) {
            const closes = rows
              .slice()
              .reverse()
              .map((r) => Number(r[4]))
              .filter((v) => v > 0);
            if (closes.length >= 4) {
              SERVER_SPARK_CACHE.set(addr, { pts: closes, ts: Date.now() });
              sparks[addr] = closes;
            }
          }
        } catch {}
      })
    );

    return NextResponse.json({ sparks });
  } catch {
    return NextResponse.json({ sparks: {} });
  }
}
