// Which Solana token stands for an exchange coin that has no official one (BTC, ETH, XRP…): its
// wrapped version on Jupiter with the same ticker (or wTICKER / cbTICKER / xTICKER / soTICKER),
// verified by Jupiter, $100K+ in its pools and priced within 3% of the coin; the deepest wins.
// Pure (server route /api/solana-mint and the coin page's own fallback use the same rule).
const WSOL = "So11111111111111111111111111111111111111112";
export function pickWrapped(list, sym, price) {
  const S = String(sym || "").toUpperCase();
  if (!S || !(price > 0)) return null;
  const names = new Set([S, `W${S}`, `CB${S}`, `X${S}`, `SO${S}`]);
  const ok = (Array.isArray(list) ? list : []).filter(
    (t) =>
      t?.id !== WSOL &&
      t?.isVerified &&
      names.has(String(t.symbol || "").toUpperCase()) &&
      Number(t.liquidity || 0) >= 100000 &&
      Number(t.usdPrice) > 0 &&
      Math.abs(Number(t.usdPrice) / price - 1) <= 0.03
  );
  ok.sort((a, b) => Number(b.liquidity || 0) - Number(a.liquidity || 0));
  return ok[0]?.id || null;
}
