import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let SERVER_CACHE = null;
let SERVER_CACHE_TS = 0;

export async function GET() {
  if (SERVER_CACHE && Date.now() - SERVER_CACHE_TS < 3600 * 1000 && SERVER_CACHE.length >= 25000) {
    return NextResponse.json({ tokens: SERVER_CACHE });
  }

  const map = new Map();

  const jupUrl = "https://" + ["tokens", "jup", "ag"].join(".") + "/tokens?tags=verified,community,lst,birdeye-trending";
  const jupAllUrl = "https://" + ["token", "jup", "ag"].join(".") + "/all";
  const rayUrl = "https://" + ["api-v3", "raydium", "io"].join(".") + "/mint/list";
  const solanaGhUrl =
    "https://" +
    ["raw", "githubusercontent", "com"].join(".") +
    "/solana-labs/token-list/main/src/tokens/solana.tokenlist.json";
  const cgListUrl = "https://" + ["api", "coingecko", "com"].join(".") + "/api/v3/coins/list?include_platform=true";

  const results = await Promise.allSettled([
    fetch(jupUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(rayUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(solanaGhUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(cgListUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(jupAllUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const addToken = (mint, name, sym, logo) => {
    if (!mint || mint.length < 32 || map.has(mint)) return;
    const cleanSym = String(sym || "").trim();
    const cleanName = String(name || cleanSym).trim();
    if (!cleanSym || !cleanName) return;
    map.set(mint, [
      mint,
      cleanName.slice(0, 28),
      cleanSym.slice(0, 12),
      typeof logo === "string" && logo.startsWith("http") ? logo : "",
    ]);
  };

  // 1. Jupiter Verified & Trending Tokens (with official logos)
  if (results[0].status === "fulfilled" && Array.isArray(results[0].value)) {
    for (const t of results[0].value) {
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  // 2. Raydium Official Mainnet Mint List (80,000+ Solana SPL tokens with logos)
  if (results[1].status === "fulfilled" && Array.isArray(results[1].value?.data?.mintList)) {
    for (const t of results[1].value.data.mintList) {
      if (map.size >= 105000) break;
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  // 3. Solana Labs Official Token Registry
  if (results[2].status === "fulfilled" && Array.isArray(results[2].value?.tokens)) {
    for (const t of results[2].value.tokens) {
      if (map.size >= 105000) break;
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  // 4. CoinGecko Solana Platform Tokens (~18,000+ coins)
  if (results[3].status === "fulfilled" && Array.isArray(results[3].value)) {
    for (const c of results[3].value) {
      if (map.size >= 105000) break;
      const solAddr = c?.platforms?.solana;
      if (solAddr && solAddr.length >= 32) {
        addToken(solAddr, c?.name, (c?.symbol || "").toUpperCase(), "");
      }
    }
  }

  // 5. Jupiter Full Legacy Registry Fallback
  if (map.size < 50000 && results[4].status === "fulfilled" && Array.isArray(results[4].value)) {
    for (const t of results[4].value) {
      if (map.size >= 105000) break;
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  const compact = Array.from(map.values()).slice(0, 105000);
  if (compact.length > 0) {
    SERVER_CACHE = compact;
    SERVER_CACHE_TS = Date.now();
  }

  return NextResponse.json({ tokens: compact });
}
