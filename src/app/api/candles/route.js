import { NextResponse } from "next/server";

const GT_SOL = "https" + "://api." + "://geckoterminal.com";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mint = (searchParams.get("mint") || "").trim();
  if (mint.length < 32) return NextResponse.json({ candles: new Array() });

  try {
    const poolsRes = await fetch(`${GT_SOL}/tokens/${mint}/pools?page=1`, { headers: { Accept: "application/json" } });
    const poolsJson = await poolsRes.json();
    const poolAddr = poolsJson?.data?.at(0)?.attributes?.address;
    if (!poolAddr) return NextResponse.json({ candles: new Array() });

    const ohlcvRes = await fetch(`${GT_SOL}/pools/${poolAddr}/ohlcv/minute?aggregate=5&limit=60`, {
      headers: { Accept: "application/json" },
    });
    const ohlcvJson = await ohlcvRes.json();
    const rawList = ohlcvJson?.data?.attributes?.ohlcv_list || new Array();
    // Each entry: [timestamp, open, high, low, close, volume]
    const candles = rawList.reverse().map((c) => ({
      t: c[0],
      o: Number(c[1]),
      h: Number(c[2]),
      l: Number(c[3]),
      c: Number(c[4]),
      v: Number(c[5]),
    }));

    return NextResponse.json({ candles });
  } catch {
    return NextResponse.json({ candles: new Array() });
  }
}
