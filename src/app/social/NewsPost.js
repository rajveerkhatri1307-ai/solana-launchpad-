"use client";

// One item of the Community page's News category, drawn by the site itself from what the news robot keeps
// (api/newsPosts.js): a news site's headline, its feed's short summary and picture, the other sites that told the same
// story; or a forum thread from Hacker News or Lemmy with its score, comment count and, on a tap, its first comments.
// Nothing on the card leads out of the site: an article's address is shown as plain text, never a link.
import React, { memo, useState } from "react";
import { ChevronDown, ChevronUp, MessagesSquare, Newspaper } from "lucide-react";
import { ago } from "../WorldFeed";
import { hue } from "./embeds";

const FORUM = { hn: "Hacker News", lemmy: "Lemmy" };

function Picture({ src }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return null;
  return (
    <div className="relative mt-2.5 rounded-xl overflow-hidden bg-white/[0.05]" style={{ aspectRatio: "16 / 9" }}>
      <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBad(true)} className="absolute inset-0 w-full h-full object-cover" />
    </div>
  );
}

function Thread({ post }) {
  const [st, setSt] = useState({ open: false, busy: false, list: null, failed: false });
  const load = async () => {
    if (st.open) return setSt((s) => ({ ...s, open: false }));
    if (st.list) return setSt((s) => ({ ...s, open: true }));
    setSt((s) => ({ ...s, open: true, busy: true, failed: false }));
    try {
      const j = await fetch(`/api/social?thread=${encodeURIComponent(post.key)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
      setSt((s) => ({ ...s, busy: false, list: j?.comments || [], failed: !j || Boolean(j.failed && !j.comments?.length) }));
    } catch {
      setSt((s) => ({ ...s, busy: false, failed: true }));
    }
  };
  if (!post.cm) return null;
  return (
    <div className="mt-2.5">
      <button type="button" onClick={load} aria-expanded={st.open} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-black bg-orange-500/10 border border-orange-400/25 text-orange-200 hover:text-white">
        <MessagesSquare className="w-3.5 h-3.5" /> {st.open ? "Hide the discussion" : `Read the discussion (${post.cm})`}
        {st.open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {st.open && (
        <div className="mt-2 space-y-2">
          {st.busy && <p className="text-[12px] text-purple-100/50">One moment…</p>}
          {!st.busy && st.failed && <p className="text-[12px] text-purple-100/50">The forum didn&apos;t answer. Try again in a minute.</p>}
          {!st.busy && !st.failed && st.list?.length === 0 && <p className="text-[12px] text-purple-100/50">No comment can be shown yet.</p>}
          {(st.list || []).map((c, i) => (
            <div key={i} className="rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-2">
              <p className="text-[11.5px] text-purple-100/55">
                <b className="text-white/85">{c.by || "someone"}</b>
                {c.at > 0 && <span> · {ago(c.at)} ago</span>}
                {c.sc != null && <span> · ▲ {c.sc}</span>}
                {c.n > 0 && <span> · {c.n} repl{c.n > 1 ? "ies" : "y"}</span>}
              </p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-purple-50/85 whitespace-pre-line break-words">{c.tx}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const NewsPost = memo(function NewsPost({ post }) {
  const [all, setAll] = useState(false);
  const forum = post.src !== "news";
  const name = forum ? (post.src === "lemmy" ? post.site : FORUM[post.src]) : post.site;
  const long = (post.tx || "").length > 300;
  return (
    <div className="px-3.5 pt-3 pb-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-white" style={{ background: forum ? "linear-gradient(135deg, #ff8a3d, #c2410c)" : `hsl(${hue(post.site)} 55% 38%)` }} aria-hidden="true">
          {forum ? <MessagesSquare className="w-[18px] h-[18px]" /> : <Newspaper className="w-[18px] h-[18px]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-black text-white text-[13.5px] leading-tight truncate">{name}</span>
          <span className="block text-[11.5px] text-purple-100/50 truncate">
            {forum ? `${post.src === "lemmy" ? "Lemmy forum" : "Forum"}${post.by ? ` · by ${post.by}` : ""}` : "News"} · {ago(post.at)} ago
          </span>
        </span>
      </div>
      <h3 className="mt-2.5 font-black text-white text-[15px] leading-snug break-words">{post.tt}</h3>
      <Picture src={post.im} />
      {post.tx && (
        <p className={`mt-2 text-[13px] leading-relaxed text-purple-50/80 whitespace-pre-line break-words ${long && !all ? "line-clamp-5" : ""}`}>{post.tx}</p>
      )}
      {long && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-0.5 text-[12px] font-black text-fuchsia-300 hover:text-white">
          {all ? "less" : "more"}
        </button>
      )}
      {post.host && forum && <p className="mt-1.5 text-[11.5px] text-purple-100/40 truncate">Shares an article from {post.host}</p>}
      {post.co?.length > 0 && (
        <p className="mt-2 text-[11.5px] text-purple-100/55">
          Also reported by <b className="text-white/80">{post.co.slice(0, 3).join(", ")}</b>
          {post.co.length > 3 ? ` and ${post.co.length - 3} more` : ""}
        </p>
      )}
      {forum && <Thread post={post} />}
    </div>
  );
});
