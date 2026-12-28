"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Search, Newspaper, GraduationCap, Rocket, Languages, Command, X, Send, Copy, Check, RotateCcw, Square, ArrowRight, Loader2, Maximize2, Minimize2, Mic, MicOff, Volume2, VolumeX, LineChart, Globe, ShieldCheck, ImagePlus } from "lucide-react";
import { QUICK_PROMPTS, getCopilotReply } from "./aiKnowledge";
import CopilotMark from "./CopilotMark";
import { moneyShort } from "./currency";
import { formatExactPrice } from "./chartHelpers";

const STORE_KEY = "pumproyal_copilot_chat_v2";
const GREETING = {
  role: "assistant",
  text: "Hey, I'm **CreateCrypto AI**, your copilot. I can check any coin live, read its chart, explain the news, help you trade spot or futures, or walk you through launching your own coin. What are you working on?",
};

const LANG_KEY = "pr_cp_lang_v1";
const LANGS = [
  ["auto", "Auto"],
  ["en", "English"],
  ["hi", "हिंदी"],
  ["hg", "Hinglish"],
];

// Slash commands: short ways to ask; each becomes a plain question before it is sent
const COMMANDS = [
  ["/price", "coin", "Live price, market cap and 24h move of a coin", (a) => `What is the live price, market cap and 24h change of ${a || "SOL"}?`],
  ["/safe", "address or coin", "Scam check: authorities, holders, can it be sold", (a) => `Is ${a || "this coin"} safe? Check it live: mint and freeze authority, top holders, liquidity and whether it can be sold.`],
  ["/chart", "coin", "A plain-words read of a coin's real chart", (a) => `Analyze ${a || "SOL"}'s chart: trend, support and resistance, volume, and what to watch.`],
  ["/compare", "coin vs coin", "Two coins side by side", (a) => `Compare ${a || "SOL vs ETH"}: price, market cap, 24h move, liquidity and risk.`],
  ["/convert", "100 usd inr", "Currency and crypto conversion at live rates", (a) => `Convert ${a || "100 USD to INR"} at today's live rate.`],
  ["/news", "topic", "Latest crypto news, in short", (a) => `What is the latest crypto news${a ? ` about ${a}` : ""}? Give me the 5 biggest stories in short.`],
  ["/callouts", "", "Coins being called around the world right now", () => "Which coins are being called around the world right now, and how are they doing since the call?"],
  ["/wallet", "", "What is in my connected wallet", () => "What's in my wallet? Show my holdings and their value."],
  ["/futures", "market", "How to trade futures here (0% fee on Lighter)", (a) => `How do I trade ${a || "BTC"} futures on CreateCrypto? Explain margin, leverage, liquidation and fees simply.`],
  ["/launch", "", "Launch your own coin, step by step", () => "How do I launch my own coin on CreateCrypto? Walk me through each step and the real cost."],
  ["/learn", "topic", "Explain any crypto idea simply", (a) => `Explain ${a || "what a bonding curve is"} in simple words with one example.`],
];
function expandCommand(text) {
  const m = /^\/([a-z]+)\b\s*([\s\S]*)$/i.exec(text.trim());
  if (!m) return text;
  const c = COMMANDS.find((x) => x[0] === "/" + m[1].toLowerCase());
  return c ? c[3](m[2].trim()) : text;
}

// Starter cards for an empty chat: what people come for
const MODES = [
  [Search, "Check a coin", "Price, safety and chart of any coin", ["/price ", "/safe ", "/chart "]],
  [Newspaper, "Market today", "News, movers and callouts", ["What moved the crypto market today?", "/news", "/callouts"]],
  [GraduationCap, "Learn", "Crypto explained simply", ["/learn what a liquidity pool is", "/learn how futures leverage works", "/learn how to spot a rug pull"]],
  [Rocket, "Launch & trade", "Your own coin, spot and futures", ["/launch", "/futures BTC", "How does buying a coin here work, and what does it cost?"]],
];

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

function MdTable({ rows, k }) {
  const cells = (r) => r.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
  const head = cells(rows[0]);
  const body = rows.slice(2).map(cells);
  return (
    <div className="overflow-x-auto -mx-1 my-1">
      <table className="min-w-full text-[11px] border-collapse">
        <thead>
          <tr>
            {head.map((h, j) => (
              <th key={j} className="text-left font-black text-white bg-emerald-500/10 border border-emerald-900/70 px-1.5 py-1">
                {inline(h, `${k}h${j}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, x) => (
            <tr key={x} className="odd:bg-white/[0.02]">
              {head.map((_, j) => (
                <td key={j} className="border border-emerald-900/70 px-1.5 py-1 align-top">
                  {inline(r[j] || "", `${k}r${x}c${j}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CodeBlock({ code, lang }) {
  const [done, setDone] = useState(false);
  return (
    <div className="relative my-1 rounded-lg border border-emerald-900/70 bg-black/50">
      <div className="flex items-center justify-between px-2 py-0.5 text-[10px] text-emerald-300/60 border-b border-emerald-900/70">
        <span>{lang || "code"}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(code);
            setDone(true);
            setTimeout(() => setDone(false), 1200);
          }}
          className="hover:text-white"
        >
          {done ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-2 text-[11px] leading-snug text-emerald-100 font-mono whitespace-pre">{code}</pre>
    </div>
  );
}

export function Markdown({ text }) {
  const lines = String(text || "").replace(/\n{3,}/g, "\n\n").split("\n");
  const blocks = [];
  let list = null;
  const flush = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const fence = raw.match(/^\s*```\s*([\w+-]*)/);
    if (fence) {
      flush();
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      blocks.push({ type: "code", lang: fence[1], code: code.join("\n") });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(raw) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flush();
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
      i--;
      blocks.push({ type: "table", rows });
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(raw)) {
      flush();
      blocks.push({ type: "hr" });
      continue;
    }
    const quote = raw.match(/^\s*>\s?(.*)/);
    if (quote && !raw.trim().startsWith(">>")) {
      flush();
      blocks.push({ type: "quote", text: quote[1] });
      continue;
    }
    const heading = raw.match(/^\s*(#{1,4})\s+(.*)/);
    const bullet = raw.match(/^\s*[-*•]\s+(.*)/);
    const num = raw.match(/^\s*(\d+)[.)]\s+(.*)/);
    if (bullet || num) {
      const type = bullet ? "ul" : "ol";
      if (!list || list.type !== type) {
        flush();
        list = { type, items: [] };
      }
      list.items.push(bullet ? bullet[1] : num[2]);
      continue;
    }
    flush();
    if (heading) blocks.push({ type: "h", level: heading[1].length, text: heading[2] });
    else if (raw.trim()) blocks.push({ type: "p", text: raw });
    else blocks.push({ type: "gap" });
  }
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
        ) : b.type === "code" ? (
          <CodeBlock key={i} code={b.code} lang={b.lang} />
        ) : b.type === "table" ? (
          <MdTable key={i} rows={b.rows} k={String(i)} />
        ) : b.type === "hr" ? (
          <hr key={i} className="border-emerald-900/70 my-1" />
        ) : b.type === "quote" ? (
          <div key={i} className="border-l-2 border-emerald-500/60 pl-2 text-emerald-100/80 italic">
            {inline(b.text, String(i))}
          </div>
        ) : b.type === "h" ? (
          <p key={i} className={`font-black text-white ${b.level <= 2 ? "text-[13px] pt-1" : ""}`}>
            {inline(b.text, String(i))}
          </p>
        ) : b.type === "gap" ? (
          <div key={i} className="h-0.5" />
        ) : (
          <p key={i}>{inline(b.text, String(i))}</p>
        )
      )}
    </div>
  );
}

const fmtUsd = (n) => {
  const v = Number(n || 0);
  if (!v) return "—";
  return moneyShort(v); // in the visitor's currency (currency.js)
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

// Answers to questions that didn't ask for sources show no links: [text](url) keeps its text, bare URLs go
const dropLinks = (t, on) =>
  on ? t.replace(/\[([^\]]+)\]\((?:https?:)?\/\/[^)\s]+\)/g, "$1").replace(/\s*\(?https?:\/\/[^\s)]+\)?/g, "") : t;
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
          {price ? formatExactPrice(price) : "—"} · MC {fmtUsd(c.marketCap || c.fdv)} · Liq {fmtUsd(c.liquidity?.usd)}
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

export default function LaunchCopilot({ onOpenCreate, onNavigate, onOpenChart, section = "market", allCoins = [], focusCoin = null }) {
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
  const [lang, setLang] = useState("auto");
  const [mode, setMode] = useState(-1);
  const [cmdAt, setCmdAt] = useState(0);
  useEffect(() => {
    try {
      const v = localStorage.getItem(LANG_KEY);
      if (LANGS.some((l) => l[0] === v)) setLang(v);
    } catch {}
  }, []);
  const pickLang = (v) => {
    setLang(v);
    try {
      localStorage.setItem(LANG_KEY, v);
    } catch {}
  };
  // Ctrl/⌘ + J opens or closes the chat; other parts of the site can open it with a question ("pr:copilot", { detail: { q } })
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onAsk = (e) => {
      setOpen(true);
      const q = String(e?.detail?.q || "").slice(0, 400);
      if (q) setTimeout(() => sendRef.current?.(q), 60);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pr:copilot", onAsk);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pr:copilot", onAsk);
    };
  }, []);
  const sendRef = useRef(null);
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
    rec.lang = lang === "hi" ? "hi-IN" : navigator.language || "en-IN";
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
  const fileRef = useRef(null);
  const [pic, setPic] = useState(null); // { mime, data, url } attached to the next question
  const [picErr, setPicErr] = useState("");

  // Shrink a picture in the browser (longest side 1280px, JPEG) so it uploads fast
  const attach = async (file) => {
    setPicErr("");
    if (!file) return;
    if (!/^image\//.test(file.type)) return setPicErr("Please choose a picture (PNG, JPG, WEBP or GIF).");
    if (file.size > 15 * 1024 * 1024) return setPicErr("That picture is too big (max 15 MB).");
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, bad) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = bad;
        i.src = url;
      });
      const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(img.naturalWidth * k));
      cv.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g2 = cv.getContext("2d");
      g2.fillStyle = "#fff";
      g2.fillRect(0, 0, cv.width, cv.height);
      g2.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      const dataUrl = cv.toDataURL("image/jpeg", 0.85);
      setPic({ mime: "image/jpeg", data: dataUrl.split(",")[1], url: dataUrl });
      inputRef.current?.focus();
    } catch {
      setPicErr("Couldn't read that picture.");
    }
  };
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
      localStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-30).map(({ img, ...m }) => (img ? { ...m, hadImg: true } : m))));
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
    const fc = focusCoin?.baseToken ? focusCoin : null;
    const focus = fc
      ? `${fc.baseToken.symbol} (${fc.baseToken.name || ""}) chain ${fc.chainId || "solana"}, price $${Number(fc.priceUsd || 0).toPrecision(5)}, mcap ${fmtUsd(fc.marketCap || fc.fdv)}, 24h ${fc.priceChange?.h24 ?? "n/a"}%, CA ${fc.baseToken.address || ""}`
      : "";
    return { section, wallet: wallet.publicKey?.toBase58() || "", coins, myCoins, focus, lang };
  };

  const doAction = (a) => {
    if (a.section === "create") {
      onOpenCreate?.();
      setOpen(false);
    } else {
      onNavigate?.(a.section, a.tool);
      if (typeof window !== "undefined" && window.innerWidth < 640) setOpen(false);
    }
  };

  const offline = (q) => {
    const r = getCopilotReply(q);
    setMessages((prev) => [...prev, { role: "assistant", text: r.text, actions: r.actions, offline: true }]);
  };

  const send = async (text) => {
    const image = pic;
    const q = expandCommand(String(text ?? input).trim()) || (image ? "What's in this picture? Explain what matters." : "");
    if (!q || busy) return;
    setInput("");
    setPic(null);
    setPicErr("");
    const history = [...messages, { role: "user", text: q, img: image?.url }];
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
          messages: history.filter((m) => !m.offline || m.role === "user").map((m) => ({ role: m.role, text: m.role === "assistant" ? splitFollowups(m.text).body : m.img ? `[shared a picture] ${m.text}` : m.text })),
          context: buildContext(),
          image: image ? { mime: image.mime, data: image.data } : undefined,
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
          else if (ev.t === "nl") patch((m) => (m.noLinks = true));
          else if (ev.t === "w") patch((m) => (m.sources = [...(m.sources || []), ...ev.sources].slice(0, 6)));
          else if (ev.t === "a") patch((m) => (m.actions = [...(m.actions || []).filter((x) => x.section !== ev.section || x.tool !== ev.tool), { section: ev.section, label: ev.label, tool: ev.tool }]));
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

  sendRef.current = send;
  const reset = () => {
    abortRef.current?.abort();
    setMode(-1);
    setMessages([GREETING]);
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {}
  };

  const focusSym = focusCoin?.baseToken?.symbol;
  const base = wallet.publicKey ? ["What's in my wallet?", ...QUICK_PROMPTS.slice(0, 5)] : QUICK_PROMPTS;
  const suggestions = messages.length <= 1 ? (focusSym ? [`Analyze $${focusSym}'s chart`, `Is $${focusSym} safe?`, ...base.slice(0, 4)] : base) : [];

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Ask CreateCrypto AI (Ctrl + J)"
        className="copilot-fab fixed bottom-16 md:bottom-4 right-4 z-40 inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-full shadow-xl shadow-emerald-500/30 transition hover:scale-105"
      >
        <CopilotMark size={20} ring />
        <span className="copilot-label">Ask CreateCrypto AI</span>
        <span className="copilot-label w-2 h-2 rounded-full bg-black/70 animate-pulse" />
      </button>
    );
  }

  return (
    <div
      className={`cp-aura fixed z-50 overflow-hidden text-xs inset-0 sm:inset-auto sm:bottom-4 sm:right-4 sm:rounded-2xl ${
        big ? "sm:w-[640px] sm:h-[82vh]" : "sm:w-[400px] sm:h-[600px]"
      }`}
    >
    <div className={`cp-inner relative flex flex-col h-full w-full bg-[#07120d] overflow-hidden sm:rounded-[14.5px] max-sm:pb-[env(safe-area-inset-bottom)] ${busy ? "cp-busy" : ""}`}>
      {/* illumination inside the box: drifting glows, a sweep of light and rising sparks (transform/opacity only) */}
      <div className="cp-light" aria-hidden="true">
        <span className="cp-orb cp-orb-a" />
        <span className="cp-orb cp-orb-b" />
        <span className="cp-orb cp-orb-c" />
        <span className="cp-sweep" />
        <span className="cp-think" />
        {[8, 23, 41, 57, 72, 88].map((x, i) => (
          <span key={x} className="cp-spark" style={{ left: `${x}%`, animationDelay: `${(i * 1.7) % 6}s` }} />
        ))}
      </div>
      {/* header */}
      <div className="bg-[#040a07]/70 border-b border-emerald-900/70 px-3.5 py-2.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <CopilotMark size={32} />
            <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#040a07] ${live ? "bg-emerald-400" : "bg-yellow-400"}`} />
          </div>
          <div>
            <p className="font-black text-white text-[13px] leading-none">CreateCrypto AI</p>
            <p className="text-[9.5px] text-emerald-300/70 mt-0.5">{live ? `Live AI${provider ? ` · ${provider}` : ""} · checks real on-chain data` : "Offline answers · live AI unavailable"}</p>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          <label className="relative inline-flex items-center mr-0.5" title="Reply language">
            <Languages className="pointer-events-none absolute left-1.5 w-3 h-3 text-emerald-300/70" />
            <select
              value={lang}
              onChange={(e) => pickLang(e.target.value)}
              aria-label="Reply language"
              className="appearance-none bg-transparent hover:bg-emerald-950/60 border border-emerald-900/70 rounded-lg pl-5 pr-1.5 py-1 text-[10.5px] font-bold text-emerald-200 outline-none cursor-pointer"
            >
              {LANGS.map(([v, l]) => (
                <option key={v} value={v} className="bg-[#040a07]">
                  {l}
                </option>
              ))}
            </select>
          </label>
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
              <div className="max-w-[85%] bg-emerald-500 text-black font-semibold rounded-2xl rounded-br-md px-3 py-2 text-[12px] whitespace-pre-wrap break-words">
                {m.img && <img src={m.img} alt="Your picture" className="mb-1.5 max-h-40 rounded-lg border border-black/20" />}
                {m.text}
              </div>
            </div>
          ) : (
            <div key={i} className="flex gap-2">
              <CopilotMark size={24} className="mt-0.5" />
              <div className="min-w-0 max-w-[88%] space-y-1.5">
                <div className="bg-[#040a07]/80 border border-emerald-900/70 text-emerald-50/90 rounded-2xl rounded-tl-md px-3 py-2 text-[12px] leading-relaxed break-words">
                  {m.text ? <Markdown text={dropLinks(splitFollowups(m.text, m.streaming).body.replace(/【[^】]*】/g, ""), m.noLinks)} /> : null}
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
                {(m.sources || []).some((s) => /^https?:\/\//i.test(s?.url || "")) && (
                  <div className="flex flex-wrap gap-1">
                    {m.sources.filter((s) => /^https?:\/\//i.test(s?.url || "")).map((s, k) => (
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
                    {i === messages.length - 1 && !busy && messages[i - 1]?.role === "user" && (
                      <button
                        type="button"
                        title="Ask again for a new answer"
                        onClick={() => {
                          const q = messages[i - 1].text;
                          setMessages((prev) => prev.slice(0, i - 1));
                          setTimeout(() => send(q), 0);
                        }}
                        className="inline-flex items-center gap-1 text-[10px] text-emerald-400/70 hover:text-emerald-300 font-bold"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry
                      </button>
                    )}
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
        {messages.length <= 1 && !busy && (
          <div className="pl-8 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              {MODES.map(([Icon, t, sub], k) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMode(mode === k ? -1 : k)}
                  className={`text-left rounded-xl border px-2.5 py-2 transition ${mode === k ? "border-emerald-400 bg-emerald-500/15" : "border-emerald-900/70 bg-[#040a07]/75 hover:border-emerald-600/70"}`}
                >
                  <span className="flex items-center gap-1.5 font-black text-white text-[12px]">
                    <Icon className="w-3.5 h-3.5 text-emerald-300" /> {t}
                  </span>
                  <span className="block mt-0.5 text-[10.5px] leading-snug text-emerald-200/55">{sub}</span>
                </button>
              ))}
            </div>
            {mode >= 0 && (
              <div className="flex flex-wrap gap-1.5">
                {MODES[mode][3].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => (q.endsWith(" ") ? (setInput(q), inputRef.current?.focus()) : send(q))}
                    className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/25 border border-emerald-600/50 text-emerald-200 transition text-left"
                  >
                    {q.startsWith("/") ? COMMANDS.find((c) => q.startsWith(c[0]))?.[2] || q : q}
                  </button>
                ))}
              </div>
            )}
            <p className="flex items-center gap-1 text-[10px] text-emerald-200/40">
              <Command className="w-3 h-3" /> Type <b className="text-emerald-200/70">/</b> for quick commands · Ctrl + J opens this chat anywhere
            </p>
          </div>
        )}
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-8">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => (s.includes("paste a CA") ? (setInput(""), inputRef.current?.focus(), setInput("Is this coin safe? ")) : send(s))}
                className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-[#040a07]/75 hover:bg-emerald-950/70 border border-emerald-800/70 text-emerald-300 transition text-left"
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
        className="p-2.5 bg-[#040a07]/75 border-t border-emerald-900/70 flex flex-wrap items-end gap-1.5 shrink-0"
        onPaste={(e) => {
          const f = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type));
          if (f) {
            e.preventDefault();
            attach(f);
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const f = [...(e.dataTransfer?.files || [])].find((x) => /^image\//.test(x.type));
          if (f) {
            e.preventDefault();
            attach(f);
          }
        }}
      >
        {/^\/[a-z]*$/i.test(input) && (
          <div role="listbox" aria-label="Quick commands" className="w-full max-h-52 overflow-y-auto rounded-xl border border-emerald-800/70 bg-[#07120d] p-1 mb-1">
            {COMMANDS.filter((c) => c[0].startsWith(input.toLowerCase())).map((c, k) => (
              <button
                key={c[0]}
                type="button"
                role="option"
                aria-selected={k === cmdAt}
                onMouseEnter={() => setCmdAt(k)}
                onClick={() => {
                  setInput(c[1] ? c[0] + " " : c[0]);
                  if (!c[1]) setTimeout(() => send(c[0]), 0);
                  else inputRef.current?.focus();
                }}
                className={`w-full flex items-baseline gap-2 text-left rounded-lg px-2 py-1.5 ${k === cmdAt ? "bg-emerald-500/15" : "hover:bg-emerald-500/10"}`}
              >
                <b className="text-emerald-300 text-[12px] font-mono">{c[0]}</b>
                {c[1] && <span className="text-[10.5px] text-emerald-200/40 font-mono">{c[1]}</span>}
                <span className="ml-auto text-[10.5px] text-emerald-100/60 truncate">{c[2]}</span>
              </button>
            ))}
          </div>
        )}
        {(pic || picErr) && (
          <div className="w-full flex items-center gap-2 pb-1">
            {pic && (
              <span className="relative">
                <img src={pic.url} alt="Attached picture" className="h-12 w-12 object-cover rounded-lg border border-emerald-700" />
                <button type="button" onClick={() => setPic(null)} title="Remove picture" className="absolute -top-1.5 -right-1.5 bg-black border border-emerald-700 text-white rounded-full p-0.5">
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            )}
            <span className={`text-[10px] ${picErr ? "text-red-300" : "text-emerald-200/50"}`}>{picErr || "Picture attached: ask about it, or just press send."}</span>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ""; }} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          title="Attach a picture (or paste / drop one)"
          className="p-2.5 rounded-xl shrink-0 bg-[#08130e] border border-emerald-800/70 text-emerald-300 hover:text-white disabled:opacity-40"
        >
          <ImagePlus className="w-3.5 h-3.5" />
        </button>
        <textarea
          ref={inputRef}
          value={input}
          rows={1}
          onChange={(e) => {
            setInput(e.target.value);
            setCmdAt(0);
          }}
          onKeyDown={(e) => {
            const menu = /^\/[a-z]*$/i.test(input) ? COMMANDS.filter((c) => c[0].startsWith(input.toLowerCase())) : [];
            if (menu.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              setCmdAt((k) => (k + (e.key === "ArrowDown" ? 1 : menu.length - 1)) % menu.length);
              return;
            }
            if (menu.length && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey))) {
              const c = menu[Math.min(cmdAt, menu.length - 1)];
              if (c && (e.key === "Tab" || c[1] || input.toLowerCase() !== c[0])) {
                e.preventDefault();
                setInput(c[1] ? c[0] + " " : c[0]);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={listening ? "Listening..." : pic ? "Ask about the picture..." : "Ask anything, or type / for commands"}
          className="flex-1 min-w-0 resize-none max-h-28 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-[12px] text-white outline-none"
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
          <button type="submit" disabled={!input.trim() && !pic} title="Send" className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black p-2.5 rounded-xl shrink-0 transition">
            <Send className="w-3.5 h-3.5" />
          </button>
        )}
      </form>
      <p className="text-[9px] text-center text-emerald-200/30 pb-1.5 bg-[#040a07]/75 shrink-0">AI can make mistakes. Not financial advice.</p>
    </div>
    </div>
  );
}
