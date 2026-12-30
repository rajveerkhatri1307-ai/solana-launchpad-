"use client";

// The first-visit window (like pump.fun's): the key points of the Terms of Use, Risk Disclosure and Privacy Policy
// (terms/termsText.js) and a tick to agree before the site can be used. Agreeing is kept (`pr_terms_v1`, with the
// terms' version: a new version asks again). The full text is at /terms.
import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { KEY_POINTS } from "./terms/keyPoints";
import { TERMS_DATE } from "./terms/version";
import { TERMS_KEY, TERMS_VERSION } from "./terms/version";

export default function TermsGate({ onAgree }) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = old;
    };
  }, []);
  const agree = () => {
    try {
      localStorage.setItem(TERMS_KEY, JSON.stringify({ v: TERMS_VERSION, at: Date.now() }));
    } catch {}
    onAgree?.();
  };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="terms-title" className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/75 p-4">
      {/* a small square box (the owner's choice): the points scroll inside it */}
      <div className="w-[min(380px,calc(100vw-32px))] h-[min(380px,calc(100vw-32px),calc(100dvh-32px))] min-h-[340px] flex flex-col rounded-xl border border-emerald-500/30 bg-[#06100b] shadow-2xl overflow-hidden">
        <div className="px-4 pt-3 pb-2 border-b border-emerald-900/60">
          <h2 id="terms-title" className="flex items-center gap-1.5 text-[15px] font-black text-white">
            <ShieldAlert className="w-4 h-4 text-amber-300" /> Before you start
          </h2>
          <p className="text-[11px] text-emerald-200/55">How CreateCrypto works · updated {TERMS_DATE} · scroll to read</p>
        </div>
        <ol className="terms-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-2.5 space-y-2.5">
          {KEY_POINTS.map(([t, d], i) => (
            <li key={t} className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[10.5px] font-black text-emerald-300">{i + 1}</span>
              <div>
                <b className="block text-[12.5px] text-white leading-snug">{t}</b>
                <p className="text-[11.5px] leading-snug text-emerald-100/75">{d}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="px-4 pt-2 pb-3 border-t border-emerald-900/60 space-y-2">
          <label className="flex items-start gap-2 cursor-pointer text-[11px] leading-snug text-emerald-50/90">
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-px h-3.5 w-3.5 shrink-0 accent-emerald-500" />
            <span>
              I am 18 or older, I use CreateCrypto only where it is legal for me, and I have read and agree to the{" "}
              <a href="/terms" target="_blank" rel="noopener" className="font-bold text-emerald-300 underline underline-offset-2 hover:text-white">Terms of Use, Risk Disclosure and Privacy Policy</a>. I understand
              CreateCrypto is not liable for any losses.
            </span>
          </label>
          <button type="button" disabled={!ok} onClick={agree} className="w-full rounded-lg bg-emerald-500 py-2 text-[13px] font-black text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40">
            I agree, enter CreateCrypto
          </button>
        </div>
      </div>
    </div>
  );
}
