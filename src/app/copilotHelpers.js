export const PROMPTS = [
  "Why is CreateCrypto best?",
  "Generate viral coin + tweet",
  "How does 0.01 SOL launch work?",
  "Explain all free tools",
];

export const STEPS = [
  { num: "1", title: "Connect Wallet (Mainnet)", desc: "Have ~0.03 SOL ready (covers our 0.01 SOL flat fee + ~0.017 SOL Solana network rent)." },
  { num: "2", title: "Mint 1B Tokens in 10s", desc: "Tap 'Create', upload or auto-generate a logo, and approve. 1,000,000,000 tokens + revoked authorities land in your wallet." },
  { num: "3", title: "Track in My Coins", desc: "View your newly minted token's Mint Address, supply, and authority badges inside 'My Coins'." },
  { num: "4", title: "Use Free Tools & Claim Crown", desc: "Burn supply, airdrop holders, reclaim empty SOL rent in 'Tools', or crown your coin King of the Hill for ₹4,650 paid in SOL (launch form or My Coins)." },
];

export function smartFallback(q) {
  const low = q.toLowerCase();
  if (low.includes("idea") || low.includes("viral") || low.includes("tweet") || low.includes("coin")) {
    const list = [
      { n: "Emerald King", t: "$EKING", l: "The sovereign meme monarch of Solana—1B fixed supply, zero sniper curves." },
      { n: "Turbo Chai", t: "$CHAI", l: "Fueling 24/7 Solana degen trading from India to the global charts." },
      { n: "Quantum Pepe", t: "$QPEPE", l: "Next-gen Solana frog with 100% revoked authorities & instant wallet ownership." },
    ];
    const x = list.at(Math.floor(Math.random() * list.length));
    return `✨ Viral Coin Idea:\n• Name: ${x.n} (${x.t})\n• Story: ${x.l}\n• Tweet: "Just launched ${x.t} (${x.n}) on @createcrypto — 1B supply, Mint & Freeze 100% revoked! 🚀"`;
  }
  if (low.includes("best") || low.includes("why")) {
    return "🏆 Why CreateCrypto Beats Everyone:\n• Just 0.01 SOL flat fee (10x–30x cheaper than competitors)\n• 100% of 1B supply goes straight to YOUR wallet (no bonding-curve sniper bots)\n• Free Mint & Freeze revoke + permanent IPFS logo + pro market charts";
  }
  return `💡 Here is how CreateCrypto helps with "${q}":\n• Mint your own 1B-supply Solana coin in 10s for 0.01 SOL\n• Manage your tokens in 'My Coins' & use free Burn, Airdrop, Safety Scanner & SOL Rent Reclaimer tools\n• Put your coin in the 24-hour 'King of the Hill' spotlight for 1 SOL (launch form or My Coins)`;
}
