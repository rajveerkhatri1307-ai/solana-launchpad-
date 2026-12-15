import { NextResponse } from "next/server";
import { pickTradingPool } from "../../pickPool";

export const dynamic = "force-dynamic";

const POOL_CACHE = new Map();

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();

  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ pool: "", dexId: "", createdAt: 0 });
  }

  const cached = POOL_CACHE.get(mint);
  if (cached && Date.now() - cached.ts < 120000) {
    return NextResponse.json(cached.data);
  }

  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";

  try {
    // 1. DexScreener highest-liquidity Solana pair (PumpSwap / Raydium / Meteora / Pump.fun)
    const dj = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${encodeURIComponent(mint)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    {
      const best = pickTradingPool(Array.isArray(dj) ? dj : new Array(), mint);
      if (best?.pairAddress) {
        const payload = {
          pool: best.pairAddress,
          dexId: String(best.dexId || ""),
          createdAt: Number(best.pairCreatedAt || 0),
        };
        POOL_CACHE.set(mint, { data: payload, ts: Date.now() });
        return NextResponse.json(payload);
      }
    }

    // 2. GeckoTerminal token pools fallback
    const gRes = await fetch(`${gtOrigin}/tokens/${encodeURIComponent(mint)}/pools?page=1`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    }).catch(() => null);

    if (gRes && gRes.ok) {
      const gj = await gRes.json();
      const list = Array.isArray(gj?.data) ? gj.data : new Array();
      const topPool = list.at(0)?.attributes?.address || "";
      if (topPool) {
        const payload = { pool: topPool, dexId: "geckoterminal", createdAt: 0 };
        POOL_CACHE.set(mint, { data: payload, ts: Date.now() });
        return NextResponse.json(payload);
      }
    }

    return NextResponse.json({ pool: "", dexId: "", createdAt: 0 });
  } catch {
    return NextResponse.json({ pool: "", dexId: "", createdAt: 0 });
  }
}
