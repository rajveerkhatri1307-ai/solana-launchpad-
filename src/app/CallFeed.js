"use client";

// Community → Live calls, laid out like a social feed: one callout after another, newest first. Two kinds of post:
//  - wallet calls (on-chain, /api/calls): the caller, their note, the coin, the caller's real Position now (their token
//    balance read on-chain × the real price) and Profit since the call (their balance when they called × the price
//    move since; only for calls the server saw within 15 minutes, otherwise "—")
//  - signal callouts (/api/signal-log?feed=1): the automatic signals, called at the server's Jupiter price, with the
//    real move since
// New posts arriving while the visitor is at the top slide in one by one; further down, a "new callouts" pill waits.
// CommunityTicker is the scrolling strip of the best real results (callers' records and the best calls today).
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Copy, Check, Share2, LineChart, Bot, Crown, MoreHorizontal } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { CATS, META, figuresOf } from "./HubCallouts";
import { isGenuine } from "./coinQuality";

const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const pct = (v) => (Math.abs(v) < 0.05 ? "0.0%" : `${v >= 0 ? "+" : ""}${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}%`);
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(2)}K` : `$${n.toFixed(2)}`);
const money = (n) => `${n < 0 ? "-" : "+"}$${Math.abs(n) >= 1000 ? Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 }) : Math.abs(n).toFixed(2)}`;
const ago = (ms) => {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
const hue = (a) => [...a].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
const sym = (s) => String(s || "").replace(/^\$+/, "");
// What each signal meant when it was called (the live figures are shown only for calls under 30 minutes old)
const FEED_TEXT = {
  momentum: "Price was moving fast across the short windows when called.",
  buys: "Buyers clearly outnumbered sellers when called.",
  new: "Launched in the previous 24 hours and already trading when called.",
  volume: "Trading was far above the coin's own normal when called.",
  whale: "Big average trade size, mostly buying, when called.",
  reversal: "Was turning up after a drop, with buyers in control, when called.",
  uptrend: "Was up over 1h, 6h and 24h when called.",
  solid: "Deep liquidity and rising when called.",
};
const tone = (v) => (v == null ? "text-white/40" : v >= 0 ? "text-emerald-400" : "text-red-400");

// The automatic signals' feed, shared by the feed and the ticker
export function useSignalFeed(on = true) {
  const [feed, setFeed] = useState(null);
  useEffect(() => {
    if (!on) return undefined;
    let dead = false;
    const get = () =>
      fetch("/api/signal-log?feed=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => !dead && Array.isArray(j?.feed) && setFeed(j.feed))
        .catch(() => {});
    get();
    const id = setInterval(() => document.visibilityState === "visible" && get(), 30_000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [on]);
  return feed;
}

export function CommunityTicker({ leaders = [], signals = [], calls = [], onPick }) {
  const items = useMemo(() => {
    const out = [];
    for (const l of leaders.slice(0, 10)) if (l.median != null) out.push({ k: `l${l.wallet}`, who: short(l.wallet), wallet: l.wallet, value: pct(l.median), up: l.median >= 0, sub: `${l.calls} calls` });
    const judged = [...calls.filter((c) => c.judged && c.move != null), ...(signals || []).filter((s) => Date.now() - s.at >= 15 * 60_000)];
    const best = judged.sort((a, b) => b.move - a.move).slice(0, 14);
    for (const c of best) if (c.move > 0) out.push({ k: `c${c.sig || c.mint}`, who: c.symbol ? `$${sym(c.symbol)}` : short(c.mint), icon: c.icon, mint: c.mint, value: pct(c.move), up: true, sub: c.wallet ? `by ${short(c.wallet)}` : META[c.kind]?.label || "Signal", item: c });
    return out;
  }, [leaders, signals, calls]);
  if (items.length < 3) return null;
  const row = (dup) =>
    items.map((it) => (
      <button key={`${dup}${it.k}`} type="button" onClick={() => onPick?.(it)} className="shrink-0 inline-flex items-center gap-1.5 px-3 text-[12.5px] hover:opacity-80">
        {it.mint ? (
          <TokenLogo src={it.icon} mint={it.mint} symbol={it.who.replace("$", "")} sizeClass="w-5 h-5 rounded-full text-[7px]" />
        ) : (
          <span className="w-5 h-5 rounded-full" style={{ background: `linear-gradient(135deg, hsl(${hue(it.wallet)} 75% 58%), hsl(${(hue(it.wallet) + 60) % 360} 70% 42%))` }} />
        )}
        <span className="font-bold text-white/90">{it.who}</span>
        <span className={`font-black ${it.up ? "text-emerald-400" : "text-red-400"}`}>{it.value}</span>
        <span className="text-[10.5px] text-purple-100/40">{it.sub}</span>
      </button>
    ));
  return (
    <div className="comm-tick relative overflow-hidden rounded-xl border border-fuchsia-500/25 bg-[#0c0716] py-2" title="Best real results: callers' median move since their calls, and the best calls today">
      <div className="comm-ticker flex w-max">
        {row("a")}
        {row("b")}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#0c0716] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#0c0716] to-transparent" />
    </div>
  );
}

export default function CallFeed({ calls = [], coins = [], withSignals = true, signals = null, sort = "new", me, follows = [], FollowBtn, onFollow, onOpen, onProfile, onShare, copied, onCopy, empty }) {
  // ---------- merge the posts ----------
  const coinBy = useMemo(() => new Map(coins.map((c) => [c.baseToken?.address, c])), [coins]);
  const all = useMemo(() => {
    const a = calls.map((c) => ({ ...c, type: "call", key: c.sig }));
    const b = withSignals ? (signals || []).map((s) => ({ ...s, type: "sig", key: `s:${s.mint}:${s.at}` })) : [];
    const list = [...a, ...b];
    if (sort === "best") return list.sort((x, y) => (y.move ?? -1e9) - (x.move ?? -1e9));
    if (sort === "top") return list.sort((x, y) => (x.type === "call" ? x.caller?.rank ?? 1e6 : 1e7) - (y.type === "call" ? y.caller?.rank ?? 1e6 : 1e7) || y.at - x.at);
    return list.sort((x, y) => y.at - x.at);
  }, [calls, signals, withSignals, sort]);

  // ---------- one by one: new posts wait in a queue ----------
  const [shown, setShown] = useState(() => new Set());
  const [fresh, setFresh] = useState(() => new Set());
  const queue = useRef([]);
  const started = useRef(false);
  const topRef = useRef(null);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (!all.length) return;
    if (!started.current) {
      started.current = true;
      setShown(new Set(all.map((x) => x.key)));
      return;
    }
    const known = new Set([...shown, ...queue.current]);
    const add = all.filter((x) => !known.has(x.key)).map((x) => x.key);
    if (add.length) {
      queue.current.push(...add.reverse()); // oldest first, so the newest lands on top last
      setPending(queue.current.length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);
  const nearTop = () => {
    const el = topRef.current;
    return !el || el.getBoundingClientRect().top > -200;
  };
  const reveal = (n) => {
    const take = queue.current.splice(0, n);
    if (!take.length) return;
    setShown((s) => new Set([...s, ...take]));
    setFresh(new Set(take));
    setPending(queue.current.length);
  };
  useEffect(() => {
    const id = setInterval(() => {
      if (queue.current.length && nearTop() && document.visibilityState === "visible") reveal(1);
    }, 1400);
    return () => clearInterval(id);
  }, []);
  const visible = useMemo(() => all.filter((x) => shown.has(x.key)), [all, shown]);
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    const on = () => setAtTop(nearTop());
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // ---------- paging as the visitor scrolls ----------
  const [limit, setLimit] = useState(30);
  const moreRef = useRef(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setLimit((l) => l + 30), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [visible.length]);
  const page = visible.slice(0, limit);

  // ---------- callers' real positions (on-chain) for the wallet calls on screen ----------
  const [pos, setPos] = useState({});
  const posKeys = useMemo(() => [...new Set(page.filter((x) => x.type === "call").map((x) => `${x.wallet}:${x.mint}`))].slice(0, 30), [page]);
  const posSig = posKeys.join(",");
  useEffect(() => {
    if (!posSig) return undefined;
    let dead = false;
    const get = () =>
      fetch(`/api/calls?pos=${posSig}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => !dead && j?.pos && setPos((p) => ({ ...p, ...j.pos })))
        .catch(() => {});
    get();
    const id = setInterval(get, 60_000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [posSig]);

  // ---------- one post ----------
  const reasonOf = (x) => {
    const c = coinBy.get(x.mint);
    if (c && isGenuine(c) && Date.now() - x.at < 30 * 60_000) {
      const r = CATS[x.kind]?.(c, figuresOf(c));
      const lines = (r?.lines || []).filter(Boolean);
      if (lines.length) return lines.join(" · ");
    }
    return FEED_TEXT[x.kind] || META[x.kind]?.note || "Signal";
  };

  const post = (x) => {
    const isCall = x.type === "call";
    const m = META[x.kind];
    const Icon = m?.icon || Bot;
    const bal = isCall ? pos[`${x.wallet}:${x.mint}`] : null;
    const position = bal != null && x.priceNow > 0 ? bal * x.priceNow : null;
    const profit = isCall && x.balAt > 0 && x.priceAt > 0 && x.priceNow > 0 ? x.balAt * (x.priceNow - x.priceAt) : null;
    return (
      <article key={x.key} className={`relative flex gap-3 px-3 sm:px-4 py-3.5 border-b border-purple-900/45 hover:bg-fuchsia-500/[0.05] ${fresh.has(x.key) ? "callout-in" : ""}`}>
        {/* avatar */}
        {isCall ? (
          <button type="button" onClick={() => onProfile?.(x.wallet)} className="comm-av shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full" style={{ background: `linear-gradient(135deg, hsl(${hue(x.wallet)} 75% 58%), hsl(${(hue(x.wallet) + 60) % 360} 70% 42%))` }} aria-label="Caller's record" />
        ) : (
          <span className={`comm-av shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full grid place-items-center border ${m?.chip || "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"}`}>
            <Icon className="w-5 h-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          {/* who · when · follow */}
          <div className="flex items-center gap-1.5 min-w-0 text-[13px]">
            {isCall ? (
              <button type="button" onClick={() => onProfile?.(x.wallet)} className="font-black text-white truncate hover:underline">
                {x.wallet === me ? "You" : short(x.wallet)}
              </button>
            ) : (
              <span className="font-black text-white truncate">CreateCrypto Signals</span>
            )}
            {isCall && x.caller?.rank && x.caller.rank <= 10 && (
              <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-black px-1 rounded bg-amber-500/15 text-amber-300">
                <Crown className="w-2.5 h-2.5" /> #{x.caller.rank}
              </span>
            )}
            {!isCall && <span className={`shrink-0 text-[10px] font-black px-1.5 rounded border ${m?.chip || ""}`}>{m?.label || "Signal"}</span>}
            <span className="shrink-0 text-purple-100/40">· {ago(x.at)}</span>
            {isCall && FollowBtn && <FollowBtn wallet={x.wallet} follows={follows} onFollow={onFollow} me={me} small />}
            <MoreHorizontal className="ml-auto w-4 h-4 text-purple-100/30 shrink-0" />
          </div>
          {/* text */}
          <p className="mt-0.5 text-[14px] leading-snug text-white/90 break-words">{isCall ? x.note || <span className="text-purple-100/40">Called ${sym(x.symbol) || "this coin"}</span> : reasonOf(x)}</p>
          {/* coin card */}
          <div className="mt-2 max-w-md flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-purple-500/[0.07] border border-purple-900/45 px-3 py-2">
            <button type="button" onClick={() => onOpen?.(x)} className="shrink-0" aria-label="Open the coin">
              <TokenLogo src={x.icon} mint={x.mint} symbol={x.symbol} sizeClass="w-11 h-11 rounded-xl text-[11px]" />
            </button>
            <div className="min-w-[7.5rem] flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <button type="button" onClick={() => onOpen?.(x)} className="font-black text-white text-[14px] truncate hover:underline">
                  {x.name || x.symbol || short(x.mint)}
                </button>
                <button type="button" onClick={() => onCopy?.(x.mint)} className="shrink-0 text-purple-100/40 hover:text-white" title="Copy the coin's address">
                  {copied === x.mint ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <p className="text-[12px] text-purple-100/45 truncate">{x.symbol ? `$${sym(x.symbol)}` : ""}</p>
            </div>
            <div className="flex items-center gap-3 ml-auto">
            {isCall ? (
              <>
                <div className="text-right shrink-0" title="The caller's real holding of this coin now (read on-chain) × its price">
                  <p className="text-[10.5px] text-purple-100/45">Position</p>
                  <p className="font-black text-white text-[13px]">{position != null ? `$${position >= 1000 ? position.toLocaleString("en-US", { maximumFractionDigits: 0 }) : position.toFixed(2)}` : "—"}</p>
                </div>
                <div className="text-right shrink-0" title="What the coins the caller held when calling have gained or lost since the call (real prices)">
                  <p className="text-[10.5px] text-purple-100/45">Profit</p>
                  <p className={`font-black text-[13px] ${tone(profit)}`}>{profit != null ? money(profit) : x.move != null ? pct(x.move) : "—"}</p>
                </div>
              </>
            ) : (
              <>
                <div className="text-right shrink-0" title="The real price when the signal was called (Jupiter)">
                  <p className="text-[10.5px] text-purple-100/45">Called at</p>
                  <p className="font-black text-white text-[12px] font-mono">{formatExactPrice(x.priceAt)}</p>
                </div>
                <div className="text-right shrink-0" title="Real price move since the call">
                  <p className="text-[10.5px] text-purple-100/45">Since</p>
                  <p className={`font-black text-[13px] ${tone(x.move)}`}>{x.move != null ? pct(x.move) : "—"}</p>
                </div>
              </>
            )}
            </div>
          </div>
          {/* actions */}
          <div className="mt-2 flex items-center gap-1 max-w-md">
            <button type="button" onClick={() => onOpen?.(x, "buy")} className="px-3 py-1 rounded-lg text-[12px] font-black text-white" style={{ background: "#16c784" }}>
              Buy
            </button>
            <button type="button" onClick={() => onOpen?.(x)} className="p-1.5 rounded-lg text-purple-100/50 hover:text-white hover:bg-white/5" title="Chart">
              <LineChart className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => onShare?.(x)} className="p-1.5 rounded-lg text-purple-100/50 hover:text-white hover:bg-white/5" title="Share">
              {copied === (x.sig || x.key) ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            </button>
            {x.mcapNow > 0 && (
              <span className="ml-auto text-[13px]" title={x.mcapAt > 0 ? `Market cap when called: ${usd(x.mcapAt)}` : "Market cap now"}>
                <span className="font-black text-amber-300">{usd(x.mcapNow)}</span> <span className="text-purple-100/45">MC</span>
              </span>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div ref={topRef} className="relative">
      {pending > 0 && !atTop && (
        <div className="sticky top-20 z-20 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={() => {
              reveal(queue.current.length);
              topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="pointer-events-auto -mb-10 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-400 text-black text-sm font-black shadow-xl"
          >
            <ArrowUp className="w-4 h-4" /> {pending} new callout{pending > 1 ? "s" : ""}
          </button>
        </div>
      )}
      {page.length === 0 ? empty || null : page.map(post)}
      {visible.length > limit && <div ref={moreRef} className="py-4 text-center text-[11px] text-purple-100/40">Loading more callouts…</div>}
    </div>
  );
}

// Right-hand column: coins moving most now (real 24h change of coins that pass the quality check) and top callers
export function FeedSidebar({ coins = [], leaders = [], onOpenCoin, FollowBtn, follows, onFollow, me, onProfile }) {
  const movers = useMemo(
    () =>
      coins
        .filter((c) => Number(c.priceUsd) > 0 && Number(c.priceChange?.h24) > 0 && isGenuine(c) && (c.baseToken?.address || "").length >= 32)
        .sort((a, b) => Number(b.priceChange.h24) - Number(a.priceChange.h24))
        .filter((c, i, a) => a.findIndex((y) => (y.baseToken.symbol || "").toUpperCase() === (c.baseToken.symbol || "").toUpperCase()) === i)
        .slice(0, 6),
    [coins]
  );
  return (
    <aside className="space-y-3">
      {movers.length > 0 && (
        <section className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3">
          <h3 className="font-black text-white text-[15px] mb-2">What&apos;s happening</h3>
          {movers.map((c) => (
            <button key={c.baseToken.address} type="button" onClick={() => onOpenCoin?.(c)} className="w-full flex items-center gap-2.5 py-2 text-left hover:bg-white/[0.03] rounded-lg">
              <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-9 h-9 rounded-xl text-[9px]" />
              <span className="min-w-0 flex-1">
                <span className="block font-black text-white text-[13px] truncate">{c.baseToken.symbol}</span>
                <span className="block text-[11px] text-purple-100/45 font-mono truncate">{formatExactPrice(Number(c.priceUsd))}</span>
              </span>
              <span className="text-right">
                <span className="block font-black text-white text-[13px]">{Number(c.marketCap) > 0 ? usd(Number(c.marketCap)) : ""}</span>
                <span className="block text-[11.5px] font-black text-emerald-400">{pct(Number(c.priceChange.h24))}</span>
              </span>
            </button>
          ))}
        </section>
      )}
      {leaders.length > 0 && (
        <section className="comm-side rounded-2xl border border-fuchsia-500/25 bg-[#0c0716] p-3">
          <h3 className="font-black text-white text-[15px] mb-2">Who to follow</h3>
          {leaders.slice(0, 6).map((l) => (
            <div key={l.wallet} className="flex items-center gap-2.5 py-2">
              <button type="button" onClick={() => onProfile?.(l.wallet)} className="w-9 h-9 rounded-full shrink-0" style={{ background: `linear-gradient(135deg, hsl(${hue(l.wallet)} 75% 58%), hsl(${(hue(l.wallet) + 60) % 360} 70% 42%))` }} aria-label="Caller's record" />
              <span className="min-w-0 flex-1">
                <span className="block font-black text-white text-[13px] truncate">{short(l.wallet)}</span>
                <span className="block text-[11px] text-purple-100/45">
                  {l.calls} calls · median <span className={tone(l.median)}>{l.median != null ? pct(l.median) : "—"}</span>
                </span>
              </span>
              {FollowBtn && <FollowBtn wallet={l.wallet} follows={follows} onFollow={onFollow} me={me} small />}
            </div>
          ))}
        </section>
      )}
    </aside>
  );
}
