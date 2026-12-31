"use client";

// Community → X and Instagram: real posts and reels about meme coins and crypto.
//   X: posts that coins were made from (kept by the server's post robot, /api/social), each with its coins and their live
//   figures, and the people whose posts become coins most often.
//   Instagram: the posts and reels coins were made from, single posts only, never an account.
//   Every card is complete the moment the page opens (embeds.js); nothing on it leads out of the site.
//   Both pages are kept ready behind the Community page (CommunityPage.js), so opening them takes no time.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ContactEmail from "../ContactEmail";
import { Bitcoin, Crown, Flame, Heart, Layers, MessageCircle, Newspaper, Plus, Rocket, Search, Smartphone, Sparkles, Star, TrendingUp, Trophy, X } from "lucide-react";
import { useWidth } from "../vizKit";
import { useCoinCheck } from "../priceVerifier";
import { useLiveQuotesVersion } from "../liveQuotes";
import { coinRow, usd } from "../WorldFeed";
import { PostCard } from "./PostCard";
import { useMentionFinder } from "./mentions";
import SwipeView from "./SwipeView";
import { PaneOn } from "./embeds";
import { useInstaShut, askInstaAgain, shapeOf } from "./frames";
import { queryOf, recall, remember, warmLists, loadBoot } from "./store";
import { XMark } from "./xmark";
import { InstaMark } from "./InstaMark";
import { BskyMark } from "./BskyMark";

const PAGE = 24;
const NONE = [];
const HIDE_KEY = "pr_social_hide_v1";
const X_SORTS = [
  ["hot", "For you", Flame, "Posts whose coins trade the most right now, mixed with what the crypto world talks about"],
  ["crypto", "Crypto", Bitcoin, "What the crypto world talks about: posts quoted by crypto news sites and written by its big names, newest first"],
  ["winners", "Up 500%+", Rocket, "Posts behind coins up 500% or more in 24 hours (since launch for a coin under a day old), biggest rise first"],
  ["new", "New coins", Sparkles, "Posts that became a coin most recently"],
  ["copied", "Most copied", Layers, "Posts that were turned into the most coins"],
  ["big", "Biggest coins", TrendingUp, "Posts behind the coins with the highest market cap"],
  ["legends", "Legends", Trophy, "Posts whose coin was once worth a fortune, by its best market cap ever"],
  ["names", "Big names", Star, "Posts of people and projects that move the crypto world"],
];
// every X post is about crypto, futures, gold or commodities (api/socialWords.js isMarket) and under 48 hours old
const X_CATS = [
  ["", "Everything"],
  ["t:i", "India"],
  ["memes", "Meme coins"],
  ["gold", "Gold & commodities"],
  ["futures", "Futures"],
  ["media", "Pictures & video"],
  ["coins", "With a coin that passes"],
];
// the topics of the Crypto tab (read from each post's text, api/socialWords.js)
const X_TOPICS = [
  ["", "All crypto"],
  ["t:i", "India"],
  ["t:b", "Bitcoin"],
  ["t:e", "Ethereum"],
  ["t:s", "Solana"],
  ["t:x", "XRP"],
  ["t:m", "Meme coins"],
  ["t:d", "DeFi & stablecoins"],
  ["t:r", "Law & ETFs"],
  ["t:h", "Hacks & scams"],
  ["t:g", "Gold & commodities"],
  ["t:f", "Futures"],
];
const I_SORTS = [
  ["hot", "For you", Flame, "Reels and posts of the last 48 hours: about crypto, or behind coins that trade the most right now"],
  ["new", "Newest", Sparkles, "The newest reels and posts first (the last 48 hours)"],
  ["copied", "Most copied", Layers, "Reels and posts that were turned into the most coins"],
  ["legends", "Legends", Trophy, "Reels and posts whose coin was once worth a fortune, by its best market cap ever"],
];
const I_CATS = [
  ["", "Everything"],
  ["t:i", "India"],
  ["reels", "Reels"],
  ["pics", "Pictures"],
  ["crypto", "About crypto"],
  ["coins", "With a coin that passes"],
];
// Bluesky: open posts about crypto, futures, gold and commodities of the last 48 hours (api/blueskyPosts.js)
const B_SORTS = [
  ["hot", "For you", Flame, "The posts people like and share the most right now, newest first when it's close"],
  ["new", "Newest", Sparkles, "The newest posts first"],
  ["top", "Most liked", Heart, "The most liked and shared posts of the last 48 hours"],
  ["talk", "Most talked about", MessageCircle, "The posts with the most replies and quotes"],
];
const B_CATS = [
  ["", "Everything"],
  ["t:i", "India"],
  ["memes", "Meme coins"],
  ["gold", "Gold & commodities"],
  ["futures", "Futures"],
  ["t:b", "Bitcoin"],
  ["t:e", "Ethereum"],
  ["t:s", "Solana"],
  ["t:x", "XRP"],
  ["t:d", "DeFi & stablecoins"],
  ["t:r", "Law & ETFs"],
  ["t:h", "Hacks & scams"],
  ["media", "Pictures & video"],
];
// News: crypto, gold and commodities news headlines and open forum threads (Hacker News, Lemmy) of the last 48 hours (api/newsPosts.js)
const N_SORTS = [
  ["hot", "Top stories", Flame, "The stories most sites are telling and the busiest forum threads, newest first when it's close"],
  ["new", "Latest", Sparkles, "The newest headlines and threads first"],
  ["talk", "Most discussed", MessageCircle, "Forum threads with the most comments, and stories told by several sites"],
];
const N_CATS = [
  ["", "Everything"],
  ["t:i", "India"],
  ["news", "News"],
  ["forums", "Forums"],
  ["memes", "Meme coins"],
  ["gold", "Gold & commodities"],
  ["futures", "Futures"],
  ["t:b", "Bitcoin"],
  ["t:e", "Ethereum"],
  ["t:s", "Solana"],
  ["t:x", "XRP"],
  ["t:d", "DeFi & stablecoins"],
  ["t:r", "Law & ETFs"],
  ["t:h", "Hacks & scams"],
];
const count = (n) => Number(n || 0).toLocaleString("en-US");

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
  // every 10 s: the newest figures of the posts already here, and new posts on top. They come in by themselves
  // while the visitor is near the top; further down they wait (no badge) and come in once they scroll back up.
  const heldNew = useRef([]);
  const [freshKeys, setFreshKeys] = useState(() => new Set());
  const nearTop = () => typeof window === "undefined" || window.scrollY < 700;
  const addNew = useCallback(
    (list) => {
      const s = now.current;
      if (s.of !== query || !list.length) return;
      const have = new Set(s.rows.map((p) => p.key));
      const add = list.filter((p) => !have.has(p.key));
      if (!add.length) return;
      setFreshKeys(new Set(add.map((p) => p.key)));
      put({ ...s, of: query, rows: [...add, ...s.rows] });
    },
    [query, put]
  );
  const again = useCallback(async () => {
    const have = now.current;
    if (busy.current) return undefined;
    if (!have.rows.length) return first();
    const j = await read(0, Math.min(60, Math.max(PAGE, have.rows.length))).catch(() => null);
    if (!j) return undefined;
    const got = new Map(j.posts.map((p) => [p.key, p]));
    const s = now.current.of === query ? now.current : have;
    const known = new Set(s.rows.map((p) => p.key));
    const fresh = j.posts.slice(0, PAGE).filter((p) => !known.has(p.key) && !heldNew.current.some((h) => h.key === p.key));
    let rows = s.rows.map((p) => got.get(p.key) || p);
    if (fresh.length && !nearTop()) heldNew.current = [...fresh, ...heldNew.current].slice(0, 40);
    else if (fresh.length || (heldNew.current.length && nearTop())) {
      const add = [...fresh, ...heldNew.current.filter((h) => !known.has(h.key))];
      heldNew.current = [];
      setFreshKeys(new Set(add.map((p) => p.key)));
      rows = [...add, ...rows];
    }
    put({ ...s, of: query, rows, all: j.all });
    return undefined;
  }, [first, read, query, put, addNew]);
  useEffect(() => {
    heldNew.current = [];
    setFreshKeys(new Set());
  }, [query]);
  useEffect(() => {
    if (!on) return undefined;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (heldNew.current.length && nearTop()) {
          const h = heldNew.current;
          heldNew.current = [];
          addNew(h);
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [on, addNew]);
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
    const id = setInterval(() => document.visibilityState === "visible" && again(), 10000);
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
  return { ...st, loadMore: more, reload: first, freshKeys };
}

// Cards go into the shortest column, in order: adding more never moves the ones already there
const tall = (it) => {
  const p = it.post;
  const coin = p.cs?.length ? 110 : 0;
  if (p.k === "n") return 120 + Math.ceil((p.tt || "").length / 34) * 22 + Math.min(5, Math.ceil((p.tx || "").length / 44)) * 21 + (p.im ? 175 : 0) + (p.co ? 26 : 0) + (p.cm ? 44 : 0);
  if (p.k === "b") {
    const img = p.im?.length ? (p.im.length === 1 ? 300 * Math.min(1.25, Math.max(0.45, p.im[0][3] || 0.6)) : p.im.length > 2 ? 300 : 150) : 0;
    return 150 + Math.min(12, Math.ceil((p.tx || "").length / 42)) * 21 + img + (p.vd ? 300 * Math.min(1.25, Math.max(0.45, p.vd.r || 0.56)) : 0) + (p.ex ? (p.ex.i ? 230 : 90) : 0) + (p.qt ? 110 : 0);
  }
  return p.k === "i" ? 104 + 330 * shapeOf(p) + coin : 190 + coin + Math.min(14, Math.ceil((p.tx || "").length / 42)) * 21 + (p.med ? 300 : 0);
};
// start: how far down each column already is (the side column starts under its board)
// place: the column each card already sits in (kept, so a new post on top never moves a card to another column);
// new posts above every placed card go on top of the shortest columns
function columns(items, n, start, place = new Map()) {
  const cols = Array.from({ length: n }, () => []);
  const tops = Array.from({ length: n }, () => []);
  const h = start ? [...start] : new Array(n).fill(0);
  const shortest = () => {
    let c = 0;
    for (let i = 1; i < n; i++) if (h[i] < h[c] - 1) c = i;
    return c;
  };
  let first = items.findIndex((it) => (place.get(it.key) ?? n) < n);
  if (first < 0) first = 0;
  for (const it of items.slice(first)) {
    let c = place.get(it.key);
    if (c == null || c >= n) {
      c = shortest();
      place.set(it.key, c);
    }
    cols[c].push(it);
    h[c] += tall(it) + 12;
  }
  for (const it of items.slice(0, first)) {
    const c = shortest();
    place.set(it.key, c);
    tops[c].push(it);
    h[c] += tall(it) + 12;
  }
  return cols.map((list, c) => (tops[c].length ? [...tops[c], ...list] : list));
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

function Makers({ makers, onPick, row, flow }) {
  if (!makers?.length) return null;
  const list = makers.slice(0, row ? 14 : 15);
  return (
    <aside className={row ? "" : `comm-side ${flow ? "" : "sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto no-scrollbar"} rounded-2xl border border-fuchsia-500/25 bg-[#07040d] p-3`}>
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

export default function SocialPage({ kind, sums, onOpen, on = true, coins = NONE }) {
  const x = kind === "x";
  const b = kind === "b";
  const nw = kind === "n";
  const wordy = x || b || nw; // pages of posts with words (X, Bluesky, News), not reels
  const SORTS = nw ? N_SORTS : b ? B_SORTS : x ? X_SORTS : I_SORTS;
  const title = nw ? "Crypto news & forums" : b ? "Crypto on Bluesky" : x ? "Crypto on X" : "Crypto on Instagram";
  const [sort, setSort] = useState("hot");
  const [cat, setCat] = useState("");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [hidden, setHidden] = useState(() => new Set());
  const [swipe, setSwipe] = useState(null); // { items, at }: one post at a time over the whole screen
  const shut = useInstaShut();
  const end = useRef(null);
  const [box, width] = useWidth(280);
  useLiveQuotesVersion();
  useEffect(() => setHidden(readHidden()), []);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim().slice(0, 50)), 350);
    return () => clearTimeout(t);
  }, [text]);
  const posts = usePosts(on, kind, sort, cat, q);
  useEffect(() => (on ? warmLists(SORTS.map(([id]) => queryOf(kind, id))) : undefined), [on, SORTS, kind]);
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

  const items = useMemo(() => posts.rows.filter((p) => !hidden.has(p.key) && !dead.has(p.key)).map((post) => ({ key: post.key, post })), [posts.rows, hidden, dead]);
  const canMore = posts.more;
  const loadMore = posts.loadMore;
  useEffect(() => {
    const el = end.current;
    if (!on || !el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((e) => e.some((v) => v.isIntersecting) && loadMore(), { rootMargin: "1400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [on, loadMore, items.length, canMore]);
  const at = useRef(items);
  at.current = items;
  const view = useCallback((key) => setSwipe({ items: at.current, at: Math.max(0, at.current.findIndex((i) => i.key === key)) }), []);
  // more posts arrived while one is open over the whole screen: they go behind the ones already there
  useEffect(() => {
    setSwipe((s) => {
      if (!s) return s;
      const have = new Set(s.items.map((i) => i.key));
      const add = items.filter((i) => !have.has(i.key));
      return add.length ? { ...s, items: [...s.items, ...add] } : s;
    });
  }, [items]);

  const wide = width >= 1180 && wordy;
  const room = wide ? width - 312 : width;
  const n = Math.max(1, Math.min(wordy ? 3 : 5, Math.floor((room + 12) / (wordy ? 330 : 318))));
  // on a wide screen the side column carries the board, then more posts under it (no empty space beside the feed)
  const boardH = wide && x && sums?.makers?.length ? 64 + Math.min(15, sums.makers.length) * 50 : 0;
  const placeRef = useRef({ sig: "", map: new Map() });
  const all = useMemo(() => {
    const sig = `${kind}|${sort}|${cat}|${q}|${n}|${wide}|${boardH}`;
    if (placeRef.current.sig !== sig) placeRef.current = { sig, map: new Map() };
    return columns(items, wide ? n + 1 : n, wide ? [...new Array(n).fill(0), boardH] : null, placeRef.current.map);
  }, [items, n, wide, boardH, kind, sort, cat, q]);
  const freshKeys = posts.freshKeys;
  const cols = wide ? all.slice(0, n) : all;
  const side = wide ? all[n] : NONE;
  // the coins on the first cards get the site's live price check
  const mints = useMemo(() => items.flatMap((i) => (i.post?.cs?.[0]?.c === "solana" ? [i.post.cs[0].a] : [])).slice(0, 30), [items]);
  useCoinCheck(on ? mints : NONE, 20000);
  const open = useCallback((c, side) => onOpen(coinRow(c, side)), [onOpen]);
  // a coin named in a post's words is already one of the site's own rows
  const find = useMentionFinder(on ? coins : NONE);
  const openNamed = useCallback((c, side) => onOpen(side ? { ...c, tradeSide: side } : c), [onOpen]);

  const s = sums?.[kind];
  const pill = (on) => `shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black whitespace-nowrap border ${on ? "bg-fuchsia-500 border-fuchsia-400 text-black" : "bg-[#120a20]/70 border-purple-900/60 text-purple-100/75 hover:text-white"}`;
  const facts = nw ? [
    ["stories and threads from the last 48 hours", count(s?.posts)],
    s?.day ? ["in the last 24 hours", count(s.day)] : null,
    s?.sources ? ["sources", count(s.sources)] : null,
  ].filter(Boolean) : b ? [
    ["posts from the last 48 hours", count(s?.posts)],
    s?.day ? ["in the last 24 hours", count(s.day)] : null,
    s?.writers ? ["writers", count(s.writers)] : null,
  ].filter(Boolean) : [
    [x ? "posts from the last 48 hours" : "posts and reels that became coins", count(s?.posts)],
    x && s?.press ? ["from the crypto press", count(s.press)] : null,
    x && s?.copied ? [`coins made from one post by @${s.copied.by}`, s.copied.n] : null,
    s?.big ? [`biggest coin from a ${x ? "post" : "reel"}, ${usd(s.big.m)}`, `$${s.big.y}`] : null,
  ].filter(Boolean);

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
                {nw ? <Newspaper className="w-6 h-6 shrink-0 text-orange-400" /> : b ? <BskyMark className="w-6 h-6 shrink-0 text-[#1185fe]" /> : x ? <XMark className="w-5 h-5 shrink-0" /> : <InstaMark className="w-7 h-7" />}
                <span className="comm-title">{title}</span>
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
              <button type="button" onClick={() => setSwipe({ items, at: 0 })} disabled={!items.length} className="max-sm:flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-black bg-fuchsia-500 text-black disabled:opacity-50">
                <Smartphone className="w-4 h-4" /> Swipe mode
              </button>
              {!b && !nw && <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding} className="max-sm:flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-black bg-[#120a20]/80 border border-fuchsia-500/30 text-fuchsia-100/90 hover:text-white">
                <Plus className="w-4 h-4" /> Add {x ? "a post" : "a reel"}
              </button>}
            </div>
          </div>
        </div>
      </section>

      {adding && !b && !nw && <AddPost kind={kind} onClose={() => setAdding(false)} onDone={() => (setSort("new"), setCat(""), posts.reload())} />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar min-w-0 max-w-full" role="tablist" aria-label={wordy ? "Which posts" : "What to show"}>
          {SORTS.map(([id, label, Icon, about]) => (
            <button key={id} type="button" role="tab" aria-selected={sort === id} title={about} onClick={() => (sort === id ? posts.reload() : (setSort(id), setCat("")))} className={pill(sort === id)}>
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        <label className="relative flex-1 min-w-[190px] max-w-sm ml-auto max-sm:max-w-none">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-purple-100/45" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={nw ? "Search headlines or a site" : b ? "Search words or a writer" : x ? "Search words, a person or a coin" : "Search a coin"} aria-label="Search" className="w-full bg-[#07040d] border border-purple-900/60 focus:border-fuchsia-400 rounded-lg pl-8 pr-8 py-2 text-[13px] text-white outline-none" />
          {text && (
            <button type="button" onClick={() => setText("")} aria-label="Clear" className="absolute right-2 top-1/2 -translate-y-1/2 text-purple-100/50 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </label>
      </div>
      <div className="flex gap-1 overflow-x-auto no-scrollbar" role="group" aria-label="What kind">
        {(nw || b ? (nw ? N_CATS : B_CATS).filter(([id]) => !id.startsWith("t:") || !s?.topics || s.topics[id[2]] > 0) : !x ? I_CATS : sort === "crypto" ? X_TOPICS.filter(([id]) => !id || !s?.topics || s.topics[id[2]] > 0) : X_CATS).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={cat === id} onClick={() => setCat(id)} className={`shrink-0 px-2.5 py-1 rounded-md text-[12px] font-black ${cat === id ? "bg-white text-black" : "text-purple-100/65 hover:text-white"}`}>
            {label}
          </button>
        ))}
        {posts.ready && posts.all > 0 && <span className="ml-auto shrink-0 self-center pl-3 text-[11.5px] text-purple-100/45">{count(posts.all)} {nw ? "items" : "posts"}</span>}
      </div>
      {x && !wide && n > 1 && !q && <Makers makers={sums?.makers} row onPick={(by) => setText(`@${by}`)} />}

      {!wordy && shut && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-purple-500/25 bg-[#0c0716] px-3 py-2 text-[12px] text-purple-100/70">
          Instagram isn&apos;t answering this browser, so the cards show our own pictures. A content blocker or a private relay usually causes this.
          <button type="button" onClick={askInstaAgain} className="font-black text-fuchsia-300 hover:text-white">
            Try again
          </button>
        </p>
      )}

      <div className="flex gap-3 items-start">
        <div className="min-w-0 flex-1">
          {!items.length && (
            <div className="rounded-2xl border border-purple-500/25 bg-[#07040d] text-center text-[13px] text-purple-100/55 py-16 px-5">
              {!posts.ready ? "One moment…" : posts.failed ? "The posts didn't answer. Trying again in a few seconds." : q ? `Nothing found for "${q}".` : x && sort === "winners" ? "No coin from a post of the last 48 hours is up 500% right now." : wordy && cat ? "No post of the last 48 hours in this group yet." : kind === "i" ? "This page shows Instagram posts of the last 48 hours only, and none is here right now. New ones appear as soon as they are posted." : "The robot is reading its first posts. They appear here within a minute."}
            </div>
          )}
          <div className="grid gap-3 items-start" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {cols.map((list, i) => (
              <div key={i} className="space-y-3 min-w-0">
                {list.map((it, k) => (
                  <div key={it.key} className={freshKeys.has(it.key) ? "post-in" : undefined}>
                    <PostCard post={it.post} onOpen={open} onHide={hide} onGone={gone} warm={k < (wordy ? 1 : 2)} onView={view} find={find} onCoin={openNamed} />
                  </div>
                ))}
              </div>
            ))}
          </div>
          {canMore && items.length > 0 && (
            <div ref={end} className="py-6 text-center text-[12px] text-purple-100/45">
              …
            </div>
          )}
        </div>
        {wide && (
          <div className="w-[300px] shrink-0 space-y-3 min-w-0">
            {x && <Makers makers={sums?.makers} flow onPick={(by) => setText(`@${by}`)} />}
            {side.map((it) => (
              <div key={it.key} className={freshKeys.has(it.key) ? "post-in" : undefined}>
                <PostCard post={it.post} onOpen={open} onHide={hide} onGone={gone} onView={view} find={find} onCoin={openNamed} />
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="text-[11.5px] text-purple-100/45 leading-snug">
        {nw ? "Headlines and summaries belong to the sites that published them, forum posts to the people who wrote them. " : "Posts belong to the people who made them. "}
        CreateCrypto doesn&apos;t write, pick or pay for them. {b || nw ? "Nothing here is advice to buy anything" : "A post behind a coin is not advice to buy it"}: most meme coins lose nearly everything. CreateCrypto is not connected with {nw ? "these news sites, Hacker News or Lemmy" : b ? "Bluesky" : x ? "X" : "Instagram"}.
        {" "}To report a post or ask for one to be taken down, use its flag button or write to{" "}
        <ContactEmail label="" className="align-middle text-purple-100/70" />
      </p>

      {swipe && <SwipeView items={swipe.items} start={swipe.at} title={title} onClose={() => setSwipe(null)} onMore={loadMore} onOpen={open} onHide={hide} />}
    </div>
    </PaneOn.Provider>
  );
}
