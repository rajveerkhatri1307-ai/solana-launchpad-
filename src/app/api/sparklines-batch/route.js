import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const BATCH_CACHE = new Map();

async function fetchOneCoinTicks(mint, pair, symbol) {
  const key = `${mint}_${pair}_${symbol}`;
  const cached = BATCH_CACHE.get(key);
  if (cached && Date.now() - cached.ts < 25000) {
    return cached.data;
  }

  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint);
  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";
  const pfV3 = "https://" + new Array("frontend-api-v3", "pump", "fun").join(".");
  const bnKlines = "https://" + new Array("api", "binance", "com").join(".") + "/api/v3/klines";

  try {
    if (!isSolana) {
      const bnSym = pair && pair.endsWith("USDT") ? pair : `${symbol}USDT`;
      const res = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=15m&limit=64`, {
        cache: "no-store",
      }).catch(() => null);

      if (res && res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const pts = new Array();
          for (const r of rows) {
            const o = Number(r.at(1) || 0);
            const h = Number(r.at(2) || 0);
            const l = Number(r.at(3) || 0);
            const c = Number(r.at(4) || 0);
            if (c > 0) {
              if (o > 0) pts.push(o);
              if (c >= o) {
                if (l > 0) pts.push(l);
                if (h > 0) pts.push(h);
              } else {
                if (h > 0) pts.push(h);
                if (l > 0) pts.push(l);
              }
              pts.push(c);
            }
          }
          if (pts.length >= 4) {
            BATCH_CACHE.set(key, { data: pts, ts: Date.now() });
            return pts;
          }
        }
      }
      return new Array();
    }

    let poolAddr = pair && pair !== mint ? pair : "";
    if (!poolAddr) {
      const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" }).catch(() => null);
      if (dRes && dRes.ok) {
        const dj = await dRes.json();
        const pairs = Array.isArray(dj?.pairs) ? dj.pairs : new Array();
        const best = pairs
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))
          .at(0);
        if (best?.pairAddress) poolAddr = best.pairAddress;
      }
    }

    if (poolAddr) {
      const oRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/minute?aggregate=5&limit=72`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      ).catch(() => null);

      if (oRes && oRes.ok) {
        const oj = await oRes.json();
        const raw = oj?.data?.attributes?.ohlcv_list || new Array();
        const ordered = raw.slice().reverse();
        const pts = new Array();
        for (const r of ordered) {
          const o = Number(r.at(1) || 0);
          const h = Number(r.at(2) || 0);
          const l = Number(r.at(3) || 0);
          const c = Number(r.at(4) || 0);
          if (c > 0) {
            if (o > 0) pts.push(o);
            if (c >= o) {
              if (l > 0) pts.push(l);
              if (h > 0) pts.push(h);
            } else {
              if (h > 0) pts.push(h);
              if (l > 0) pts.push(l);
            }
            pts.push(c);
          }
        }
        if (pts.length >= 4) {
          BATCH_CACHE.set(key, { data: pts, ts: Date.now() });
          return pts;
        }
      }
    }

    // Fallback for ungraduated Pump.fun bonding-curve tokens
    const pfRes = await fetch(
      `${pfV3}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=72&timeframe=5`,
      { headers: { Accept: "application/json" }, cache: "no-store" }
    ).catch(() => null);

    if (pfRes && pfRes.ok) {
      const pfRows = await pfRes.json();
      if (Array.isArray(pfRows) && pfRows.length > 0) {
        const sorted = pfRows.slice().sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0));
        const pts = new Array();
        for (const r of sorted) {
          const o = Number(r.open || 0);
          const h = Number(r.high || 0);
          const l = Number(r.low || 0);
          const c = Number(r.close || 0);
          if (c > 0) {
            if (o > 0) pts.push(o);
            if (c >= o) {
              if (l > 0) pts.push(l);
              if (h > 0) pts.push(h);
            } else {
              if (h > 0) pts.push(h);
              if (l > 0) pts.push(l);
            }
            pts.push(c);
          }
        }
        if (pts.length >= 4) {
          BATCH_CACHE.set(key, { data: pts, ts: Date.now() });
          return pts;
        }
      }
    }

    return new Array();
  } catch {
    return new Array();
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const items = Array.isArray(body?.coins) ? body.coins.slice(0, 35) : new Array();
    const entries = await Promise.all(
      items.map(async (c) => {
        const mint = String(c?.mint || "").trim();
        const pair = String(c?.pair || "").trim();
        const symbol = String(c?.symbol || "").trim().toUpperCase();
        const pts = await fetchOneCoinTicks(mint, pair, symbol);
        return new Array(mint || symbol, pts);
      })
    );
    return NextResponse.json({ sparklines: Object.fromEntries(entries) });
  } catch {
    return NextResponse.json({ sparklines: {} });
  }
}
