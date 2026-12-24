import { NextResponse } from "next/server";
import { bigCoins, bigCoin } from "../bigCoins";

// CoinGecko's top 250 coins by market cap, for browsers where CoinGecko refuses direct
// requests (list and cache in bigCoins.js). It answers in well under a second, unlike
// /api/coins (1.4 MB with every Solana pool). `?id=bitcoin` returns that one coin, so a link
// to a big coin opens without waiting for the whole list.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const id = String(new URL(request.url).searchParams.get("id") || "").trim().toLowerCase();
  const { coins, ts } = await bigCoins(true);
  if (id) return NextResponse.json({ coin: bigCoin(id), ts });
  return NextResponse.json({ coins, ts });
}
