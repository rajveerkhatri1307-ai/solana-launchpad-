"use client";

// Community → X and Instagram: real posts and reels about meme coins and crypto.
//   X: posts that coins were made from (kept by the server's post robot, /api/social), each with its coins and their live
//   figures, and the people whose posts become coins most often.
//   Instagram: posts and reels behind coins, and accounts of the crypto and meme world (accounts.json, each one opened and
//   checked on Instagram), shown with their newest posts by Instagram itself.
//   Every card is complete the moment the page opens (embeds.js, Poster.js); X's and Instagram's own frames come over it.
//   Both pages are kept ready behind the Community page (CommunityPage.js), so opening them takes no time.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bitcoin, Crown, Flame, Instagram, Layers, Newspaper, Plus, Search, Smartphone, Sparkles, Star, TrendingUp, Trophy, X } from "lucide-react";
import { useWidth } from "../vizKit";
import { useCoinCheck } from "../priceVerifier";
import { useLiveQuotesVersion } from "../liveQuotes";
import { coinRow, usd } from "../WorldFeed";
import { PostCard, AccountCard } from "./PostCard";
import SwipeView from "./SwipeView";
import { Face } from "./Poster";
import { PaneOn } from "./embeds";
import { useInstaShut, askInstaAgain } from "./frames";
import { queryOf, recall, remember, warmLists, loadBoot } from "./store";
import { XMark } from "./xmark";
import ACCOUNTS from "./accounts.json";

const PAGE = 24;
const NONE = [];
const HIDE_KEY = "pr_social_hide_v1";
const X_SORTS = [
  ["hot", "For you", Flame, "Posts whose coins trade the most right now, mixed with what the crypto world talks about"],
  ["crypto", "Crypto", Bitcoin, "What the crypto world talks about: posts quoted by crypto news sites and written by its big names, newest first"],
  ["new", "New coins", Sparkles, "Posts that became a coin most recently"],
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
// the topics of the Crypto tab (read from each post's text, api/socialWords.js)
const X_TOPICS = [
  ["", "All crypto"],
  ["t:b", "Bitcoin"],
  ["t:e", "Ethereum"],
  ["t:s", "Solana"],
  ["t:x", "XRP"],
  ["t:m", "Meme coins"],
  ["t:d", "DeFi & stablecoins"],
  ["t:r", "Law & ETFs"],
  ["t:h", "Hacks & scams"],
  ["t:i", "India"],
];
const I_TABS = [
  ["mix", "For you", Flame, "Reels that became coins, mixed with the newest posts of crypto accounts"],
  ["posts", "Became coins", Sparkles, "Reels and posts that coins were made from"],
  ["memes", "Crypto memes", Star],
  ["memecoins", "Meme coins", Star],
  ["news", "Crypto news", Newspaper],
  ["learn", "People & learning", Star],
  ["india", "India", Star],
  ["exchanges", "Exchanges & wallets", Star],
  ["chains", "Projects", Star],
  ["viral", "Viral memes", Star],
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
const BLANK = { rows: [], more: false, ready: false, all: 0 };
function usePosts(on, k, sort, cat, q) {
  const query = useMemo(() => queryOf(k, sort, cat, q), [k, sort, cat, q]);
  const [held, setHeld] = useState(() => ({ of: query, ...(recall(query) || BLANK) }));
  // another tab: what the site already knows of it shows in the same moment
  const st = held.of === query ? held : { of: query, ...(recall(query) || BLANK) };
  const now = useRef(st);
  now.current = st;
  const busy = useRef(false);
  const put = useCallback((v) => {
    if (v.ready && !v.failed) remember(v.of, { rows: v.rows, more: v.more, all: v.all, ready: true });
    if (now.current.of === v.of) setHeld(v);
  }, []);
  const read = useCallback(async (from, n) => {
    const r = await fetch(`/api/social?${query}&from=${from}&n=${n}`, { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    return Array.isArray(j?.posts) ? j : null;
  }, [query]);
  const first = useCallback(async () => {
    const j = await read(0, PAGE).catch(() => null);
    if (j || !now.current.rows.length) put({ of: query, rows: j?.posts || [], more: Boolean(j?.more), ready: true, failed: !j, all: j?.all || 0 });
    return Boolean(j);
  }, [read, query, put]);
  // the figures of the posts already here; new ones never push anything around, they are there at the next opening
  const again = useCallback(async () => {
    const have = now.current;
    if (busy.current) return undefined;
    if (!have.rows.length) return first();
    const j = await read(0, Math.min(60, Math.max(PAGE, have.rows.length))).catch(() => null);
    if (!j) return undefined;
    const got = new Map(j.posts.map((p) => [p.key, p]));
    const s = now.current.of === query ? now.current : have;
    return put({ ...s, of: query, rows: s.rows.map((p) => got.get(p.key) || p), all: j.all });
  }, [first, read, query, put]);
  useEffect(() => {
    const kept = recall(query);
    let on2 = true;
    if (!kept?.rows.length) {
      // the first pages of both kinds may be on their way already
      loadBoot().then(() => {
        if (!on2) return;
        const v = recall(query);
        if (v?.rows.length) put({ of: query, ...v });
        else first();
      });
    } else if (on && Date.now() - kept.at > 20000) again();
    return () => {
      on2 = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  useEffect(() => {
    if (!on) return undefined;
    const kept = recall(query);
    if (kept?.rows.length && Date.now() - kept.at > 60000) again();
    const id = setInterval(() => document.visibilityState === "visible" && again(), 25000);
    return () => clearInterval(id);
  }, [on, query, again]);
  const more = useCallback(async () => {
    const s = now.current;
    if (busy.current || !s.more || !s.ready) return;
    busy.current = true;
    const j = await read(s.rows.length, PAGE).catch(() => null);
    busy.current = false;
    if (!j || now.current.of !== query) return;
    const v = now.current;
    const have = new Set(v.rows.map((p) => p.key));
    put({ ...v, of: query, rows: [...v.rows, ...j.posts.filter((p) => !have.has(p.key))], more: j.more && j.posts.length > 0, all: j.all });
  }, [read, query, put]);
  return { ...st, loadMore: more, reload: first };
}

// Cards go into the shortest column, in order: adding more never moves the ones already there
const tall = (it) => {
  if (it.acc) return 400;
  const p = it.post;
  const coin = p.cs?.length ? 110 : 0;
  return p.k === "i" ? 490 + coin : 190 + coin + Math.min(14, Math.ceil((p.tx || "").length / 42)) * 21 + (p.med ? 300 : 0);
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
        setSay("Added. It is on the page now.");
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

/** The accounts as a row of faces: a tap opens the newest posts and reels of one */
function Faces({ list, onPick }) {
  if (list.length < 3) return null;
  return (
    <div className="flex gap-1 overflow-x-auto no-scrollbar -mx-1 px-1 py-0.5" aria-label="Accounts">
      {list.slice(0, 60).map((a) => (
        <button key={a.acc.u} type="button" onClick={() => onPick(a.key)} title={`@${a.acc.u}`} className="shrink-0 w-[74px] text-center group">
          <span className="grid place-items-center group-hover:scale-105 transition-transform">
            <Face acc={a.acc} size={56} />
          </span>
          <span className="block mt-1 text-[11px] font-bold text-purple-100/75 truncate">{a.acc.n}</span>
        </button>
      ))}
    </div>
  );
}

export default function SocialPage({ kind, sums, onOpen, on = true }) {
  const x = kind === "x";
  const [sort, setSort] = useState("hot");
  const [cat, setCat] = useState("");
  const [tab, setTab] = useState("mix");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [hidden, setHidden] = useState(() => new Set());
  const [swipe, setSwipe] = useState(null); // { items, at }: one post at a time over the whole screen
  const shut = useInstaShut();
  const [shown, setShown] = useState(12); // Instagram: how many cards of the mix or of an account list
  const end = useRef(null);
  const [box, width] = useWidth(280);
  useLiveQuotesVersion();
  useEffect(() => setHidden(readHidden()), []);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim().slice(0, 50)), 350);
    return () => clearTimeout(t);
  }, [text]);
  const posts = usePosts(on, kind, x ? sort : tab === "posts" ? "new" : "hot", x ? cat : "", q);
  useEffect(() => (on ? warmLists(x ? X_SORTS.map(([id]) => queryOf("x", id)) : [queryOf("i", "new")]) : undefined), [on, x]);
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
    const l = s ? ACCOUNTS.filter((a) => a.u.includes(s) || a.n.toLowerCase().includes(s)) : tab === "mix" ? ACCOUNTS.filter((a) => a.k !== "viral" && a.t !== 3) : ACCOUNTS.filter((a) => a.k === tab);
    // t: 1 = nothing but crypto (first), 3 = money in general (only in its own tab)
    return shuffled(l).sort((a, b) => (a.t || 2) - (b.t || 2)).map((acc) => ({ key: `a:${acc.u}`, acc }));
  }, [tab, q]);
  const items = useMemo(() => {
    const rows = posts.rows.filter((p) => !hidden.has(p.key) && !dead.has(p.key)).map((post) => ({ key: post.key, post }));
    if (x || tab === "posts") return rows;
    if (tab !== "mix" && !q) return accounts;
    // reels and accounts in turn
    const out = [];
    for (let i = 0; i < Math.max(rows.length, accounts.length); i++) {
      if (rows[i]) out.push(rows[i]);
      if (accounts[i]) out.push(accounts[i]);
    }
    return out;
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
    if (!on || !el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((e) => e.some((v) => v.isIntersecting) && loadMore(), { rootMargin: "1400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [on, loadMore, cut.length, canMore]);
  const at = useRef(items);
  at.current = items;
  const view = useCallback((key) => setSwipe({ items: at.current, at: Math.max(0, at.current.findIndex((i) => i.key === key)) }), []);
  // more posts arrived while one is open over the whole screen: they go behind the ones already there
  useEffect(() => {
    setSwipe((s) => {
      if (!s || s.accounts) return s;
      const have = new Set(s.items.map((i) => i.key));
      const add = items.filter((i) => !have.has(i.key));
      return add.length ? { ...s, items: [...s.items, ...add] } : s;
    });
  }, [items]);
  const seeAccount = useCallback((key) => setSwipe({ accounts: true, items: accounts, at: Math.max(0, accounts.findIndex((i) => i.key === key)) }), [accounts]);

  const wide = width >= 1180 && x;
  const room = wide ? width - 312 : width;
  const n = Math.max(1, Math.min(x ? 3 : 5, Math.floor((room + 12) / (x ? 330 : 318))));
  const cols = useMemo(() => columns(cut, n), [cut, n]);
  // the coins on the first cards get the site's live price check
  const mints = useMemo(() => cut.flatMap((i) => (i.post?.cs?.[0]?.c === "solana" ? [i.post.cs[0].a] : [])).slice(0, 30), [cut]);
  useCoinCheck(on ? mints : NONE, 20000);
  const open = useCallback((c, side) => onOpen(coinRow(c, side)), [onOpen]);

  const s = sums?.[kind];
  const pill = (on) => `shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black whitespace-nowrap border ${on ? "bg-fuchsia-500 border-fuchsia-400 text-black" : "bg-[#120a20]/70 border-purple-900/60 text-purple-100/75 hover:text-white"}`;
  const facts = (
    x
      ? [["posts", count(s?.posts)], s?.press ? ["from the crypto press", count(s.press)] : null, s?.copied ? [`coins made from one post by @${s.copied.by}`, s.copied.n] : null, s?.big ? [`biggest coin from a post, ${usd(s.big.m)}`, `$${s.big.y}`] : null]
      : [["accounts", count(ACCOUNTS.length)], ["posts and reels that became coins", count(s?.posts)], s?.big ? [`biggest coin from a reel, ${usd(s.big.m)}`, `$${s.big.y}`] : null]
  ).filter(Boolean);

  return (
    <PaneOn.Provider value={on}>
    <div className="space-y-3" ref={box}>
      <section className="comm-aura rounded-2xl">
        <div className="comm-inner relative overflow-hidden rounded-[14px] px-3.5 py-3 sm:px-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="comm-orb comm-orb-a" />
            <span className="comm-orb comm-orb-b" />
            <span className="comm-sweep" />
          </div>
          <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <div className="min-w-0 flex-1 basis-[280px]">
              <h1 className="flex items-center gap-2 font-black text-lg sm:text-xl text-white">
                {x ? <XMark className="w-5 h-5 shrink-0" /> : <Instagram className="w-6 h-6 text-pink-300 shrink-0" />}
                <span className="comm-title">{x ? "Crypto on X" : "Crypto on Instagram"}</span>
              </h1>
              {s && (
                <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-purple-100/60">
                  {facts.map(([label, value], i) => (
                    <span key={label} className={i > 1 ? "hidden sm:inline" : ""}>
                      <b className="text-white">{value}</b> {label}
                    </span>
                  ))}
                </p>
              )}
            </div>
            <div className="flex gap-2 max-sm:w-full">
              <button type="button" onClick={() => setSwipe({ items: cut, at: 0 })} disabled={!cut.length} className="max-sm:flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-black bg-fuchsia-500 text-black disabled:opacity-50">
                <Smartphone className="w-4 h-4" /> Swipe mode
              </button>
              <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding} className="max-sm:flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-black bg-[#120a20]/80 border border-fuchsia-500/30 text-fuchsia-100/90 hover:text-white">
                <Plus className="w-4 h-4" /> Add {x ? "a post" : "a reel"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {adding && <AddPost kind={kind} onClose={() => setAdding(false)} onDone={() => (x ? (setSort("new"), setCat("")) : setTab("posts"), posts.reload())} />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar min-w-0 max-w-full" role="tablist" aria-label={x ? "Which posts" : "What to show"}>
          {(x ? X_SORTS : I_TABS).map(([id, label, Icon, about]) => (
            <button key={id} type="button" role="tab" aria-selected={(x ? sort : tab) === id} title={about} onClick={() => ((x ? sort : tab) === id ? posts.reload() : x ? (setSort(id), setCat("")) : setTab(id))} className={pill((x ? sort : tab) === id)}>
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
          {(sort === "crypto" ? X_TOPICS.filter(([id]) => !id || !s?.topics || s.topics[id[2]] > 0) : X_CATS).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={cat === id} onClick={() => setCat(id)} className={`shrink-0 px-2.5 py-1 rounded-md text-[12px] font-black ${cat === id ? "bg-white text-black" : "text-purple-100/65 hover:text-white"}`}>
              {label}
            </button>
          ))}
          {posts.ready && posts.all > 0 && <span className="ml-auto shrink-0 self-center pl-3 text-[11.5px] text-purple-100/45">{count(posts.all)} posts</span>}
        </div>
      )}
      {x && !wide && n > 1 && !q && <Makers makers={sums?.makers} row onPick={(by) => setText(`@${by}`)} />}

      {!x && !q && tab !== "posts" && <Faces list={accounts} onPick={seeAccount} />}
      {!x && shut && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-purple-500/25 bg-[#0c0716] px-3 py-2 text-[12px] text-purple-100/70">
          Instagram isn&apos;t answering this browser, so the cards show our own pictures. A content blocker or a private relay usually causes this.
          <button type="button" onClick={askInstaAgain} className="font-black text-fuchsia-300 hover:text-white">
            Try again
          </button>
        </p>
      )}

      <div className="flex gap-3 items-start">
        <div className="min-w-0 flex-1">
          {!cut.length && (
            <div className="rounded-2xl border border-purple-500/25 bg-[#07040d] text-center text-[13px] text-purple-100/55 py-16 px-5">
              {!posts.ready && !(tab !== "mix" && !x) ? "One moment…" : posts.failed ? "The posts didn't answer. Trying again in a few seconds." : q ? `Nothing found for "${q}".` : "The robot is reading its first posts. They appear here within a minute."}
            </div>
          )}
          <div className="grid gap-3 items-start" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {cols.map((list, i) => (
              <div key={i} className="space-y-3 min-w-0">
                {list.map((it, k) => (it.acc ? <AccountCard key={it.key} acc={it.acc} warm={k === 0} onView={view} /> : <PostCard key={it.key} post={it.post} onOpen={open} onHide={hide} onGone={gone} warm={k === 0} onView={view} />))}
              </div>
            ))}
          </div>
          {canMore && cut.length > 0 && (
            <div ref={end} className="py-6 text-center text-[12px] text-purple-100/45">
              …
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
        {x ? "Posts belong to their writers. " : "Posts belong to the accounts that made them. "}
        CreateCrypto doesn&apos;t write, pick or pay for them. A post behind a coin is not advice to buy it: most meme coins lose nearly everything. CreateCrypto is not connected with {x ? "X" : "Instagram"}.
      </p>

      {swipe && <SwipeView items={swipe.items} start={swipe.at} title={x ? "Crypto on X" : "Crypto on Instagram"} onClose={() => setSwipe(null)} onMore={swipe.accounts ? undefined : loadMore} onOpen={open} onHide={hide} />}
    </div>
    </PaneOn.Provider>
  );
}
