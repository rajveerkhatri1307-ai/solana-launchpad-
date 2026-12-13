import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SERVER_SPARK_CACHE = new Map();
const DAY_SEC = 86400;

// Real closes from the last 24h only, oldest -> newest
function last24hCloses(rows) {
  const cutoff = Math.floor(Date.now() / 1000) - DAY_SEC;
  return rows
    .filter((r) => r.t >= cutoff && r.c > 0 && Number.isFinite(r.c))
    .sort((a, b) => a.t - b.t)
    .map((r) => r.c);
}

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

    // Batch-resolve pool addresses via DexScreener for all Solana mints
    const solMints = toFetch.filter((x) => x.addr.length >= 32).map((x) => x.addr).slice(0, 30);
    const resolvedPools = new Map();

    if (solMints.length > 0) {
      try {
        const dRes = await fetch(`${dexOrigin}/${solMints.join(",")}`, { cache: "no-store" });
        if (dRes.ok) {
          const dJson = await dRes.json();
          const bestLiq = new Map();
          (dJson?.pairs || []).forEach((p) => {
            if (p.chainId !== "solana") return;
            const m = p.baseToken?.address;
            const liq = Number(p.liquidity?.usd || 0);
            if (m && p.pairAddress && liq >= (bestLiq.get(m) || 0)) {
              bestLiq.set(m, liq);
              resolvedPools.set(m, p.pairAddress);
            }
          });
        }
      } catch {}
    }

    // Fetch candles in small paced groups of 6 so GeckoTerminal never rate-limits
    for (let i = 0; i < toFetch.length; i += 6) {
      const batch = toFetch.slice(i, i + 6);
      await Promise.allSettled(
        batch.map(async (item) => {
          const addr = String(item.addr || "").trim();
          const sym = String(item.sym || "").toUpperCase();
          const pair = String(item.pair || "");

          // 1. Global Spot Coin -> Binance 1H Klines
          if (addr.length < 32) {
            const bnSym = pair.endsWith("USDT") ? pair : `${sym}USDT`;
            try {
              const kRes = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=15m&limit=96`, { cache: "no-store" });
              if (kRes.ok) {
                const rows = await kRes.json();
                if (Array.isArray(rows) && rows.length >= 4) {
                  const closes = last24hCloses(rows.map((r) => ({ t: Math.floor(Number(r[0]) / 1000), c: Number(r[4]) })));
                  if (closes.length >= 4) {
                    SERVER_SPARK_CACHE.set(addr, { pts: closes, ts: Date.now() });
                    sparks[addr] = closes;
                  }
                }
              }
            } catch {}
            return;
          }

          // 2. Solana SPL / Pump.fun Token -> Try resolved pool + provided pair across 15m, 5m & 1m candles
          const poolCandidates = Array.from(
            new Set([resolvedPools.get(addr), pair !== addr ? pair : ""].filter(Boolean))
          );

          if (poolCandidates.length === 0) {
            try {
              const pRes = await fetch(`${gtOrigin}/tokens/${encodeURIComponent(addr)}/pools?page=1`, { headers: gtHeaders, cache: "no-store" });
              if (pRes.ok) {
                const pJson = await pRes.json();
                const found = pJson?.data?.[0]?.attributes?.address;
                if (found) poolCandidates.push(found);
              }
            } catch {}
          }

          // 15m bars cover a full day; young pools fall back to finer real bars
          for (const pool of poolCandidates) {
            for (const [agg, limit] of [[15, 96], [5, 288], [1, 600]]) {
              try {
                const oRes = await fetch(
                  `${gtOrigin}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=${agg}&limit=${limit}`,
                  { headers: gtHeaders, cache: "no-store" }
                );
                if (!oRes.ok) continue;
                const oJson = await oRes.json();
                const rows = oJson?.data?.attributes?.ohlcv_list || [];
                if (rows.length >= 4) {
                  const closes = last24hCloses(rows.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })));
                  if (closes.length >= 4) {
                    SERVER_SPARK_CACHE.set(addr, { pts: closes, ts: Date.now() });
                    sparks[addr] = closes;
                    return;
                  }
                }
              } catch {}
            }
          }

          // 3. Un-graduated Pump.fun bonding-curve coin -> real Pump.fun 5m candles
          try {
            const pfRes = await fetch(
              `https://frontend-api-v3.pump.fun/candlesticks/${encodeURIComponent(addr)}?offset=0&limit=288&timeframe=5`,
              { headers: { Accept: "application/json" }, cache: "no-store" }
            );
            if (pfRes.ok) {
              const pfRows = await pfRes.json();
              if (Array.isArray(pfRows)) {
                const closes = last24hCloses(
                  pfRows.map((r) => {
                    const ts = Number(r.timestamp || 0);
                    return { t: ts > 1e12 ? Math.floor(ts / 1000) : ts, c: Number(r.close || 0) };
                  })
                );
                if (closes.length >= 4) {
                  SERVER_SPARK_CACHE.set(addr, { pts: closes, ts: Date.now() });
                  sparks[addr] = closes;
                }
              }
            }
          } catch {}
        })
      );
    }

    return NextResponse.json({ sparks });
  } catch {
    return NextResponse.json({ sparks: {} });
  }
}
