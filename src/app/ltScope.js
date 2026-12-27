// Which Lighter futures CreateCrypto offers (the owner's choice, Dec 2026): crypto, gold & commodities, and US stocks &
// indices. Forex (Indian rules allow it only on RBI-authorised platforms), Asian stocks and pre-IPO markets are left out.
// Pure (no React, no window): the browser lists and the server's Radar use the same rule.
// Lighter's own groups (strategy_index): 2 crypto, 3 commodities, 4 forex, 5 US stocks & indices, 6 Asian stocks,
// 7 pre-IPO & more. A group Lighter adds later stays out until it is added here.
export const LT_OFFERED_GROUPS = new Set([2, 3, 5]);
export const ltOffered = (m) => LT_OFFERED_GROUPS.has(Number(m?.strategy_index));
