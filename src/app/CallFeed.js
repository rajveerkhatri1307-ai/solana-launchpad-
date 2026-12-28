"use client";

// Community → Following / My calls: people's own calls (on-chain, /api/calls) as a feed, newest first: the caller, their
// note, the coin, the caller's real Position now (their token balance read on-chain × the real price) and Profit since the
// call (their balance when they called × the price move since; only for calls the server saw within 15 minutes, else "—").
// New posts arriving while the visitor is at the top slide in one by one; further down, a "new callouts" pill waits.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Copy, Check, Share2, LineChart, Crown } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { fmtPct } from "./pctFormat";
import { useLiveCallPrices, CallMove, CallGain } from "./callLive";
import { openFlex, flexLink } from "./flexCard";
import { moneyShort, money as moneyCur } from "./currency";
import { watchRow } from "./browserSparklines";
import { liveQuote } from "./liveQuotes";

const watchCard = (el) => {
  if (el) watchRow(el);
};

const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const pct = (v) => (Math.abs(v) < 0.005 ? "0.00%" : fmtPct(v));
// in the visitor's currency (currency.js)
const usd = (n) => moneyShort(n);
const ago = (ms) => {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
const hue = (a) => [...a].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
const sym = (s) => String(s || "").replace(/^\$+/, "");

export default function CallFeed({ calls = [], sort = "new", me, follows = [], FollowBtn, onFollow, onOpen, onProfile, onShare, copied, onCopy, empty }) {
  // ---------- merge the posts ----------
  const all = useMemo(() => {
    const list = calls.map((c) => ({ ...c, key: c.sig }));
    if (sort === "best") return list.sort((x, y) => (y.move ?? -1e9) - (x.move ?? -1e9));
    if (sort === "top") return list.sort((x, y) => (x.caller?.rank ?? 1e6) - (y.caller?.rank ?? 1e6) || y.at - x.at);
    return list.sort((x, y) => y.at - x.at);
  }, [calls, sort]);
  // live prices for the calls on screen, every second
  const liveRows = useMemo(() => all.map((x) => ({ a: x.mint, c: "solana", y: x.symbol, p: x.priceNow })), [all]);
  useLiveCallPrices(liveRows);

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
  const posKeys = useMemo(() => [...new Set(page.map((x) => `${x.wallet}:${x.mint}`))].slice(0, 30), [page]);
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
  const post = (x) => {
    const bal = pos[`${x.wallet}:${x.mint}`];
    const lq = liveQuote(x.mint)?.priceUsd;
    const pNow = lq > 0 ? lq : x.priceNow;
    const position = bal != null && pNow > 0 ? bal * pNow : null;
    const invested = x.balAt > 0 && x.priceAt > 0 ? x.balAt * x.priceAt : null; // the caller's holding when they called
    const ratio = x.priceAt > 0 && pNow > 0 ? pNow / x.priceAt : x.move != null ? 1 + x.move / 100 : null;
    return (
      <article key={x.key} ref={watchCard} data-addr={x.mint} className={`relative flex gap-3 px-3.5 sm:px-5 pt-4 pb-3 border-b border-purple-900/40 hover:bg-white/[0.02] ${fresh.has(x.key) ? "callout-in" : ""}`}>
        {/* avatar, with the thread line under it */}
        <div className="shrink-0 flex flex-col items-center">
          <button type="button" onClick={() => onProfile?.(x.wallet)} className="comm-av w-11 h-11 rounded-full" style={{ background: `linear-gradient(135deg, hsl(${hue(x.wallet)} 75% 58%), hsl(${(hue(x.wallet) + 60) % 360} 70% 42%))` }} aria-label="Caller's record" />
          <span aria-hidden="true" className="mt-1.5 w-[2px] flex-1 rounded-full bg-purple-500/20" />
        </div>
        <div className="min-w-0 flex-1">
          {/* who · when · follow */}
          <div className="flex items-center gap-1.5 min-w-0 text-[14px]">
            <button type="button" onClick={() => onProfile?.(x.wallet)} className="font-black text-white text-[15px] truncate hover:underline">
              {x.wallet === me ? "You" : short(x.wallet)}
            </button>
            {x.caller?.rank && x.caller.rank <= 10 && (
              <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-black px-1 rounded bg-amber-500/15 text-amber-300">
                <Crown className="w-2.5 h-2.5" /> #{x.caller.rank}
              </span>
            )}
            <span className="shrink-0 text-purple-100/40">· {ago(x.at)}</span>
            {FollowBtn && <FollowBtn wallet={x.wallet} follows={follows} onFollow={onFollow} me={me} small />}
          </div>
          {/* text */}
          <p className="mt-0.5 text-[15px] leading-snug text-white/90 break-words">{x.note || <span className="text-purple-100/40">Called ${sym(x.symbol) || "this coin"}</span>}</p>
          {/* coin card */}
          <div className="mt-2.5 max-w-[600px] flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl bg-white/[0.04] border border-purple-500/20 px-3 sm:px-3.5 py-3">
            <button type="button" onClick={() => onOpen?.(x)} className="shrink-0" aria-label="Open the coin">
              <TokenLogo src={x.icon} mint={x.mint} symbol={x.symbol} sizeClass="w-12 h-12 rounded-full text-[11px]" />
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
            <div className="w-full sm:w-auto flex items-center gap-3 sm:ml-auto">
              {invested != null && position != null ? (
                // the caller's own holding: what it was worth when they called, and now (read on-chain × real prices)
                <CallMove className="w-full sm:w-auto" then={invested} now={position} labels={["Bought", "Position now"]} title="What the caller held when they called (coins read on-chain × the real price then) and what that holding is worth now" />
              ) : position != null ? (
                <div className="text-right shrink-0" title="The caller's real holding of this coin now (read on-chain) × its price">
                  <p className="text-[10px] font-black uppercase tracking-wide text-purple-100/45">Position now</p>
                  <p className="font-black text-white text-[15px]">{moneyCur(position)}</p>
                </div>
              ) : x.priceAt > 0 && ratio != null ? (
                <CallGain className="w-full sm:w-auto" ratio={ratio} p0={x.priceAt} now={x.priceAt * ratio} />
              ) : null}
            </div>
          </div>
          {/* actions */}
          <div className="mt-2 flex items-center gap-1 max-w-[600px]">
            <button type="button" onClick={() => onOpen?.(x, "buy")} className="px-5 py-1.5 rounded-xl text-[17px] font-black text-white" style={{ background: "#16c784" }}>
              Buy
            </button>
            <button type="button" onClick={() => onOpen?.(x)} className="p-1.5 rounded-lg text-purple-100/50 hover:text-white hover:bg-white/5" title="Chart">
              <LineChart className="w-4 h-4" />
            </button>
            {ratio >= 1.05 && x.priceAt > 0 && (
              <button
                type="button"
                onClick={() => openFlex({ kind: "call", symbol: x.symbol, name: x.name, mint: x.mint, logo: x.icon, pct: (ratio - 1) * 100, fromUsd: x.priceAt, toUsd: x.priceAt * ratio, fromLabel: "Called at", toLabel: "Now", label: x.wallet === me ? "My call" : "Callout on CreateCrypto", link: flexLink(x.mint, "solana", me), ref: Boolean(me), at: Date.now() })}
                className="px-2 py-1 rounded-lg text-[12px] font-black text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/10"
                title="Make a profit card of this call to share"
              >
                Flex
              </button>
            )}
            <button type="button" onClick={() => onShare?.(x)} className="p-1.5 rounded-lg text-purple-100/50 hover:text-white hover:bg-white/5" title="Share">
              {copied === (x.sig || x.key) ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            </button>
            {x.mcapNow > 0 && (
              <span className="ml-auto text-[13px]" title={x.mcapAt > 0 ? `Market cap when called: ${usd(x.mcapAt)}` : "Market cap now"}>
                <span className="font-black text-lime-300">{usd(x.mcapNow)}</span> <span className="text-purple-100/45">MC</span>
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
            className="pointer-events-auto -mb-10 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-fuchsia-500 text-black text-sm font-black shadow-xl"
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
