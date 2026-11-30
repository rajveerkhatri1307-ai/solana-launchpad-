export const PROMPTS = [
  "Why is pump.royal best?",
  "Meteora price for 0.1 SOL",
  "Generate viral coin + tweet",
  "Explain all free tools",
];

export const STEPS = [
  { num: "1", title: "Connect Wallet (Mainnet)", desc: "Have ~0.03 SOL ready (covers our 0.01 SOL flat fee + ~0.017 SOL Solana network rent)." },
  { num: "2", title: "Mint 1B Tokens in 10s", desc: "Tap 'Create', upload or auto-generate a logo, and approve. 1,000,000,000 tokens + revoked authorities land in your wallet." },
  { num: "3", title: "Open Meteora Pool (~0.02 SOL)", desc: "Copy your Mint Address from '💼 My Coins', open app.meteora.ag/pools/create, and pair 960M tokens (96%) with starting SOL (keep 40M / 4%)." },
  { num: "4", title: "Use Free Tools & Claim Crown", desc: "Burn supply, airdrop holders, reclaim empty SOL rent in '🛠️ Tools', or claim the King of the Hill crown for 0.25 SOL." },
];

export function smartFallback(q) {
  const low = q.toLowerCase();
  const m = low.match(/(\d+(\.\d+)?)\s*sol/);
  if (m) {
    const s = parseFloat(m.at(1));
    const p = (s / 960000000).toFixed(12).replace(/0+$/, "");
    return `🧮 Meteora Pool Math for ${s} SOL:\n• Base Tokens (96%): 960,000,000\n• Keep in Wallet (4%): 40,000,000\n• Initial Price: ${p} SOL\n• Bin Step: 100 | Base Fee: 1%`;
  }
  if (low.includes("idea") || low.includes("viral") || low.includes("tweet") || low.includes("coin")) {
    const list = [
      { n: "Emerald King", t: "$EKING", l: "The sovereign meme monarch of Solana—1B fixed supply, zero sniper curves." },
      { n: "Turbo Chai", t: "$CHAI", l: "Fueling 24/7 Solana degen trading from India to the global charts." },
      { n: "Quantum Pepe", t: "$QPEPE", l: "Next-gen Solana frog with 100% revoked authorities & Meteora liquidity." },
    ];
    const x = list.at(Math.floor(Math.random() * list.length));
    return `✨ Viral Coin Idea:\n• Name: ${x.n} (${x.t})\n• Story: ${x.l}\n• Tweet: "Just launched ${x.t} (${x.n}) on @pumproyal — 1B supply, Mint & Freeze 100% revoked! 🚀"`;
  }
  if (low.includes("best") || low.includes("why")) {
    return "🏆 Why pump.royal Beats Everyone:\n• Just 0.01 SOL flat fee (10x–30x cheaper than competitors)\n• 100% of 1B supply goes straight to YOUR wallet (no Pump.fun sniper bots)\n• Free Mint & Freeze revoke + IPFS logo + Meteora (~0.02 SOL) pool handoff";
  }
  return `💡 Here is how pump.royal helps with "${q}":\n• Mint your own 1B-supply Solana coin in 10s for 0.01 SOL\n• Open live trading on Meteora (~0.02 SOL) with 96% pool / 4% creator split\n• Use free Burn, Airdrop, Safety Scanner & SOL Rent Reclaimer tools in '🛠️ Tools'`;
}
