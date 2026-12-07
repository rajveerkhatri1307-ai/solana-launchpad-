import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let SERVER_CACHE = null;
let SERVER_CACHE_TS = 0;

export async function GET() {
  if (SERVER_CACHE && Date.now() - SERVER_CACHE_TS < 3600 * 1000 && SERVER_CACHE.length >= 80000) {
    return NextResponse.json({ tokens: SERVER_CACHE });
  }

  const map = new Map();

  const raySdkUrl = "https://" + ["api", "raydium", "io"].join(".") + "/v2/sdk/token/raydium.mainnet.json";
  const rayV3Url = "https://" + ["api-v3", "raydium", "io"].join(".") + "/mint/list";
  const jupCacheUrl = "https://" + ["cache", "jup", "ag"].join(".") + "/tokens";
  const jupTagsUrl = "https://" + ["tokens", "jup", "ag"].join(".") + "/tokens?tags=verified,community,lst,birdeye-trending";
  const solanaGhUrl =
    "https://" +
    ["raw", "githubusercontent", "com"].join(".") +
    "/solana-labs/token-list/main/src/tokens/solana.tokenlist.json";
  const cgListUrl = "https://" + ["api", "coingecko", "com"].join(".") + "/api/v3/coins/list?include_platform=true";

  const results = await Promise.allSettled([
    fetch(jupTagsUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(raySdkUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(rayV3Url, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(jupCacheUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(solanaGhUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(cgListUrl, { headers: { Accept: "application/json" }, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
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

  // 1. Jupiter Verified & Community Tokens
  if (results[0].status === "fulfilled" && Array.isArray(results[0].value)) {
    for (const t of results[0].value) {
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  // 2. Raydium Mainnet Full SDK Registry (official + unOfficial = 100,000+ real Solana SPL tokens with icons)
  if (results[1].status === "fulfilled" && results[1].value) {
    const official = Array.isArray(results[1].value.official) ? results[1].value.official : [];
    const unOfficial = Array.isArray(results[1].value.unOfficial) ? results[1].value.unOfficial : [];
    for (const t of official) {
      if (map.size >= 105000) break;
      addToken(t?.mint || t?.address, t?.name, t?.symbol, t?.icon || t?.logoURI);
    }
    for (const t of unOfficial) {
      if (map.size >= 105000) break;
      addToken(t?.mint || t?.address, t?.name, t?.symbol, t?.icon || t?.logoURI);
    }
  }

  // 3. Raydium v3 Mint List
  if (results[2].status === "fulfilled" && Array.isArray(results[2].value?.data?.mintList)) {
    for (const t of results[2].value.data.mintList) {
      if (map.size >= 105000) break;
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  // 4. Jupiter Cached Tokens
  if (results[3].status === "fulfilled" && Array.isArray(results[3].value)) {
    for (const t of results[3].value) {
      if (map.size >= 105000) break;
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  // 5. Solana Labs Token List
  if (results[4].status === "fulfilled" && Array.isArray(results[4].value?.tokens)) {
    for (const t of results[4].value.tokens) {
      if (map.size >= 105000) break;
      addToken(t?.address, t?.name, t?.symbol, t?.logoURI);
    }
  }

  // 6. CoinGecko Solana Platform Tokens
  if (results[5].status === "fulfilled" && Array.isArray(results[5].value)) {
    for (const c of results[5].value) {
      if (map.size >= 105000) break;
      const solAddr = c?.platforms?.solana;
      if (solAddr && solAddr.length >= 32) {
        addToken(solAddr, c?.name, (c?.symbol || "").toUpperCase(), "");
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
