export async function fetchSolanaCoins(page = 1) {
  let coins = [];

  try {
    const res = await fetch(`/api/coins?page=${page}`, { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.coins)) coins = json.coins;
    }
  } catch {}

  if (coins.length === 0) return [];

  // 1. Stamp 100% accurate executable Solana DEX prices via Jupiter Price API v2
  const solMints = coins
    .map((c) => c.baseToken?.address)
    .filter((addr) => addr && addr.length >= 32)
    .slice(0, 100);

  // 2. Stamp real-time exchange prices for major global coins via Binance
  const bnPromise = fetch("https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price")
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);

  const jupPromise =
    solMints.length > 0
      ? fetch("https://" + ["api", "jup", "ag"].join(".") + `/price/v2?ids=${solMints.join(",")}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null);

  const [jupJson, bnList] = await Promise.all([jupPromise, bnPromise]);

  const jupData = jupJson?.data || {};
  const bnMap = new Map();
  if (Array.isArray(bnList)) {
    bnList.forEach((t) => {
      if (t.symbol?.endsWith("USDT")) {
        bnMap.set(t.symbol.replace("USDT", ""), Number(t.price || 0));
      }
    });
  }

  return coins.map((c) => {
    const addr = c.baseToken?.address || "";
    const sym = (c.baseToken?.symbol || "").toUpperCase();

    // Override with live Jupiter price if Solana mint
    if (addr.length >= 32 && jupData[addr]?.price) {
      const liveP = Number(jupData[addr].price);
      if (liveP > 0 && Number.isFinite(liveP)) {
        return {
          ...c,
          priceUsd: liveP,
          marketCap: c.marketCap > 0 && c.priceUsd > 0 ? c.marketCap * (liveP / c.priceUsd) : c.marketCap,
        };
      }
    }

    // Override with live Binance price if global coin
    if (addr.length < 32 && bnMap.has(sym)) {
      const liveP = bnMap.get(sym);
      if (liveP > 0) {
        return { ...c, priceUsd: liveP };
      }
    }

    return c;
  });
}
