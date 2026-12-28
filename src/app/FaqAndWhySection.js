"use client";

import React, { useState } from "react";
import { ShieldCheck, Zap, Sparkles, Lock, ChevronDown, CheckCircle2, Coins, GraduationCap, LineChart } from "lucide-react";

const WHY_CARDS = [
  {
    title: "Launch for ~$2.50",
    desc: "About 0.044 SOL, including your $1 first buy. One wallet approval, live on Meteora in seconds, no liquidity needed.",
    icon: Zap,
  },
  {
    title: "Creators Earn Forever",
    desc: "Half of every trading fee, a free 5% of supply at graduation, and half of the locked pool's fees for as long as the coin trades.",
    icon: Coins,
  },
  {
    title: "Rug-Proof by Design",
    desc: "No mint or freeze authority, SOL locked in the curve before graduation, and graduated liquidity permanently locked. Nobody can pull it.",
    icon: ShieldCheck,
  },
  {
    title: "Fast Graduation",
    desc: "Coins graduate at about $5,000 market cap into a real Meteora pool, tradable in Phantom, Trust, Jupiter and on DexScreener.",
    icon: GraduationCap,
  },
  {
    title: "Real Charts Only",
    desc: "Candles from Binance, GeckoTerminal, DexScreener and on-chain trades. Never estimated or made-up prices, down to 15-second candles.",
    icon: LineChart,
  },
  {
    title: "100+ Pro Tools & AI Copilot",
    desc: "Safety scans, holder maps, airdrops, burns and more, plus an AI copilot that checks coins and answers questions live.",
    icon: Sparkles,
  },
  {
    title: "100% Non-Custodial",
    desc: "We never hold your keys or funds. Every transaction is built in your browser, simulated first, then signed in your own wallet.",
    icon: Lock,
  },
  {
    title: "Fair for Buyers",
    desc: "Smooth curve pricing, a minimum creator buy, and coin-quality checks that hide fake market caps and unbacked gains.",
    icon: CheckCircle2,
  },
];

const FAQS = [
  {
    q: "How much does it cost to launch a coin?",
    a: "About 0.044 SOL (~$2.50) in total: ~0.015 SOL of Solana account rent, the 0.01 SOL launch fee, and your own first buy of at least $1, which gets you about 634,000 tokens. You don't need to add any liquidity.",
  },
  {
    q: "How does the bonding curve work?",
    a: "Every coin starts at about $1,560 market cap on a Meteora bonding curve. Buyers buy from the curve and sellers sell back to it, so the price moves smoothly with demand. All the SOL people pay stays locked in the curve until graduation.",
  },
  {
    q: "What is graduation?",
    a: "When buyers have put in about $1,600 worth of SOL (the exact SOL is fixed when the launch settings are created), the coin reaches about $5,000 market cap and Meteora automatically moves it into a normal Meteora DAMM v2 pool. That pool's liquidity is permanently locked, half for CreateCrypto and half for the creator, and it trades in every Solana wallet and on DexScreener.",
  },
  {
    q: "What does the creator get?",
    a: "Half of every trading fee from the first trade (claim it on My Coins), a free 5% of the supply at graduation (claim it on Jupiter Lock, linked from My Coins), and half of the graduated pool's trading fees for as long as the coin trades.",
  },
  {
    q: "What are the fees for traders?",
    a: "1% on each buy or sell, both on the curve and in the graduated pool. Meteora keeps 20% of that fee; the rest is split equally between the creator and CreateCrypto.",
  },
  {
    q: "Can a creator rug pull?",
    a: "Not the usual way. There's no mint or freeze authority, so nobody can print tokens or freeze wallets. Before graduation the SOL is locked inside the curve, and after graduation the pool's liquidity is permanently locked. A creator can still sell the tokens they bought or received, like anyone else.",
  },
  {
    q: "Can I sell my 5% after graduation?",
    a: "Yes. Right after graduation the pool holds the SOL raised from buyers, so a 5% share can be sold straight away (about $70 at once, more when sold gradually or while people are buying). Use the Simulators above to see the value at any market cap.",
  },
  {
    q: "Which wallets can I use, and how do I get SOL?",
    a: "Phantom, Solflare, Trust Wallet, Backpack and other Solana wallets. In India, connect your wallet and tap Add money with UPI (Onmeta: pay with UPI or IMPS, the SOL goes straight to your wallet), or buy SOL on an Indian exchange and send it to your wallet.",
  },
  {
    q: "What is King of the Hill?",
    a: "Pay ₹4,650 (in SOL, at today's price) to put a coin you launched here on the King of the Hill banner (Home page, Markets and Pro Hub) for 24 hours: tick it in the launch form, or press King of the Hill on the coin in My Coins. Claims are read from the blockchain and queued, so every visitor sees the current king.",
  },
  {
    q: "How does the Tools pass work?",
    a: "You can preview all 100+ tools for free. A pass unlocks them for 6 months (0.015 SOL) or 1 year (0.02 SOL), paid from your wallet and verified on-chain.",
  },
  {
    q: "Are the charts and prices real?",
    a: "Yes. Every chart, sparkline and price comes from Binance, GeckoTerminal, DexScreener, pump.fun or on-chain trades. If a coin has no real data yet, we show a loading or empty state instead of an estimate.",
  },
  {
    q: "Does CreateCrypto ever hold my funds or private keys?",
    a: "Never. Every transaction is built in your browser, simulated before you sign, and signed in your own wallet. We can't move your funds.",
  },
];

export default function FaqAndWhySection() {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <section className="space-y-4 pt-2 text-xs">
      {/* Why Choose CreateCrypto */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-black text-sm text-white flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Why Choose CreateCrypto?
          </h2>
          <span className="text-[10px] font-bold text-emerald-400">Launch · Trade · Earn</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {WHY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-1.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <h3 className="font-black text-white text-xs">{card.title}</h3>
                <p className="text-[11px] text-emerald-100/70 leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Frequently Asked Questions */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-2.5">
        <h2 className="font-black text-sm text-white">Frequently Asked Questions (FAQ)</h2>
        <div className="divide-y divide-emerald-950/80 border border-emerald-900/60 rounded-xl overflow-hidden bg-[#040a07]">
          {FAQS.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-emerald-950/30 transition"
                >
                  <span className="font-bold text-white text-xs">{item.q}</span>
                  <ChevronDown className={`w-4 h-4 text-emerald-400 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="px-3.5 pb-3 text-[11px] text-emerald-100/75 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
