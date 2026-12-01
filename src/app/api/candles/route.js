import { NextResponse } from "next/server";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mint = (searchParams.get("mint") || "").trim();
  const pair = (searchParams.get("pair") || "").trim();
  if (mint.length < 32 && pair.length < 32) {
    return NextResponse.json({ candles: new Array() });
  }

  const gtBase = ["https:", "", "://geckoterminal.com", "api", "v2", "networks", "solana"].join("/");

  try {
    let poolAddr = pair && pair !== mint ? pair : "";

    if (!poolAddr) {
      const poolsRes = await fetch(`${gtBase}/tokens/${mint}/pools?page=1`, {
        headers: { Accept: "application/json" },
      });
      const poolsJson = await poolsRes.json();
      poolAddr = poolsJson?.data?.at(0)?.attributes?.address || "";
    }

    if (!poolAddr) return NextResponse.json({ candles: new Array() });

    const ohlcvRes = await fetch(`${gtBase}/pools/${poolAddr}/ohlcv/minute?aggregate=5&limit=60`, {
      headers: { Accept: "application/json" },
    });
    const ohlcvJson = await ohlcvRes.json();
    const rawList = ohlcvJson?.data?.attributes?.ohlcv_list || new Array();

    const candles = rawList.reverse().map((c) => ({
      t: c.at(0),
      o: Number(c.at(1)),
      h: Number(c.at(2)),
      l: Number(c.at(3)),
      c: Number(c.at(4)),
      v: Number(c.at(5)),
    }));

    return NextResponse.json({ candles });
  } catch {
    return NextResponse.json({ candles: new Array() });
  }
}
