// Launchpad bonding curves other than pump.fun's: Meteora's Dynamic Bonding Curve (believe, bags, Jupiter
// Studio, CreateCrypto's own launches…), Raydium LaunchLab (bonk.fun) and the like. GeckoTerminal's pool
// "reserve" for them is either $0 or counts the coins still unsold in the curve (close to the whole
// market cap); neither is liquidity anyone can trade against. Such a row is a curve row: no liquidity figure ("On curve").
// (pump.fun's own curves are read on-chain, with liquidity = the curve's real SOL x 2.)
// GeckoTerminal ids (meteora-dbc, bags-fm for bags.fm's Meteora curves, raydium-launchlab, letsbonk-fun,
// boop-fun, moonshot/moonit) and DexScreener's (meteoradbc, launchlab)
const OTHER_CURVES = /^(meteora-?dbc|bags-fm|raydium-launchlab|launchlab|letsbonk-fun|boop-fun|moonshot|moonit)$/i;
export const isOtherCurve = (dexId) => OTHER_CURVES.test(String(dexId || ""));
