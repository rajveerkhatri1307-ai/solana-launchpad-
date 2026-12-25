"use client";

// Small tools on an AI Analyst report: read it aloud, choose its language, share it as a picture, set price alerts.
import { useEffect, useState } from "react";
import { Volume2, Square, Share2, Loader2, Bell, BellRing } from "lucide-react";
import { Btn, Seg } from "../hub/ui";
import { readSaved, save } from "../hub/useHub";
import { splitFollow } from "./ai";

export const LANGS = [["en", "English"], ["hi", "हिन्दी"], ["hg", "Hinglish"]];
const LANG_KEY = "pr_ai_lang_v1";
export function useLang() {
  const [lang, setLang] = useState(() => (LANGS.some(([k]) => k === readSaved(LANG_KEY, "en")) ? readSaved(LANG_KEY, "en") : "en"));
  return [lang, (l) => (setLang(l), save(LANG_KEY, l))];
}
export const LangSeg = ({ lang, onChange }) => <Seg label="Language of the AI's text" value={lang} onChange={onChange} options={LANGS} />;

// markdown signs nobody wants to hear
const spoken = (t) => t.replace(/[#*_`>|]/g, " ").replace(/\[(.*?)\]\(.*?\)/g, "$1").replace(/[ \t]+/g, " ");

export function Listen({ text }) {
  const [on, setOn] = useState(false);
  const [can, setCan] = useState(false);
  useEffect(() => {
    setCan(typeof window !== "undefined" && "speechSynthesis" in window);
    return () => window.speechSynthesis?.cancel();
  }, []);
  useEffect(() => {
    if (on) window.speechSynthesis?.cancel();
    setOn(false);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!can || !text) return null;
  const play = () => {
    const s = window.speechSynthesis;
    s.cancel();
    if (on) return setOn(false);
    // one sentence at a time: long texts are cut off after ~15 s in some browsers
    const parts = spoken(splitFollow(text).body).replace(/([.!?।])\s+/g, "$1\n").split("\n").map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      u.lang = /[\u0900-\u097F]/.test(p) ? "hi-IN" : "en-IN";
      u.rate = 1.02;
      if (i === parts.length - 1) u.onend = () => setOn(false);
      u.onerror = () => setOn(false);
      s.speak(u);
    });
    setOn(parts.length > 0);
  };
  return (
    <Btn onClick={play} title={on ? "Stop reading" : "Read the report aloud"}>
      {on ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
      {on ? "Stop" : "Listen"}
    </Btn>
  );
}

export function SharePicture({ make, name }) {
  const [state, setState] = useState("");
  const go = async () => {
    setState("busy");
    const file = await make().catch(() => null);
    if (!file) return setState("Couldn't draw the picture. Please try again.");
    setState("");
    if (navigator.canShare?.({ files: [file] })) {
      try {
        return await navigator.share({ files: [file], title: name });
      } catch (e) {
        if (e?.name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  };
  return (
    <>
      <Btn onClick={go} disabled={state === "busy"} title="Share this outlook as a picture">
        {state === "busy" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Share2 className="w-3.5 h-3.5" />} Share
      </Btn>
      {state && state !== "busy" && <span className="text-[12px] text-amber-200">{state}</span>}
    </>
  );
}

/** "Tell me when it gets there": one price alert of the coin (checked while the site is open). */
export function AlertBtn({ coin, target, price, onAddAlert, label }) {
  const [set, setSet] = useState(false);
  useEffect(() => setSet(false), [coin.id, target]);
  if (!onAddAlert || !(target > 0) || !(price > 0)) return null;
  const add = () => {
    if (set) return;
    if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    onAddAlert({ id: `${coin.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, addr: coin.id, symbol: coin.sym, name: coin.name, img: coin.img, target, direction: target >= price ? "above" : "below", note: label, triggered: false });
    setSet(true);
  };
  return (
    <button type="button" onClick={add} title={set ? "Alert set" : `Tell me when ${coin.sym} gets to ${label}`} aria-label={set ? "Alert set" : `Alert me at ${label}`} className={`shrink-0 rounded-lg p-1.5 transition-colors ${set ? "text-amber-300" : "text-emerald-200/50 hover:text-white"}`}>
      {set ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
    </button>
  );
}
