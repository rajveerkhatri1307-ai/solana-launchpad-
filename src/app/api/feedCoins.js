// Which Solana coins pump.fun's trade feed knows: every coin made on pump.fun (its address ends in "pump"), and also
// any other coin that trades in a PumpSwap pool (coins of other launchpads move there). The second kind is learned
// from the pools and lists the server reads anyway.
const S = (globalThis.__prFeedCoins ||= new Set());

export function noteFeedCoin(mint, dexId) {
  if (dexId !== "pumpswap" || !mint || mint.length < 32 || mint.startsWith("0x") || mint.endsWith("pump")) return;
  S.delete(mint);
  S.add(mint);
  if (S.size > 8000) S.delete(S.values().next().value);
}
export const inTradeFeed = (mint) => mint.endsWith("pump") || S.has(mint);
