"use client";
// "Design my logo with AI" in the launch form: a chat that draws. Every message gets finished designs at once from the
// designer in this browser (drafts.js), then more from the AI (/api/logo-ai) a few seconds later; the logo picked is
// changed by chat ("give him a red cap") or by hand in the parts panel, where each choice is shown on the logo itself.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Download, FlipHorizontal2, ImagePlus, Loader2, MessageCircle, Mic, Plus, Redo2, Search, Send, Shuffle, SlidersHorizontal, Sparkles, Trash2, Undo2, Wand2, X } from "lucide-react";
import { finalPng, INDEX, loadFonts, previewOf, readPhoto } from "./render";
import { apart, arrange, artSet, change, designs, findArt, OWN_NAMES, readWish, remix, together } from "./drafts";
import { BACKS, cleanRecipe, FONTS, FRAMES, FX, STYLES, TEXT_AT } from "./vocab";
import { palette } from "./backs";

const NAMES = {
  back: { burst: "Sunburst", coin: "Coin", space: "Space", neon: "Neon", sunset: "Sunset", pop: "Pop art", waves: "Waves", splash: "Paint splash", aurora: "Aurora", mandala: "Rangoli", city: "City night", chart: "Green candles", flat: "Plain", circuit: "Circuit", flames: "Flames", underwater: "Under water", spotlight: "Spotlight", snow: "Snow", money: "Money", stripes: "Stripes", kawaii: "Cute", matrix: "Matrix", jungle: "Jungle", royal: "Royal", mountains: "Mountains", luxury: "Black & gold" },
  style: { "3d": "3D", sticker: "Sticker", comic: "Comic", neon: "Neon", gold: "Gold", silver: "Silver", emerald: "Emerald", ruby: "Ruby", ice: "Ice", mono: "Two-tone", pixel: "Pixel" },
  fx: { sparkles: "Sparkles", coins: "Coins", stars: "Stars", hearts: "Hearts", confetti: "Confetti", bolts: "Lightning", bubbles: "Bubbles", snowflakes: "Snowflakes", notes: "Music", petals: "Petals", embers: "Sparks", cash: "Cash", gems: "Gems" },
  frame: { none: "No frame", ring: "Ring", gold: "Gold", neon: "Neon", dots: "Dots", hex: "Hexagon" },
  font: { guy: "Cartoon", bangers: "Comic", titan: "Round", pixel: "Pixel", orbit: "Future", royal: "Royal", anton: "Bold", ops: "Army" },
  at: { none: "No text", arc: "Curved", rim: "All around", bottom: "Straight", ribbon: "Ribbon" },
};
const WEAR_SETS = [
  ["Eyes", ["shades", "pixel-shades", "laser-eyes", "heart-eyes", "star-eyes", "diamond-eyes", "money-eyes", "nerd-glasses", "monocle", "eye-patch", "hero-mask", "disguise"]],
  ["Head", ["crown", "top-hat", "cap", "cowboy-hat", "turban", "party-hat", "beanie", "santa-hat", "wizard-hat", "chef-hat", "viking-helmet", "graduation-cap", "army-helmet", "pilot-cap", "detective-hat", "straw-hat", "halo", "horns", "headband", "headphones", "space-helmet"]],
  ["More", ["gold-chain", "bow-tie", "scarf", "mustache", "blush", "wings", "cape", "muscles", "aura"]],
];
const nice = (s) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/-/g, " ");
const PALETTES = [["#ffb800", "#f04e00", "#fff1a8"], ["#1ea7ff", "#0b3fa8", "#d6f3ff"], ["#7b2cff", "#2a0a66", "#ffd45e"], ["#ff3d8b", "#8a0f4f", "#ffe14a"], ["#16c784", "#064a33", "#e2ff7a"], ["#22d3ee", "#0b4a72", "#ffffff"], ["#ef4444", "#7a0a12", "#ffd23f"], ["#ffd23f", "#e07a00", "#ffffff"], ["#ff9933", "#138808", "#ffffff"], ["#6366f1", "#1e1b4b", "#a5f3fc"], ["#111827", "#030712", "#ffc93c"], ["#f5e9d0", "#c99a5b", "#7a3f10"]];
const PAINTS = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#14b8a6", "#38bdf8", "#3b82f6", "#a855f7", "#ec4899", "#8b5a2b", "#ffffff", "#334155"];
const IDEAS = ["Shiba dog with sunglasses in space", "Sher with a crown, gold frame", "Samosa with laser eyes", "Pixel art frog", "Fat cat eating pizza", "Panda riding a rocket", "Hathi with party hat and confetti", "Tiger in a gold chain, neon", "Skull on fire with a top hat", "Unicorn with rainbow, cute style", "Chai with a mustache", "Robot hacker, matrix background", "Bull with laser eyes, green candles", "Owl wizard in space", "Shark with shades on waves"];

// ---------- drawing, one logo at a time so the page never stops ----------
const SHOWN = new Map(); // key → picture address
const QUEUE = [];
let busy = false;
async function pump() {
  if (busy) return;
  busy = true;
  while (QUEUE.length) {
    QUEUE.sort((a, b) => b.first - a.first);
    const j = QUEUE.shift();
    if (!j.cares.some((c) => c())) {
      j.no(new Error("not needed"));
      continue;
    }
    try {
      const url = await j.make();
      SHOWN.set(j.key, url);
      if (SHOWN.size > 320) {
        const [old, addr] = SHOWN.entries().next().value;
        SHOWN.delete(old);
        URL.revokeObjectURL(addr);
      }
      j.ok(url);
    } catch (e) {
      j.no(e);
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  busy = false;
}
function drawn(key, make, cares, first) {
  const had = QUEUE.find((j) => j.key === key);
  if (had) {
    had.cares.push(cares);
    had.first = Math.max(had.first, first);
    return had.p;
  }
  const job = { key, make, cares: [cares], first };
  job.p = new Promise((ok, no) => Object.assign(job, { ok, no }));
  QUEUE.push(job);
  pump();
  return job.p;
}
function useLogo(recipe, photo, size, first = 0) {
  const key = recipe ? `${size}|${photo ? photo.length + photo.slice(-32, -8) : ""}|${JSON.stringify(recipe)}` : "";
  const [shown, setShown] = useState(() => [key, SHOWN.get(key) || "", false]);
  useEffect(() => {
    if (!key) return;
    if (SHOWN.has(key)) return setShown([key, SHOWN.get(key), false]);
    let on = true;
    drawn(key, () => previewOf(recipe, size, photo), () => on, first)
      .then((u) => on && setShown([key, u, false]))
      .catch((e) => on && e?.message !== "not needed" && setShown((s) => [key, s[1], true]));
    return () => {
      on = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { url: shown[1], ready: shown[0] === key && Boolean(shown[1]), bad: shown[0] === key && shown[2] };
}

function Pic({ recipe, photo, size, first, alt, className = "" }) {
  const { url, bad } = useLogo(recipe, photo, size, first);
  if (!url) return <span className={`block w-full aspect-square rounded-full ${bad ? "bg-red-500/10" : "bg-emerald-500/10 animate-pulse"} ${className}`} />;
  return <img src={url} alt={alt || ""} draggable={false} className={`block w-full aspect-square ${className}`} />;
}
/** One choice in the parts panel, shown on the visitor's own logo. */
const Choice = React.memo(function Choice({ recipe, photo, label, active, onPick }) {
  return (
    <button type="button" onClick={onPick} aria-pressed={active} title={label} className={`rounded-xl p-1.5 text-center border transition ${active ? "border-emerald-400 bg-emerald-500/15" : "border-emerald-900/50 bg-[#050d09] hover:border-emerald-500/50"}`}>
      <Pic recipe={recipe} photo={photo} size={128} className="rounded-full" />
      <span className="block mt-1 text-[10px] leading-tight text-emerald-100/80 truncate">{label}</span>
    </button>
  );
});

/** A row of finished designs in the chat. */
function Logos({ list, label, cur, onPick }) {
  return (
    <div className="mt-2">
      {label ? <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-fuchsia-300"><Sparkles className="w-3 h-3" />{label}</div> : null}
      <div className={`grid gap-2 ${list.length === 1 ? "grid-cols-1 max-w-[120px]" : "grid-cols-4 md:grid-cols-2 xl:grid-cols-4"}`}>
        {list.map((l, i) => (
          <button key={i} type="button" onClick={() => onPick(l)} aria-label={`Pick design ${i + 1}`} className={`rounded-full p-1 border-2 transition hover:scale-[1.04] ${cur?.recipe === l.recipe ? "border-emerald-400" : "border-transparent hover:border-emerald-500/40"}`}>
            <Pic recipe={l.recipe} photo={l.photo} size={260} first={1} alt={`Design ${i + 1}`} className="rounded-full" />
          </button>
        ))}
      </div>
    </div>
  );
}

const tongue = (t) => (/[\u0900-\u097f]/.test(t) ? "hi" : /\b(hai|ho|ka|ki|ke|ko|mera|meri|banao|bana|do|karo|kar|lagao|hatao|chahiye|jaisa|wala|wali|aur|ek|bada|chhota|usko|isko|kaise|accha|acha|bhai|yaar)\b/i.test(t) ? "hg" : "en");
const SAY = {
  new: { en: "Here are four designs. My AI is drawing more ideas…", hg: "Ye rahe 4 design. AI aur ideas bana raha hai…", hi: "ये रहे 4 डिज़ाइन। AI और आइडिया बना रहा है…" },
  only: { en: "Here are four designs. Tap one, then tell me what to change.", hg: "Ye rahe 4 design. Ek chuno, phir batao kya badalna hai.", hi: "ये रहे 4 डिज़ाइन। एक चुनें, फिर बताएं क्या बदलना है।" },
  done: { en: "Done. What next?", hg: "Ho gaya. Aur kya badlu?", hi: "हो गया। और क्या बदलूं?" },
  think: { en: "Let me think about that one…", hg: "Ek second, sochta hoon…", hi: "एक सेकंड, सोचता हूं…" },
  real: { en: "I don't draw real people, gods, brands or film and game characters: such coins get taken down. Here are original characters instead.", hg: "Main asli log, bhagwan, brand ya film ke character nahi banata: aise coin hata diye jaate hain. Uski jagah ye original design dekho.", hi: "मैं असली लोग, भगवान, ब्रांड या फिल्म के किरदार नहीं बनाता: ऐसे कॉइन हटा दिए जाते हैं। उसकी जगह ये ओरिजिनल डिज़ाइन देखें।" },
  none: { en: "My AI has no better idea for this one right now. Try saying it another way.", hg: "AI ke paas abhi isse accha idea nahi hai. Dusre shabdon mein batao.", hi: "AI के पास अभी इससे अच्छा आइडिया नहीं है। दूसरे शब्दों में बताएं।" },
  lost: { en: "I didn't get that one. Try naming an animal or a thing, a colour, a background, or something to wear.", hg: "Ye samajh nahi aaya. Koi janwar ya cheez, rang, background ya pehnane ki cheez batao.", hi: "यह समझ नहीं आया। कोई जानवर या चीज़, रंग, बैकग्राउंड या पहनाने की चीज़ बताएं।" },
};

const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-900/60 bg-[#050d09] px-2.5 py-2 text-[11px] font-bold text-emerald-100/85 hover:border-emerald-500/50 hover:text-white disabled:opacity-35 disabled:hover:border-emerald-900/60 transition";
const chip = (on) => `rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${on ? "border-emerald-400 bg-emerald-500 text-black" : "border-emerald-900/60 bg-[#050d09] text-emerald-100/80 hover:border-emerald-500/50"}`;

let KEPT = null; // closing and opening again during a visit brings the same designs back

export default function LogoMaker({ name = "", symbol = "", description = "", onName, onSymbol, onUse, onClose }) {
  const coin = useMemo(() => ({ name: name.trim(), symbol: symbol.trim().toUpperCase(), description: description.trim() }), [name, symbol, description]);
  const [msgs, setMsgs] = useState(() => KEPT?.msgs || []);
  const [cur, setCur] = useState(() => KEPT?.cur || null); // { recipe, photo }
  const [past, setPast] = useState(() => KEPT?.past || []);
  const [next, setNext] = useState([]);
  const [ask, setAsk] = useState("");
  const [thinking, setThinking] = useState(false);
  const [ai, setAi] = useState({ text: true, pictures: null });
  const [side, setSide] = useState("chat"); // phones: chat or parts
  const [tab, setTab] = useState("back");
  const [real, setReal] = useState(false);
  const [saving, setSaving] = useState("");
  const [note, setNote] = useState("");
  const [square, setSquare] = useState(false);
  const [listening, setListening] = useState(false);
  const [canVoice, setCanVoice] = useState(false);
  const [mounted, setMounted] = useState(false);
  const log = useRef(null);
  const file = useRef(null);
  const input = useRef(null);
  const seed = useRef(KEPT?.seed || (Date.now() % 9000) + 1);
  const wishes = useRef(KEPT?.wishes || []);
  const live = useRef(true);
  const last = useRef({ tag: "", at: 0 });
  const rec = useRef(null);
  const curRef = useRef(cur);
  curRef.current = cur;

  useEffect(() => {
    KEPT = { msgs, cur, past, seed: seed.current, wishes: wishes.current };
  }, [msgs, cur, past]);

  const say = useCallback((m) => {
    const id = Math.random().toString(36).slice(2);
    setMsgs((l) => [...l.slice(-30), { id, ...m }]);
    return id;
  }, []);
  const patch = useCallback((id, p) => setMsgs((l) => l.map((m) => (m.id === id ? { ...m, ...(typeof p === "function" ? p(m) : p) } : m))), []);

  /** Puts a logo on the big preview; the one before stays reachable with Undo. */
  const show = useCallback((recipe, photo = null, tag = "") => {
    if (!recipe) return;
    const now = Date.now();
    const same = tag && tag === last.current.tag && now - last.current.at < 1500; // a slider being dragged is one step
    last.current = { tag, at: now };
    if (!same && curRef.current) setPast((p) => [...p.slice(-40), curRef.current]);
    setNext([]);
    setCur({ recipe, photo });
    setNote("");
  }, []);
  const edit = useCallback((p, tag) => {
    const c = curRef.current;
    if (c) show(cleanRecipe({ ...c.recipe, ...p }, artSet(INDEX)), c.photo, tag);
  }, [show]);
  const undo = () => {
    if (!past.length) return;
    setNext((n) => [cur, ...n]);
    setCur(past[past.length - 1]);
    setPast(past.slice(0, -1));
    last.current.tag = "";
  };
  const redo = () => {
    if (!next.length) return;
    setPast((p) => [...p, cur]);
    setCur(next[0]);
    setNext(next.slice(1));
  };

  useEffect(() => {
    live.current = true;
    setMounted(true);
    setCanVoice(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    loadFonts().catch(() => {});
    fetch("/api/logo-ai").then((r) => r.json()).then((s) => live.current && setAi({ text: Boolean(s.text), pictures: s.pictures || null })).catch(() => {});
    if (!msgs.length) {
      const named = coin.name || coin.symbol;
      const from = named ? designs("", INDEX, coin, { seed: seed.current }).list : [...IDEAS].map((t, i) => [Math.sin(seed.current * 97 + i * 13), t]).sort((a, b) => a[0] - b[0]).slice(0, 4).map(([, t], i) => designs(t, INDEX, {}, { n: 1, seed: seed.current + i }).list[0]);
      const logos = from.filter(Boolean).map((recipe) => ({ recipe, photo: null }));
      say({ who: "ai", text: named ? `Four first ideas for ${coin.name || coin.symbol}. Tell me what you want: an animal, a thing, a mood. English, Hindi or Hinglish.` : "Tell me what your logo should show: an animal, a thing, a mood. English, Hindi or Hinglish. Some ideas to start:", logos });
      setCur(logos[0] || null);
    }
    const esc = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    if (window.matchMedia("(min-width: 768px)").matches) setTimeout(() => input.current?.focus(), 200);
    return () => {
      live.current = false;
      rec.current?.abort?.();
      window.removeEventListener("keydown", esc, true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs.length, thinking, side]);

  const post = (body) =>
    fetch("/api/logo-ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

  /** The AI's own designs, added to the message `id`. `lone` = nothing was drawn for it yet. */
  const askAi = async (text, id, { withCurrent = true, lone = false, again = false } = {}) => {
    setThinking(true);
    const lang = tongue(text);
    // no answer from the AI: the designs already in the message stay, only its line changes
    const nothing = (wait) => (again ? wait || SAY.none[lang] : lone ? wait || SAY.lost[lang] : SAY.only[lang]);
    try {
      const c = curRef.current;
      const r = await post({ ask: text, coin, history: wishes.current.slice(-5, -1), ...(withCurrent && c && !c.photo ? { current: c.recipe } : {}) });
      if (!live.current) return;
      if (r.logos?.length) {
        const logos = r.logos.map((recipe) => ({ recipe, photo: null }));
        patch(id, (m) => ({ text: r.say || (lone ? SAY.only[lang] : m.text.replace(/\s*(My AI is drawing more ideas…|AI aur ideas bana raha hai…|AI और आइडिया बना रहा है…)/, "")), more: logos }));
        if (lone || logos.length === 1) show(logos[0].recipe);
      } else patch(id, { text: nothing(r.wait) });
    } catch {
      if (live.current) patch(id, { text: nothing() });
    } finally {
      if (live.current) setThinking(false);
    }
  };

  const send = async (raw) => {
    const text = String(raw ?? ask).trim().slice(0, 300);
    if (!text || thinking) return;
    setAsk("");
    setSide("chat");
    say({ who: "me", text });
    wishes.current = [...wishes.current, text].slice(-8);
    const lang = tongue(text);
    if (real && ai.pictures) {
      const id = say({ who: "ai", text: SAY.think[lang], wait: 1 });
      setThinking(true);
      try {
        const r = await post({ paint: true, ask: text, coin });
        if (!live.current) return;
        if (r.img) {
          const make = (at) => ({ recipe: cleanRecipe({ back: "flat", items: [{ photo: true, full: true }], text: { t: coin.symbol, at }, seed: 1, name: coin.name }, artSet(INDEX)), photo: r.img });
          const logos = coin.symbol ? [make("none"), make("arc")] : [make("none")];
          patch(id, { text: SAY.done[lang], logos, wait: 0 });
          show(logos[0].recipe, r.img);
        } else patch(id, { text: r.wait || SAY.lost[lang], wait: 0 });
      } catch {
        patch(id, { text: "The picture AI didn't answer. Please try again.", wait: 0 });
      } finally {
        if (live.current) setThinking(false);
      }
      return;
    }
    const c = curRef.current;
    const wish = readWish(text, INDEX);
    const changed = c ? change(c.recipe, text, INDEX, coin) : null;
    if (changed && !wish.real) {
      show(changed, c.photo);
      say({ who: "ai", text: SAY.done[lang], logos: [{ recipe: changed, photo: c.photo }], again: ai.text ? text : "" });
      return;
    }
    seed.current += 7;
    // nothing in the wish that the instant designer knows: leave it to the AI, when there is one
    const known = wish.arts.length || wish.wear.length || wish.backs.length || wish.styles.length || wish.colors.length || wish.letters || wish.words;
    if (!known && !wish.real && ai.text) {
      const id = say({ who: "ai", text: SAY.think[lang], wait: 4 });
      await askAi(text, id, { lone: true });
      patch(id, { wait: 0 });
      return;
    }
    const logos = designs(text, INDEX, coin, { seed: seed.current }).list.map((recipe) => ({ recipe, photo: null }));
    const id = say({ who: "ai", text: wish.real ? SAY.real[lang] : ai.text ? SAY.new[lang] : SAY.only[lang], logos });
    if (logos[0]) show(logos[0].recipe);
    if (ai.text) askAi(text, id, { withCurrent: false });
  };

  const voice = () => {
    if (listening) return rec.current?.stop?.();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    rec.current = r;
    r.lang = "en-IN";
    r.interimResults = true;
    r.onresult = (e) => setAsk([...e.results].map((x) => x[0].transcript).join(" "));
    r.onend = () => live.current && setListening(false);
    r.onerror = () => live.current && setListening(false);
    setListening(true);
    r.start();
  };

  const photoIn = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const photo = await readPhoto(f);
      const make = (o) => ({ recipe: cleanRecipe({ seed: 3, name: coin.name, ...o }, artSet(INDEX)), photo });
      const t = coin.symbol;
      const logos = [
        make({ back: "burst", items: [{ photo: true, s: 80 }], frame: "none", text: { t, at: t ? "arc" : "none" }, fx: ["sparkles"] }),
        make({ back: "luxury", items: [{ photo: true, full: true }], frame: "gold", text: { t: "", at: "none" } }),
        make({ back: "space", items: [{ photo: true, s: 72 }], text: { t, at: t ? "bottom" : "none" }, fx: ["stars"] }),
        make({ back: "money", items: [{ photo: true, s: 74 }], frame: "neon", text: { t: "", at: "none" }, fx: ["coins"] }),
      ];
      say({ who: "ai", text: "Your photo as a coin. Change the background, frame and text by chat or in the parts panel.", logos });
      show(logos[0].recipe, photo);
      setSide("chat");
    } catch (err) {
      setNote(err.message);
    }
  };

  const finish = async (mode) => {
    if (!cur || saving) return;
    setSaving(mode);
    setNote("");
    try {
      const png = await finalPng(cur.recipe, cur.photo);
      const title = `${coin.symbol || coin.name || "coin"}-logo.png`.replace(/[^\w.-]+/g, "-");
      if (mode === "save") {
        const a = document.createElement("a");
        a.href = png;
        a.download = title;
        a.click();
      } else onUse(png, title);
    } catch (e) {
      setNote(e?.message || "The logo couldn't be made. Please try again.");
    } finally {
      if (live.current) setSaving("");
    }
  };

  if (!mounted) return null;
  const r = cur?.recipe;
  const pick = (l) => show(l.recipe, l.photo);
  const busyText = thinking ? "Your AI designer is drawing…" : "";

  const chat = (
    <section className={`${side === "chat" ? "flex" : "hidden"} md:flex flex-col min-h-0 flex-1 md:flex-none md:w-[44%] md:border-r border-emerald-900/50`}>
      {(onName || onSymbol) && (
        <div className="hidden md:grid grid-cols-[1fr_110px] gap-2 px-4 pt-3">
          <input value={name} onChange={(e) => onName?.(e.target.value)} placeholder="Coin name" aria-label="Coin name" maxLength={32} className="rounded-lg border border-emerald-900/60 bg-[#040a07] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-400" />
          <input value={symbol} onChange={(e) => onSymbol?.(e.target.value.toUpperCase())} placeholder="TICKER" aria-label="Ticker" maxLength={10} className="rounded-lg border border-emerald-900/60 bg-[#040a07] px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-emerald-400" />
        </div>
      )}
      <div ref={log} className="flex-1 min-h-0 overflow-y-auto px-3 md:px-4 py-3 space-y-3" aria-live="polite">
        {msgs.map((m) =>
          m.who === "me" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-emerald-500 px-3 py-2 text-[13px] font-semibold text-black break-words">{m.text}</div>
            </div>
          ) : (
            <div key={m.id} className="rounded-2xl rounded-bl-md border border-emerald-900/50 bg-[#0a1711] p-3">
              <div className="text-[13px] leading-snug text-emerald-50/90">{m.text}</div>
              {m.logos?.length ? <Logos list={m.logos} cur={cur} onPick={pick} /> : null}
              {m.more?.length ? <Logos list={m.more} label="From the AI designer" cur={cur} onPick={pick} /> : null}
              {m.wait ? (
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {Array.from({ length: m.wait }, (_, i) => <span key={i} className="block aspect-square rounded-full bg-fuchsia-500/10 animate-pulse" />)}
                </div>
              ) : null}
              {m.again ? (
                <button type="button" disabled={thinking} onClick={() => (patch(m.id, { again: "" }), askAi(m.again, m.id, { again: true }))} className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-fuchsia-300 hover:text-fuchsia-200 disabled:opacity-40">
                  <Sparkles className="w-3 h-3" /> Not what you meant? Ask the AI
                </button>
              ) : null}
            </div>
          )
        )}
        {busyText ? <div className="flex items-center gap-2 px-1 text-[12px] text-fuchsia-300"><Loader2 className="w-3.5 h-3.5 animate-spin" />{busyText}</div> : null}
      </div>
      <div className="border-t border-emerald-900/50 p-3 space-y-2">
        {msgs.length < 3 && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
            {IDEAS.map((t, i) => [Math.cos(seed.current * 31 + i * 7), t]).sort((a, b) => a[0] - b[0]).slice(0, 6).map(([, t]) => (
              <button key={t} type="button" onClick={() => send(t)} className="shrink-0 rounded-full border border-emerald-900/60 bg-[#050d09] px-3 py-1 text-[11px] text-emerald-100/80 hover:border-emerald-500/50 hover:text-white">{t}</button>
            ))}
          </div>
        )}
        {ai.pictures ? (
          <label className="flex items-center gap-2 text-[11px] text-emerald-100/80">
            <input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} className="accent-fuchsia-500" />
            Paint a real AI picture (slower, a few per hour)
          </label>
        ) : null}
        <form onSubmit={(e) => (e.preventDefault(), send())} className="flex items-center gap-1.5">
          <button type="button" onClick={() => file.current?.click()} title="Use my own photo" aria-label="Use my own photo" className={`${btn} h-10 w-10 !px-0`}><ImagePlus className="w-4 h-4" /></button>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={photoIn} />
          <input ref={input} value={ask} onChange={(e) => setAsk(e.target.value)} maxLength={300} placeholder={listening ? "Listening…" : "e.g. sher with crown and laser eyes"} aria-label="Describe your logo" className="flex-1 min-w-0 h-10 rounded-lg border border-emerald-900/70 bg-[#040a07] px-3 text-base md:text-sm text-white outline-none focus:border-emerald-400" />
          {canVoice && <button type="button" onClick={voice} title="Speak your idea" aria-label="Speak your idea" className={`${btn} h-10 w-10 !px-0 ${listening ? "!border-red-400 !text-red-300 animate-pulse" : ""}`}><Mic className="w-4 h-4" /></button>}
          <button type="submit" disabled={!ask.trim() || thinking} aria-label="Send" className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg bg-emerald-500 text-black hover:bg-emerald-400 disabled:opacity-40"><Send className="w-4 h-4" /></button>
        </form>
      </div>
    </section>
  );

  const studio = (
    <div className="flex items-center gap-3 md:gap-6 p-3 md:px-6 md:py-4 border-b border-emerald-900/50">
      <div className="relative shrink-0 w-[132px] md:w-[min(260px,32vh)]">
        <span aria-hidden className="absolute -inset-2 rounded-full bg-gradient-to-br from-emerald-500/20 via-transparent to-fuchsia-500/20 blur-xl" />
        <Pic recipe={r} photo={cur?.photo} size={640} first={2} alt="Your logo" className={`relative shadow-2xl shadow-black/50 ${square ? "rounded-3xl" : "rounded-full"}`} />
      </div>
      <div className="flex-1 min-w-0 space-y-2 md:space-y-3">
        <div className="hidden md:flex items-end gap-3" title="How it looks in wallets and coin lists">
          {[44, 30, 20].map((s) => (
            <div key={s} style={{ width: s }}><Pic recipe={r} photo={cur?.photo} size={640} first={2} className={square ? "rounded-lg" : "rounded-full"} /></div>
          ))}
          <button type="button" onClick={() => setSquare(!square)} className="ml-1 text-[10px] font-bold text-emerald-300/80 hover:text-white">{square ? "Show as circle" : "Show as square"}</button>
        </div>
        <button type="button" disabled={!cur || Boolean(saving)} onClick={() => finish("use")} className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-black text-black hover:bg-emerald-400 disabled:opacity-50">
          {saving === "use" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" strokeWidth={3} />} Use this logo
        </button>
        <div className="grid grid-cols-4 gap-1.5">
          <button type="button" className={btn} disabled={!past.length} onClick={undo} title="Undo" aria-label="Undo"><Undo2 className="w-3.5 h-3.5" /><span className="hidden lg:inline">Undo</span></button>
          <button type="button" className={btn} disabled={!next.length} onClick={redo} title="Redo" aria-label="Redo"><Redo2 className="w-3.5 h-3.5" /><span className="hidden lg:inline">Redo</span></button>
          <button type="button" className={btn} disabled={!cur || Boolean(cur.photo)} onClick={() => show(remix(r, INDEX, (seed.current += 3)))} title="Same character, new look" aria-label="Remix"><Shuffle className="w-3.5 h-3.5" /><span className="hidden lg:inline">Remix</span></button>
          <button type="button" className={btn} disabled={!cur || Boolean(saving)} onClick={() => finish("save")} title="Download as PNG" aria-label="Download">{saving === "save" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}<span className="hidden lg:inline">Save</span></button>
        </div>
        {note ? <div role="alert" className="text-[11px] text-red-300">{note}</div> : null}
      </div>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[95] bg-black/85 flex md:items-center md:justify-center md:p-4" role="dialog" aria-modal="true" aria-label="AI logo maker" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full h-full md:h-[92vh] md:max-w-6xl md:rounded-2xl md:border border-emerald-500/30 bg-[#07110c] flex flex-col overflow-hidden shadow-2xl shadow-emerald-900/40">
        <header className="flex items-center gap-2.5 px-3 md:px-4 py-2.5 border-b border-emerald-900/50">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-fuchsia-500"><Wand2 className="w-4 h-4 text-black" /></span>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-white leading-tight">AI Logo Maker</h3>
            <p className="text-[11px] text-emerald-200/60 truncate">Describe it, get finished logos, change anything by chat. Free.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close the logo maker" className="ml-auto rounded-lg bg-[#040a07] p-2 text-emerald-200/70 hover:text-white"><X className="w-4 h-4" /></button>
        </header>
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <div className="md:hidden">{studio}</div>
          <div className="md:hidden grid grid-cols-2 gap-1 p-1.5 border-b border-emerald-900/50">
            <button type="button" onClick={() => setSide("chat")} className={`${chip(side === "chat")} inline-flex items-center justify-center gap-1.5`}><MessageCircle className="w-3.5 h-3.5" /> Chat</button>
            <button type="button" onClick={() => setSide("parts")} className={`${chip(side === "parts")} inline-flex items-center justify-center gap-1.5`}><SlidersHorizontal className="w-3.5 h-3.5" /> Edit parts</button>
          </div>
          {chat}
          <section className={`${side === "parts" ? "flex" : "hidden"} md:flex flex-col min-h-0 flex-1`}>
            <div className="hidden md:block">{studio}</div>
            {r ? <Parts r={r} photo={cur.photo} tab={tab} setTab={setTab} edit={edit} coin={coin} /> : null}
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ---------- the parts panel ----------
const TABS = [["back", "Background"], ["style", "Style"], ["wear", "Wear"], ["text", "Text"], ["color", "Colours"], ["fx", "Effects"], ["pics", "Pictures"], ["move", "Move"]];
const grid = "grid grid-cols-4 sm:grid-cols-6 md:grid-cols-5 lg:grid-cols-7 gap-2";

function Slide({ label, v, min, max, step = 1, onChange }) {
  return (
    <label className="grid grid-cols-[64px_1fr_38px] items-center gap-2 text-[11px] text-emerald-100/80">
      {label}
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-emerald-500" />
      <span className="text-right font-mono text-emerald-200/60">{Math.round(v)}</span>
    </label>
  );
}
function Swatch({ colors, active, onPick, label }) {
  return (
    <button type="button" onClick={onPick} aria-label={label} title={label} className={`h-9 w-9 rounded-full border-2 transition hover:scale-110 ${active ? "border-white" : "border-white/10"}`} style={{ background: colors.length > 1 ? `conic-gradient(${colors.map((c, i) => `${c} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`).join(",")})` : colors[0] }} />
  );
}

function Parts({ r, photo, tab, setTab, edit, coin }) {
  const [q, setQ] = useState("");
  const [which, setWhich] = useState(0);
  const at = Math.min(which, r.items.length - 1);
  const it = r.items[at];
  const lead = r.items.find((i) => !i.behind) || r.items[0];
  const setItem = (p, tag) => edit({ items: r.items.map((x, i) => (i === at ? { ...x, ...p } : x)) }, tag);
  const wearing = (w) => r.wear.some((x) => x.split("#")[0] === w);
  const toggle = (w) => edit({ wear: wearing(w) ? r.wear.filter((x) => x.split("#")[0] !== w) : together([w, ...r.wear]) });
  const found = useMemo(() => {
    const names = [...artSet(INDEX)];
    const t = q.trim().toLowerCase();
    if (!t) return ["dog-face", "cat-face", "lion", "tiger-face", "bear", "panda", "fox", "frog", "monkey-face", "rabbit-face", "cow-face", "pig-face", "unicorn", "dragon-face", "owl", "penguin", "rocket", "coin", "rupee-coin", "samosa", "kulhad-chai", "robot", "skull", "ghost", "alien", "gem-stone", "fire", "crown", "money-bag", "pizza", "hamburger", "red-heart", "glowing-star", "high-voltage", "trophy"].filter((n) => INDEX[n] || OWN_NAMES.has(n));
    const first = findArt(t, INDEX, 6).map((a) => a.n);
    const more = names.filter((n) => n.replace(/-/g, " ").includes(t) || String(INDEX[n]?.[8] || "").includes(t) || String(INDEX[n]?.[9] || "").includes(t));
    return [...new Set([...first, ...more])].slice(0, 63);
  }, [q]);
  const pal = palette(r.back, r.colors);
  const setText = (p) => edit({ text: { ...r.text, ...p } }, "text");
  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="flex gap-1 overflow-x-auto px-3 md:px-4 py-2 border-b border-emerald-900/50 [scrollbar-width:none]">
        {TABS.map(([id, label]) => <button key={id} type="button" onClick={() => setTab(id)} className={`${chip(tab === id)} shrink-0`}>{label}</button>)}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-3 md:p-4 space-y-4">
        {tab === "back" && (
          <>
            <div className={grid}>{BACKS.map((b) => <Choice key={b} label={NAMES.back[b]} active={r.back === b} photo={photo} recipe={{ ...r, back: b, colors: r.back === b ? r.colors : apart(b, lead, INDEX, () => 0.5, r.style) }} onPick={() => edit({ back: b, colors: r.back === b ? r.colors : apart(b, lead, INDEX, () => 0.5, r.style) })} />)}</div>
            <div className="text-[10px] font-bold uppercase text-emerald-200/60">Frame</div>
            <div className={grid}>{FRAMES.map((f) => <Choice key={f} label={NAMES.frame[f]} active={r.frame === f} photo={photo} recipe={{ ...r, frame: f }} onPick={() => edit({ frame: f })} />)}</div>
          </>
        )}
        {tab === "style" && <div className={grid}>{STYLES.map((s) => <Choice key={s} label={NAMES.style[s]} active={r.style === s} photo={photo} recipe={{ ...r, style: s }} onPick={() => edit({ style: s })} />)}</div>}
        {tab === "wear" &&
          (lead.letters || lead.full ? (
            <p className="text-[12px] text-emerald-200/70">Pick a character first (Pictures tab): letters and full photos can't wear hats or glasses.</p>
          ) : (
            WEAR_SETS.map(([title, list]) => (
              <div key={title} className="space-y-2">
                <div className="text-[10px] font-bold uppercase text-emerald-200/60">{title}</div>
                <div className={grid}>{list.map((w) => <Choice key={w} label={nice(w)} active={wearing(w)} photo={photo} recipe={{ ...r, wear: wearing(w) ? r.wear : together([w, ...r.wear]) }} onPick={() => toggle(w)} />)}</div>
              </div>
            ))
          ))}
        {tab === "fx" && (
          <div className={grid}>
            <Choice label="None" active={!r.fx.length} photo={photo} recipe={{ ...r, fx: [] }} onPick={() => edit({ fx: [] })} />
            {FX.map((f) => <Choice key={f} label={NAMES.fx[f]} active={r.fx.includes(f)} photo={photo} recipe={{ ...r, fx: [...new Set([f, ...r.fx])].slice(0, 3) }} onPick={() => edit({ fx: r.fx.includes(f) ? r.fx.filter((x) => x !== f) : [f, ...r.fx].slice(0, 3) })} />)}
          </div>
        )}
        {tab === "text" && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input value={r.text.t} onChange={(e) => setText({ t: e.target.value, at: r.text.at === "none" ? "arc" : r.text.at })} placeholder={coin.symbol || "TEXT"} aria-label="Text on the logo" maxLength={12} className="flex-1 min-w-0 rounded-lg border border-emerald-900/70 bg-[#040a07] px-3 py-2 text-base md:text-sm font-bold text-white outline-none focus:border-emerald-400" />
              {coin.symbol && r.text.t !== coin.symbol ? <button type="button" className={btn} onClick={() => setText({ t: coin.symbol, at: r.text.at === "none" ? "arc" : r.text.at })}>{coin.symbol}</button> : null}
            </div>
            <div className={grid}>{TEXT_AT.map((a) => <Choice key={a} label={NAMES.at[a]} active={r.text.at === a} photo={photo} recipe={{ ...r, text: { ...r.text, t: r.text.t || coin.symbol || "COIN", at: a, ...(a === "rim" && coin.name && coin.name.toUpperCase() !== r.text.t ? { top: coin.name.toUpperCase().slice(0, 20) } : {}) } }} onPick={() => setText({ t: r.text.t || coin.symbol || "COIN", at: a, ...(a === "rim" && coin.name && coin.name.toUpperCase() !== r.text.t ? { top: coin.name } : {}) })} />)}</div>
            {r.text.at !== "none" && r.text.t ? (
              <>
                <div className="text-[10px] font-bold uppercase text-emerald-200/60">Letters</div>
                <div className={grid}>{FONTS.map((f) => <Choice key={f} label={NAMES.font[f]} active={r.text.font === f} photo={photo} recipe={{ ...r, text: { ...r.text, font: f } }} onPick={() => setText({ font: f })} />)}</div>
                {r.text.at === "rim" ? <input value={r.text.top || ""} onChange={(e) => setText({ top: e.target.value })} placeholder="Words along the top" aria-label="Words along the top" maxLength={20} className="w-full rounded-lg border border-emerald-900/70 bg-[#040a07] px-3 py-2 text-base md:text-sm text-white outline-none focus:border-emerald-400" /> : null}
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={chip(!r.text.color)} onClick={() => setText({ color: undefined })}>Auto colour</button>
                  {PAINTS.map((c) => <Swatch key={c} colors={[c]} active={r.text.color === c} label={`Text ${c}`} onPick={() => setText({ color: c })} />)}
                </div>
              </>
            ) : null}
          </div>
        )}
        {tab === "color" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase text-emerald-200/60">Background</div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={chip(!r.colors.length)} onClick={() => edit({ colors: [] })}>Its own</button>
                {PALETTES.map((p) => <Swatch key={p[0] + p[1]} colors={p} active={r.colors[0] === p[0] && r.colors[1] === p[1]} label="Colour set" onPick={() => edit({ colors: p })} />)}
              </div>
              <div className="flex gap-3 text-[11px] text-emerald-100/70">
                {["Main", "Deep", "Accent"].map((n, i) => (
                  <label key={n} className="inline-flex items-center gap-1.5">{n}<input type="color" value={pal[i]} onChange={(e) => edit({ colors: pal.slice(0, 3).map((c, k) => (k === i ? e.target.value : c)) }, "pal" + i)} className="h-7 w-9 cursor-pointer rounded border border-emerald-900/60 bg-transparent" /></label>
                ))}
              </div>
            </div>
            {!lead.photo && !lead.draw ? (
              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase text-emerald-200/60">Character</div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={chip(!lead.paint)} onClick={() => edit({ items: r.items.map((x) => (x === lead ? { ...x, paint: undefined } : x)) })}>Natural</button>
                  {PAINTS.map((c) => <Swatch key={c} colors={[c]} active={lead.paint === c} label={`Character ${c}`} onPick={() => edit({ items: r.items.map((x) => (x === lead ? { ...x, paint: c } : x)) })} />)}
                  <input type="color" aria-label="Any colour" value={lead.paint || "#22c55e"} onChange={(e) => edit({ items: r.items.map((x) => (x === lead ? { ...x, paint: e.target.value } : x)) }, "paint")} className="h-9 w-10 cursor-pointer rounded border border-emerald-900/60 bg-transparent" />
                </div>
              </div>
            ) : null}
          </div>
        )}
        {tab === "pics" && (
          <div className="space-y-3">
            <label className="flex items-center gap-2 rounded-lg border border-emerald-900/70 bg-[#040a07] px-3">
              <Search className="w-4 h-4 text-emerald-300/60" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search 780+ pictures: sher, pizza, rocket, चाँद…" aria-label="Search pictures" className="flex-1 min-w-0 bg-transparent py-2 text-base md:text-sm text-white outline-none" />
            </label>
            <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-10 gap-1.5">
              {found.map((n) => (
                <div key={n} className="group relative rounded-lg border border-emerald-900/50 bg-[#050d09] p-1 hover:border-emerald-500/60">
                  <button type="button" title={`Use ${nice(n)}`} aria-label={`Use ${nice(n)}`} className="block w-full" onClick={() => edit({ items: r.items.map((x) => (x === lead ? { x: x.x, y: x.y, s: x.letters ? 74 : x.s, rot: x.rot, art: n } : x)) })}>
                    {OWN_NAMES.has(n) ? <Pic recipe={cleanRecipe({ back: "flat", colors: ["#0b1a13", "#0b1a13"], items: [{ art: n, s: 84 }] }, artSet(INDEX))} size={96} className="rounded" /> : <img src={`/logo-art/${n}.svg`} alt={nice(n)} loading="lazy" className="block w-full aspect-square" />}
                  </button>
                  {r.items.length < 5 ? <button type="button" title={`Add ${nice(n)}`} aria-label={`Add ${nice(n)}`} onClick={() => edit({ items: r.items.length === 1 && !lead.photo ? arrange([lead, { art: n }], "hold") : [...r.items, { art: n, x: 74, y: 70, s: 32 }] })} className="absolute -right-1 -top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-black md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"><Plus className="w-3 h-3" strokeWidth={3} /></button> : null}
                </div>
              ))}
              {!found.length ? <p className="col-span-full text-[12px] text-emerald-200/60">No picture with that name. Describe it in the chat and the AI will draw one.</p> : null}
            </div>
            <p className="text-[11px] text-emerald-200/50">Tap a picture to swap the character; tap + to add it next to the character.</p>
          </div>
        )}
        {tab === "move" && (
          <div className="space-y-3 max-w-md">
            {r.items.length > 1 ? (
              <div className="flex flex-wrap gap-1.5">
                {r.items.map((x, i) => <button key={i} type="button" className={chip(i === at)} onClick={() => setWhich(i)}>{x.art ? nice(x.art) : x.letters || (x.photo ? "Photo" : "Drawing")}</button>)}
              </div>
            ) : null}
            {it.full ? (
              <p className="text-[12px] text-emerald-200/70">This picture fills the whole logo. <button type="button" className="font-bold text-emerald-300" onClick={() => setItem({ full: false, s: 78 })}>Show it as a round photo instead</button></p>
            ) : (
              <>
                <Slide label="Size" v={it.s} min={12} max={125} onChange={(v) => setItem({ s: v }, "s")} />
                <Slide label="Left/right" v={it.x} min={0} max={100} onChange={(v) => setItem({ x: v }, "x")} />
                <Slide label="Up/down" v={it.y} min={0} max={100} onChange={(v) => setItem({ y: v }, "y")} />
                <Slide label="Turn" v={it.rot} min={-180} max={180} onChange={(v) => setItem({ rot: v }, "rot")} />
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={btn} onClick={() => setItem({ flip: !it.flip })}><FlipHorizontal2 className="w-3.5 h-3.5" /> Mirror</button>
                  <button type="button" className={btn} onClick={() => setItem({ behind: !it.behind })}>{it.behind ? "Bring to front" : "Send to back"}</button>
                  <button type="button" className={btn} onClick={() => setItem({ x: 50, y: 50, rot: 0 })}>Centre</button>
                  {r.items.length > 1 ? <button type="button" className={`${btn} hover:!border-red-400/60 hover:!text-red-300`} onClick={() => (edit({ items: r.items.filter((_, i) => i !== at) }), setWhich(0))}><Trash2 className="w-3.5 h-3.5" /> Remove</button> : null}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
