"use client";

import React, { useState } from "react";
import { Bot, X, Send, Sparkles, Rocket } from "lucide-react";

const QUICK_PROMPTS = [
  "Why is pump.royal the best?",
  "Step-by-step token guide",
  "How to make my coin tradeable?",
  "What free tools do you have?",
  "Generate a viral coin idea",
  "Initial Price for 0.05 SOL?",
];

export default function LaunchCopilot({ onOpenCreate }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [msgs, setMsgs] = useState([
    {
      role: "bot",
      text: "👑 Welcome to pump.royal! I'm your AI Launch Copilot. Ask me why pump.royal beats Pump.fun & Smithii, how to mint your 1B token for 0.01 SOL, how to open a Meteora/Raydium pool, or how to use our free Creator Tools!",
    },
  ]);

  const replyTo = (q) => {
    const low = q.toLowerCase();

    if (low.includes("best") || low.includes("why") || low.includes("pump.fun") || low.includes("smithii") || low.includes("better")) {
      return "🏆 Why pump.royal is #1: 1) Only 0.01 SOL flat fee (10x–30x cheaper than Smithii/Orion at 0.1–0.3 SOL). 2) 100% of the 1,000,000,000 supply goes straight to YOUR wallet—zero bonding-curve sniper bots like Pump.fun. 3) Free Mint & Freeze authority revocation + permanent Pinata IPFS logo storage + free Burn, Airdrop & SOL Rent Reclaimer tools!";
    }

    if (low.includes("step") || low.includes("guide") || low.includes("create") || low.includes("how to mint") || low.includes("launch")) {
      return "🚀 4-Step Token Creation Guide: 1) Connect Phantom/Solflare on Solana Mainnet (have ~0.03 SOL for 0.01 SOL fee + network rent). 2) Tap 'Start a New Coin', upload your coin photo, and enter Name & $TICKER. 3) Approve the transaction—1,000,000,000 tokens land in your wallet in 10 seconds with revoked authorities. 4) Copy your Mint Address and open a pool on Meteora (~0.02 SOL) or Raydium (~0.15 SOL)!";
    }

    if (low.includes("trade") || low.includes("pool") || low.includes("meteora") || low.includes("raydium") || low.includes("liquidity")) {
      return "💧 Making Your Coin Tradeable: 1) Copy your Mint Address from Phantom or Creator Tools. 2) Open Meteora (app.meteora.ag/pools/create, ~0.02 SOL fee) or Raydium CPMM (raydium.io/liquidity/create-pool/, ~0.15 SOL fee). 3) Deposit 960,000,000 tokens (96%) + your starting SOL (keep 40M / 4% in your wallet) and pick a 1% swap fee. Within 30 seconds your coin trades live on Jupiter, Phantom & DexScreener!";
    }

    if (low.includes("tool") || low.includes("burn") || low.includes("airdrop") || low.includes("rent") || low.includes("safety")) {
      return "🛠️ Free Built-In Creator Tools (Click 'Creator Tools' in the top menu): • Your Wallet Tokens: View balances & copy Mint Addresses. • Token Safety Scanner: Check any coin's Mint/Freeze status & top-5 holder concentration. • Token Burner: Permanently burn supply to boost buyer trust. • Multi-Wallet Airdropper: Send tokens to 10 wallets at once. • Free SOL Rent Reclaimer: Close empty token accounts to recover free SOL!";
    }

    if (low.includes("price") || low.includes("initial") || low.includes("math") || low.includes("0.05") || low.includes("0.1")) {
      return "🧮 Pool Initial Price Formula: Starting SOL ÷ 960,000,000 tokens. • For 0.02 SOL enter: 0.00000000002 • For 0.05 SOL enter: 0.00000000005 • For 0.10 SOL enter: 0.00000000010 • For 1.00 SOL enter: 0.00000000104. Use our 'Simulators' tab to preview your exact opening Market Cap!";
    }

    if (low.includes("idea") || low.includes("name") || low.includes("viral") || low.includes("ticker")) {
      const ideas = [
        "👑 Name: Royal Pepe | Ticker: $RPEPE | Lore: The emerald monarch of Solana—1B fixed supply, 100% revoked authorities, zero sniper curves.",
        "⚡ Name: Turbo Chai | Ticker: $CHAI | Lore: Fueling 24/7 Solana degen trading from India to the moon.",
        "🐉 Name: Emerald Dragon | Ticker: $EDRAG | Lore: Unstoppable liquidity, community-owned 96/4 launch standard.",
      ];
      return ideas.at(Math.floor(Math.random() * ideas.length)) + " — Click 'Launch Now' below to mint it!";
    }

    return "I can help you with: 1) Why pump.royal beats Pump.fun & Smithii (0.01 SOL flat + 100% supply ownership), 2) Step-by-step token minting, 3) Opening a Meteora (~0.02 SOL) or Raydium (~0.15 SOL) pool, or 4) Using our free Burn, Airdrop, Safety & Rent Reclaimer tools. Tap a question below!";
  };

  const sendMsg = (text) => {
    const clean = (text || input).trim();
    if (!clean) return;
    setMsgs((prev) => [...prev, { role: "user", text: clean }, { role: "bot", text: replyTo(clean) }]);
    setInput("");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="fixed bottom-20 md:bottom-6 right-4 z-40 flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-3 rounded-full shadow-2xl shadow-emerald-500/40 active:scale-95 transition"
      >
        <Bot className="w-4 h-4" /> <span>AI Launch Guide</span>
      </button>

      {open && (
        <div className="fixed bottom-36 md:bottom-20 right-4 z-50 w-80 sm:w-96 bg-[#08130e] border border-emerald-500/50 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
            <span className="font-black text-xs text-emerald-400 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" /> PUMP.ROYAL AI SPECIALIST
            </span>
            <div className="flex items-center gap-2">
              {onOpenCreate && (
                <button
                  type="button"
                  onClick={() => { setOpen(false); onOpenCreate(); }}
                  className="inline-flex items-center gap-1 bg-emerald-500 text-black font-black text-[10px] px-2 py-1 rounded-lg"
                >
                  <Rocket className="w-3 h-3" /> Launch Now
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="text-gray-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-3 h-64 overflow-y-auto space-y-2.5 text-xs">
            {msgs.map((m, i) => (
              <div
                key={i}
                className={`p-2.5 rounded-xl leading-relaxed ${
                  m.role === "user"
                    ? "bg-emerald-500 text-black font-bold ml-8"
                    : "bg-[#040a07] border border-emerald-900/60 text-emerald-100 mr-4"
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>

          <div className="px-3 pb-2 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => sendMsg(p)}
                className="text-[10px] bg-emerald-950/70 hover:bg-emerald-500 hover:text-black text-emerald-300 border border-emerald-800/60 px-2 py-1 rounded-lg font-bold transition"
              >
                {p}
              </button>
            ))}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); sendMsg(); }} className="p-2.5 border-t border-emerald-900/60 flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about tools, fees, pools..."
              className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-xs text-white outline-none"
            />
            <button type="submit" className="bg-emerald-500 text-black p-2 rounded-xl font-black">
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
