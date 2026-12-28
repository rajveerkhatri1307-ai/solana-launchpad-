"use client";
// The coin's free website on its CreateCrypto coin page (My Coins → Open coin page): its address, copy / open / share,
// and the animated logo video to download. Shown to everyone; the creator gets it as "your coin's website".
import { useEffect, useState } from "react";
import { Globe, Copy, Check, ExternalLink } from "lucide-react";
import CoinVideo from "./CoinVideo";
import { DESIGN_COUNT, designFor } from "./designs";

export default function CoinSiteCard({ mint, name, symbol, logo, isCreator }) {
  const [slug, setSlug] = useState("");
  const [check, setCheck] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let stop = false;
    fetch(`/api/coin-site?mint=${mint}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (stop || !j) return;
        if (j.slug) setSlug(j.slug);
        if (j.check) setCheck(j.check);
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [mint]);
  const path = slug ? `/${slug}` : `/site/${mint}`;
  const url = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
  const host = typeof window !== "undefined" ? window.location.host : "createcrypto.in";
  const shown = slug ? `${host}/${slug}` : `${host}/site/${mint.slice(0, 6)}…`;
  const text = `${name || symbol} ($${symbol}) is live on Solana`;
  const enc = encodeURIComponent;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  // flagged by the content check: the coin trades as usual but has no website (nothing to open or share)
  if (check === "no")
    return isCreator ? (
      <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-3 sm:p-4 text-[12.5px] text-amber-100 leading-relaxed">
        <p className="flex items-center gap-1.5 font-black text-amber-200 text-[14px]">
          <Globe className="w-4 h-4" /> No free website for this coin
        </p>
        <p className="mt-1">Your coin trades like any other, but its name, description or picture didn&apos;t pass the check for adult, sexual, hateful or violent content, so CreateCrypto doesn&apos;t make a website or promo video for it.</p>
      </div>
    ) : null;
  const btn = "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[12.5px] font-black border border-emerald-800 bg-black/30 text-emerald-100 hover:border-emerald-500";
  return (
    <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 grid gap-4 md:grid-cols-[240px_1fr] items-start">
      <div className="max-w-[260px] w-full mx-auto">
        <CoinVideo mint={mint} image={logo} name={name} symbol={symbol} shareText={`${text}: ${url}`} compact />
      </div>
      <div className="min-w-0 space-y-3">
        <div>
          <p className="flex items-center gap-1.5 font-black text-white text-[15px]">
            <Globe className="w-4 h-4 text-emerald-300" /> {isCreator ? "Your coin's free website" : `$${symbol}'s website`}
          </p>
          <p className="text-[12.5px] text-emerald-100/65 mt-1">
            A one-page site made from the coin&apos;s launch details: its logo come alive as a video, description, links, live price and progress, and a Buy button. Nothing to set up, free for ever.
          </p>
          {(() => {
            const d = designFor(mint);
            return (
              <p className="mt-1.5 text-[12px] font-bold text-emerald-200/80">
                🎲 Lucky draw: design #{d.n} of {DESIGN_COUNT.toLocaleString("en-US")} · {d.names.layout}, {d.names.light} lighting, {d.names.palette}
              </p>
            );
          })()}
        </div>
        <a href={path} target="_blank" rel="noopener" className="block rounded-xl bg-black/40 border border-emerald-800/80 px-3 py-2.5 font-mono text-[13px] font-bold text-emerald-300 break-all hover:border-emerald-500">
          {shown}
        </a>
        <div className="flex flex-wrap gap-2">
          <a href={path} target="_blank" rel="noopener" className={btn}>
            <ExternalLink className="w-3.5 h-3.5" /> Open
          </a>
          <a href={`${path}#video`} target="_blank" rel="noopener" className={btn}>
            Promo video
          </a>
          <button type="button" onClick={copy} className={btn}>
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Copied" : "Copy link"}
          </button>
          <a href={`https://wa.me/?text=${enc(`${text}: ${url}`)}`} target="_blank" rel="noopener noreferrer" className={btn}>
            WhatsApp
          </a>
          <a href={`https://x.com/intent/post?text=${enc(text)}&url=${enc(url)}`} target="_blank" rel="noopener noreferrer" className={btn}>
            X
          </a>
          <a href={`https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`} target="_blank" rel="noopener noreferrer" className={btn}>
            Telegram
          </a>
        </div>
        <p className="text-[11.5px] text-emerald-200/45">The video is made in your browser: tap &quot;Make the video&quot;, then download it (square, 6 seconds) for X, Instagram or WhatsApp.</p>
      </div>
    </div>
  );
}
