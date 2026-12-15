// Offline answers for the AI Copilot, used only when the live AI (Claude) isn't reachable.
// Every number here matches the site's real code; keep them in sync with the system prompt
// in api/ai-chat/route.js.

export const QUICK_PROMPTS = [
  "Why is pump.royal the best?",
  "How do I launch a coin?",
  "How much SOL do I need?",
  "How do I add liquidity on Meteora?",
  "What tools do I get?",
  "Is this coin safe? (paste a CA)",
];

const A = (text, actions = []) => ({ text, actions });

export function getCopilotReply(rawInput, { solPrice = 0 } = {}) {
  const low = String(rawInput || "").toLowerCase();
  const usd = (sol) => (solPrice > 0 ? ` (about $${(sol * solPrice).toFixed(2)})` : "");

  const words = low.replace(/[^a-z0-9\s.]/g, " ").trim();
  if (/^(hi+|hello+|hey+|yo|hola|namaste|gm|good (morning|evening|afternoon)|sup|wassup|what'?s up)\b/.test(words) || /how (are|r) (you|u)|how you doing|how('?s| is) it going|kaise ho|kya haal/.test(low)) {
    return A(
      "Hey! I'm doing great, thanks for asking. 👋 I'm here to help you with anything on pump.royal: launching a coin, setting up a Meteora pool, our creator tools, or checking a token. What would you like to do?",
      [{ section: "create", label: "Launch a Coin" }, { section: "tools", label: "See Tools" }]
    );
  }
  if (/^(thanks|thank you|thx|ty|ok|okay|cool|nice|great|awesome|dhanyavad|shukriya)\b/.test(words)) {
    return A("Anytime! Ask me whenever you need help with your coin, pool or tools.", []);
  }
  if (/(who are you|what are you|your name|kaun ho)/.test(low)) {
    return A("I'm **Royal**, pump.royal's AI copilot. I help you launch Solana coins, set up Meteora pools, use the creator tools and check tokens for safety.", []);
  }
  if (/[1-9A-HJ-NP-Za-km-z]{32,44}/.test(rawInput || "")) {
    return A(
      "I can't run a live check right now, but the **Rug-Check Report** (tool 9) in the Tools tab scores any token out of 100: authorities, metadata lock, whale concentration and liquidity.",
      [{ section: "tools", label: "Open Tools" }]
    );
  }
  if (/(cost|price|how much|fee|sol (do|will)|budget|kitna)/.test(low)) {
    return A(
      `**Coin:** 0.01 SOL site fee + ~0.0175 SOL Solana rent ≈ **0.028 SOL**${usd(0.028)}.\n**Meteora pool:** ≈ **0.045 SOL**${usd(0.045)} (0.01 SOL starting liquidity + 0.005 SOL fee + rent; creators can choose more starting SOL: 0.1, 0.25, 0.5, 1, 2 or 5).\nKeep about **0.1 SOL** in your wallet for both. Optional: Royal Verified badge +0.01 SOL, King of the Hill +1 SOL at launch (or 1 SOL later from the King of the Hill banner on the Market page or Pro Hub).`,
      [{ section: "create", label: "Launch a Coin" }]
    );
  }
  if (/(meteora|pool|liquidity|lp)/.test(low)) {
    return A(
      "On **My Coins & Liquidity**, press **Create Liquidity Pool** on your coin:\n- **79% of total supply** (790M for a 1B coin; you keep 20%, pump.royal 1%) + starting SOL you choose (0.01 to 5 SOL)\n- 1% trading fee; tradable in Phantom, Trust and other wallets through Jupiter, and the page checks this with a live Jupiter quote\n- More starting SOL = deeper pool, smaller price jumps, and Jupiter keeps routing it long-term\n- Not locked: the pool's LP tokens go to your wallet\n- About **0.045 SOL** total (0.005 SOL pump.royal fee). Use the wallet that holds the tokens, and revoke freeze authority first.",
      [{ section: "portfolio", label: "Open My Coins & Liquidity" }]
    );
  }
  if (/(tool|burn|airdrop|rent|reclaim|revoke|scan|pass)/.test(low)) {
    return A(
      "The **Tools** tab has 101 tools (100+) for **0.015 SOL (6 months)** or **0.02 SOL (1 year)**, unlocked on every device:\n- Revoke authorities, lock metadata, burn, mint, airdrop, SOL multi-send, rent reclaimer\n- Rug-check, top holders, holder CSV, wallet scanner, dev wallet finder, transaction inspector\n- Launch calculators, logo studio, ready-made X/Telegram posts, vanity wallets\n- Holder distribution, bundle scanner, network fee monitor, QR codes, address identifier\n- Wallet tools: portfolio value, send tokens/SOL, history, fee spend, wallet age, sign/verify messages, compare wallets\n- Market intel: boosted coins, newest pools, buy/sell pressure, recent trades, pump.fun curve progress\n- Calculators: position size, DCA, break-even, impermanent loss, vesting, India crypto tax, SOL to INR\nEvery transaction is test-run first, so a failing one never costs you.",
      [{ section: "tools", label: "Open Tools" }]
    );
  }
  if (/(best|why|better|compare|pump\.fun)/.test(low)) {
    return A(
      "**Why pump.royal:**\n- **All-in-one:** create a coin, open a Meteora pool, chart it and run 100+ creator tools in one place\n- **Low cost:** ~0.028 SOL per coin, ~0.045 SOL per pool\n- **You get 99% of your supply** (1% platform allocation): no bonding curve to sell into\n- **Trust by default:** mint/freeze revoked by default\n- **Real data only:** pro charts down to 15-second candles",
      [{ section: "create", label: "Launch a Coin" }]
    );
  }
  if (/(launch|create|mint|make (a |my )?(coin|token)|start|guide|steps?|kaise banaye|banana)/.test(low)) {
    return A(
      "**Launch in 4 steps:**\n1. Connect Phantom or Solflare (mainnet) with ~0.1 SOL\n2. Press **Launch**, add a logo, name and ticker\n3. Keep mint & freeze revoke on, approve one transaction (~0.028 SOL)\n4. Press **Add Meteora Liquidity Now** (or Create Liquidity Pool on My Coins) to make it tradable (~0.045 SOL)",
      [{ section: "create", label: "Launch a Coin" }, { section: "portfolio", label: "My Coins & Liquidity" }]
    );
  }
  return A(
    "I'm in offline mode right now, so I can only answer questions about pump.royal. Try asking how to launch a coin, what it costs, how the Meteora pool works, or which tools you get.",
    [{ section: "create", label: "Launch a Coin" }]
  );
}
