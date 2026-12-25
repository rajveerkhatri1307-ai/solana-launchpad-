"use client";

// Community → X and Instagram: real posts and reels about meme coins and crypto.
//   X: posts that coins were made from (kept by the server's post robot, /api/social), each with its coins and their live
//   figures, and the people whose posts become coins most often.
//   Instagram: posts and reels behind coins, and accounts of the crypto and meme world (accounts.json, each one opened and
//   checked on Instagram), shown with their newest posts by Instagram itself.
// Every post is drawn by X or Instagram in the visitor's browser (embeds.js); nothing here is made up.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Crown, Flame, Instagram, Layers, Newspaper, Plus, Search, Smartphone, Sparkles, Star, TrendingUp, Trophy, X } from "lucide-react";
import { useWidth } from "../vizKit";
import { useCoinCheck } from "../priceVerifier";
import { useLiveQuotesVersion } from "../liveQuotes";
import { browserEase } from "../speedWatch";
import { coinRow, usd } from "../WorldFeed";
import { PostCard, AccountCard } from "./PostCard";
import SwipeView from "./SwipeView";
import { XMark } from "./xmark";
import ACCOUNTS from "./accounts.json";

const PAGE = 24;
const HIDE_KEY = "pr_social_hide_v1";
const X_SORTS = [
  ["hot", "Hot now", Flame, "Posts whose coins trade the most right now, and posts being turned into coins right now"],
  ["new", "Newest", Sparkles, "Posts that became a coin most recently"],
  ["copied", "Most copied", Layers, "Posts that were turned into the most coins"],
  ["big", "Biggest coins", TrendingUp, "Posts behind the coins with the highest market cap"],
  ["legends", "Legends", Trophy, "Posts whose coin was once worth a fortune, by its best market cap ever"],
  ["names", "Big names", Star, "Posts of people and projects that move the crypto world"],
];
const X_CATS = [
  ["", "Everything"],
  ["memes", "Memes"],
  ["crypto", "Crypto talk"],
  ["media", "Pictures & video"],
  ["coins", "With a coin that passes"],
];
const I_TABS = [
  ["mix", "For you", Flame, "Reels behind coins, mixed with the newest posts of crypto and meme accounts"],
  ["posts", "Became coins", Sparkles, "Reels and posts that coins were made from"],
  ["viral", "Viral memes", Star],
  ["memes", "Crypto memes", Star],
  ["memecoins", "Meme coins", Star],
  ["news", "News", Newspaper],
  ["india", "India", Star],
  ["learn", "People & learning", Star],
  ["exchanges", "Exchanges & wallets", Star],
  ["chains", "Projects", Star],
];
const count = (n) => Number(n || 0).toLocaleString("en-US");

// the same order for everyone during a day, another one tomorrow
function shuffled(list) {
  let s = Math.floor(Date.now() / 864e5) * 7919 + 17;
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function readHidden() {
  try {
    const v = JSON.parse(localStorage.getItem(HIDE_KEY) || "[]");
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

/* ---------- one kind's posts, page by page ---------- */
function usePosts(k, sort, cat, q) {
  const query = useMemo(() => new URLSearchParams({ k, sort, ...(cat ? { cat } : {}), ...(q ? { q } : {}) }).toString(), [k, sort, cat, q]);
  const [st, setSt] = useState({ rows: [], more: false, ready: false, all: 0, news: 0 });
  const now = useRef(st);
  now.current = st;
  const asking = useRef(query);
  const busy = useRef(false);
  const read = useCallback(async (from, n) => {
    const r = await fetch(`/api/social?${query}&from=${from}&n=${n}`, { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    return Array.isArray(j?.posts) ? j : null;
  }, [query]);
  const first = useCallback(async () => {
    const j = await read(0, PAGE).catch(() => null);
    if (asking.current === query) setSt({ rows: j?.posts || [], more: Boolean(j?.more), ready: true, failed: !j, all: j?.all || 0, news: 0 });
    return Boolean(j);
  }, [read, query]);
  useEffect(() => {
    asking.current = query;
    setSt({ rows: [], more: false, ready: false, all: 0, news: 0 });
    first();
    // the figures of the posts already here, and how many new ones wait at the top (they never jump in while reading)
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible" || busy.current) return;
      const have = now.current.rows;
      if (!have.length) return first();
      const j = await read(0, Math.min(60, Math.max(PAGE, have.length))).catch(() => null);
      if (!j || asking.current !== query) return undefined;
      const got = new Map(j.posts.map((p) => [p.key, p]));
      const known = new Set(have.map((p) => p.key));
      const news = sort === "new" ? j.posts.filter((p) => !known.has(p.key) && p.l > have[0].l).length : 0;
      return setSt((s) => ({ ...s, rows: s.rows.map((p) => got.get(p.key) || p), all: j.all, news }));
    }, 25000);
    return () => clearInterval(id);
  }, [query, first, read, sort]);
  const more = useCallback(async () => {
    const s = now.current;
    if (busy.current || !s.more || !s.ready) return;
    busy.current = true;
    const j = await read(s.rows.length, PAGE).catch(() => null);
    busy.current = false;
    if (!j || asking.current !== query) return;
    setSt((v) => {
      const have = new Set(v.rows.map((p) => p.key));
      return { ...v, rows: [...v.rows, ...j.posts.filter((p) => !have.has(p.key))], more: j.more && j.posts.length > 0, all: j.all };
    });
  }, [read, query]);
  return { ...st, loadMore: more, reload: first };
}

// Cards go into the shortest column, in order: adding more never moves the ones already there
const tall = (it) => {
  if (it.acc) return 440;
  const p = it.post;
  const coin = p.cs?.length ? 110 : 0;
  return p.k === "i" ? 800 + coin : 190 + coin + Math.min(14, Math.ceil((p.tx || "").length / 42)) * 21 + (p.med ? 300 : 0);
};
function columns(items, n) {
  const cols = Array.from({ length: n }, () => []);
  const h = new Array(n).fill(0);
  for (const it of items) {
    let c = 0;
    for (let i = 1; i < n; i++) if (h[i] < h[c] - 1) c = i;
    cols[c].push(it);
    h[c] += tall(it) + 12;
  }
  return cols;
}

function AddPost({ kind, onDone, onClose }) {
  const [url, setUrl] = useState("");
  const [coin, setCoin] = useState("");
  const [say, setSay] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setSay("");
    try {
      const r = await fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ add: { url, coin } }) });
      const j = await r.json();
      if (j.ok) {
        setUrl("");
        setCoin("");
        setSay("Added. It is at the top of Newest now.");
        onDone?.();
      } else setSay(j.error || "It didn't work. Try again in a minute.");
    } catch {
      setSay("It didn't work. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };
  const field = "min-w-0 bg-[#07040d] border border-purple-900/60 focus:border-fuchsia-400 rounded-lg px-3 py-2.5 text-[13px] text-white outline-none";
  return (
    <form onSubmit={send} className="relative rounded-2xl border border-fuchsia-500/30 bg-[#0c0716] p-3 space-y-2">
      <div className="flex items-center gap-2">
        <p className="font-black text-white text-[13.5px]">Add a post or reel</p>
        <button type="button" onClick={onClose} aria-label="Close" className="ml-auto p-1 text-purple-100/60 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={kind === "x" ? "https://x.com/name/status/…" : "https://www.instagram.com/reel/…"} aria-label="Link of the post" className={`${field} sm:flex-[3]`} />
        <input value={coin} onChange={(e) => setCoin(e.target.value)} placeholder={kind === "x" ? "Coin it is about (optional)" : "Coin it is about, e.g. BTC"} aria-label="Coin it is about" className={`${field} sm:flex-1`} />
        <button type="submit" disabled={busy || !url.trim()} className="px-5 py-2.5 rounded-lg bg-fuchsia-500 text-black text-[13px] font-black disabled:opacity-50">
          {busy ? "Checking…" : "Add"}
        </button>
      </div>
      <p className="text-[11.5px] text-purple-100/55">{say || "Public posts about crypto or a coin on this site. No hate, no sexual content, no \"free money\". A post reported by visitors is taken down."}</p>
    </form>
  );
}

function Makers({ makers, onPick, row }) {
  if (!makers?.length) return null;
  const list = makers.slice(0, row ? 14 : 15);
  return (
    <aside className={row ? "" : "comm-side sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto no-scrollbar rounded-2xl border border-fuchsia-500/25 bg-[#07040d] p-3"}>
      <h3 className="flex items-center gap-1.5 font-black text-white text-[14px]">
        <Crown className="w-4 h-4 text-amber-300" /> Whose posts become coins
      </h3>
      {!row && <p className="text-[11.5px] text-purple-100/50 mt-0.5 mb-2">Counted from the coins that link to their posts</p>}
      <div className={row ? "mt-2 flex gap-2 overflow-x-auto no-scrollbar" : "space-y-0.5"}>
        {list.map((m, i) => (
          <button key={m.by} type="button" onClick={() => onPick(m.by)} title={`See @${m.by}'s posts`} className={row ? "shrink-0 w-44 text-left rounded-xl border border-purple-500/25 bg-[#0c0716] px-3 py-2 hover:border-fuchsia-400/60" : "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-fuchsia-500/10"}>
            {!row && <span className={`w-5 shrink-0 text-[12px] font-black ${i < 3 ? "text-amber-300" : "text-purple-100/40"}`}>{i + 1}</span>}
            <span className="min-w-0 flex-1 block">
              <span className="block text-[13px] font-black text-white truncate">{m.nm || m.by}</span>
              <span className="block text-[11px] text-purple-100/50 truncate">
                {m.coins} coin{m.coins > 1 ? "s" : ""} from {m.posts} post{m.posts > 1 ? "s" : ""}
              </span>
            </span>
            {m.best && (
              <span className={`${row ? "block mt-0.5" : "text-right shrink-0"}`} title="The biggest of them that passes our checks, by market cap now">
                <span className="text-[11.5px] font-black text-emerald-400">${m.best.y}</span> <span className="text-[11px] font-bold text-white/70">{usd(m.best.m)}</span>
              </span>
            )}
          </button>
        ))}
      </div>
    </aside>
  );
}

export default function SocialPage({ kind, sums, onOpen }) {
  const x = kind === "x";
  const [sort, setSort] = useState("hot");
  const [cat, setCat] = useState("");
  const [tab, setTab] = useState("mix");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [hidden, setHidden] = useState(() => new Set());
  const [swipe, setSwipe] = useState(-1);
  const [shown, setShown] = useState(12); // Instagram: how many cards of the mix or of an account list
  const top = useRef(null);
  const end = useRef(null);
  const [box, width] = useWidth(280);
  useLiveQuotesVersion();
  useEffect(() => setHidden(readHidden()), []);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim().slice(0, 50)), 350);
    return () => clearTimeout(t);
  }, [text]);
  const posts = usePosts(kind, x ? sort : tab === "posts" ? "new" : "hot", x ? cat : "", q);
  const hide = useCallback((key) => {
    setHidden((h) => {
      const n = new Set(h).add(key);
      try {
        localStorage.setItem(HIDE_KEY, JSON.stringify([...n].slice(-400)));
      } catch {}
      return n;
    });
  }, []);
  const [dead, setDead] = useState(() => new Set());
  const gone = useCallback((p, sure) => {
    fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gone: p.key }) }).catch(() => {});
    if (sure) setDead((d) => new Set(d).add(p.key));
  }, []);

  const accounts = useMemo(() => {
    const s = q.toLowerCase().replace(/^@/, "");
    const l = s ? ACCOUNTS.filter((a) => a.u.includes(s) || a.n.toLowerCase().includes(s)) : tab === "mix" ? ACCOUNTS : ACCOUNTS.filter((a) => a.k === tab);
    return shuffled(l).map((acc) => ({ key: `a:${acc.u}`, acc }));
  }, [tab, q]);
  const items = useMemo(() => {
    const rows = posts.rows.filter((p) => !hidden.has(p.key) && !dead.has(p.key)).map((post) => ({ key: post.key, post }));
    if (x || tab === "posts") return rows;
    if (tab !== "mix" && !q) return accounts;
    // a reel behind a coin after every two accounts
    const out = [];
    let r = 0;
    accounts.forEach((a, i) => {
      if (i % 2 === 0 && r < rows.length) out.push(rows[r++]);
      out.push(a);
    });
    return out.concat(rows.slice(r));
  }, [posts.rows, hidden, dead, x, tab, accounts, q]);
  const cut = x || tab === "posts" ? items : items.slice(0, shown);
  const canMore = x || tab === "posts" ? posts.more : shown < items.length || posts.more;
  const loadMore = useCallback(() => {
    if (x || tab === "posts") return posts.loadMore();
    setShown((n) => n + 12);
    return posts.loadMore();
  }, [x, tab, posts.loadMore]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(12), [tab, q, kind]);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((e) => e.some((v) => v.isIntersecting) && loadMore(), { rootMargin: "1400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, cut.length, canMore]);

  const wide = width >= 1180 && x;
  const room = wide ? width - 312 : width;
  const n = Math.max(1, Math.min(x ? 3 : 4, Math.floor((room + 12) / (x ? 330 : 318))));
  const cols = useMemo(() => columns(cut, n), [cut, n]);
  // the coins on the first cards get the site's live price check
  const mints = useMemo(() => cut.flatMap((i) => (i.post?.cs?.[0]?.c === "solana" ? [i.post.cs[0].a] : [])).slice(0, 30), [cut]);
  useCoinCheck(mints, 20000);
  const open = useCallback((c, side) => onOpen(coinRow(c, side)), [onOpen]);

  const s = sums?.[kind];
  const pill = (on) => `shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black whitespace-nowrap border ${on ? "bg-fuchsia-500 border-fuchsia-400 text-black" : "bg-[#120a20]/70 border-purple-900/60 text-purple-100/75 hover:text-white"}`;
  const facts = x
    ? [
        ["Posts here", count(s?.posts), s?.day ? `${count(s.day)} in the last 24 hours` : ""],
        ["Most copied post", s?.copied ? `${s.copied.n} coins` : "—", s?.copied ? `made from one post by @${s.copied.by}` : ""],
        ["Biggest coin from a post", s?.big ? `$${s.big.y}` : "—", s?.big ? `${usd(s.big.m)} market cap` : ""],
      ]
    : [
        ["Accounts", count(ACCOUNTS.length), "each with its newest posts and reels"],
        ["Posts that became coins", count(s?.posts), s?.day ? `${count(s.day)} in the last 24 hours` : ""],
        ["Biggest coin from a reel or post", s?.big ? `$${s.big.y}` : "—", s?.big ? `${usd(s.big.m)} market cap` : ""],
      ];

  return (
    <div className="space-y-3" ref={box}>
      <section className="comm-aura rounded-2xl">
        <div className="comm-inner relative overflow-hidden rounded-[14px] p-3.5 sm:p-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="comm-orb comm-orb-a" />
            <span className="comm-orb comm-orb-b" />
            <span className="comm-sweep" />
          </div>
          <div className="relative flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 basis-[280px]">
              <h1 className="flex items-center gap-2.5 font-black text-xl sm:text-2xl text-white">
                {x ? <XMark className="w-6 h-6 shrink-0" /> : <Instagram className="w-7 h-7 text-pink-300 shrink-0" />}
                <span className="comm-title">{x ? "The posts behind the coins" : "Reels and memes of the crypto world"}</span>
              </h1>
              <p className="text-[12.5px] text-purple-100/65 mt-1 max-w-2xl">
                {x
                  ? "Real posts from X that coins were made from, newest every minute. A coin is named only when it passed our scam check, with its live market cap."
                  : "Real reels and posts from Instagram: the ones coins were made from, and the newest of the accounts worth following."}
              </p>
            </div>
            <div className="flex gap-2 max-sm:w-full">
              <button type="button" onClick={() => setSwipe(0)} disabled={!cut.length} className="max-sm:flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-black bg-fuchsia-500 text-black disabled:opacity-50">
                <Smartphone className="w-4 h-4" /> Swipe mode
              </button>
              <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding} className="max-sm:flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-black bg-[#120a20]/80 border border-fuchsia-500/30 text-fuchsia-100/90 hover:text-white">
                <Plus className="w-4 h-4" /> Add {x ? "a post" : "a reel"}
              </button>
            </div>
          </div>
          <div className="relative mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {facts.map(([label, value, sub]) => (
              <div key={label} className="flex sm:block items-baseline gap-2 bg-[#120a20]/60 border border-fuchsia-500/20 rounded-xl px-3 py-2 min-w-0">
                <p className="text-[11px] font-bold text-purple-200/60 truncate max-sm:flex-1">{label}</p>
                <p className="font-black text-base leading-tight text-white truncate">{value}</p>
                <p className="hidden sm:block text-[11px] text-purple-100/45 truncate">{sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {adding && <AddPost kind={kind} onClose={() => setAdding(false)} onDone={() => (x ? (setSort("new"), setCat("")) : setTab("posts"), posts.reload())} />}

      <div ref={top} className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar min-w-0 max-w-full" role="tablist" aria-label={x ? "Which posts" : "What to show"}>
          {(x ? X_SORTS : I_TABS).map(([id, label, Icon, about]) => (
            <button key={id} type="button" role="tab" aria-selected={(x ? sort : tab) === id} title={about} onClick={() => (x ? setSort(id) : setTab(id))} className={pill((x ? sort : tab) === id)}>
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        <label className="relative flex-1 min-w-[190px] max-w-sm ml-auto max-sm:max-w-none">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-purple-100/45" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={x ? "Search words, a person or a coin" : "Search an account or a coin"} aria-label="Search" className="w-full bg-[#07040d] border border-purple-900/60 focus:border-fuchsia-400 rounded-lg pl-8 pr-8 py-2 text-[13px] text-white outline-none" />
          {text && (
            <button type="button" onClick={() => setText("")} aria-label="Clear" className="absolute right-2 top-1/2 -translate-y-1/2 text-purple-100/50 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </label>
      </div>
      {x && (
        <div className="flex gap-1 overflow-x-auto no-scrollbar" role="group" aria-label="What kind">
          {X_CATS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={cat === id} onClick={() => setCat(id)} className={`shrink-0 px-2.5 py-1 rounded-md text-[12px] font-black ${cat === id ? "bg-white text-black" : "text-purple-100/65 hover:text-white"}`}>
              {label}
            </button>
          ))}
          {posts.ready && posts.all > 0 && <span className="ml-auto shrink-0 self-center pl-3 text-[11.5px] text-purple-100/45">{count(posts.all)} posts</span>}
        </div>
      )}
      {x && !wide && !q && <Makers makers={sums?.makers} row onPick={(by) => setText(`@${by}`)} />}

      {posts.news > 0 && x && (
        <div className="sticky top-20 z-20 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={() => {
              posts.reload();
              top.current?.scrollIntoView({ behavior: browserEase() ? "auto" : "smooth", block: "start" });
            }}
            className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-full bg-fuchsia-500 text-black text-sm font-black shadow-xl"
          >
            <ArrowUp className="w-4 h-4" /> {posts.news} new post{posts.news > 1 ? "s" : ""}
          </button>
        </div>
      )}

      <div className="flex gap-3 items-start">
        <div className="min-w-0 flex-1">
          {!cut.length && (
            <div className="rounded-2xl border border-purple-500/25 bg-[#07040d] text-center text-[13px] text-purple-100/55 py-16 px-5">
              {!posts.ready && !(tab !== "mix" && !x) ? "Loading posts…" : posts.failed ? "The posts didn't answer. Trying again in a few seconds." : q ? `Nothing found for "${q}".` : "The robot is reading its first posts. They appear here within a minute."}
            </div>
          )}
          <div className="grid gap-3 items-start" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {cols.map((list, i) => (
              <div key={i} className="space-y-3 min-w-0">
                {list.map((it) => (it.acc ? <AccountCard key={it.key} acc={it.acc} /> : <PostCard key={it.key} post={it.post} onOpen={open} onHide={hide} onGone={gone} />))}
              </div>
            ))}
          </div>
          {canMore && cut.length > 0 && (
            <div ref={end} className="py-6 text-center text-[12px] text-purple-100/45">
              Loading more…
            </div>
          )}
        </div>
        {wide && (
          <div className="w-[300px] shrink-0 self-stretch">
            <Makers makers={sums?.makers} onPick={(by) => setText(`@${by}`)} />
          </div>
        )}
      </div>

      <p className="text-[11.5px] text-purple-100/45 leading-snug">
        {x ? "Posts belong to their writers and are shown by X. " : "Posts belong to the accounts that made them and are shown by Instagram. "}
        CreateCrypto doesn&apos;t write, pick or pay for them. A post behind a coin is not advice to buy it: most meme coins lose nearly everything. CreateCrypto is not connected with {x ? "X" : "Instagram"}.
      </p>

      {swipe >= 0 && <SwipeView items={cut} start={swipe} title={x ? "The posts behind the coins" : "Reels and memes"} onClose={() => setSwipe(-1)} onMore={loadMore} onOpen={open} onHide={hide} />}
    </div>
  );
}
