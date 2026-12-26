"use client";

// The AI X kit (launch form and a creator's coin page): everything a coin's X profile needs, ready before the creator signs up.
// Username ideas, display name and a first bio and posts come at once from xText.js; the AI (/api/x-kit) rewrites the bio and
// posts a few seconds later. The profile picture and banner are drawn here from the coin's logo. The creator signs up on X
// themselves (X allows only people to make accounts): nothing here creates, signs in to or posts from an X account.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Loader2, RefreshCw, Sparkles, UserPlus, Image as ImageIcon, MessageSquareText, Link2 } from "lucide-react";
import { draft, displayName, handles, profileUrl, xLength, BIO_MAX, POST_MAX } from "./xText";

const LANGS = [
  ["en", "English"],
  ["hi", "हिंदी"],
  ["hg", "Hinglish"],
];

function CopyBtn({ text, label = "Copy" }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        try {
          navigator.clipboard?.writeText(String(text || ""));
        } catch {}
        setDone(true);
        setTimeout(() => setDone(false), 1300);
      }}
      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-700/60 bg-emerald-500/10 px-2 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/20"
    >
      {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {done ? "Copied" : label}
    </button>
  );
}

function Step({ n, icon: Icon, title, children }) {
  return (
    <div className="rounded-xl border border-emerald-900/60 bg-[#06100b] p-3 space-y-2">
      <div className="flex items-center gap-2 text-[12px] font-black text-white">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[11px] text-black">{n}</span>
        <Icon className="h-4 w-4 text-emerald-400" />
        {title}
      </div>
      {children}
    </div>
  );
}

// a remote logo (an IPFS address on a coin's page) goes through this site's logo proxy, so the canvas can be saved
const loadImg = (src) =>
  new Promise((ok, no) => {
    if (!src) return no(new Error("no logo"));
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => no(new Error("logo didn't load"));
    img.src = /^https?:/i.test(src) ? `/api/logo-proxy?url=${encodeURIComponent(src)}` : src;
  });

const coverDraw = (ctx, img, x, y, w, h) => {
  const r = Math.max(w / img.width, h / img.height);
  const iw = img.width * r;
  const ih = img.height * r;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
};

function drawAvatar(img) {
  const c = document.createElement("canvas");
  c.width = c.height = 400;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#06100b";
  ctx.fillRect(0, 0, 400, 400);
  coverDraw(ctx, img, 0, 0, 400, 400);
  return c.toDataURL("image/png");
}

const fit = (ctx, text, max, size, weight = 900) => {
  let s = size;
  do ctx.font = `${weight} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  while (ctx.measureText(text).width > max && (s -= 4) > 28);
  return s;
};

// 1500 x 500. X lays the profile picture over the lower left, so the name and logo sit in the middle and on the right
function drawBanner(img, name, sym) {
  const W = 1500;
  const H = 500;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#020806");
  bg.addColorStop(0.55, "#06251a");
  bg.addColorStop(1, "#031109");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = (x, y, r, col) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  glow(1240, 250, 420, "rgba(16,185,129,0.35)");
  glow(560, 40, 380, "rgba(250,204,21,0.12)");
  ctx.strokeStyle = "rgba(52,211,153,0.07)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 50) (ctx.beginPath(), ctx.moveTo(x, 0), ctx.lineTo(x, H), ctx.stroke());
  for (let y = 0; y <= H; y += 50) (ctx.beginPath(), ctx.moveTo(0, y), ctx.lineTo(W, y), ctx.stroke());
  // the logo in a ring on the right
  const cx = 1250;
  const cy = 250;
  const r = 150;
  ctx.save();
  ctx.shadowColor = "rgba(16,185,129,0.8)";
  ctx.shadowBlur = 60;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
  ctx.fillStyle = "#34d399";
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#06100b";
  ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  coverDraw(ctx, img, cx - r, cy - r, 2 * r, 2 * r);
  ctx.restore();
  // name, ticker and a line
  const left = 470;
  const maxW = 560;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  fit(ctx, name, maxW, 96);
  ctx.fillText(name, left, 225);
  ctx.fillStyle = "#34d399";
  fit(ctx, `$${sym}`, maxW, 72, 800);
  ctx.fillText(`$${sym}`, left, 315);
  ctx.fillStyle = "rgba(236,253,245,0.62)";
  ctx.font = `700 28px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.fillText("Launched on CreateCrypto · Solana", left, 375);
  return c.toDataURL("image/png");
}

export default function XKit({ name, symbol, about = "", logo = "", mint = "", onLink, linked = "" }) {
  const nm = String(name || "").trim();
  const sym = String(symbol || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const link = mint ? `${typeof window !== "undefined" ? window.location.origin : "https://createcrypto.in"}/c/${mint}` : "";
  const ideas = useMemo(() => handles(nm, sym), [nm, sym]);
  const shown = useMemo(() => displayName(nm, sym), [nm, sym]);
  const first = useMemo(() => draft({ name: nm, sym, about, link }), [nm, sym, about, link]);
  const [lang, setLang] = useState("en");
  const [ai, setAi] = useState(null); // { bio, posts, by, key }
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [pics, setPics] = useState({ avatar: "", banner: "", err: "" });
  const [paste, setPaste] = useState(linked || "");
  const key = `${nm}|${sym}|${about}|${lang}|${mint}`;
  const stale = ai && ai.key !== key;
  const bio = ai && !stale ? ai.bio : first.bio;
  const posts = ai && !stale ? ai.posts : first.posts;
  const asked = useRef("");

  const write = async (force = false) => {
    if (!nm || !sym || (asked.current === key && !force)) return;
    asked.current = key;
    setAsking(true);
    setNote("");
    try {
      const r = await fetch("/api/x-kit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nm, sym, about, lang, mint }) });
      const j = await r.json().catch(() => null);
      if (j?.bio && j?.posts?.length) setAi({ bio: j.bio, posts: j.posts, by: j.by, key });
      else setNote(j?.wait || (j?.off ? "The AI writer isn't switched on. The draft below is ready to use." : "The AI writer is busy. The draft below is ready to use; try again in a minute."));
    } catch {
      setNote("The AI writer didn't answer. The draft below is ready to use.");
    }
    setAsking(false);
  };

  // the AI writes once the name and ticker have rested for a moment, and again in another language
  useEffect(() => {
    if (!nm || !sym) return;
    const t = setTimeout(() => write(false), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    let on = true;
    setPics({ avatar: "", banner: "", err: "" });
    if (!logo) return;
    loadImg(logo)
      .then((img) => on && setPics({ avatar: drawAvatar(img), banner: drawBanner(img, nm || "Your Coin", sym || "TICKER"), err: "" }))
      .catch(() => on && setPics({ avatar: "", banner: "", err: "The logo couldn't be drawn. Try uploading it again." }));
    return () => {
      on = false;
    };
  }, [logo, nm, sym]);

  const profile = profileUrl(paste);
  const fileBase = (sym || "coin").toLowerCase();

  if (!nm || !sym)
    return <p className="rounded-xl border border-emerald-900/60 bg-[#06100b] p-3 text-[12px] text-emerald-200/70">Type your coin's name and ticker above: the AI prepares its X profile from them.</p>;

  return (
    <div className="space-y-2.5 text-[12px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-emerald-200/60">Write in</span>
        {LANGS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setLang(id)} aria-pressed={lang === id} className={`rounded-lg border px-2 py-1 text-[11px] font-black ${lang === id ? "border-emerald-400 bg-emerald-500 text-black" : "border-emerald-900/70 text-emerald-200/80 hover:text-white"}`}>
            {label}
          </button>
        ))}
        <button type="button" onClick={() => write(true)} disabled={asking} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-emerald-700/60 px-2 py-1 text-[11px] font-black text-emerald-200 hover:text-white disabled:opacity-60">
          {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {asking ? "AI is writing…" : "Write again"}
        </button>
      </div>
      {note && <p className="text-[11px] text-amber-200/80">{note}</p>}

      <Step n={1} icon={Sparkles} title="Your profile">
        <div className="space-y-1">
          <div className="text-[11px] font-bold text-emerald-200/60">Username: try these in order, the first one X accepts</div>
          <div className="flex flex-wrap gap-1.5">
            {ideas.map((h) => (
              <CopyBtn key={h} text={h} label={`@${h}`} />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-emerald-200/60">Name</div>
            <div className="truncate font-bold text-white">{shown}</div>
          </div>
          <CopyBtn text={shown} />
        </div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-emerald-200/60">
              Bio <span className="font-normal text-emerald-200/40">{xLength(bio)}/{BIO_MAX}</span> {ai && !stale && <span className="font-normal text-emerald-300/70">· written by AI</span>}
            </div>
            <div className="whitespace-pre-line text-emerald-50/90">{bio}</div>
          </div>
          <CopyBtn text={bio} />
        </div>
      </Step>

      <Step n={2} icon={ImageIcon} title="Profile picture and banner">
        {!logo ? (
          <p className="text-emerald-200/60">Add your coin's logo (below) and both pictures are made from it.</p>
        ) : pics.err ? (
          <p className="text-amber-200/80">{pics.err}</p>
        ) : !pics.banner ? (
          <p className="inline-flex items-center gap-1.5 text-emerald-200/60"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Drawing your pictures…</p>
        ) : (
          <div className="grid grid-cols-[88px_minmax(0,1fr)] items-start gap-2.5">
            <div className="space-y-1.5">
              <img src={pics.avatar} alt="Profile picture" className="h-[88px] w-[88px] rounded-full border border-emerald-800/70 object-cover" />
              <a href={pics.avatar} download={`${fileBase}-x-profile.png`} className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-emerald-700/60 bg-emerald-500/10 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/20">
                <Download className="h-3.5 w-3.5" /> Save
              </a>
            </div>
            <div className="min-w-0 space-y-1.5">
              <img src={pics.banner} alt="Banner" className="aspect-[3/1] w-full rounded-lg border border-emerald-800/70 object-cover" />
              <a href={pics.banner} download={`${fileBase}-x-banner.png`} className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/60 bg-emerald-500/10 px-2 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/20">
                <Download className="h-3.5 w-3.5" /> Save banner
              </a>
            </div>
          </div>
        )}
      </Step>

      <Step n={3} icon={UserPlus} title="Sign up on X (about a minute)">
        <ol className="list-decimal space-y-0.5 pl-4 text-emerald-50/85">
          <li>Open the X app (or x.com) and tap <b className="text-white">Create account</b>.</li>
          <li>Use your own email or phone, and confirm it. X lets only people make accounts, so this step is yours.</li>
          <li>Pick the first username above that X accepts, then add the name, bio, picture and banner from steps 1 and 2.</li>
        </ol>
        <p className="text-[11px] text-emerald-200/50">The account is yours alone: CreateCrypto never sees its password.</p>
      </Step>

      {onLink && (
        <Step n={4} icon={Link2} title="Paste your new profile">
          <div className="flex items-center gap-2">
            <input
              value={paste}
              onChange={(e) => {
                setPaste(e.target.value);
                const u = profileUrl(e.target.value);
                if (u) onLink(u);
              }}
              placeholder="x.com/yourcoin or @yourcoin"
              className="min-w-0 flex-1 rounded-lg border border-emerald-900/70 bg-[#040a07] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-400"
            />
            {profile && <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-black text-emerald-300"><Check className="h-3.5 w-3.5" /> Added</span>}
          </div>
          <p className="text-[11px] text-emerald-200/50">{profile ? `${profile.replace("https://", "")} goes into your coin's details, so wallets and coin sites show it.` : "It fills the X field above, so wallets and coin sites show it with your coin."}</p>
        </Step>
      )}

      <Step n={onLink ? 5 : 4} icon={MessageSquareText} title="Your first posts">
        {!link && <p className="text-[11px] text-emerald-200/55">Your coin's link is added once it is launched: these posts come back with it on your coin's page in My Coins.</p>}
        <div className="space-y-2">
          {posts.map((p, i) => (
            <div key={i} className="flex items-start gap-2 rounded-lg border border-emerald-900/50 bg-[#040a07] p-2">
              <div className="min-w-0 flex-1">
                <div className="whitespace-pre-line break-words text-emerald-50/90">{p}</div>
                <div className="mt-1 text-[10px] text-emerald-200/40">{xLength(p)}/{POST_MAX}</div>
              </div>
              <CopyBtn text={p} />
            </div>
          ))}
        </div>
      </Step>
    </div>
  );
}
