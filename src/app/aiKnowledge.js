export const QUICK_PROMPTS = [
  "Why is pump.royal the best?",
  "Full token creation guide",
  "How to list on Meteora (~0.02 SOL)",
  "Calculate Meteora price for 0.1 SOL",
  "Generate viral coin + X tweet",
  "Explain all free Creator Tools",
];

export function getCopilotReply(rawInput) {
  const q = rawInput.trim();
  const low = q.toLowerCase();

  // 1. Live custom Meteora Initial Price calculator for ANY SOL number typed
  const solMatch = low.match(/(\d+(\.\d+)?)\s*sol/);
  if (solMatch && (low.includes("price") || low.includes("pool") || low.includes("meteora") || low.includes("initial") || low.includes("calc"))) {
    const solAmt = parseFloat(solMatch[1]);
    if (solAmt > 0) {
      const initPrice = (solAmt / 960000000).toFixed(12).replace(/0+$/, "");
      return `🧮 Meteora Pool Math for ${solAmt} SOL:\n• Base Tokens (96%): 960,000,000\n• Keep in Wallet (4%): 40,000,000\n• Exact Initial Price: ${initPrice} SOL\n• Recommended Bin Step: 100 (1%) | Base Fee: 1%`;
    }
  }

  // 2. Viral Coin Idea + Ready-to-Post X Tweet Generator
  if (low.includes("idea") || low.includes("name") || low.includes("viral") || low.includes("tweet") || low.includes("generate")) {
    const packs = [
      { name: "Emerald King", sym: "$EKING", lore: "The sovereign meme monarch of Solana—1B fixed supply, zero sniper curves." },
      { name: "Turbo Chai", sym: "$CHAI", lore: "Fueling 24/7 Solana degen trading from India to the global charts." },
      { name: "Royal Cat", sym: "$RCAT", lore: "Pure community liquidity, 100% revoked authorities, built on pump.royal." },
      { name: "Quantum Pepe", sym: "$QPEPE", lore: "Next-gen Solana frog with locked 96/4 tokenomics and instant Meteora liquidity." },
    ];
    const p = packs[Math.floor(Math.random() * packs.length)];
    return `✨ Viral Coin Pack:\n• Name: ${p.name} (${p.sym})\n• Story: ${p.lore}\n• X Post: "Just minted ${p.sym} (${p.name}) on @pumproyal — 1B fixed supply, Mint & Freeze 100% revoked! 🚀"\nTap 'Launch Now' at the top right of this chat to mint it!`;
  }

  // 3. Why pump.royal beats competitors
  if (low.includes("best") || low.includes("why") || low.includes("compare") || low.includes("pump.fun") || low.includes("smithii")) {
    return `🏆 Why pump.royal Is #1:\n1. Lowest Cost: Just 0.01 SOL flat fee (10x–30x cheaper than Smithii/Orion).\n2. 100% Ownership: All 1,000,000,000 tokens land straight in YOUR wallet—no bonding-curve sniper bots like Pump.fun.\n3. Free Security: Mint & Freeze authorities revoked free + permanent Pinata IPFS logo storage.\n4. All-in-One Terminal: Live 400+ coin screener, My Coins portfolio, and free Burn, Airdrop & SOL Rent Reclaimer tools.`;
  }

  // 4. Step-by-step creation guide
  if (low.includes("guide") || low.includes("create") || low.includes("mint") || low.includes("step") || low.includes("how")) {
    return `🚀 4-Step Launch Guide:\n1. Connect Phantom/Solflare on Mainnet (~0.03 SOL needed for 0.01 SOL fee + blockchain rent).\n2. Tap 'Start a New Coin', upload a photo (or tap 'Auto-Generate Logo'), and enter Name & Ticker.\n3. Tap 'Step 1: Prepare & Upload Logo', then 'Step 2: Approve in Phantom'.\n4. Your 1B tokens appear in Phantom & '💼 My Coins' in 10 seconds!`;
  }

  // 5. Meteora Liquidity Guide (Meteora only, zero Raydium)
  if (low.includes("meteora") || low.includes("pool") || low.includes("trade") || low.includes("liquid") || low.includes("bin")) {
    return `💧 How to Open a Meteora Pool (~0.02 SOL Fee):\n1. Copy your Mint Address from Phantom or '💼 My Coins'.\n2. Open app.meteora.ag/pools/create inside Phantom's browser.\n3. Pair 960,000,000 of your tokens (96%) with your starting SOL (keep 40,000,000 / 4% in Phantom).\n4. Set Bin Step = 100 and Base Fee = 1%, then approve. Your coin trades live on Jupiter, Phantom & DexScreener within 30 seconds!`;
  }

  // 6. All Free Tools Guide
  if (low.includes("tool") || low.includes("burn") || low.includes("airdrop") || low.includes("rent") || low.includes("safety") || low.includes("portfolio")) {
    return `🛠️ Free Built-In Tools:\n• 💼 My Coins: Tracks every token you created on pump.royal with 1-click CA copy & Meteora links.\n• 🛡️ Token Safety Scanner: Audits Mint/Freeze status & top-5 holder %.\n• 🔥 Token Burner: Permanently burns supply to boost buyer trust.\n• 🪂 Multi-Wallet Airdropper: Sends tokens to 10 wallets at once.\n• ♻️ Free SOL Rent Reclaimer: Closes empty token accounts to recover free SOL!`;
  }

  return `I'm your pump.royal AI Specialist! Try asking:\n• "Calculate Meteora price for 0.25 SOL"\n• "Generate viral coin + X tweet"\n• "How to list on Meteora (~0.02 SOL)"\n• "Explain all free Creator Tools"`;
}
