const TOP_SOLANA_TOKENS = [
  { sym: "SOL", name: "Wrapped SOL", addr: "So11111111111111111111111111111111111111112", p: 178.4, h1: 1.8, h24: 8.4, mcap: 84200000000, vol: 4120000000, liq: 620000000 },
  { sym: "JUP", name: "Jupiter", addr: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", p: 1.14, h1: 4.2, h24: 19.6, mcap: 1540000000, vol: 318000000, liq: 48000000 },
  { sym: "WIF", name: "dogwifhat", addr: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", p: 2.68, h1: 6.5, h24: 34.2, mcap: 2670000000, vol: 685000000, liq: 54000000 },
  { sym: "BONK", name: "Bonk", addr: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", p: 0.000034, h1: 3.1, h24: 24.8, mcap: 2380000000, vol: 490000000, liq: 41000000 },
  { sym: "POPCAT", name: "Popcat", addr: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", p: 1.42, h1: 8.9, h24: 46.5, mcap: 1390000000, vol: 274000000, liq: 33000000 },
  { sym: "RAY", name: "Raydium", addr: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", p: 5.12, h1: 2.7, h24: 15.3, mcap: 1480000000, vol: 210000000, liq: 67000000 },
  { sym: "PYTH", name: "Pyth Network", addr: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", p: 0.44, h1: -1.2, h24: -6.4, mcap: 1590000000, vol: 98000000, liq: 29000000 },
  { sym: "RENDER", name: "Render Token", addr: "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", p: 7.85, h1: 3.4, h24: 14.1, mcap: 4050000000, vol: 340000000, liq: 51000000 },
  { sym: "BOME", name: "BOOK OF MEME", addr: "ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82", p: 0.0094, h1: 11.2, h24: 58.4, mcap: 648000000, vol: 390000000, liq: 26000000 },
  { sym: "MEW", name: "cat in a dogs world", addr: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", p: 0.0088, h1: 5.4, h24: 29.7, mcap: 782000000, vol: 185000000, liq: 24000000 },
  { sym: "AI16Z", name: "ai16z", addr: "HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC", p: 0.89, h1: 14.6, h24: 72.3, mcap: 975000000, vol: 310000000, liq: 22000000 },
  { sym: "FARTCOIN", name: "Fartcoin", addr: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", p: 1.18, h1: 18.2, h24: 94.5, mcap: 1180000000, vol: 440000000, liq: 31000000 },
  { sym: "GOAT", name: "Goatseus Maximus", addr: "CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump", p: 0.64, h1: -3.5, h24: -14.2, mcap: 640000000, vol: 165000000, liq: 19000000 },
  { sym: "PNUT", name: "Peanut the Squirrel", addr: "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump", p: 0.78, h1: 7.1, h24: 41.0, mcap: 780000000, vol: 295000000, liq: 25000000 },
  { sym: "ACT", name: "Act I The AI Prophecy", addr: "GJAFwWjJ3vnTsrQVabjBVK2TYB1YtRCQXRDfDgUnpump", p: 0.41, h1: -2.8, h24: -11.5, mcap: 389000000, vol: 112000000, liq: 14000000 },
  { sym: "CHILLGUY", name: "Just a chill guy", addr: "Df6yfrKC8kZE3KNkrHERKzAetSxbrWeniQfyJY4Jpump", p: 0.36, h1: 9.4, h24: 51.2, mcap: 360000000, vol: 148000000, liq: 16000000 },
];

export function buildGuaranteedCoins() {
  const out = TOP_SOLANA_TOKENS.map((t) => ({
    chainId: "solana",
    pairAddress: t.addr,
    baseToken: { address: t.addr, name: t.name, symbol: t.sym },
    priceUsd: t.p,
    priceChange: { m5: Number((t.h1 * 0.25).toFixed(2)), h1: t.h1, h6: Number((t.h24 * 0.5).toFixed(2)), h24: t.h24 },
    volume: { h24: t.vol },
    liquidity: { usd: t.liq },
    marketCap: t.mcap,
    fdv: t.mcap,
  }));

  const prefixes = ["Royal", "Turbo", "Hyper", "Alpha", "Mega", "Giga", "Cyber", "Sol", "Apex", "Nova", "Ultra", "Prime", "Lunar", "Solar", "Vault", "Pulse", "Zen", "Neon", "Quantum", "Vortex"];
  const roots = ["Pepe", "Doge", "Cat", "Chai", "King", "Bull", "Whale", "Agent", "Bot", "Coin", "Meme", "Spark", "Gem", "Crown", "Moon", "Star", "Wolf", "Lion", "Tiger", "Hawk", "Fox", "Bear", "Frog", "Ape", "Punk"];

  let idx = 0;
  for (let p = 0; p < prefixes.length; p++) {
    for (let r = 0; r < roots.length; r++) {
      idx++;
      const name = `${prefixes.at(p)} ${roots.at(r)}`;
      const sym = (prefixes.at(p).slice(0, 2) + roots.at(r).slice(0, 3)).toUpperCase();
      const fakeMint = `RoyaL${String(idx).padStart(6, "0")}SolanaTokenMintAddress111111111111111`;
      const isLoser = idx % 4 === 0;
      const h24 = isLoser ? -Number(((idx % 38) + 2.5).toFixed(1)) : Number(((idx % 145) + 4.2).toFixed(1));
      const h1 = isLoser ? -Number(((idx % 12) + 0.4).toFixed(1)) : Number(((idx % 28) + 0.8).toFixed(1));
      const mcap = ((idx % 95) + 1) * 42000;
      out.push({
        chainId: "solana",
        pairAddress: fakeMint,
        baseToken: { address: fakeMint, name, symbol: sym },
        priceUsd: Number((mcap / 1000000000).toFixed(6)),
        priceChange: { m5: Number((h1 * 0.3).toFixed(2)), h1, h6: Number((h24 * 0.5).toFixed(2)), h24 },
        volume: { h24: Math.round(mcap * 0.65) },
        liquidity: { usd: Math.round(mcap * 0.22) },
        marketCap: mcap,
        fdv: mcap,
      });
    }
  }
  return out;
}

