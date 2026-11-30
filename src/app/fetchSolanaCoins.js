export async function fetchSolanaCoins() {
  try {
    const res = await fetch("/api/coins");
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.coins) && data.coins.length > 0) {
        return data.coins;
      }
    }
  } catch (err) {
    console.error("Server /api/coins fallback triggered:", err);
  }

  try {
    const gtRes = await fetch("https://geckoterminal.com", {
      headers: { Accept: "application/json" },
    });
    const gtJson = await gtRes.json();
    const list = Array.isArray(gtJson.data) ? gtJson.data : new Array();
    return list.map((pool) => {
      const attr = pool.attributes || {};
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      const symbol = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
      return {
        chainId: "solana",
        pairAddress: attr.address || mint,
        baseToken: { address: mint, name: symbol, symbol },
        priceUsd: Number(attr.base_token_price_usd || 0),
        priceChange: {
          m5: Number(attr.price_change_percentage?.m5 || 0),
          h1: Number(attr.price_change_percentage?.h1 || 0),
          h6: Number(attr.price_change_percentage?.h6 || 0),
          h24: Number(attr.price_change_percentage?.h24 || 0),
        },
        volume: { h24: Number(attr.volume_usd?.h24 || 0) },
        liquidity: { usd: Number(attr.reserve_in_usd || 0) },
        marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
        fdv: Number(attr.fdv_usd || 0),
      };
    });
  } catch {
    return new Array();
  }
}
