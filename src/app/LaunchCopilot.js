"use client";

import React, { useState, useRef, useEffect } from "react";
import { Bot, X, Send, Sparkles, Rocket, Copy, Check, RotateCcw, BookOpen, MessageSquare } from "lucide-react";

const PROMPTS = [
  "Why is pump.royal best?",
  "Meteora price for 0.1 SOL",
  "Generate viral coin + tweet",
  "Explain all free tools",
];

const STEPS = [
  { num: "1", title: "Connect Phantom (Mainnet)", desc: "Have ~0.03 SOL ready (covers our 0.01 SOL flat fee + ~0.015 SOL Solana rent)." },
  { num: "2", title: "Mint 1B Tokens in 10s", desc: "Tap 'Start a New Coin', upload or auto-generate a logo, and approve. 1,000,000,000 tokens + revoked authorities land in your wallet." },
  { num: "3", title: "Open Meteora Pool (~0.02 SOL)", desc: "Copy your Mint Address from '💼 My Coins', go to app.meteora.ag/pools/create, and pair 960M tokens (96%) with starting SOL (keep 40M / 4%)." },
  { num: "4", title: "Use Free Tools & Promote", desc: "Burn supply, airdrop holders, reclaim empty SOL rent in '🛠️ Tools', or pin your coin at the top for 0.25 SOL." },
];

function smartFallback(q) {
  const low = q.toLowerCase();
  const m = low.match(/(\d+(\.\d+)?)\s*sol/);
  if (m) {
    const s = parseFloat(m);
    const p = (s / 960000000).toFixed(12).replace(/0+$/, "");
    return `🧮 Meteora Pool Math for ${s} SOL:\n• Base Tokens (96%): 960,000,000\n• Keep in Wallet (4%): 40,000,000\n• Initial Price: ${p} SOL\n• Bin Step: 100 | Base Fee: 1%`;
  }
  if (low.includes("idea") || low.includes("viral") || low.includes("tweet") || low.includes("coin")) {
    const list = [
      { n: "Emerald King", t: "$EKING", l: "The sovereign meme monarch of Solana—1B fixed supply, zero sniper curves." },
      { n: "Turbo Chai", t: "$CHAI", l: "Fueling 24/7 Solana degen trading from India to the global charts." },
      { n: "Quantum Pepe", t: "$QPEPE", l: "Next-gen Solana frog with 100% revoked authorities & Meteora liquidity." },
    ];
    const x = list[Math.floor(Math.random() * list.length)];
    return `✨ Viral Coin Idea:\n• Name: ${x.n} (${x.t})\n• Story: ${x.l}\n• Tweet: "Just launched ${x.t} (${x.n}) on @pumproyal — 1B supply, Mint & Freeze 100% revoked! 🚀"`;
  }
  if (low.includes("best") || low.includes("why")) {
    return "🏆 Why pump.royal Beats Everyone:\n• Just 0.01 SOL flat fee (10x–30x cheaper than competitors)\n• 100% of 1B supply goes straight to YOUR wallet (no Pump.fun sniper bots)\n• Free Mint & Freeze revoke + IPFS logo + Meteora (~0.02 SOL) pool handoff";
  }
  return "🛠️ Free Built-In Suite:\n• 💼 My Coins: Tracks every coin you minted with 1-click CA copy & Meteora links\n• 🛡️ Safety Scanner, 🔥 Token Burner, 🪂 Airdropper & ♻️ Free SOL Rent Reclaimer in '🛠️ Tools'";
}

export default function LaunchCopilot({ onOpenCreate }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState("chat");
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(-1);
  const initialMsg = { role: "bot", text: "👑 Welcome to pump.royal AI! Ask anything—custom coin ideas & tweets, Meteora pool math for any SOL amount, or switch to the Guide tab above." };
  const [msgs, setMsgs] = useState([initialMsg]);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, open, thinking, view]);

  const sendMsg = async (text) => {
    const clean = (text || input).trim();
    if (!clean || thinking) return;
    const nextHistory = [...msgs, { role: "user", text: clean }];
    setMsgs(nextHistory);
    setInput("");
    setThinking(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history: nextHistory }),
      });
      const data = await res.json();
      setMsgs((prev) => [...prev, { role: "bot", text: data.reply || smartFallback(clean) }]);
    } catch {
      setMsgs((prev) => [...prev, { role: "bot", text: smartFallback(clean) }]);
    } finally {
      setThinking(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} className="fixed bottom-16 md:bottom-5 right-4 z-40 flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3.5 py-2.5 rounded-full shadow-2xl shadow-emerald-500/40 active:scale-95 transition">
        <Bot className="w-4 h-4" /> <span>AI Copilot</span>
      </button>

      {open && (
        <div className="fixed bottom-28 md:bottom-16 right-4 z-50 w-80 sm:w-96 bg-[#08130e] border border-emerald-500/50 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-3 py-2.5 bg-[#050d0a] border-b border-emerald-900/60">
            <span className="font-black text-[11px] text-emerald-400 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> PUMP.ROYAL AI
            </span>
            <div className="flex items-center gap-1">
              {onOpenCreate && (
                <button type="button" onClick={() => { setOpen(false); onOpenCreate(); }} className="inline-flex items-center gap-1 bg-emerald-500 text-black font-black text-[10px] px-2 py-1 rounded-md">
                  <Rocket className="w-3 h-3" /> Launch
                </button>
              )}
              <button type="button" onClick={() => setMsgs([initialMsg])} title="Reset chat" className="p-1 text-gray-400 hover:text-white"><RotateCcw className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => setOpen(false)} className="p-1 text-gray-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
          </div>

          <div className="grid grid-cols-2 bg-[#040a07] border-b border-emerald-900/60 p-1 gap-1 text-[11px] font-bold">
            <button type="button" onClick={() => setView("chat")} className={`flex items-center justify-center gap-1 py-1 rounded-lg ${view === "chat" ? "bg-emerald-500 text-black font-black" : "text-emerald-200/70"}`}>
              <MessageSquare className="w-3 h-3" /> AI Chat
            </button>
            <button type="button" onClick={() => setView("guide")} className={`flex items-center justify-center gap-1 py-1 rounded-lg ${view === "guide" ? "bg-emerald-500 text-black font-black" : "text-emerald-200/70"}`}>
              <BookOpen className="w-3 h-3" /> 4-Step Guide
            </button>
          </div>

          {view === "guide" ? (
            <div className="p-3 h-72 overflow-y-auto space-y-2.5 text-[11px]">
              {STEPS.map((s) => (
                <div key={s.num} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5">
                  <p className="font-black text-emerald-400">Step {s.num}: {s.title}</p>
                  <p className="text-emerald-100/80 mt-0.5 leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="p-3 h-60 overflow-y-auto space-y-2 text-[11px]">
                {msgs.map((m, i) => (
                  <div key={i} className={`p-2.5 rounded-xl whitespace-pre-line leading-relaxed ${m.role === "user" ? "bg-emerald-500 text-black font-bold ml-8" : "bg-[#040a07] border border-emerald-900/60 text-emerald-100 mr-3"}`}>
                    {m.text}
                    {m.role === "bot" && (
                      <button type="button" onClick={() => { navigator.clipboard.writeText(m.text); setCopiedIdx(i); setTimeout(() => setCopiedIdx(-1), 1500); }} className="mt-1 inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold">
                        {copiedIdx === i ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {copiedIdx === i ? "Copied" : "Copy"}
                      </button>
                    )}
                  </div>
                ))}
                {thinking && <div className="bg-[#040a07] border border-emerald-900/60 text-emerald-400 p-2 rounded-xl mr-12 animate-pulse font-bold">Thinking...</div>}
                <div ref={endRef} />
              </div>

              <div className="px-3 pb-2 flex flex-wrap gap-1">
                {PROMPTS.map((p) => (
                  <button key={p} type="button" onClick={() => sendMsg(p)} className="text-[10px] bg-emerald-950/70 hover:bg-emerald-500 hover:text-black text-emerald-300 border border-emerald-800/60 px-2 py-0.5 rounded-md font-bold transition">
                    {p}
                  </button>
                ))}
              </div>

              <form onSubmit={(e) => { e.preventDefault(); sendMsg(); }} className="p-2 border-t border-emerald-900/60 flex gap-1.5">
                <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask AI anything..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none" />
                <button type="submit" disabled={thinking} className="bg-emerald-500 text-black px-2.5 py-1.5 rounded-lg font-black disabled:opacity-50"><Send className="w-3.5 h-3.5" /></button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}
