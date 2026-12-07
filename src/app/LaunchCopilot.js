"use client";

import React, { useState, useRef, useEffect } from "react";
import { Bot, X, Send, Rocket, Copy, Check, RotateCcw, Globe } from "lucide-react";

const QUICK_PROMPTS = [
  "What is live SOL price & top movers?",
  "Generate viral coin + tweet",
  "How to improve & grow my website?",
  "Explain fixed 80/20 Meteora pool",
];

export default function LaunchCopilot({ onOpenCreate, allCoins = [] }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("chat");
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(-1);
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "🌐 **pump.royal Live AI** connected! I learn in real time from your website's live market terminal, your minted coins, and live world/crypto data. Ask me anything!",
    },
  ]);

  const endRef = useRef(null);

  useEffect(() => {
    if (open && endRef.current) {
      endRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open, thinking]);

  // Build real-time snapshot of everything currently live on the user's website
  const buildLiveSiteContext = () => {
    const lines = [];
    if (Array.isArray(allCoins) && allCoins.length > 0) {
      const top5 = [...allCoins]
        .sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0))
        .slice(0, 5)
        .map(
          (c) =>
            `$${c.baseToken?.symbol} ($${Number(c.priceUsd || 0).toFixed(6)}, 24h: ${
              Number(c.priceChange?.h24 || 0) >= 0 ? "+" : ""
            }${Number(c.priceChange?.h24 || 0).toFixed(1)}%)`
        )
        .join(", ");
      lines.push(`Top Live Coins on pump.royal right now (${allCoins.length} total tracked): ${top5}`);
    }

    try {
      const myCoins = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(myCoins) && myCoins.length > 0) {
        lines.push(
          `User's Minted Coins in My Coins: ${myCoins
            .slice(0, 5)
            .map((c) => `${c.name} ($${c.symbol})`)
            .join(", ")}`
        );
      }
    } catch {}

    return lines.join("\n");
  };

  const sendMessage = async (textToSend) => {
    const clean = String(textToSend || input).trim();
    if (!clean || thinking) return;

    const userMsg = { role: "user", text: clean };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textToSend) setInput("");
    setThinking(true);

    try {
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(-8),
          siteContext: buildLiveSiteContext(),
        }),
      });

      const json = await res.json();
      const replyText =
        json?.reply ||
        "I synced the latest market data—ask me about any live coin, Solana launch step, or world topic!";

      setMessages((prev) => [...prev, { role: "assistant", text: replyText }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "⚠️ Temporary network hiccup reaching live search—please send your question once more!",
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const resetChat = () => {
    setMessages([
      {
        role: "assistant",
        text: "🌐 Memory cleared! Ask me anything about live market prices, your website coins, or anything in the world.",
      },
    ]);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-16 md:bottom-4 right-4 z-40 inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-full shadow-xl shadow-emerald-500/30 transition"
      >
        <Bot className="w-4 h-4" />
        <span>AI Copilot</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-16 md:bottom-4 right-3 z-50 w-[340px] sm:w-[380px] bg-[#07120d] border border-emerald-500/50 rounded-2xl shadow-2xl overflow-hidden text-xs">
      <div className="bg-[#040a07] border-b border-emerald-900/70 px-3.5 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <div>
            <span className="font-black text-white text-xs flex items-center gap-1 leading-none">
              PUMP.ROYAL AI <Globe className="w-3 h-3 text-emerald-400" />
            </span>
            <span className="text-[9px] text-emerald-300/70">Real-Time Web &amp; Site Intelligence</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenCreate && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenCreate();
              }}
              className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[10px] px-2.5 py-1 rounded-lg"
            >
              <Rocket className="w-3 h-3" /> Launch
            </button>
          )}
          <button
            type="button"
            onClick={resetChat}
            title="Reset chat"
            className="p-1 text-emerald-300/70 hover:text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 text-gray-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 bg-[#040a07] border-b border-emerald-900/60 p-1 gap-1">
        <button
          type="button"
          onClick={() => setTab("chat")}
          className={`py-1 rounded-lg font-black text-[11px] transition ${
            tab === "chat" ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"
          }`}
        >
          Live AI Chat
        </button>
        <button
          type="button"
          onClick={() => setTab("guide")}
          className={`py-1 rounded-lg font-black text-[11px] transition ${
            tab === "guide" ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"
          }`}
        >
          4-Step Guide
        </button>
      </div>

      {tab === "guide" ? (
        <div className="p-3.5 space-y-2.5 max-h-[340px] overflow-y-auto text-[11px] text-emerald-100/85">
          <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
            <b className="text-emerald-400 block">Step 1: Connect Solana Wallet</b>
            <span>Connect Phantom, Solflare, or Trust Wallet on Solana Mainnet.</span>
          </div>
          <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
            <b className="text-emerald-400 block">Step 2: Mint Your Coin (0.01 SOL)</b>
            <span>Create a 1,000,000,000 supply SPL token with on-chain name, ticker &amp; 3D IPFS logo.</span>
          </div>
          <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
            <b className="text-emerald-400 block">Step 3: Deploy Fixed 80/20 Pool (~0.0435 SOL)</b>
            <span>Lock 80% (800M) into a live Meteora pool + keep 20% (200M) creator equity.</span>
          </div>
          <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
            <b className="text-emerald-400 block">Step 4: Boost Visibility (1 SOL)</b>
            <span>Claim #1 King of the Hill for 24h homepage spotlight exposure.</span>
          </div>
        </div>
      ) : (
        <>
          <div className="p-3 space-y-2.5 max-h-[250px] overflow-y-auto">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`rounded-xl p-2.5 text-[11px] leading-relaxed ${
                  m.role === "user"
                    ? "bg-emerald-500 text-black font-bold ml-8"
                    : "bg-[#040a07] border border-emerald-900/70 text-emerald-100/90 mr-4"
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>
                {m.role === "assistant" && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(m.text);
                      setCopiedIdx(i);
                      setTimeout(() => setCopiedIdx(-1), 1500);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 text-[9px] text-emerald-400 hover:text-emerald-300 font-bold"
                  >
                    {copiedIdx === i ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                    <span>{copiedIdx === i ? "Copied" : "Copy"}</span>
                  </button>
                )}
              </div>
            ))}
            {thinking && (
              <div className="bg-[#040a07] border border-emerald-900/70 text-emerald-300 rounded-xl p-2.5 text-[11px] mr-8 animate-pulse">
                Searching live web &amp; market data...
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="px-3 pb-2 flex flex-wrap gap-1">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={thinking}
                onClick={() => sendMessage(qp)}
                className="text-[9px] font-bold px-2 py-1 rounded-lg bg-[#040a07] hover:bg-emerald-950/70 border border-emerald-900/70 text-emerald-300 transition disabled:opacity-50"
              >
                {qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-2.5 bg-[#040a07] border-t border-emerald-900/70 flex items-center gap-1.5"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your site, crypto, or anything in the world..."
              className="flex-1 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-[11px] text-white outline-none"
            />
            <button
              type="submit"
              disabled={thinking}
              className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black p-2 rounded-xl shrink-0 transition"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
