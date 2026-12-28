// Offline answers for the AI Copilot, used only when the live AI (Claude) isn't reachable.
// Every number here matches the site's real code; keep them in sync with the system prompt
// in api/ai-chat/route.js.

export const QUICK_PROMPTS = [
  "Why is CreateCrypto the best?",
  "How do I launch a coin?",
  "How much SOL do I need?",
  "Analyze SOL's chart",
  "What tools do I get?",
  "Is this coin safe? (paste a CA)",
  "Latest crypto news today",
  "₹1,000 is how much SOL?",
];

const A = (text, actions = []) => ({ text, actions });

export function getCopilotReply(rawInput, { solPrice = 0 } = {}) {
  const low = String(rawInput || "").toLowerCase();
  const usd = (sol) => (solPrice > 0 ? ` (about $${(sol * solPrice).toFixed(2)})` : "");

  const words = low.replace(/[^a-z0-9\s.]/g, " ").trim();
  if (/^(hi+|hello+|hey+|yo|hola|namaste|gm|good (morning|evening|afternoon)|sup|wassup|what'?s up)\b/.test(words) || /how (are|r) (you|u)|how you doing|how('?s| is) it going|kaise ho|kya haal/.test(low)) {
    return A(
      "Hey! I'm doing great, thanks for asking. 👋 I'm here to help you with anything on CreateCrypto: launching a coin, setting up a Meteora pool, our creator tools, or checking a token. What would you like to do?",
      [{ section: "create", label: "Launch a Coin" }, { section: "tools", label: "See Tools" }]
    );
  }
  if (/^(thanks|thank you|thx|ty|ok|okay|cool|nice|great|awesome|dhanyavad|shukriya)\b/.test(words)) {
    return A("Anytime! Ask me whenever you need help with your coin, pool or tools.", []);
  }
  if (/(who are you|what are you|your name|kaun ho)/.test(low)) {
    return A("I'm **CreateCrypto AI**, CreateCrypto's copilot. I help you launch Solana coins on a bonding curve, use the creator tools and check tokens for safety.", []);
  }
  if (/[1-9A-HJ-NP-Za-km-z]{32,44}/.test(rawInput || "")) {
    return A(
      "I can't run a live check right now, but the **Rug-Check Report** (tool 9) in the Tools tab scores any token out of 100: authorities, metadata lock, whale concentration and liquidity.",
      [{ section: "tools", label: "Open Tools" }]
    );
  }
  if (/(buy|sell|trade|swap|kharid|bech)/.test(low) && !/launch|create/.test(low)) {
    return A(
      "Open any coin, tap the green **Buy** or red **Sell** bar at the bottom, and use its trade box, from your own wallet (the site never holds funds):\n- **Solana coins:** Buy/Sell through **Jupiter** (market or limit orders), **0% CreateCrypto brokerage** (you pay only the pool's own fee and the tiny network fee; Jupiter takes 0.1% when a limit order fills)\n- **BTC, ETH, XRP, BNB, DOGE…:** their **Solana version** through Jupiter (backed 1:1, same price)\n- **Coins on Ethereum, Base, BNB Chain and 30+ other networks, and real BTC/ETH/BNB:** the **cross-chain box** (LI.FI): pay with SOL or the chain's own coin; LI.FI charges its own 0.25%; CreateCrypto adds 0%\nEvery trade shows a review screen first, with the **live price up to your last tap**: the **trade robot** checks it against other sources, test-runs the trade on Solana before your wallet asks, and reads back the exact amounts afterwards. Coins that can't be sold back have no trade box.",
      []
    );
  }
  if (/(cost|price|how much|fee|sol (do|will)|budget|kitna)/.test(low)) {
    return A(
      `**Launching a coin:** a first buy of at least **$1** in SOL (your own tokens) + **0.01 SOL** launch fee + ~0.016 SOL Solana rent ≈ **0.045 SOL**${usd(0.045)} total. No separate pool step: the coin trades on its bonding curve straight away.\nKeep about **0.06 SOL** in your wallet. Optional: King of the Hill, a flat ₹4,650 paid in SOL at today's price, at launch (or later from the coin in My Coins).\nEvery coin launched here also gets a **free website** at createcrypto.in/its-ticker (example: createcrypto.in/example): its logo as an animated video (downloadable, 6 s), description, links, live price and a Buy button, plus a 15-second promo video. Coins with sexual, hateful or violent names, descriptions or logos can still launch, but get no website.`,
      [{ section: "create", label: "Launch a Coin" }]
    );
  }
  if (/(meteora|pool|liquidity|lp|curve|graduat)/.test(low)) {
    return A(
      "Every coin launches on a **Meteora bonding curve**:\n- Starts at about **$1,560** market cap and trades straight away\n- **Graduates at about $10,000** market cap (the price rises about 540% from the start, after about $2,600 of buying): Meteora moves it into a normal pool automatically, with liquidity **permanently locked**\n- 1% trading fee: **half goes to the creator** (claim it on My Coins)\n- Creator gets a free **4% of supply** at graduation; CreateCrypto 3.69%\n- Before graduation nobody can withdraw the SOL in the curve, so no rug pull",
      [{ section: "portfolio", label: "Open My Coins" }]
    );
  }
  if (/(tool|burn|airdrop|rent|reclaim|revoke|scan|pass)/.test(low)) {
    return A(
      "The **Tools** page has 123 tools (launch simulators included) for **0.015 SOL (6 months)** or **0.02 SOL (1 year)**, unlocked on every device:\n- Revoke authorities, lock metadata, burn, mint, airdrop, SOL multi-send, rent reclaimer\n- Rug-check, top holders, holder CSV, wallet scanner, dev wallet finder, transaction inspector\n- Launch calculators, logo studio, ready-made X/Telegram posts, vanity wallets\n- Holder distribution, bundle scanner, network fee monitor, QR codes, address identifier\n- Wallet tools: portfolio value, send tokens/SOL, history, fee spend, wallet age, sign/verify messages, compare wallets\n- Market intel: boosted coins, newest pools, buy/sell pressure, recent trades, pump.fun curve progress\n- Calculators: position size, DCA, break-even, impermanent loss, vesting, India crypto tax, SOL to INR\n- New: Coin X-ray, Honeypot Test on any network, Real or Fake Coin, Top Traders, India Premium, SIP Back-test, New Listing Radar, AI Launch Writer, India Tax Report\nSearch by words or paste any coin, wallet or transaction. Our robot tries every tool all day and shows when each one last worked. Every transaction is test-run first, so a failing one never costs you.",
      [{ section: "tools", label: "Open Tools" }]
    );
  }
  if (/(best|why|better|compare|pump\.fun)/.test(low)) {
    return A(
      "**Why CreateCrypto:**\n- **All-in-one:** launch on a Meteora bonding curve, chart it and run 123 tools in one place\n- **Low cost:** about 0.045 SOL to launch with a $1 first buy\n- **Creators earn:** half of every trading fee + a free 4% at graduation\n- **Fast graduation:** at about $10,000 market cap, into a permanently locked pool\n- **Real data only:** pro charts down to 15-second candles",
      [{ section: "create", label: "Launch a Coin" }]
    );
  }
  if (/(launch|create|mint|make (a |my )?(coin|token)|start|guide|steps?|kaise banaye|banana)/.test(low)) {
    return A(
      "**Launch in 3 steps:**\n1. Connect Phantom or Solflare (mainnet) with ~0.06 SOL\n2. Press **Launch**, add a logo (tap **Make with AI**: free, describe it in English or Hindi; or **Upload image**), name, ticker and your first buy (min $1)\n3. Approve one transaction (~0.045 SOL). Your coin is live and tradable on its bonding curve right away",
      [{ section: "create", label: "Launch a Coin" }, { section: "portfolio", label: "My Coins" }]
    );
  }
  return A(
    "I'm in offline mode right now, so I can only answer questions about CreateCrypto. Try asking how to launch a coin, what it costs, how the bonding curve works, or which tools you get.",
    [{ section: "create", label: "Launch a Coin" }]
  );
}
