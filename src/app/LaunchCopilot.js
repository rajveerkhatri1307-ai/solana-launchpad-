"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Bot, X, Send, Copy, Check, RotateCcw, Square, Sparkles, ArrowRight, Loader2, Maximize2, Minimize2, Mic, MicOff, Volume2, VolumeX, LineChart, Globe, ShieldCheck } from "lucide-react";
import { QUICK_PROMPTS, getCopilotReply } from "./aiKnowledge";

const STORE_KEY = "pumproyal_copilot_chat_v2";
const GREETING = {
  role: "assistant",
  text: "Hey, I'm **Royal**, your pump.royal copilot. I can walk you through launching a coin, setting up a Meteora pool, picking the right tools, or check any token live. What are you working on?",
};

// ---------- tiny, safe markdown renderer (bold, italics, code, links, lists) ----------
function inline(text, keyBase) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s)]+)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith("**")) out.push(<b key={k} className="text-white">{tok.slice(2, -2)}</b>);
    else if (tok.startsWith("`")) out.push(<code key={k} className="bg-black/40 px-1 rounded text-emerald-300 break-all">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith("[")) {
      const label = tok.slice(1, tok.indexOf("]"));
      out.push(<a key={k} href={m[2]} target="_blank" rel="noreferrer" className="text-emerald-400 underline hover:text-white">{label}</a>);
    } else out.push(<a key={k} href={tok} target="_blank" rel="noreferrer" className="text-emerald-400 underline hover:text-white break-all">{tok.replace(/^https?:\/\//, "").slice(0, 40)}</a>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Markdown({ text }) {
  const lines = String(text || "").replace(/\n{3,}/g, "\n\n").split("\n");
  const blocks = [];
  let list = null;
  const flush = () => {
    if (list) blocks.push(list);
    list = null;
  };
  lines.forEach((raw, i) => {
    const line = raw.replace(/^#{1,4}\s+/, (h) => (h ? "" : h));
    const bullet = line.match(/^\s*[-*•]\s+(.*)/);
    const num = line.match(/^\s*(\d+)[.)]\s+(.*)/);
    if (bullet || num) {
      const type = bullet ? "ul" : "ol";
      if (!list || list.type !== type) {
        flush();
        list = { type, items: [] };
      }
      list.items.push(bullet ? bullet[1] : num[2]);
      return;
    }
    flush();
    if (line.trim()) blocks.push({ type: "p", text: line, heading: /^#{1,4}\s/.test(raw) });
    else blocks.push({ type: "gap" });
  });
  flush();
  return (
    <div className="space-y-1">
      {blocks.map((b, i) =>
        b.type === "ul" || b.type === "ol" ? (
          React.createElement(
            b.type,
            { key: i, className: `${b.type === "ul" ? "list-disc" : "list-decimal"} pl-4 space-y-0.5 marker:text-emerald-500` },
            b.items.map((it, j) => <li key={j}>{inline(it, `${i}-${j}`)}</li>)
          )
        ) : b.type === "gap" ? (
          <div key={i} className="h-0.5" />
        ) : (
          <p key={i} className={b.heading ? "font-black text-white" : ""}>{inline(b.text, String(i))}</p>
        )
      )}
    </div>
  );
}

const fmtUsd = (n) => {
  const v = Number(n || 0);
  if (!v) return "—";
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
};

// The AI ends replies with ">> question | question": split that off as clickable follow-ups
function splitFollowups(text, streaming) {
  const t = String(text || "");
  const m = t.match(/(^|\n)[ \t]*>>[^\n]*$/);
  if (!m) {
    if (streaming && /(^|\n)[ \t]*>?$/.test(t) && t.endsWith(">")) return { body: t.replace(/\n?[ \t]*>$/, ""), followups: [] };
    return { body: t, followups: [] };
  }
  const body = t.slice(0, m.index).trimEnd();
  const followups = streaming
    ? []
    : m[0]
        .replace(/^\s*>>/, "")
        .split("|")
        .map((x) => x.trim().replace(/^["']|["']$/g, ""))
        .filter((x) => x && x.length <= 90)
        .slice(0, 3);
  return { body, followups };
}

const plain = (t) => String(t || "").replace(/\*\*|`|#+\s/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/https?:\/\/\S+/g, "");

function CoinCard({ c, onChart, onAsk }) {
  const [copied, setCopied] = useState(false);
  const ch = Number(c.priceChange?.h24);
  const price = Number(c.priceUsd || 0);
  const sym = c.baseToken?.symbol || "?";
  return (
    <div className="bg-[#08130e] border border-emerald-900/70 rounded-xl p-2 flex items-center gap-2">
      {c.info?.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.info.imageUrl} alt="" className="w-8 h-8 rounded-lg object-cover shrink-0 bg-black" onError={(e) => (e.currentTarget.style.display = "none")} />
      ) : (
        <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-300 font-black text-[10px] flex items-center justify-center shrink-0">{sym.slice(0, 3)}</div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="text-white font-black truncate text-[12px]">{sym}</span>
          {Number.isFinite(ch) && <span className={`text-[10px] font-bold ${ch >= 0 ? "text-emerald-400" : "text-red-400"}`}>{ch >= 0 ? "+" : ""}{ch.toFixed(1)}%</span>}
          {c.score !== undefined && (
            <span className={`inline-flex items-center gap-0.5 text-[9px] font-black px-1 rounded ${c.score >= 80 ? "bg-emerald-500/20 text-emerald-300" : c.score >= 50 ? "bg-yellow-500/20 text-yellow-300" : "bg-red-500/20 text-red-300"}`}>
              <ShieldCheck className="w-2.5 h-2.5" />
              {c.score}
            </span>
          )}
        </div>
        <div className="text-[10px] text-emerald-200/60 truncate">
          {price ? (price < 0.01 ? `$${price.toPrecision(3)}` : `$${price.toLocaleString("en-US", { maximumFractionDigits: 4 })}`) : "—"} · MC {fmtUsd(c.marketCap || c.fdv)} · Liq {fmtUsd(c.liquidity?.usd)}
        </div>
      </div>
      <div className="flex flex-col gap-1 shrink-0">
        <button type="button" onClick={() => onChart(c)} className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[10px] px-2 py-0.5 rounded-md">
          <LineChart className="w-3 h-3" /> Chart
        </button>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(c.baseToken?.address || "");
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
            className="text-[9.5px] font-bold text-emerald-300 hover:text-white px-1"
          >
            {copied ? "Copied" : "CA"}
          </button>
          {c.score === undefined && (
            <button type="button" onClick={() => onAsk(`Is ${c.baseToken?.address} safe?`)} className="text-[9.5px] font-bold text-emerald-300 hover:text-white px-1">
              Safety
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LaunchCopilot({ onOpenCreate, onNavigate, onOpenChart, section = "market", allCoins = [] }) {
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const [big, setBig] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [copiedIdx, setCopiedIdx] = useState(-1);
  const [messages, setMessages] = useState([GREETING]);
  const [live, setLive] = useState(true);
  const [provider, setProvider] = useState("");
  const [listening, setListening] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState(-1);
  const [canVoice, setCanVoice] = useState(false);
  const recRef = useRef(null);
  useEffect(() => {
    setCanVoice(typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    return () => {
      try {
        window.speechSynthesis?.cancel();
        recRef.current?.abort();
      } catch {}
    };
  }, []);

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = navigator.language || "en-IN";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finalText = "";
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      setInput((finalText + interim).trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => {
      setListening(false);
      if (finalText.trim()) send(finalText.trim());
    };
    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const speak = (i, text) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
    if (!synth) return;
    if (speakingIdx === i) {
      synth.cancel();
      setSpeakingIdx(-1);
      return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(plain(text));
    u.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : navigator.language || "en-IN";
    u.onend = () => setSpeakingIdx(-1);
    u.onerror = () => setSpeakingIdx(-1);
    setSpeakingIdx(i);
    synth.speak(u);
  };
  const endRef = useRef(null);
  const abortRef = useRef(null);
  const inputRef = useRef(null);

  // Restore the last conversation
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (Array.isArray(saved) && saved.length) setMessages(saved.slice(-30));
    } catch {}
  }, []);
  useEffect(() => {
    if (busy) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {}
  }, [messages, busy]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, open, status]);
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  const buildContext = () => {
    const coins = (Array.isArray(allCoins) ? allCoins : [])
      .filter((c) => c?.baseToken?.symbol)
      .slice()
      .sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0))
      .slice(0, 15)
      .map((c) => {
        const ch = Number(c.priceChange?.h24);
        return `${c.baseToken.symbol} (${c.baseToken.name || ""}) price $${Number(c.priceUsd || 0).toPrecision(4)}, mcap ${fmtUsd(c.marketCap || c.fdv)}, vol24h ${fmtUsd(c.volume?.h24)}, 24h ${Number.isFinite(ch) ? (ch >= 0 ? "+" : "") + ch.toFixed(1) + "%" : "n/a"}, CA ${c.baseToken.address || ""}`;
      });
    let myCoins = [];
    try {
      const mine = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(mine)) myCoins = mine.slice(0, 8).map((c) => `${c.name} ($${c.symbol}) ${c.mint || c.address || ""}`);
    } catch {}
    return { section, wallet: wallet.publicKey?.toBase58() || "", coins, myCoins };
  };

  const doAction = (a) => {
    if (a.section === "create") {
      onOpenCreate?.();
      setOpen(false);
    } else {
      onNavigate?.(a.section);
      if (typeof window !== "undefined" && window.innerWidth < 640) setOpen(false);
    }
  };

  const offline = (q) => {
    const r = getCopilotReply(q);
    setMessages((prev) => [...prev, { role: "assistant", text: r.text, actions: r.actions, offline: true }]);
  };

  const send = async (text) => {
    const q = String(text ?? input).trim();
    if (!q || busy) return;
    setInput("");
    const history = [...messages, { role: "user", text: q }];
    setMessages([...history, { role: "assistant", text: "", actions: [], streaming: true }]);
    setBusy(true);
    setStatus("");
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const patch = (fn) =>
      setMessages((prev) => {
        const next = prev.slice();
        const lastMsg = { ...next[next.length - 1] };
        fn(lastMsg);
        next[next.length - 1] = lastMsg;
        return next;
      });

    try {
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.filter((m) => !m.offline || m.role === "user").map((m) => ({ role: m.role, text: m.role === "assistant" ? splitFollowups(m.text).body : m.text })),
          context: buildContext(),
        }),
        signal: ctrl.signal,
      });
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !type.includes("ndjson")) {
        const j = await res.json().catch(() => ({}));
        setMessages(history);
        if (j.limited) setMessages([...history, { role: "assistant", text: j.reply }]);
        else {
          setLive(false);
          offline(q);
        }
        return;
      }
      setLive(true);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let gotText = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let ev;
          try {
            ev = JSON.parse(line);
          } catch {
            continue;
          }
          if (ev.t === "d") {
            if (ev.v.trim()) {
              gotText = true;
              setStatus("");
            }
            patch((m) => (m.text += ev.v));
          } else if (ev.t === "s") setStatus(ev.v);
          else if (ev.t === "p") setProvider(ev.v);
          else if (ev.t === "c") patch((m) => (m.coins = [...(m.coins || []).filter((x) => !ev.coins.some((y) => y.pairAddress === x.pairAddress)), ...ev.coins].slice(-6)));
          else if (ev.t === "w") patch((m) => (m.sources = [...(m.sources || []), ...ev.sources].slice(0, 6)));
          else if (ev.t === "a") patch((m) => (m.actions = [...(m.actions || []).filter((x) => x.section !== ev.section), { section: ev.section, label: ev.label }]));
          else if (ev.t === "e") {
            // Live AI failed: say so and offer a one-tap retry (offline canned answers would be confusing)
            const retry = `\n>> ${q.length > 70 ? q.slice(0, 67) + "..." : q}`;
            if (!gotText) patch((m) => (m.text = `${ev.v} Tap below to ask again.${q.length <= 70 ? retry : ""}`));
            else patch((m) => (m.text += `\n\n${ev.v}`));
          }
        }
      }
    } catch (e) {
      if (e?.name === "AbortError") patch((m) => (m.text = (m.text || "").trim() + (m.text ? "" : "Stopped.")));
      else patch((m) => (m.text = (m.text || "").trim() || "Connection lost. Check your internet and try again."));
    } finally {
      patch((m) => {
        m.streaming = false;
        m.text = (m.text || "").trim();
      });
      setBusy(false);
      setStatus("");
      abortRef.current = null;
    }
  };

  const reset = () => {
    abortRef.current?.abort();
    setMessages([GREETING]);
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {}
  };

  const suggestions = messages.length <= 1 ? (wallet.publicKey ? ["Which tools should I use for my coin?", ...QUICK_PROMPTS.slice(0, 5)] : QUICK_PROMPTS) : [];

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-16 md:bottom-4 right-4 z-40 inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-full shadow-xl shadow-emerald-500/30 transition hover:scale-105"
      >
        <Bot className="w-4 h-4" />
        <span>Ask Royal AI</span>
        <span className="w-2 h-2 rounded-full bg-black/70 animate-pulse" />
      </button>
    );
  }

  return (
    <div
      className={`fixed z-50 bg-[#07120d] border border-emerald-500/50 shadow-2xl overflow-hidden text-xs flex flex-col inset-0 sm:inset-auto sm:bottom-4 sm:right-4 sm:rounded-2xl ${
        big ? "sm:w-[640px] sm:h-[82vh]" : "sm:w-[400px] sm:h-[600px]"
      } max-sm:pb-[env(safe-area-inset-bottom)]`}
    >
      {/* header */}
      <div className="bg-[#040a07] border-b border-emerald-900/70 px-3.5 py-2.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-700 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-black" />
            </div>
            <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#040a07] ${live ? "bg-emerald-400" : "bg-yellow-400"}`} />
          </div>
          <div>
            <p className="font-black text-white text-[13px] leading-none">Royal AI</p>
            <p className="text-[9.5px] text-emerald-300/70 mt-0.5">{live ? `Live AI${provider ? ` · ${provider}` : ""} · checks real on-chain data` : "Offline answers · live AI unavailable"}</p>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={reset} title="New chat" className="p-1.5 text-emerald-300/70 hover:text-white rounded-lg hover:bg-emerald-950/60">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setBig((b) => !b)} title={big ? "Smaller" : "Bigger"} className="hidden sm:block p-1.5 text-emerald-300/70 hover:text-white rounded-lg hover:bg-emerald-950/60">
            {big ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button type="button" onClick={() => setOpen(false)} title="Close" className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-emerald-950/60">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[85%] bg-emerald-500 text-black font-semibold rounded-2xl rounded-br-md px-3 py-2 text-[12px] whitespace-pre-wrap break-words">{m.text}</div>
            </div>
          ) : (
            <div key={i} className="flex gap-2">
              <div className="w-6 h-6 shrink-0 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center mt-0.5">
                <Bot className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="min-w-0 max-w-[88%] space-y-1.5">
                <div className="bg-[#040a07] border border-emerald-900/70 text-emerald-50/90 rounded-2xl rounded-tl-md px-3 py-2 text-[12px] leading-relaxed break-words">
                  {m.text ? <Markdown text={splitFollowups(m.text, m.streaming).body} /> : null}
                  {m.streaming && !m.text && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      {status ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                      {status || (
                        <span className="inline-flex gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" />
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:120ms]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:240ms]" />
                        </span>
                      )}
                    </span>
                  )}
                  {m.streaming && m.text && status && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-emerald-300/80 text-[11px]">
                      <Loader2 className="w-3 h-3 animate-spin" /> {status}
                    </p>
                  )}
                  {m.streaming && m.text && !status && <span className="inline-block w-1.5 h-3 bg-emerald-400 ml-0.5 animate-pulse align-middle" />}
                </div>
                {(m.coins || []).length > 0 && (
                  <div className="space-y-1.5">
                    {m.coins.map((c) => (
                      <CoinCard key={c.pairAddress} c={c} onAsk={(q) => send(q)} onChart={(pair) => { onOpenChart?.(pair); if (window.innerWidth < 640) setOpen(false); }} />
                    ))}
                  </div>
                )}
                {(m.sources || []).length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {m.sources.map((s, k) => (
                      <a key={k} href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 max-w-[180px] text-[10px] text-emerald-300/80 hover:text-white bg-[#08130e] border border-emerald-900/70 rounded-md px-1.5 py-0.5">
                        <Globe className="w-2.5 h-2.5 shrink-0" /> <span className="truncate">{s.title || "Source"}</span>
                      </a>
                    ))}
                  </div>
                )}
                {(m.actions || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.actions.map((a) => (
                      <button
                        key={a.section + a.label}
                        type="button"
                        onClick={() => doAction(a)}
                        className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-2.5 py-1 rounded-lg transition"
                      >
                        {a.label} <ArrowRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
                {!m.streaming && m.text && i > 0 && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(splitFollowups(m.text).body);
                        setCopiedIdx(i);
                        setTimeout(() => setCopiedIdx(-1), 1500);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] text-emerald-400/70 hover:text-emerald-300 font-bold"
                    >
                      {copiedIdx === i ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedIdx === i ? "Copied" : "Copy"}
                    </button>
                    <button type="button" onClick={() => speak(i, splitFollowups(m.text).body)} className="inline-flex items-center gap-1 text-[10px] text-emerald-400/70 hover:text-emerald-300 font-bold">
                      {speakingIdx === i ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                      {speakingIdx === i ? "Stop" : "Listen"}
                    </button>
                  </div>
                )}
                {!m.streaming && i === messages.length - 1 && !busy && splitFollowups(m.text).followups.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {splitFollowups(m.text).followups.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => send(f)}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/25 border border-emerald-600/50 text-emerald-200 transition text-left"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-8">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => (s.includes("paste a CA") ? (setInput(""), inputRef.current?.focus(), setInput("Is this coin safe? ")) : send(s))}
                className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-[#040a07] hover:bg-emerald-950/70 border border-emerald-800/70 text-emerald-300 transition text-left"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="p-2.5 bg-[#040a07] border-t border-emerald-900/70 flex items-end gap-1.5 shrink-0"
      >
        <textarea
          ref={inputRef}
          value={input}
          rows={1}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={listening ? "Listening..." : "Ask anything, or paste a token address..."}
          className="flex-1 resize-none max-h-28 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-[12px] text-white outline-none"
        />
        {canVoice && !busy && (
          <button
            type="button"
            onClick={toggleMic}
            title={listening ? "Stop listening" : "Speak your question"}
            className={`p-2.5 rounded-xl shrink-0 transition ${listening ? "bg-red-500 text-white animate-pulse" : "bg-[#08130e] border border-emerald-800/70 text-emerald-300 hover:text-white"}`}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
        )}
        {busy ? (
          <button type="button" onClick={() => abortRef.current?.abort()} title="Stop" className="bg-red-500 hover:bg-red-400 text-white p-2.5 rounded-xl shrink-0">
            <Square className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button type="submit" disabled={!input.trim()} title="Send" className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black p-2.5 rounded-xl shrink-0 transition">
            <Send className="w-3.5 h-3.5" />
          </button>
        )}
      </form>
      <p className="text-[9px] text-center text-emerald-200/30 pb-1.5 bg-[#040a07] shrink-0">AI can make mistakes. Not financial advice.</p>
    </div>
  );
}
