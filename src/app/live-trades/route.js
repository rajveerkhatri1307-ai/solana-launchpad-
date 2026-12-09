import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const TRADES_CACHE = new Map();

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const poolParam = String(searchParams.get("pool") || "").trim();

  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ trades: [] });
  }

  const cacheKey = `${mint}_${poolParam}`;
  const cached = TRADES_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5000) {
    return NextResponse.json({ trades: cached.data });
  }

  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

  try {
    let poolAddr = poolParam && poolParam !== mint ? poolParam : "";

    if (!poolAddr) {
      const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" }).catch(() => null);
      if (dRes && dRes.ok) {
        const dj = await dRes.json();
        const best = (dj?.pairs || [])
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
        if (best?.pairAddress) poolAddr = best.pairAddress;
      }
    }

    if (!poolAddr) {
      const pRes = await fetch(`${gtOrigin}/tokens/${encodeURIComponent(mint)}/pools?page=1`, {
        headers: gtHeaders,
        cache: "no-store",
      }).catch(() => null);
      if (pRes && pRes.ok) {
        const pj = await pRes.json();
        poolAddr = pj?.data?.[0]?.attributes?.address || "";
      }
    }

    if (!poolAddr) {
      return NextResponse.json({ trades: [] });
    }

    const tRes = await fetch(`${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/trades?trade_volume_in_usd_greater_than=0.1`, {
      headers: gtHeaders,
      cache: "no-store",
    }).catch(() => null);

    if (tRes && tRes.ok) {
      const tJson = await tRes.json();
      const rows = Array.isArray(tJson?.data) ? tJson.data : [];
      const trades = rows.slice(0, 30).map((r) => {
        const a = r.attributes || {};
        const isBuy = a.kind === "buy";
        return {
          sig: a.tx_hash || r.id,
          side: isBuy ? "BUY" : "SELL",
          usd: Number(a.volume_in_usd || 0),
          tokens: Number(isBuy ? a.to_token_amount : a.from_token_amount) || 0,
          price: Number(isBuy ? a.price_to_in_usd : a.price_from_in_usd) || 0,
          maker: String(a.tx_from_address || "").slice(0, 6),
          time: a.block_timestamp ? Math.floor(Date.parse(a.block_timestamp) / 1000) : Math.floor(Date.now() / 1000),
        };
      });

      if (trades.length > 0) {
        TRADES_CACHE.set(cacheKey, { data: trades, ts: Date.now() });
      }
      return NextResponse.json({ trades });
    }

    return NextResponse.json({ trades: [] });
  } catch {
    return NextResponse.json({ trades: [] });
  }
}
