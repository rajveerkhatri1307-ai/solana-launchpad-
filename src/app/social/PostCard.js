"use client";

// One card of the Community page's X and Instagram categories: the coins made from the post (only those that pass the
// site's scam check, with the same live price as everywhere else), the real post, and what a visitor can do with it.
import React, { memo, useMemo, useState } from "react";
import { ArrowBigUp, Flag, Heart, MessageCircle, Newspaper, Repeat2, Sparkles } from "lucide-react";
import TokenLogo from "../TokenLogo";
import { fmtPct, pctTitle } from "../pctFormat";
import { withLiveQuote } from "../liveQuotes";
import { CallLine, coinRow, usd, ago } from "../WorldFeed";
import { ageText } from "../worldSources";
import { chainName } from "../chains";
import { XPost, InstaEmbed } from "./embeds";
import { BskyPost } from "./BskyPost";
import { NewsPost } from "./NewsPost";
import { MentionStrip, futuresIn } from "./mentions";

/** The coin with the site's live price, market cap and 24h change */
export function liveCoin(c) {
  const r = withLiveQuote({ ...coinRow(c), priceChange: { h24: c.g } });
  const p = Number(r.priceUsd) || c.p;
  const age = c.b ? Date.now() - c.b : null;
  return { row: r, p, m: c.p > 0 ? c.m * (p / c.p) : c.m, g: r.priceChange?.h24 ?? null, young: age != null && age < 864e5 ? age : null };
}

export function CoinStrip({ c, at, onOpen, line = true }) {
  const now = liveCoin(c);
  return (
    <div className="px-3 pt-2.5 pb-2">
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={() => onOpen(c)} className="flex items-center gap-2.5 min-w-0 flex-1 text-left group" title={`Open ${c.n || c.y}`}>
          <TokenLogo src={c.i} mint={c.a} symbol={c.y} sizeClass="w-9 h-9 rounded-xl text-[10px] shrink-0" />
          <span className="min-w-0">
            <span className="block font-black text-white text-[13.5px] leading-tight truncate group-hover:underline">${c.y}</span>
            <span className="block text-[11px] text-purple-100/50 truncate">
              {c.c === "solana" ? c.n : `${c.n || c.y} · ${chainName(c.c)}`}
            </span>
          </span>
        </button>
        <span className="text-right shrink-0">
          <span className="block font-black text-white text-[13px] leading-tight" title="Market cap now">
            {usd(now.m)}
          </span>
          {now.g != null && (
            <span className={`block text-[11.5px] font-black ${now.g >= 0 ? "text-emerald-400" : "text-red-400"}`} title={pctTitle(now.g)}>
              {fmtPct(now.g)} <span className="font-bold text-purple-100/45">{now.young ? ageText(now.young) : "24h"}</span>
            </span>
          )}
        </span>
        <button type="button" onClick={() => onOpen(c, "buy")} className="shrink-0 px-5 py-2 rounded-xl text-[17px] font-black text-white" style={{ background: "#16c784" }}>
          Buy
        </button>
      </div>
      {line && <CallLine coin={c} t={at || 0} p0={0} price={now.p} h={30} className="w-full mt-1.5" dot="the post was made" fold />}
      {c.k > 0 && (
        <p className="mt-1 text-[11px] text-purple-100/50">
          Has been worth <b className="text-amber-300">{usd(c.k)}</b> at its best
        </p>
      )}
    </div>
  );
}

const count = (n) => (n >= 10000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n || 0));
const Tool = ({ onClick, label, children }) => (
  <button type="button" onClick={onClick} title={label} aria-label={label} className="inline-flex items-center gap-1 p-1.5 rounded-lg text-[11px] font-bold text-purple-100/45 hover:text-white hover:bg-white/5">
    {children}
  </button>
);

// the words of a post a coin can be named in: a Bluesky post's own text, the text it quotes and its shared article's title; an
// Instagram post carries only the coins and markets its caption names (`mw`, read by igDiscovery.js; the caption isn't kept)
const wordsOf = (p) =>
  p.k === "n" ? `${p.tt || ""}\n${p.tx || ""}`
  : p.k === "b" ? [p.tx, p.qt?.tx, p.ex?.t].filter(Boolean).join("\n")
  : p.k === "x" ? p.tx || ""
  : p.k === "i" ? (p.mw || "").replace(/ · /g, "\n")
  : "";
export const PostCard = memo(function PostCard({ post, onOpen, onHide, onGone, active, plain, warm, onView, find, onCoin }) {
  const [all, setAll] = useState(false);
  const [flag, setFlag] = useState(0);
  const report = () => {
    if (!flag) {
      setFlag(1);
      return setTimeout(() => setFlag((v) => (v === 1 ? 0 : v)), 4000);
    }
    setFlag(2);
    fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ report: post.key }) }).catch(() => {});
    return onHide?.(post.key);
  };
  const cs = post.cs || [];
  const named = useMemo(() => (find && onCoin ? find(wordsOf(post), (post.cs || []).map((c) => c.a), 3) : []), [find, onCoin, post]);
  const futures = useMemo(() => (onCoin ? futuresIn(wordsOf(post), 2) : []), [onCoin, post]);
  return (
    <article className={`soc-card relative min-w-0 rounded-2xl overflow-hidden border border-purple-500/25 bg-[#0b0614] ${plain ? "" : "soc-in"}`}>
      {cs.length > 0 && (
        <div className="border-b border-purple-500/20 bg-purple-500/[0.07]">
          <CoinStrip c={cs[0]} at={post.at} onOpen={onOpen} />
          {all && cs.slice(1).map((c) => <CoinStrip key={`${c.c}:${c.a}`} c={c} onOpen={onOpen} line={false} />)}
          {cs.length > 1 && !all && (
            <button type="button" onClick={() => setAll(true)} className="w-full px-3 pb-2 text-left text-[11.5px] font-black text-fuchsia-300 hover:text-white">
              + {cs.length - 1} more coin{cs.length > 2 ? "s" : ""} from this post
            </button>
          )}
        </div>
      )}
      {post.k === "n" ? (
        <NewsPost post={post} />
      ) : post.k === "b" ? (
        <BskyPost post={post} active={active} onView={onView ? () => onView(post.key) : undefined} />
      ) : post.k === "x" ? (
        <XPost post={post} active={active} onGone={onGone} warm={warm} />
      ) : (
        <InstaEmbed post={post} active={active} warm={warm} onOpen={onView ? () => onView(post.key) : undefined} />
      )}
      <MentionStrip coins={named} futures={futures} onCoin={onCoin} />
      <div className="flex items-center gap-1 px-3 py-1.5 border-t border-purple-500/15 text-[11.5px] text-purple-100/55">
        {post.k === "n" ? (
          post.src === "news" ? (
            <span className="min-w-0 flex items-center gap-1.5 truncate">
              <Newspaper className="w-3.5 h-3.5 text-orange-300 shrink-0" />
              <span className="truncate">
                {post.co?.length ? (
                  <>
                    Told by <b className="text-white/80">{post.co.length + 1} sites</b>
                  </>
                ) : (
                  <>
                    From <b className="text-white/80">{post.site}</b>
                  </>
                )}
                <span className="text-purple-100/35"> · {ago(post.at)} ago</span>
              </span>
            </span>
          ) : (
            <span className="min-w-0 flex items-center gap-3 truncate" title="The forum's own counts">
              <span className="inline-flex items-center gap-1">
                <ArrowBigUp className="w-4 h-4 text-orange-400" /> <b className="text-white/80">{count(post.sc)}</b>
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5 text-sky-300" /> <b className="text-white/80">{count(post.cm)}</b>
              </span>
              <span className="text-purple-100/35">{ago(post.at)} ago</span>
            </span>
          )
        ) : post.k === "b" ? (
          <span className="min-w-0 flex items-center gap-3 truncate" title="Bluesky's own counts">
            <span className="inline-flex items-center gap-1">
              <Heart className="w-3.5 h-3.5 text-pink-400" /> <b className="text-white/80">{count(post.lk)}</b>
            </span>
            <span className="inline-flex items-center gap-1">
              <Repeat2 className="w-3.5 h-3.5 text-emerald-400" /> <b className="text-white/80">{count(post.rp)}</b>
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="w-3.5 h-3.5 text-sky-300" /> <b className="text-white/80">{count(post.rc)}</b>
            </span>
            <span className="text-purple-100/35">{ago(post.at)} ago</span>
          </span>
        ) : (
          <>
        <Sparkles className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
        <span className="min-w-0 truncate" title={post.n > 0 ? (cs.length ? "Every coin that links to this post. Only the ones that pass our checks are named." : "None of them passes our checks right now, so they aren't named.") : ""}>
          {post.n > 0 ? (
            <>
              Behind <b className="text-white/85">{post.n} coin{post.n > 1 ? "s" : ""}</b>
            </>
          ) : post.w ? (
            <>
              Quoted by <b className="text-white/85">{post.w}</b>
            </>
          ) : (
            "Added by a visitor"
          )}
          <span className="text-purple-100/35">{post.n > 1 ? ` · the last one ${ago(post.l)} ago` : ` · ${ago(post.w && post.at ? post.at : post.f)} ago`}</span>
        </span>
          </>
        )}
        <span className="ml-auto flex items-center">
          <Tool onClick={report} label={flag ? "Tap again to report this post" : "Report this post"}>
            <Flag className="w-3.5 h-3.5" />
            {flag === 1 && <span className="text-red-300">Report?</span>}
          </Tool>
        </span>
      </div>
    </article>
  );
});
