"use client";

// Chart Lab's "say it" box: type or speak what the chart should do, in English, Hindi or Hinglish, and see what was done.
import React, { useEffect, useRef, useState } from "react";
import { Check, History, Loader2, Mic, Newspaper, SendHorizontal, Sparkles, Square, Undo2, X } from "lucide-react";
import { Btn } from "../hub/ui";
import { LangSeg, Listen } from "../analyst/ReportTools";

// examples in four groups; every one is understood at once by the chart's own reader (lab/actions.js readOrder), no AI needed
const TRY = [
  ["draw", "Draw", ["Mark up this chart", "Show support and resistance", "Show Fibonacci", "Show yesterday's high and low", "Show gaps", "Show trading sessions"]],
  ["ind", "Indicators", ["4h chart with trend lines and RSI", "Show Supertrend and ADX", "Ichimoku cloud on the daily chart", "Show Bollinger bands", "Show MACD", "Show pivot points", "Show the volume profile", "Daily chart, last 3 months"]],
  ["find", "Find & test", ["Golden cross", "Mark every candle where volume is 3x average", "Test buying when RSI is under 30", "Show the range ahead", "Long trade here, stop 3%, target 9%"]],
  ["ask", "Ask", ["Why was the biggest fall?", "Explain this chart", "पिछले 3 दिन दिखाओ", "Support aur resistance dikhao"]],
];
// the visitor's own orders of this visit, newest first (arrow up in the box brings the last ones back)
const RECENT = "pr_lab_recent_v1";
const readRecent = () => {
  try {
    const l = JSON.parse(sessionStorage.getItem(RECENT) || "[]");
    return Array.isArray(l) ? l.filter((x) => typeof x === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
};
const ago = (d) => {
  const t = Date.parse(d);
  return t > 0 ? new Date(t).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
};

export default function LabAI({ sym, ask, answer, close, undo, canUndo, lang, setLang }) {
  const [text, setText] = useState("");
  const [can, setCan] = useState(false);
  const [hear, setHear] = useState(false);
  const [warn, setWarn] = useState("");
  const [group, setGroup] = useState("draw");
  const [recent, setRecent] = useState([]);
  const back = useRef(-1);
  const rec = useRef(null);
  useEffect(() => setRecent(readRecent()), []);
  useEffect(() => {
    setCan(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    return () => rec.current?.abort?.();
  }, []);
  const send = (t) => {
    const said = String(t || "").trim();
    if (!said) return;
    setText("");
    setWarn("");
    back.current = -1;
    const l = [said, ...readRecent().filter((x) => x !== said)].slice(0, 6);
    setRecent(l);
    try {
      sessionStorage.setItem(RECENT, JSON.stringify(l));
    } catch {}
    ask(said);
  };
  // arrow up / down walks through this visit's orders, like a terminal
  const onKey = (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    if (!recent.length) return;
    e.preventDefault();
    const i = Math.max(-1, Math.min(recent.length - 1, back.current + (e.key === "ArrowUp" ? 1 : -1)));
    back.current = i;
    setText(i < 0 ? "" : recent[i]);
  };
  const listen = () => {
    if (hear) return rec.current?.stop();
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new R();
    rec.current = r;
    r.lang = lang === "en" ? "en-IN" : "hi-IN";
    r.interimResults = true;
    let last = "";
    r.onresult = (e) => {
      last = [...e.results].map((x) => x[0].transcript).join(" ");
      setText(last);
    };
    r.onend = () => {
      setHear(false);
      if (last) send(last);
    };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      last = "";
      setWarn({ "not-allowed": "Allow the microphone for this site in your browser, then tap again.", "no-speech": "I didn't hear anything. Tap and speak again.", network: "This browser can't turn speech into text. Please type instead." }[e.error] || "The microphone didn't work. Please type instead.");
    };
    setWarn("");
    try {
      r.start();
      setHear(true);
    } catch {
      setWarn("The microphone didn't start. Please type instead.");
    }
  };
  const a = answer;
  return (
    <div className="rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/[0.10] via-[#07120d] to-sky-500/[0.08] p-2.5 sm:p-3">
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label className="flex-1 min-w-0 flex items-center gap-2 h-11 rounded-xl bg-[#040a07] border border-emerald-900/70 focus-within:border-emerald-400 px-3">
          <Sparkles className="w-4 h-4 shrink-0 text-emerald-300" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 400))}
            onKeyDown={onKey}
            placeholder={hear ? "Listening…" : "Tell the chart what to do, or ask why it moved"}
            aria-label={`Tell the ${sym} chart what to do`}
            className="w-full min-w-0 bg-transparent text-[14px] text-white placeholder:text-emerald-200/45 outline-none"
          />
        </label>
        {can && (
          <button type="button" onClick={listen} aria-label={hear ? "Stop listening" : "Speak"} title={hear ? "Stop listening" : lang === "en" ? "Speak in English" : "हिन्दी में बोलें"} className={`h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl border ${hear ? "border-red-400 bg-red-500/20 text-red-200" : "border-emerald-900/70 bg-[#040a07] text-emerald-200 hover:text-white hover:border-emerald-500/60"}`}>
            {hear ? <Square className="w-4 h-4" /> : <Mic className="w-[18px] h-[18px]" />}
          </button>
        )}
        <button type="submit" disabled={!text.trim() || a?.busy} aria-label="Do it" className="h-11 px-3.5 shrink-0 inline-flex items-center justify-center rounded-xl bg-emerald-500 text-black disabled:opacity-40">
          {a?.busy ? <Loader2 className="w-[18px] h-[18px] animate-spin" /> : <SendHorizontal className="w-[18px] h-[18px]" />}
        </button>
      </form>
      {warn && <p className="mt-2 text-[12.5px] text-amber-200">{warn}</p>}

      <div aria-live="polite">
        {a && (
          <div className="mt-2.5 rounded-xl bg-[#040a07]/80 border border-emerald-900/60 px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[12px] text-emerald-200/55 min-w-0 break-words">{a.ask}</p>
              <button type="button" onClick={close} aria-label="Close this answer" className="shrink-0 text-emerald-200/45 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            {a.busy && !a.say && <p className="mt-1 text-[13.5px] text-emerald-100/80">{a.wait || "Reading the chart…"}</p>}
            {a.say && <p className="mt-1 text-[14px] leading-relaxed text-white whitespace-pre-line">{a.say}</p>}
            {a.facts?.length > 0 && !a.say && (
              <ul className="mt-1 text-[13.5px] leading-relaxed text-white">
                {a.facts.map((x) => <li key={x}>{x}</li>)}
              </ul>
            )}
            {a.did?.length > 0 && (
              <ul className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {a.did.map((x, i) => (
                  <li key={`${i}${x}`} className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 border border-emerald-500/30 px-2 py-0.5 text-[12px] font-bold text-emerald-100">
                    <Check className="w-3.5 h-3.5 text-emerald-300" /> {x}
                  </li>
                ))}
                {canUndo && !a.busy && (
                  <li>
                    <Btn onClick={undo} title="Put the chart back as it was"><Undo2 className="w-3.5 h-3.5" /> Undo</Btn>
                  </li>
                )}
              </ul>
            )}
            {a.err && <p className="mt-1.5 text-[13px] leading-snug text-amber-200">{a.err}</p>}
            {a.news?.length > 0 && (
              <div className="mt-2.5">
                <p className="text-[12px] font-black text-white inline-flex items-center gap-1.5"><Newspaper className="w-3.5 h-3.5 text-emerald-300" /> Headlines from around then</p>
                <ul className="mt-1 space-y-1">
                  {a.news.map((n) => (
                    <li key={n.title} className="text-[12.5px] leading-snug text-emerald-100/85">
                      {n.title} <span className="text-emerald-200/50">{[n.source, ago(n.date)].filter(Boolean).join(", ")}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[11.5px] text-emerald-200/50">News near a move doesn&apos;t prove it caused it.</p>
              </div>
            )}
            {!a.busy && a.say && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <Listen text={a.say} />
                <LangSeg lang={lang} onChange={setLang} />
                {a.by && <span className="ml-auto text-[11px] text-emerald-200/40">written by AI ({a.by}) from this chart&apos;s figures</span>}
              </div>
            )}
          </div>
        )}
      </div>

      {recent.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="shrink-0 inline-flex items-center gap-1 text-[10.5px] font-black uppercase tracking-wide text-emerald-200/45" title="Arrow up in the box brings them back">
            <History className="w-3.5 h-3.5" /> Yours
          </span>
          {recent.map((t) => (
            <button key={t} type="button" onClick={() => send(t)} className="shrink-0 rounded-lg border border-sky-900/60 bg-sky-500/[0.06] px-2.5 py-1 text-[12px] font-bold text-sky-100/80 hover:text-white hover:border-sky-400/60 max-w-[16rem] truncate">
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span role="group" aria-label="Kinds of examples" className="shrink-0 inline-flex rounded-lg border border-emerald-900/70 bg-[#040a07] p-0.5">
          {TRY.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={group === id} onClick={() => setGroup(id)} className={`px-2 py-0.5 rounded-md text-[11.5px] font-black whitespace-nowrap ${group === id ? "bg-emerald-500 text-black" : "text-emerald-200/65 hover:text-white"}`}>
              {name}
            </button>
          ))}
        </span>
        {(TRY.find((g) => g[0] === group) || TRY[0])[2].map((t) => (
          <button key={t} type="button" onClick={() => send(t)} className="shrink-0 rounded-lg border border-emerald-900/70 bg-[#040a07] px-2.5 py-1 text-[12px] font-bold text-emerald-200/75 hover:text-white hover:border-emerald-500/60">
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}
