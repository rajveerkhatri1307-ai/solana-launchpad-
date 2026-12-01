export async function fetchSolanaCoins() {
  try {
    const res = await fetch("/api/coins");
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.coins) && data.coins.length > 0) {
        return data.coins;
      }
    }
  } catch {}

  try {
    const gtUrl = ["https:", "", "geckoterminal.com", "api", "v2", "networks", "solana", "trending_pools?include=base_token&page=1"].join("/");
    const gtRes = await fetch(gtUrl, { headers: { Accept: "application/json" } });
    const gtJson = await gtRes.json();
    const imgMap = new Map();
    (gtJson.included || new Array()).forEach((inc) => {
      if (inc.type === "token" && inc.id && inc.attributes?.image_url) {
        imgMap.set(inc.id, { img: inc.attributes.image_url, name: inc.attributes.name });
      }
    });

    return (gtJson.data || new Array()).map((pool) => {
      const attr = pool.attributes || {};
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      const meta = imgMap.get(baseId);
      const symbol = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
      return {
        chainId: "solana",
        pairAddress: attr.address || mint,
        baseToken: { address: mint, name: meta?.name || symbol, symbol },
        info: { imageUrl: meta?.img || "" },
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
