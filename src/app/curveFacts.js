// The launch rules every CreateCrypto coin follows (see curveSettings.js for how they become Meteora's config).
// Plain numbers only, so the home page and guides can show them without loading Meteora's SDK.
export const DBC_PROGRAM_ID = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";
export const CURVE_SUPPLY = 1_000_000_000;
export const CURVE_DECIMALS = 6;
export const START_MCAP_USD = 1560;
export const GRADUATION_MCAP_USD = 10000;
export const TREASURY_SHARE_PCT = 3.69;
export const CREATOR_SHARE_PCT = 4;
export const TRADE_FEE_PCT = 1;
export const CREATOR_FEE_SPLIT_PCT = 50;
export const LAUNCH_FEE_SOL = 0.01;
export const GRADUATION_FEE_PCT = 1;
export const MIN_FIRST_BUY_USD = 1;
// King of the Hill: a flat ₹4,650 for 24 hours on the top banner, paid in SOL at today's rates (/api/king-throne works out the SOL).
export const KING_INR = 4650;
// Solana account costs of a launch (coin, metadata, curve accounts), measured on mainnet (the launch form adds them)
export const ACCOUNT_COSTS_SOL = 0.016;
