// Blockchains: DexScreener chain ids, GeckoTerminal network ids and short labels.
// A coin's chain is its `chainId` (DexScreener id); coins without one are Solana when the
// address is a Solana address, otherwise exchange-listed coins (Binance / CoinGecko).

const DS_TO_GT = {
  solana: "solana", ethereum: "eth", bsc: "bsc", base: "base", arbitrum: "arbitrum", polygon: "polygon_pos",
  avalanche: "avax", optimism: "optimism", sui: "sui-network", ton: "ton", tron: "tron", sonic: "sonic",
  abstract: "abstract", linea: "linea", zksync: "zksync", cronos: "cro", fantom: "ftm", pulsechain: "pulsechain",
  aptos: "aptos", near: "near", hyperevm: "hyperevm", hyperliquid: "hyperliquid", berachain: "berachain",
  unichain: "unichain", mantle: "mantle", scroll: "scroll", celo: "celo", gnosis: "xdai", metis: "metis",
  ronin: "ronin", kava: "kava", core: "core", starknet: "starknet-alpha", seiv2: "sei-evm", sei: "sei-network",
  manta: "manta-pacific", hedera: "hedera-hashgraph", mode: "mode", merlinchain: "merlin-chain",
  zora: "zora-network", bob: "bob-network", taiko: "taiko", flowevm: "flow-evm", worldchain: "world-chain",
  apechain: "apechain", cardano: "cardano", ink: "ink", soneium: "soneium", xrpl: "xrpl", story: "story",
  katana: "katana", plasma: "plasma", injective: "injective", monad: "monad", stellar: "stellar",
  algorand: "algorand", kaia: "kaia",
};
const GT_TO_DS = Object.fromEntries(Object.entries(DS_TO_GT).map(([d, g]) => [g, d]));

// GeckoTerminal networks the all-chains robot (api/chainCoins.js) and visitors' scouts (chainScout.js)
// sweep one by one for coins being traded
export const SWEEP_NETS = [
  "bsc", "base", "eth", "solana", "arbitrum", "sui-network", "ton", "tron", "polygon_pos", "avax", "sonic", "hyperevm",
  "abstract", "berachain", "unichain", "ink", "optimism", "linea", "zksync", "mantle", "cro", "pulsechain", "aptos",
  "near", "monad", "xrpl", "celo", "world-chain", "apechain", "sei-evm", "katana", "plasma", "blast", "story", "soneium",
  "robinhood",
];

const LABEL = {
  solana: "SOL", ethereum: "ETH", bsc: "BSC", base: "BASE", arbitrum: "ARB", polygon: "POL", avalanche: "AVAX",
  optimism: "OP", sui: "SUI", ton: "TON", tron: "TRON", sonic: "SONIC", hyperevm: "HYPE", pulsechain: "PLS",
  berachain: "BERA", abstract: "ABS", cronos: "CRO", zksync: "ZK", linea: "LINEA", unichain: "UNI",
  aptos: "APT", near: "NEAR", cardano: "ADA", xrpl: "XRPL", monad: "MON",
};

const NAME = {
  solana: "Solana", ethereum: "Ethereum", bsc: "BNB Chain", base: "Base", arbitrum: "Arbitrum", polygon: "Polygon",
  avalanche: "Avalanche", optimism: "Optimism", sui: "Sui", ton: "TON", tron: "Tron", sonic: "Sonic", hyperevm: "HyperEVM",
  pulsechain: "PulseChain", berachain: "Berachain", abstract: "Abstract", cronos: "Cronos", zksync: "zkSync", linea: "Linea",
  unichain: "Unichain", aptos: "Aptos", near: "NEAR", cardano: "Cardano", xrpl: "XRP Ledger", monad: "Monad", ink: "Ink",
  mantle: "Mantle", blast: "Blast", celo: "Celo", worldchain: "World Chain", apechain: "ApeChain", seiv2: "Sei", sei: "Sei",
  katana: "Katana", plasma: "Plasma", story: "Story", soneium: "Soneium", scroll: "Scroll", fantom: "Fantom", gnosis: "Gnosis",
  metis: "Metis", ronin: "Ronin", kava: "Kava", core: "Core", manta: "Manta", mode: "Mode", zora: "Zora", bob: "BOB",
  taiko: "Taiko", flowevm: "Flow EVM", hedera: "Hedera", starknet: "Starknet", injective: "Injective", stellar: "Stellar",
  algorand: "Algorand", kaia: "Kaia", merlinchain: "Merlin", hyperliquid: "Hyperliquid",
};
export const chainName = (chainId) => NAME[chainId] || String(chainId || "").replace(/^./, (x) => x.toUpperCase());

const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** "solana", another DexScreener chain id, or "" for exchange-listed coins */
export function coinChain(c) {
  if (c?.chainId) return String(c.chainId);
  return SOL_ADDR.test(c?.baseToken?.address || "") ? "solana" : "";
}

export const gtNetworkOf = (chainId) => DS_TO_GT[chainId] || "";
export const chainFromGt = (net) => GT_TO_DS[net] || net;
export const chainLabel = (chainId) => LABEL[chainId] || String(chainId || "").slice(0, 5).toUpperCase();

// "eth_0xabc…" / "polygon_pos_0xabc…" -> ["eth", "0xabc…"] (addresses never contain "_")
export function splitGtId(id) {
  const s = String(id || "");
  const i = s.lastIndexOf("_");
  return i > 0 ? [s.slice(0, i), s.slice(i + 1)] : ["", s];
}

// Block-explorer page for a transaction or a token, where a chain has a well-known one
const EXPLORER = {
  solana: "https://solscan.io", ethereum: "https://etherscan.io", bsc: "https://bscscan.com",
  base: "https://basescan.org", arbitrum: "https://arbiscan.io", polygon: "https://polygonscan.com",
  avalanche: "https://snowtrace.io", optimism: "https://optimistic.etherscan.io",
};
export function explorerUrl(chainId, kind, id) {
  const base = EXPLORER[chainId];
  if (!base || !id) return "";
  return `${base}/${kind === "tx" ? "tx" : "token"}/${id}`;
}
