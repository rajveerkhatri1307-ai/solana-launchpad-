import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const TF_CHAIN = {
  "15m": [{ u: "minute", a: 15 }, { u: "minute", a: 5 }],
  "1h": [{ u: "hour", a: 1 }, { u: "minute", a: 15 }],
  "1d": [{ u: "day", a: 1 }, { u: "hour", a: 4 }, { u: "hour", a: 1 }],
};

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mint = (searchParams.get("mint") || "").trim();
  const pair = (searchParams.get("pair") || "").trim();
  const symbol = (searchParams.get("symbol") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const tf = searchParams.get("tf") || "15m";

  try {
    // 1. Solana On-Chain DEX Pools (GeckoTerminal + DexScreener primary pool)
    if (mint.length >= 32) {
      const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
      const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
      const headers = { Accept: "application/json;version=20230302" };
      let poolAddr = pair && pair !== mint ? pair : "";

      if (!poolAddr) {
        const dRes = await fetch(`${dexOrigin}/latest/dex/tokens/${mint}`);
        if (dRes.ok) {
          const dJson = await dRes.json();
          const solPairs = (dJson.pairs || new Array())
            .filter((p) => p.chainId === "solana")
            .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
          poolAddr = solPairs.at(0)?.pairAddress || "";
        }
      }

      if (!poolAddr) {
        const pRes = await fetch(`${gtOrigin}/api/v2/networks/solana/tokens/${mint}/pools?page=1`, { headers });
        if (pRes.ok) {
          const pJson = await pRes.json();
          poolAddr = pJson?.data?.at(0)?.attributes?.address || "";
        }
      }

      if (poolAddr) {
        const attempts = TF_CHAIN[tf] || TF_CHAIN["15m"];
        let bestBars = new Array();
        for (const step of attempts) {
          const cRes = await fetch(
            `${gtOrigin}/api/v2/networks/solana/pools/${poolAddr}/ohlcv/${step.u}?aggregate=${step.a}&limit=90`,
            { headers }
          );
          if (cRes.ok) {
            const cJson = await cRes.json();
            const raw = cJson?.data?.attributes?.ohlcv_list || new Array();
            if (Array.isArray(raw) && raw.length > bestBars.length) {
              bestBars = [...raw].reverse().map((c) => ({
                t: Number(c.at(0)),
                o: Number(c.at(1)),
                h: Number(c.at(2)),
                l: Number(c.at(3)),
                c: Number(c.at(4)),
                v: Number(c.at(5) || 0),
              }));
            }
            if (bestBars.length >= 6) break;
          }
        }
        if (bestBars.length >= 2) {
          return NextResponse.json({ bars: bestBars, live: true });
        }
      }
    }

    // 2. Global Spot Markets (Binance Klines)
    if (symbol) {
      const binMap = { "15m": "15m", "1h": "1h", "1d": "1d" };
      const binUrl =
        "https://" +
        ["api", "binance", "com"].join(".") +
        `/api/v3/klines?symbol=${symbol}USDT&interval=${binMap[tf] || "15m"}&limit=90`;
      const bRes = await fetch(binUrl);
      if (bRes.ok) {
        const raw = await bRes.json();
        if (Array.isArray(raw) && raw.length >= 2) {
          const bars = raw.map((c) => ({
            t: Math.floor(Number(c.at(0)) / 1000),
            o: Number(c.at(1)),
            h: Number(c.at(2)),
            l: Number(c.at(3)),
            c: Number(c.at(4)),
            v: Number(c.at(5) || 0),
          }));
          return NextResponse.json({ bars, live: true });
        }
      }
    }

    // 3. CoinPaprika Historical Ticker Backup (for non-Binance tokens like SyrupUSDC)
    if (mint && mint.includes("-")) {
      const daysBack = tf === "1d" ? 30 : tf === "1h" ? 5 : 2;
      const startIso = new Date(Date.now() - daysBack * 86400000).toISOString().split("T").at(0);
      const interval = tf === "1d" ? "1d" : tf === "1h" ? "1h" : "15m";
      const cpHist =
        "https://" +
        ["api", "coinpaprika", "com"].join(".") +
        `/v1/tickers/${mint}/historical?start=${startIso}&interval=${interval}`;
      const hRes = await fetch(cpHist);
      if (hRes.ok) {
        const ticks = await hRes.json();
        if (Array.isArray(ticks) && ticks.length >= 4) {
          const bars = ticks.map((pt, idx) => {
            const close = Number(pt.price || 0);
            const open = idx > 0 ? Number(ticks.at(idx - 1).price || close) : close;
            const spread = Math.abs(close - open) * 0.35;
            return {
              t: Math.floor(new Date(pt.timestamp).getTime() / 1000),
              o: open,
              h: Math.max(open, close) + spread,
              l: Math.min(open, close) - spread,
              c: close,
              v: Number(pt.volume_24h || 0) / 24,
            };
          });
          return NextResponse.json({ bars, live: true });
        }
      }
    }
  } catch {}

  return NextResponse.json({ bars: new Array(), live: false });
}
