"use client";

// The first-visit window (like pump.fun's): the key points of the Terms of Use, Risk Disclosure and Privacy Policy
// (terms/termsText.js) and a tick to agree before the site can be used. Agreeing is kept (`pr_terms_v1`, with the
// terms' version: a new version asks again). The full text is at /terms.
import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { KEY_POINTS, TERMS_DATE } from "./terms/termsText";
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
    <div role="dialog" aria-modal="true" aria-labelledby="terms-title" className="fixed inset-0 z-[3000] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4">
      <div className="w-full sm:max-w-[520px] max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-emerald-500/30 bg-[#06100b] shadow-2xl">
        <div className="px-5 pt-5 pb-3 border-b border-emerald-900/60">
          <h2 id="terms-title" className="flex items-center gap-2 text-[20px] font-black text-white">
            <ShieldAlert className="w-5 h-5 text-amber-300" /> Before you start
          </h2>
          <p className="mt-1 text-[12.5px] text-emerald-200/60">Please read how CreateCrypto works. Updated {TERMS_DATE}.</p>
        </div>
        <ol className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
          {KEY_POINTS.map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[12px] font-black text-emerald-300">{i + 1}</span>
              <div>
                <b className="block text-[14px] text-white leading-snug">{t}</b>
                <p className="text-[13px] leading-relaxed text-emerald-100/75">{d}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="px-5 pt-3 pb-5 border-t border-emerald-900/60 space-y-3">
          <label className="flex items-start gap-2.5 cursor-pointer text-[13px] leading-snug text-emerald-50/90">
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-500" />
            <span>
              I am 18 or older and I have read and agree to the{" "}
              <a href="/terms" target="_blank" rel="noopener" className="font-bold text-emerald-300 underline underline-offset-2 hover:text-white">Terms of Use, Risk Disclosure and Privacy Policy</a>. I understand
              CreateCrypto is not liable for any losses.
            </span>
          </label>
          <button type="button" disabled={!ok} onClick={agree} className="w-full rounded-xl bg-emerald-500 py-3 text-[15px] font-black text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40">
            I agree, enter CreateCrypto
          </button>
        </div>
      </div>
    </div>
  );
}
