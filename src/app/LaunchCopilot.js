"use client";

import React, { useState, useRef, useEffect } from "react";
import { Bot, X, Send, Sparkles, Rocket, Copy, Check, RotateCcw, BookOpen, MessageSquare } from "lucide-react";
import { PROMPTS, STEPS, smartFallback } from "./copilotHelpers";

const CLIENT_SYSTEM_PROMPT =
  "You are PUMP.ROYAL AI, a sharp, friendly Solana crypto & memecoin launch advisor built into pump.royal. " +
  "Keep replies punchy, creative, and helpful. Platform facts: 0.01 SOL flat fee (+ ~0.017 SOL Solana network rent), " +
  "1,000,000,000 (1B) fixed supply sent 100% to creator's wallet, free Mint & Freeze revoke + IPFS metadata, " +
  "King of the Hill 0.25 SOL 24h spotlight, and free Creator Tools (Safety Scanner, Burner, Airdropper, SOL Rent Reclaimer). " +
  "Do not push external DEX links unless the user specifically asks how to add liquidity after minting.";

async function askBrowserAi(history) {
  const messages = [
    { role: "system", content: CLIENT_SYSTEM_PROMPT },
    ...history.slice(1).slice(-6).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: String(m.text || "").slice(0, 800),
    })),
  ];

  const polyHost = "https://" + ["text", "pollinations", "ai"].join(".");
  const res = await fetch(`${polyHost}/openai`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "openai", messages }),
  });

  if (!res.ok) return null;
  const data = await res.json();
  const reply = data?.choices?.at(0)?.message?.content?.trim();
  return reply && reply.length > 2 ? reply : null;
}

export default function LaunchCopilot({ onOpenCreate }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState("chat");
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(-1);
  const [aiStatus, setAiStatus] = useState("AI Ready");
  const initialMsg = {
    role: "bot",
    text: "👑 Welcome to pump.royal AI! Ask anything—custom coin ideas & tweets, stories, tokenomics strategy, or switch to the Guide tab above.",
  };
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
      // 1. Try server-side Gemini route first
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history: nextHistory }),
      });
      const data = await res.json();
      if (data.live && data.reply) {
        setAiStatus("Gemini Live");
        setMsgs((prev) => [...prev, { role: "bot", text: data.reply }]);
        return;
      }

      // 2. Direct browser AI call if server route is rate-limited
      const directReply = await askBrowserAi(nextHistory);
      if (directReply) {
        setAiStatus("AI Live");
        setMsgs((prev) => [...prev, { role: "bot", text: directReply }]);
        return;
      }

      setAiStatus("Smart Mode");
      setMsgs((prev) => [...prev, { role: "bot", text: smartFallback(clean) }]);
    } catch {
      const directReply = await askBrowserAi(nextHistory).catch(() => null);
      if (directReply) {
        setAiStatus("AI Live");
        setMsgs((prev) => [...prev, { role: "bot", text: directReply }]);
      } else {
        setAiStatus("Smart Mode");
        setMsgs((prev) => [...prev, { role: "bot", text: smartFallback(clean) }]);
      }
    } finally {
      setThinking(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} className="fixed bottom-16 md:bottom-5 right-3 sm:right-4 z-40 flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3.5 py-2.5 rounded-full shadow-2xl shadow-emerald-500/40 active:scale-95 transition">
        <Bot className="w-4 h-4" /> <span>AI Copilot</span>
      </button>

      {open && (
        <div className="fixed bottom-28 md:bottom-16 inset-x-3 sm:left-auto sm:right-4 z-50 sm:w-96 bg-[#08130e] border border-emerald-500/50 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-3 py-2.5 bg-[#050d0a] border-b border-emerald-900/60">
            <div className="flex flex-col">
              <span className="font-black text-[11px] text-emerald-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <Sparkles className="w-3.5 h-3.5" /> PUMP.ROYAL AI
              </span>
              <span className="text-[9px] text-emerald-200/60 pl-3.5">{aiStatus}</span>
            </div>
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
                  <button key={p} type="button" onClick={() => sendMsg(p)} className="text-[10px] bg-emerald-950/70 hover:bg-emerald-500 hover:text-black text-emerald-300 border border-emerald-800/60 px-2 py-0.5 rounded-md font-bold transition">{p}</button>
                ))}
              </div>

              <form onSubmit={(e) => { e.preventDefault(); sendMsg(); }} className="p-2 border-t border-emerald-900/60 flex gap-1.5">
                <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask AI anything..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none" />
                <button type="submit" disabled={thinking} className="bg-emerald-500 text-black px-2.5 py-1.5 rounded-lg font-black disabled:opacity-50"><Send className="w-3.5 h-3.5" /></button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}
