import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const POOL_CACHE = new Map();

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();

  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ pool: "", dexId: "", createdAt: 0 });
  }

  const cached = POOL_CACHE.get(mint);
  if (cached && Date.now() - cached.ts < 300000) {
    return NextResponse.json(cached.data);
  }

  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";

  try {
    // 1. DexScreener highest-liquidity Solana pair (PumpSwap / Raydium / Meteora / Pump.fun)
    const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" }).catch(() => null);
    if (dRes && dRes.ok) {
      const dj = await dRes.json();
      const pairs = Array.isArray(dj?.pairs) ? dj.pairs : new Array();
      const solPairs = pairs
        .filter((p) => p.chainId === "solana" && p.pairAddress)
        .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));

      const best = solPairs.at(0);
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
