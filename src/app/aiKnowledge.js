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

  if (/[1-9A-HJ-NP-Za-km-z]{32,44}/.test(rawInput || "")) {
    return A(
      "I can't run a live check right now, but the **Rug-Check Report** (tool 9) in the Tools tab scores any token out of 100: authorities, metadata lock, whale concentration and liquidity.",
      [{ section: "tools", label: "Open Tools" }]
    );
  }
  if (/(cost|price|how much|fee|sol (do|will)|budget|kitna)/.test(low)) {
    return A(
      `**Coin:** 0.01 SOL site fee + ~0.0175 SOL Solana rent ≈ **0.028 SOL**${usd(0.028)}.\n**Meteora pool:** ≈ **0.05 SOL**${usd(0.05)} (0.01 SOL starting liquidity + 0.01 SOL fee + rent).\nKeep about **0.1 SOL** in your wallet for both. Optional: Royal Verified badge +0.01 SOL, King of the Hill +1 SOL at launch (or 0.4 SOL later from the Pro Hub).`,
      [{ section: "create", label: "Launch a Coin" }]
    );
  }
  if (/(meteora|pool|liquidity|lp)/.test(low)) {
    return A(
      "On the **Liquidity Pool** page you create a Meteora pool in one go:\n- **800M tokens** (80% of a 1B supply) + **0.01 SOL** starting liquidity\n- 1% trading fee, tradable right away on Jupiter and DexScreener\n- Your LP is **locked permanently**, which buyers trust\n- About **0.05 SOL** total. Use the wallet that holds the tokens, and revoke freeze authority first.",
      [{ section: "pool", label: "Open Liquidity Pool" }]
    );
  }
  if (/(tool|burn|airdrop|rent|reclaim|revoke|scan|pass)/.test(low)) {
    return A(
      "The **Tools** tab has 39 tools for **0.015 SOL (6 months)** or **0.02 SOL (1 year)**, unlocked on every device:\n- Revoke authorities, lock metadata, burn, mint, airdrop, SOL multi-send, rent reclaimer\n- Rug-check, top holders, holder CSV, wallet scanner, dev wallet finder, transaction inspector\n- Launch calculators, logo studio, ready-made X/Telegram posts, vanity wallets\nEvery transaction is test-run first, so a failing one never costs you.",
      [{ section: "tools", label: "Open Tools" }]
    );
  }
  if (/(best|why|better|compare|pump\.fun)/.test(low)) {
    return A(
      "**Why pump.royal:**\n- **All-in-one:** create a coin, open a locked Meteora pool, chart it and run 39 creator tools in one place\n- **Low cost:** ~0.028 SOL per coin, ~0.05 SOL per pool\n- **You keep 100% of your supply**: no bonding curve to sell into\n- **Trust by default:** mint/freeze revoked, LP locked forever\n- **Real data only:** pro charts down to 15-second candles",
      [{ section: "create", label: "Launch a Coin" }]
    );
  }
  if (/(launch|create|mint|make|start|guide|how)/.test(low)) {
    return A(
      "**Launch in 4 steps:**\n1. Connect Phantom or Solflare (mainnet) with ~0.1 SOL\n2. Press **Launch**, add a logo, name and ticker\n3. Keep mint & freeze revoke on, approve one transaction (~0.028 SOL)\n4. Open the **Liquidity Pool** page to make it tradable (~0.05 SOL)",
      [{ section: "create", label: "Launch a Coin" }, { section: "pool", label: "Liquidity Pool" }]
    );
  }
  return A(
    "I'm Royal, pump.royal's copilot. Ask me how to launch a coin, what it costs, how the Meteora pool works, which tools you get, or paste a token address to check it.",
    []
  );
}
