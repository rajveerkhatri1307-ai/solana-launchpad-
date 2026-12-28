"use client";

// The profit card's share window: preview in three sizes (X / Telegram post, Instagram Story, square), then the
// phone's own share sheet with the picture (Web Share), a download, and ready posts for X, Telegram and WhatsApp.
// X, Telegram and WhatsApp links can't carry a picture: the window says so and the picture downloads first.
import { useEffect, useState } from "react";
import { Check, Copy, Download, Loader2, Send, Share2, X } from "lucide-react";
import { FLEX_FORMATS, drawFlexCard } from "./flexCard";
import { fmtPct } from "./pctFormat";
import { useCurrency } from "./useCurrency";

const XIcon = (p) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
    <path d="M18.9 2H22l-7.6 8.7L23 22h-6.8l-5.3-6.9L4.8 22H1.7l8.1-9.3L1 2h7l4.8 6.3L18.9 2Zm-1.2 18h1.9L7.4 3.9H5.4L17.7 20Z" />
  </svg>
);

export default function ShareFlex({ data, onClose }) {
  useCurrency(); // redraw in a newly picked currency
  const [fmt, setFmt] = useState("x");
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let off = false;
    setBusy(true);
    drawFlexCard(data, fmt).then((f) => {
      if (off) return;
      setFile(f);
      setBusy(false);
    });
    return () => {
      off = true;
    };
  }, [data, fmt]);
  useEffect(() => {
    if (!file) return setUrl("");
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const sym = String(data.symbol || "").replace(/^\$/, "").toUpperCase();
  const text = `${fmtPct(data.pct)} on $${sym}${data.kind === "call" ? " since the call" : ""} 🚀 Trade it on CreateCrypto:`;
  const download = () => {
    if (!file || !url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const share = async () => {
    if (!file) return;
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text} ${data.link || ""}`.trim() });
        return;
      }
    } catch (e) {
      if (e?.name === "AbortError") return;
    }
    download();
    setNote("Your device can't share pictures from the browser, so the card was downloaded. Attach it to your post.");
  };
  const out = (where) => {
    download();
    const t = encodeURIComponent(text);
    const l = encodeURIComponent(data.link || "https://createcrypto.in");
    const href =
      where === "x" ? `https://x.com/intent/post?text=${t}&url=${l}` : where === "tg" ? `https://t.me/share/url?url=${l}&text=${t}` : `https://wa.me/?text=${encodeURIComponent(`${text} ${data.link || ""}`)}`;
    window.open(href, "_blank", "noopener,noreferrer");
    setNote("The card was downloaded: attach it to the post that just opened.");
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(data.link || "https://createcrypto.in");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const F = FLEX_FORMATS[fmt];
  return (
    <div className="fixed inset-0 z-[1100] bg-black/80 flex items-end sm:items-center justify-center p-2 sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Share your profit card">
      <div className="w-full max-w-[560px] max-h-[96vh] overflow-y-auto rounded-2xl border border-emerald-500/40 bg-[#060c09] p-3.5 sm:p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <Share2 className="w-5 h-5 text-emerald-400" />
          <h3 className="font-black text-white text-[17px] flex-1">Share your profit card</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/5">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5" role="tablist">
          {Object.entries(FLEX_FORMATS).map(([k, f]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={fmt === k}
              onClick={() => setFmt(k)}
              className={`py-2 rounded-xl text-[12px] font-black border ${fmt === k ? "bg-emerald-500/15 border-emerald-400/60 text-emerald-200" : "border-white/10 text-white/60 hover:text-white"}`}
            >
              {f.name}
            </button>
          ))}
        </div>

        <div className="mt-3 flex justify-center rounded-xl bg-black/50 border border-white/5 p-2">
          <div className="relative w-full flex items-center justify-center" style={{ aspectRatio: `${F.w} / ${F.h}`, maxHeight: "52vh", maxWidth: fmt === "story" ? "calc(52vh * 0.5625)" : undefined }}>
            {url && <img src={url} alt={`Profit card: ${fmtPct(data.pct)} on $${sym}`} className={`w-full h-full object-contain rounded-lg transition-opacity ${busy ? "opacity-40" : "opacity-100"}`} />}
            {busy && <Loader2 className="absolute w-7 h-7 text-emerald-300 animate-spin" />}
          </div>
        </div>

        <button type="button" onClick={share} disabled={!file} className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-[15px] font-black text-black bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50">
          <Share2 className="w-5 h-5" /> Share
        </button>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          <button type="button" onClick={() => out("x")} disabled={!file} className="flex flex-col items-center gap-1 rounded-xl py-2 border border-white/10 text-white/80 hover:text-white hover:bg-white/5 text-[11px] font-bold disabled:opacity-50">
            <XIcon className="w-4 h-4" /> X
          </button>
          <button type="button" onClick={() => out("tg")} disabled={!file} className="flex flex-col items-center gap-1 rounded-xl py-2 border border-white/10 text-white/80 hover:text-white hover:bg-white/5 text-[11px] font-bold disabled:opacity-50">
            <Send className="w-4 h-4" /> Telegram
          </button>
          <button type="button" onClick={() => out("wa")} disabled={!file} className="flex flex-col items-center gap-1 rounded-xl py-2 border border-white/10 text-white/80 hover:text-white hover:bg-white/5 text-[11px] font-bold disabled:opacity-50">
            <Send className="w-4 h-4 -scale-x-100" /> WhatsApp
          </button>
          <button type="button" onClick={download} disabled={!file} className="flex flex-col items-center gap-1 rounded-xl py-2 border border-white/10 text-white/80 hover:text-white hover:bg-white/5 text-[11px] font-bold disabled:opacity-50">
            <Download className="w-4 h-4" /> Save
          </button>
        </div>
        <button type="button" onClick={copyLink} className="mt-2 w-full inline-flex items-center justify-center gap-1.5 text-[12px] font-bold text-emerald-300/80 hover:text-white py-1">
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Link copied" : "Copy the coin's link"}
        </button>
        {note && <p className="mt-1 text-[12px] text-amber-200/90 text-center">{note}</p>}
        <p className="mt-2 text-[11px] text-white/40 text-center">Real figures from your trades or the callout. The QR code opens the coin on CreateCrypto{data.ref ? " with your invite link" : ""}.</p>
      </div>
    </div>
  );
}
