import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const TF_CONFIG = {
  "15m": { gtUnit: "minute", gtAgg: 15, binInt: "15m" },
  "1h": { gtUnit: "hour", gtAgg: 1, binInt: "1h" },
  "4h": { gtUnit: "hour", gtAgg: 4, binInt: "4h" },
  "1d": { gtUnit: "hour", gtAgg: 12, binInt: "1d" },
};

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mint = (searchParams.get("mint") || "").trim();
  const pair = (searchParams.get("pair") || "").trim();
  const symbol = (searchParams.get("symbol") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const tf = searchParams.get("tf") || "15m";
  const cfg = TF_CONFIG[tf] || TF_CONFIG["15m"];

  try {
    if (mint.length >= 32) {
      const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
      const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
      const headers = { Accept: "application/json;version=20230302" };
      let poolAddr = pair && pair !== mint ? pair : "";

      // Resolve highest-liquidity primary Solana pool if needed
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
        const cRes = await fetch(
          `${gtOrigin}/api/v2/networks/solana/pools/${poolAddr}/ohlcv/${cfg.gtUnit}?aggregate=${cfg.gtAgg}&limit=60`,
          { headers }
        );
        if (cRes.ok) {
          const cJson = await cRes.json();
          const raw = cJson?.data?.attributes?.ohlcv_list || new Array();
          if (Array.isArray(raw) && raw.length >= 2) {
            const bars = raw.reverse().map((c) => ({
              t: c.at(0),
              o: Number(c.at(1)),
              h: Number(c.at(2)),
              l: Number(c.at(3)),
              c: Number(c.at(4)),
            }));
            return NextResponse.json({ bars, live: true });
          }
        }
      }
    }

    if (symbol) {
      const binUrl =
        "https://" +
        ["api", "binance", "com"].join(".") +
        `/api/v3/klines?symbol=${symbol}USDT&interval=${cfg.binInt}&limit=60`;
      const bRes = await fetch(binUrl);
      if (bRes.ok) {
        const raw = await bRes.json();
        if (Array.isArray(raw) && raw.length >= 2) {
          const bars = raw.map((c) => ({
            t: c.at(0),
            o: Number(c.at(1)),
            h: Number(c.at(2)),
            l: Number(c.at(3)),
            c: Number(c.at(4)),
          }));
          return NextResponse.json({ bars, live: true });
        }
      }
    }
  } catch {}

  return NextResponse.json({ bars: new Array(), live: false });
}
