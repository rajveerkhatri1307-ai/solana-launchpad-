import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let SERVER_CACHE = null;
let SERVER_CACHE_TS = 0;

export async function GET() {
  if (SERVER_CACHE && Date.now() - SERVER_CACHE_TS < 3600 * 1000 && SERVER_CACHE.length >= 20000) {
    return NextResponse.json({ tokens: SERVER_CACHE });
  }

  const map = new Map();

  // Reliable multi-source endpoints (Jupiter CDN + Raydium Token List + Solana Labs CDN + CoinGecko Full List)
  const sources = [
    "https://jup.ag",
    "https://raydium.io",
    "https://githubusercontent.com",
    "https://coingecko.com",
  ];

  const results = await Promise.allSettled(
    sources.map((url) =>
      fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null))
    )
  );

  // 1. Jupiter tokens_with_markets
  if (results[0].status === "fulfilled" && Array.isArray(results[0].value)) {
    for (const t of results[0].value) {
      const a = t?.address || "";
      const s = (t?.symbol || "").trim();
      const n = (t?.name || s).trim();
      if (a.length >= 32 && s && n && !map.has(a)) {
        map.set(a, [a, n.slice(0, 26), s.slice(0, 12), t.logoURI || ""]);
      }
    }
  }

  // 2. Raydium Official Mint List (80,000+ Solana SPL tokens with logos)
  if (results[1].status === "fulfilled" && Array.isArray(results[1].value?.data?.mintList)) {
    for (const t of results[1].value.data.mintList) {
      const a = t?.address || "";
      const s = (t?.symbol || "").trim();
      const n = (t?.name || s).trim();
      if (a.length >= 32 && s && n && !map.has(a)) {
        map.set(a, [a, n.slice(0, 26), s.slice(0, 12), t.logoURI || ""]);
      }
    }
  }

  // 3. Solana Labs Official Token List
  if (results[2].status === "fulfilled" && Array.isArray(results[2].value?.tokens)) {
    for (const t of results[2].value.tokens) {
      const a = t?.address || "";
      const s = (t?.symbol || "").trim();
      const n = (t?.name || s).trim();
      if (a.length >= 32 && s && n && !map.has(a)) {
        map.set(a, [a, n.slice(0, 26), s.slice(0, 12), t.logoURI || ""]);
      }
    }
  }

  // 4. CoinGecko Full Global Coin Directory (~18,000+ coins)
  if (results[3].status === "fulfilled" && Array.isArray(results[3].value)) {
    for (const c of results[3].value) {
      if (map.size >= 105000) break;
      const id = (c?.id || "").trim();
      const s = (c?.symbol || "").toUpperCase().trim();
      const n = (c?.name || s).trim();
      if (id && s && n && !map.has(`CG_${id}`)) {
        map.set(`CG_${id}`, [id, n.slice(0, 26), s.slice(0, 12), ""]);
      }
    }
  }

  const compact = Array.from(map.values()).slice(0, 105000);
  if (compact.length > 0) {
    SERVER_CACHE = compact;
    SERVER_CACHE_TS = Date.now();
  }

  return NextResponse.json({ tokens: compact });
}
