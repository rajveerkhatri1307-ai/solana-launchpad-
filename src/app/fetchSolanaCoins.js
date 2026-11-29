const DEX_API = "https" + "://api." + "dexscreener.com";
const QUERIES = [
  "SOL", "USDC", "pump", "raydium", "meteora", "ai", "agent", "meme", "coin", "token",
  "pepe", "doge", "cat", "dog", "moon", "inu", "bonk", "wif", "pop", "bome",
];

export async function fetchSolanaCoins() {
  const [bRes, lRes, ...sRes] = await Promise.all([
    fetch(DEX_API + "/token-boosts/top/v1"),
    fetch(DEX_API + "/token-profiles/latest/v1"),
    ...QUERIES.map((q) => fetch(DEX_API + "/latest/dex/search?q=" + q)),
  ]);

  const boosts = await bRes.json();
  const latest = await lRes.json();
  const searchJsons = await Promise.all(sRes.map((r) => r.json()));

  const extraAddrs = Array.from(
    new Set(
      [...(Array.isArray(boosts) ? boosts : []), ...(Array.isArray(latest) ? latest : [])]
        .filter((b) => b.chainId === "solana")
        .map((b) => b.tokenAddress)
    )
  ).slice(0, 90);

  const chunks = [];
  for (let i = 0; i < extraAddrs.length; i += 30) chunks.push(extraAddrs.slice(i, i + 30));
  const chunkJsons = await Promise.all(
    chunks.map((c) => fetch(DEX_API + "/latest/dex/tokens/" + c.join(",")).then((r) => r.json()))
  );

  const map = new Map();
  const ingest = (pairs) => {
    (pairs || []).forEach((p) => {
      const addr = p.baseToken?.address;
      if (p.chainId === "solana" && addr && (p.liquidity?.usd || 0) > 500) {
        const prev = map.get(addr);
        if (!prev || (p.volume?.h24 || 0) > (prev.volume?.h24 || 0)) map.set(addr, p);
      }
    });
  };

  chunkJsons.forEach((d) => ingest(d.pairs));
  searchJsons.forEach((d) => ingest(d.pairs));
  return Array.from(map.values());
}
