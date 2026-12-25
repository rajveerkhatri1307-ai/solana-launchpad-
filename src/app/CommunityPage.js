"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Megaphone, Trophy, Users, Bell, BellOff, UserPlus, UserCheck, Send, Flame, Radio, X, Activity, Target, Star, Globe2, Rocket, TrendingUp, Newspaper } from "lucide-react";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { offerRef, refLink } from "./referral";
import HubCallouts from "./HubCallouts";
import CallFeed from "./CallFeed";
import WorldFeed, { coinRow, moveText } from "./WorldFeed";
import { useWorldSums, Radar, WinnersClub, MostCalled, SourceBoard, WorldTicker, WorldSide } from "./WorldBoards";
import { SOURCES, why, times } from "./worldSources";
import { useLiveQuotesVersion, withLiveQuote } from "./liveQuotes";
import { loadBoot, lastSums } from "./social/store";
import { browserEase } from "./speedWatch";
import { lazyPart } from "./lazyPart";
import { XMark } from "./social/xmark";
import { InstaMark } from "./social/InstaMark";
import { BskyMark } from "./social/BskyMark";

// Community, in four categories: Callouts, X, Instagram and Bluesky (social/SocialPage.js: real posts and reels coins were made
// from). Callouts: the world feed: coins called all over the world (trending lists of every chain, new exchange listings,
// community takeovers, streams, big winners, the site's signals and people's own calls), each one checked and followed by
// the server's callout robot (WorldFeed.js, WorldBoards.js, /api/world-calls). And people's calls: anyone calls a coin
// with their own wallet (a tiny on-chain message, no payment, one call every 2 hours); the real price at each call and
// the callers' leaderboards come from /api/calls, which reads them from the chain. Visitors follow callers (this
// browser) and get alerts. The Signals tab is the automatic board (HubCallouts), built only from live market figures.

const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const FOLLOW_KEY = "pr_follow_v1";
const TAB_KEY = "pr_comm_tab_v1";
const TAB_IDS = ["feed", "club", "hot", "leaders", "signals", "following", "mine"];
// rising sparks in the header: [left %, seconds to rise, delay]
const SPARKS = [[5, 4.2, 0], [13, 5.1, 1.6], [22, 3.8, 3.1], [31, 4.6, 0.7], [40, 5.4, 2.4], [49, 4.1, 4.0], [58, 4.9, 1.1], [67, 3.9, 2.9], [76, 5.2, 0.4], [85, 4.4, 3.5], [93, 4.8, 1.9]];
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const pct = (v) => `${v >= 0 ? "+" : ""}${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}%`;
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);
const ago = (ms) => {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
const left = (ms) => {
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
// A colour per caller, so the same wallet is recognisable at a glance
const hue = (a) => [...a].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
const moveCls = (m) => (m == null ? "text-emerald-200/40" : m >= 0 ? "text-emerald-400" : "text-red-400");

function readFollows() {
  try {
    const v = JSON.parse(localStorage.getItem(FOLLOW_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function Avatar({ wallet, size = "w-4 h-4" }) {
  const h = hue(wallet);
  return <span className={`${size} rounded-full shrink-0`} style={{ background: `linear-gradient(135deg, hsl(${h} 75% 58%), hsl(${(h + 60) % 360} 70% 42%))` }} />;
}

function FollowBtn({ wallet, follows, onFollow, me, small }) {
  if (!wallet || wallet === me) return null;
  const on = follows.includes(wallet);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onFollow(wallet);
      }}
      title={on ? "Unfollow" : "Follow: get an alert for this caller's new calls"}
      className={`shrink-0 inline-flex items-center gap-0.5 rounded font-black ${small ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"} ${on ? "bg-emerald-500/20 text-emerald-300" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}
    >
      {on ? <UserCheck className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />} {on ? "Following" : "Follow"}
    </button>
  );
}

function Callouts({ allCoins = [], onChart }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const me = publicKey?.toBase58() || "";
  const [data, setData] = useState(null);
  const [tab, setTabState] = useState("feed");
  const [feedSort, setFeedSort] = useState("new");
  const [period, setPeriod] = useState("week");
  const [follows, setFollows] = useState([]);
  const [alerts, setAlerts] = useState(false);
  const [ca, setCa] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState("");
  const [profile, setProfile] = useState("");
  const [, tick] = useState(0);
  const sums = useWorldSums(true);
  const seen = useRef(null);
  const formRef = useRef(null);
  const [callOpen, setCallOpen] = useState(false); // phones: the call box opens from a button
  const heardNews = useRef(null); // winners and most-called coins already known (for alerts)

  const quotesVersion = useLiveQuotesVersion();
  const coins = useMemo(() => allCoins.map((c) => withLiveQuote(c)), [allCoins, quotesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const setTab = (id) => {
    setTabState(id);
    try {
      localStorage.setItem(TAB_KEY, id);
    } catch {}
  };

  const load = useCallback(
    async (refresh = false) => {
      try {
        const r = await fetch(`/api/calls?${new URLSearchParams({ ...(me ? { wallet: me } : {}), ...(refresh ? { refresh: "1" } : {}) })}`, { cache: "no-store" });
        const d = await r.json();
        if (Array.isArray(d?.calls)) setData(d);
      } catch {}
    },
    [me]
  );

  useEffect(() => {
    setFollows(readFollows());
    setAlerts(typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem("pr_follow_alerts_v1") === "1");
    try {
      const qs = new URLSearchParams(window.location.search);
      const saved = qs.get("ctab") || localStorage.getItem(TAB_KEY);
      if (TAB_IDS.includes(saved)) setTabState(saved);
      // A link like ?community=1&call=<mint> (from a creator's checklist) fills the form
      const pre = qs.get("call");
      if (pre && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pre)) {
        setCa(pre);
        setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
      }
    } catch {}
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 20_000);
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => {
      clearInterval(id);
      clearInterval(t);
    };
  }, [load]);

  // Alerts: a coin up 1,000% or more, or called by three or more different sources
  useEffect(() => {
    if (!sums) return;
    const now = [...(sums.club || []).filter((c) => c.x >= 11).map((c) => [`x:${c.c}:${c.a}`, c, `${times(c.x)} ${c.age ? "since it launched" : "in 24 hours"}`]), ...(sums.hot || []).filter((h) => h.by.length >= 3).map((h) => [`h:${h.c}:${h.a}`, h, `Called by ${h.by.map((b) => SOURCES[b.s]?.name).join(", ")}`])];
    if (!heardNews.current) {
      heardNews.current = new Set(now.map((n) => n[0]));
      return;
    }
    for (const [k, c, text] of now) {
      if (heardNews.current.has(k)) continue;
      heardNews.current.add(k);
      if (!alerts || typeof Notification === "undefined" || Notification.permission !== "granted") continue;
      try {
        new Notification(`$${c.y}`, { body: text, tag: k });
      } catch {}
    }
  }, [sums, alerts]);

  // Alerts: a new call from someone this visitor follows
  useEffect(() => {
    const calls = data?.calls || [];
    if (!calls.length) return;
    if (!seen.current) {
      seen.current = new Set(calls.map((c) => c.sig));
      return;
    }
    for (const c of calls) {
      if (seen.current.has(c.sig)) continue;
      seen.current.add(c.sig);
      if (!alerts || !follows.includes(c.wallet) || typeof Notification === "undefined" || Notification.permission !== "granted") continue;
      try {
        new Notification(`${short(c.wallet)} called $${c.symbol || "a coin"}`, { body: c.note || "New call on CreateCrypto", tag: c.sig });
      } catch {}
    }
  }, [data, alerts, follows]);

  const toggleFollow = (w) => {
    const next = follows.includes(w) ? follows.filter((x) => x !== w) : [w, ...follows].slice(0, 200);
    setFollows(next);
    try {
      localStorage.setItem(FOLLOW_KEY, JSON.stringify(next));
    } catch {}
  };
  const toggleAlerts = async () => {
    if (alerts) {
      setAlerts(false);
      localStorage.setItem("pr_follow_alerts_v1", "0");
      return;
    }
    if (typeof Notification === "undefined") return setMsg("This browser can't show alerts.");
    const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission().catch(() => "denied");
    setAlerts(p === "granted");
    localStorage.setItem("pr_follow_alerts_v1", p === "granted" ? "1" : "0");
    if (p !== "granted") setMsg("Alerts are blocked in this browser's settings.");
  };

  const gap = data?.gapHours || 2;
  const waitMs = data?.nextCallAt ? data.nextCallAt - Date.now() : 0;

  const call = async (e) => {
    e.preventDefault();
    setMsg("");
    if (!publicKey) return setVisible(true);
    if (waitMs > 0) return setMsg(`One call every ${gap} hours. You can call again in ${left(waitMs)}.`);
    const mint = ca.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return setMsg("Paste a Solana coin address.");
    setBusy("Checking the coin…");
    try {
      const chk = await fetch(`/api/calls?check=${mint}`, { cache: "no-store" }).then((r) => r.json());
      if (!chk?.coin) return setMsg("That coin can't be called: it has no live price yet, or it failed the safety check (honeypot, can't be sold or flagged as a scam).");
      const text = `${data?.prefix || "createcrypto-call:v1:"}${mint}|${note.replace(/[|<>\n]/g, " ").trim().slice(0, 60)}`;
      const memo = new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: publicKey, isSigner: true, isWritable: false }], data: new TextEncoder().encode(text) });
      // 0 SOL to yourself, carrying the callouts reference key so the call can be found on-chain
      const mark = SystemProgram.transfer({ fromPubkey: publicKey, toPubkey: publicKey, lamports: 0 });
      mark.keys.push({ pubkey: new PublicKey(data?.ref || "EB28w3TyQADQAEKrCDj86ZpLGTrqg9rS8bvWMy9EGAFB"), isSigner: false, isWritable: false });
      const tx = new Transaction().add(memo, mark);
      tx.feePayer = publicKey;
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      setBusy("Testing the call…");
      const sim = await connection.simulateTransaction(tx);
      if (sim.value.err) return setMsg("The call couldn't be checked. Make sure your wallet holds a little SOL for the network fee.");
      setBusy("Approve in your wallet…");
      const sig = await sendTransaction(tx, connection);
      setBusy("Posting…");
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      setCa("");
      setNote("");
      setMsg(`Called $${chk.coin.symbol || "coin"} at ${formatExactPrice(chk.coin.price)}. Your followers get an alert, and your result is tracked from now.`);
      setTab("mine");
      await load(true);
      setTimeout(() => load(true), 6000);
    } catch (err) {
      setMsg(/reject|cancel/i.test(String(err?.message)) ? "Cancelled in the wallet." : `Couldn't post the call: ${String(err?.message || err).slice(0, 120)}`);
    } finally {
      setBusy("");
    }
  };

  const coinOf = (c, side) => ({
    chainId: "solana",
    pairAddress: c.mint,
    baseToken: { address: c.mint, name: c.name || c.symbol || "Solana Token", symbol: c.symbol || "SPL" },
    priceUsd: c.priceNow ? String(c.priceNow) : undefined,
    marketCap: c.mcapNow || undefined,
    info: { imageUrl: c.icon || "" },
    ...(side ? { tradeSide: side } : {}),
  });
  const openCall = (c, side) => {
    if (c.wallet) offerRef(c.wallet);
    onChart?.(coinOf(c, side));
  };
  const share = (c) => {
    const url = refLink(c.wallet, { coin: c.mint });
    const text = `$${c.symbol || "coin"} called on CreateCrypto${c.note ? `: ${c.note}` : ""}`;
    if (navigator.share) navigator.share({ title: `$${c.symbol}`, text, url }).catch(() => {});
    else {
      navigator.clipboard?.writeText(`${text}\n${url}`);
      setCopied(c.sig || c.key);
      setTimeout(() => setCopied(""), 1500);
    }
  };
  const copyCa = (mint) => {
    navigator.clipboard?.writeText(mint);
    setCopied(mint);
    setTimeout(() => setCopied(""), 1500);
  };

  // a coin from the world feed or its boards
  const openWorld = useCallback(
    (c, side) => {
      if (c.s === "wallet" && c.f?.w) offerRef(c.f.w);
      onChart?.(coinRow(c, side));
    },
    [onChart]
  );
  const shareWorld = useCallback((c) => {
    const url = c.c === "solana" ? refLink(me, { coin: c.a }) : `${window.location.origin}/?coin=${encodeURIComponent(c.a)}${c.c ? `&chain=${c.c}` : ""}`;
    const text = `$${c.y}: ${why(c)}. ${c.d ? "" : `${moveText(c.p / c.p0)} since the call. `}Real prices on CreateCrypto`;
    if (navigator.share) navigator.share({ title: `$${c.y}`, text, url }).catch(() => {});
    else {
      navigator.clipboard?.writeText(`${text}\n${url}`);
      setCopied(c.id);
      setTimeout(() => setCopied(""), 1500);
    }
  }, [me]);
  const copyWorld = useCallback((a) => {
    navigator.clipboard?.writeText(a);
    setCopied(a);
    setTimeout(() => setCopied(""), 1500);
  }, []);

  const allCalls = data?.calls || [];
  const calls = useMemo(() => {
    let list = tab === "following" ? allCalls.filter((c) => follows.includes(c.wallet)) : tab === "mine" ? allCalls.filter((c) => c.wallet === me) : allCalls;
    if (feedSort === "best") list = [...list].sort((a, b) => (b.move ?? -1e9) - (a.move ?? -1e9));
    else if (feedSort === "top") list = [...list].sort((a, b) => (a.caller?.rank ?? 1e9) - (b.caller?.rank ?? 1e9) || b.at - a.at);
    return list;
  }, [allCalls, tab, follows, me, feedSort]);

  const leaders = data?.leadersBy?.[period] || data?.leaders || [];
  const day = sums?.day || null;
  const topCall = sums?.best?.day?.[0] || null;
  const prof = profile ? { wallet: profile, stats: (data?.leadersBy?.month || []).find((l) => l.wallet === profile) || null, calls: allCalls.filter((c) => c.wallet === profile) } : null;

  const TABS = [
    { id: "feed", label: "World feed", icon: Globe2 },
    { id: "club", label: "500%+ club", icon: Rocket },
    { id: "hot", label: "Most called", icon: Flame },
    { id: "leaders", label: "Who calls best", icon: Trophy },
    { id: "signals", label: "Signals", icon: Radio },
    { id: "following", label: `Following${follows.length ? ` (${follows.length})` : ""}`, icon: Users },
    ...(me ? [{ id: "mine", label: "My calls", icon: UserCheck }] : []),
  ];

  const Stat = ({ icon: Icon, label, value, sub, cls = "text-white" }) => (
    <div className="bg-[#120a20]/60 border border-fuchsia-500/20 rounded-xl px-3 py-2 min-w-0">
      <p className="flex items-center gap-1 text-[10px] font-bold text-purple-200/60 truncate">
        <Icon className="w-3 h-3" /> {label}
      </p>
      <p className={`font-black text-base leading-tight truncate ${cls}`}>{value}</p>
      {sub && <p className="text-[10px] text-emerald-200/45 truncate">{sub}</p>}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* header */}
      <section className="comm-aura rounded-2xl">
        <div className="comm-inner relative overflow-hidden rounded-[14px] p-3.5 sm:p-5">
        {/* purple lights: drifting glows, a sweeping shine and rising sparks (transform/opacity only; still on phones) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="comm-orb comm-orb-a" />
          <span className="comm-orb comm-orb-b" />
          <span className="comm-orb comm-orb-c" />
          <span className="comm-sweep" />
          {SPARKS.map(([l, d, w], i) => (
            <span key={i} className="comm-spark" style={{ left: `${l}%`, animationDuration: `${d}s`, animationDelay: `${w}s` }} />
          ))}
        </div>
        <div className="relative md:flex md:gap-5">
        <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 font-black text-xl sm:text-2xl text-white">
              <span className="relative flex w-2.5 h-2.5">
                <span className="absolute inset-0 rounded-full bg-fuchsia-400 animate-ping opacity-60" />
                <span className="relative w-2.5 h-2.5 rounded-full bg-fuchsia-400" />
              </span>
              <span className="comm-title">Callouts from the whole world</span>
            </h1>
            <p className="text-[12px] text-purple-100/65 mt-0.5 max-w-2xl">
              Coins called on trending lists, exchanges, streams and wallets around the world, each one checked for scams and followed to its real result. Call one yourself: your
              call is on-chain, so nobody can edit or delete it.
            </p>
          </div>
          <div className="flex gap-2">
          <button type="button" onClick={() => setCallOpen((v) => !v)} aria-expanded={callOpen} className="sm:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-fuchsia-500 text-black">
            <Send className="w-3.5 h-3.5" /> Call a coin
          </button>
          <button type="button" onClick={toggleAlerts} title="Browser alerts while CreateCrypto is open: coins up 1,000% or more, coins called by three or more sources, and new calls of people you follow" className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black ${alerts ? "bg-fuchsia-500 text-black" : "bg-[#120a20]/80 border border-fuchsia-500/30 text-fuchsia-100/85 hover:text-white"}`}>
            {alerts ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />} {alerts ? "Alerts on" : "Alert me"}
          </button>
          </div>
        </div>

        {day?.calls > 0 && (
          <div className="mt-3 grid grid-cols-2 xl:grid-cols-4 gap-2">
            <Stat icon={Megaphone} label="Callouts in 24h" value={day.calls.toLocaleString("en-US")} sub={`from ${sums.sources.filter((x) => x.day > 0).length} kinds of sources`} />
            <Stat icon={Target} label="Up since called" value={day.judged >= 10 ? `${day.up}%` : "—"} sub="Last 24h, judged after an hour" cls={day.judged >= 10 && day.up >= 50 ? "text-emerald-400" : "text-white"} />
            <Stat icon={TrendingUp} label="Rose 100%+ after the call" value={day.x2.toLocaleString("en-US")} sub="Last 24h, at their highest" cls={day.x2 > 0 ? "text-amber-300" : "text-white"} />
            <Stat icon={Star} label="Best call today" value={topCall ? `$${topCall.y} ${moveText(topCall.pk / topCall.p0)}` : "—"} sub={topCall ? `called by ${SOURCES[topCall.s]?.name}` : "Waiting for the first results"} cls={topCall ? "text-emerald-400" : "text-white"} />
          </div>
        )}

        {/* call box */}
        <form ref={formRef} onSubmit={call} className={`mt-3 ${callOpen || ca ? "flex" : "hidden sm:flex"} flex-col sm:flex-row gap-2 bg-[#0c0716]/85 border border-fuchsia-500/30 rounded-xl p-2 comm-callbox`}>
          <input value={ca} onChange={(e) => setCa(e.target.value)} placeholder="Coin address to call" aria-label="Coin address to call" className="sm:flex-[3] min-w-0 bg-[#07040d] border border-purple-900/60 focus:border-fuchsia-400 rounded-lg px-3 py-2.5 text-xs text-white font-mono outline-none" />
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="Why? (e.g. strong community, dev active)" aria-label="Why are you calling it" className="sm:flex-[2] min-w-0 bg-[#07040d] border border-purple-900/60 focus:border-fuchsia-400 rounded-lg px-3 py-2.5 text-xs text-white outline-none" />
          <button type="submit" disabled={!!busy} className="inline-flex items-center justify-center gap-1.5 bg-fuchsia-500 hover:bg-fuchsia-400 text-black font-black text-xs px-5 py-2.5 rounded-lg shrink-0 disabled:opacity-50">
            <Send className="w-3.5 h-3.5" /> {busy || (!publicKey ? "Connect wallet to call" : waitMs > 0 ? `Next call in ${left(waitMs)}` : "Call it")}
          </button>
        </form>
        <p className={`mt-1.5 text-[10.5px] text-purple-200/55 ${callOpen || ca ? "" : "hidden sm:block"}`}>Free: only Solana&apos;s network fee (a fraction of a paisa). Your call is judged 15 minutes after you make it.</p>
        {msg && <div className="mt-1.5 text-xs text-fuchsia-200/90">{msg}</div>}
        </div>
        <div className="hidden md:block self-center">
          <Radar sums={sums} onOpen={openWorld} />
        </div>
        </div>
        </div>
      </section>

      <WorldTicker sums={sums} onOpen={openWorld} />

      {/* tabs */}
      <div role="tablist" className="comm-tabs flex gap-1.5 overflow-x-auto no-scrollbar p-1 bg-[#0c0716] border border-fuchsia-500/25 rounded-xl">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-black whitespace-nowrap ${tab === t.id ? "bg-fuchsia-500 text-black comm-tab-on" : "text-purple-200/70 hover:text-white"}`}>
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "signals" && <HubCallouts coins={coins} onChart={onChart} />}

      {tab === "feed" && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px] gap-3 items-start">
          <WorldFeed sums={sums} onOpen={openWorld} onShare={shareWorld} onCopy={copyWorld} copied={copied} FollowBtn={FollowBtn} follows={follows} onFollow={toggleFollow} me={me} onProfile={setProfile} />
          <WorldSide sums={sums} onOpen={openWorld} />
        </div>
      )}
      {tab === "club" && <WinnersClub sums={sums} onOpen={openWorld} />}
      {tab === "hot" && <MostCalled sums={sums} onOpen={openWorld} />}

      {(tab === "following" || tab === "mine") && (
        <div className="space-y-2">
          <div className="flex items-center justify-end gap-1 text-[11px]">
            <span className="text-purple-200/55 font-bold mr-1">Sort</span>
            {[
              ["new", "Newest"],
              ["best", "Best since call"],
              ["top", "Top callers first"],
            ].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setFeedSort(id)} className={`px-2 py-1 rounded-md font-black ${feedSort === id ? "bg-white text-black" : "text-purple-200/65 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
          <div>
            <div className="comm-feed relative rounded-2xl border border-fuchsia-500/25 bg-[#07040d] overflow-hidden min-w-0">
              <span aria-hidden="true" className="comm-scan" />
              {!data ? (
                <div className="text-xs text-emerald-200/50 text-center py-10">Loading callouts…</div>
              ) : (
                <CallFeed
                  calls={calls}
                  sort={feedSort}
                  me={me}
                  follows={follows}
                  FollowBtn={FollowBtn}
                  onFollow={toggleFollow}
                  onOpen={openCall}
                  onProfile={setProfile}
                  onShare={share}
                  copied={copied}
                  onCopy={copyCa}
                  empty={
                    <div className="text-xs text-emerald-200/50 text-center py-10">
                      {tab === "following" ? "Follow callers from the World feed or Who calls best to see their calls here." : "Your calls appear here, scored on the real price since."}
                    </div>
                  }
                />
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "leaders" && (
        <div className="space-y-3">
          <SourceBoard sums={sums} onPick={openWorld} />
          <h3 className="flex items-center gap-2 pt-1 font-black text-white text-[15px]">
            <Users className="w-4 h-4 text-pink-300" /> People
          </h3>
          <div className="flex items-center gap-1 text-[11px]">
            {[
              ["day", "24 hours"],
              ["week", "7 days"],
              ["month", "30 days"],
            ].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setPeriod(id)} className={`px-3 py-1.5 rounded-lg font-black ${period === id ? "bg-fuchsia-500 text-black" : "bg-[#08130e] border border-emerald-900/60 text-emerald-200/70 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
          {!leaders.length ? (
            <div className="text-xs text-emerald-200/50 text-center py-10 bg-[#08130e] border border-emerald-900/60 rounded-2xl">No judged calls in this period yet. A call is judged 15 minutes after it is made.</div>
          ) : (
            <>
              {/* podium */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {leaders.slice(0, 3).map((l, i) => (
                  <button key={l.wallet} type="button" onClick={() => setProfile(l.wallet)} className={`text-left rounded-2xl p-3 border ${i === 0 ? "bg-gradient-to-br from-amber-500/20 to-[#08130e] border-amber-400/50" : i === 1 ? "bg-gradient-to-br from-slate-300/10 to-[#08130e] border-slate-300/30" : "bg-gradient-to-br from-orange-700/15 to-[#08130e] border-orange-600/30"}`}>
                    <div className="flex items-center gap-2">
                      <span className={`text-2xl font-black ${i === 0 ? "text-amber-300" : i === 1 ? "text-slate-200" : "text-orange-300"}`}>#{i + 1}</span>
                      <Avatar wallet={l.wallet} size="w-7 h-7" />
                      <span className="font-mono text-xs text-white truncate">{l.wallet === me ? "You" : short(l.wallet)}</span>
                      <span className="ml-auto">
                        <FollowBtn wallet={l.wallet} follows={follows} onFollow={toggleFollow} me={me} small />
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1 text-[10.5px]">
                      <div>
                        <p className="text-emerald-200/45">Typical move</p>
                        <p className={`font-black text-sm ${moveCls(l.median)}`}>{pct(l.median)}</p>
                      </div>
                      <div>
                        <p className="text-emerald-200/45">Win rate</p>
                        <p className="font-black text-sm text-white">{Math.round((l.wins / l.calls) * 100)}%</p>
                      </div>
                      <div>
                        <p className="text-emerald-200/45">Calls</p>
                        <p className="font-black text-sm text-white">{l.calls}</p>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[10.5px] text-emerald-200/55 truncate">
                      Best call: <b className={moveCls(l.best.move)}>{l.best.symbol ? `$${l.best.symbol} ` : ""}{pct(l.best.move)}</b>
                    </p>
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto bg-[#08130e] border border-emerald-900/60 rounded-2xl p-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-emerald-200/50 text-left">
                      <th className="py-1.5 px-2">#</th>
                      <th className="py-1.5 px-2">Caller</th>
                      <th className="py-1.5 px-2 text-right">Calls</th>
                      <th className="py-1.5 px-2 text-right">Win rate</th>
                      <th className="py-1.5 px-2 text-right">Typical move</th>
                      <th className="py-1.5 px-2 text-right">Best call</th>
                      <th className="py-1.5 px-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {leaders.map((l, i) => (
                      <tr key={l.wallet} onClick={() => setProfile(l.wallet)} className="border-t border-emerald-900/40 cursor-pointer hover:bg-emerald-950/30">
                        <td className="py-2 px-2 font-black text-amber-300">{i + 1}</td>
                        <td className="py-2 px-2">
                          <span className="inline-flex items-center gap-1.5">
                            <Avatar wallet={l.wallet} />
                            <span className="font-mono text-white/85">{l.wallet === me ? "You" : short(l.wallet)}</span>
                            {l.calls < 3 && <span className="text-[9px] text-emerald-200/40">new</span>}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right text-white">{l.calls}</td>
                        <td className="py-2 px-2 text-right text-white">{Math.round((l.wins / l.calls) * 100)}%</td>
                        <td className={`py-2 px-2 text-right font-black ${moveCls(l.median)}`}>{pct(l.median)}</td>
                        <td className={`py-2 px-2 text-right font-black ${moveCls(l.best.move)}`}>
                          {l.best.symbol ? `$${l.best.symbol} ` : ""}
                          {pct(l.best.move)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <FollowBtn wallet={l.wallet} follows={follows} onFollow={toggleFollow} me={me} small />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <p className="text-[10.5px] text-emerald-200/40">Ranked by the typical (median) move since call of each caller&apos;s judged calls in the period; callers with 3+ judged calls come first. Real prices only.</p>
        </div>
      )}

      <p className="text-[11px] text-emerald-200/40 leading-snug flex items-start gap-1.5">
        <Activity className="w-3.5 h-3.5 shrink-0 mt-px" />
        A callout says a coin is being talked about or traded, not that it is a good buy: most coins that rise fast fall just as fast. Results compare the real price now with the real price when each call was made. Opening a person&apos;s call makes its caller your inviter for 30 days.
      </p>

      {/* caller profile */}
      {prof && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setProfile("")}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto bg-[#06100c] border border-fuchsia-500/30 rounded-t-2xl sm:rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <Avatar wallet={prof.wallet} size="w-10 h-10" />
              <div className="min-w-0">
                <p className="font-black text-white text-sm font-mono truncate">{prof.wallet === me ? "You" : short(prof.wallet)}</p>
                <p className="text-[10.5px] text-emerald-200/50 font-mono truncate">{prof.wallet}</p>
              </div>
              <span className="ml-auto flex items-center gap-1.5">
                <FollowBtn wallet={prof.wallet} follows={follows} onFollow={toggleFollow} me={me} />
                <button type="button" onClick={() => setProfile("")} aria-label="Close" className="p-1.5 rounded-lg bg-[#08130e] border border-emerald-900/70 text-emerald-200">
                  <X className="w-4 h-4" />
                </button>
              </span>
            </div>
            {prof.stats ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Stat icon={Megaphone} label="Judged calls (30d)" value={prof.stats.calls} />
                <Stat icon={Target} label="Win rate" value={`${Math.round((prof.stats.wins / prof.stats.calls) * 100)}%`} />
                <Stat icon={Activity} label="Typical move" value={pct(prof.stats.median)} cls={moveCls(prof.stats.median)} />
                <Stat icon={Star} label="Best call" value={`${prof.stats.best.symbol ? `$${prof.stats.best.symbol} ` : ""}${pct(prof.stats.best.move)}`} cls={moveCls(prof.stats.best.move)} />
              </div>
            ) : (
              <p className="text-[11px] text-emerald-200/55">No judged calls in the last 30 days yet.</p>
            )}
            <p className="text-[11px] font-black text-emerald-200/60">Recent calls</p>
            <div className="space-y-1.5">
              {prof.calls.length === 0 && <p className="text-[11px] text-emerald-200/45">No recent calls.</p>}
              {prof.calls.map((c) => (
                <button key={c.sig} type="button" onClick={() => { setProfile(""); openCall(c); }} className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-[#040a07] border border-emerald-900/50 hover:border-fuchsia-400/50 text-left">
                  <TokenLogo src={c.icon} mint={c.mint} symbol={c.symbol} sizeClass="w-9 h-9 rounded-lg text-xs shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-black text-white text-xs truncate">
                      {c.name || c.symbol || short(c.mint)} {c.symbol && <span className="text-emerald-200/50">${c.symbol}</span>}
                    </span>
                    <span className="block text-[10.5px] text-emerald-200/50 truncate">
                      {ago(c.at)} ago{c.priceAt > 0 ? ` at ${formatExactPrice(c.priceAt)}` : ""}
                      {c.note ? ` · “${c.note}”` : ""}
                    </span>
                  </span>
                  <span className={`shrink-0 font-black text-sm ${moveCls(c.move)}`}>{c.move != null ? pct(c.move) : "pending"}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const SocialPage = lazyPart(
  () => import("./social/SocialPage"),
  () => <div className="soc-first" aria-hidden="true" />
);
const early = () => (SocialPage.preload(), loadBoot());
const CAT_KEY = "pr_comm_cat_v1";
const InstaIcon = ({ className }) => <InstaMark plain className={className} />;
const CATS = [
  ["callouts", "Callouts", "Coins called all over the world", Megaphone, "linear-gradient(135deg, #d946ef, #7c3aed)"],
  ["x", "X", "What crypto talks about", XMark, "linear-gradient(135deg, #3f3f46, #000)"],
  ["insta", "Instagram", "Reels and memes", InstaIcon, ""],
  ["bsky", "Bluesky", "Open crypto talk", BskyMark, "linear-gradient(135deg, #1185fe, #0a4fc2)"],
  ["news", "News", "News and open forums", Newspaper, "linear-gradient(135deg, #ff8a3d, #c2410c)"],
];
const KIND = { x: "x", insta: "i", bsky: "b", news: "n" };

export default function CommunityPage({ allCoins = [], onChart }) {
  const [cat, setCatState] = useState("");
  const [sums, setSums] = useState(lastSums);
  const [ready, setReady] = useState({}); // the pages kept behind this one, so they open at once
  useEffect(() => {
    let id = "callouts";
    try {
      const qs = new URLSearchParams(window.location.search);
      // links to a callout or one of its tabs always open the callouts
      id = qs.get("call") || qs.get("ctab") ? "callouts" : qs.get("ccat") || localStorage.getItem(CAT_KEY) || id;
    } catch {}
    setCatState(CATS.some((c) => c[0] === id) ? id : "callouts");
  }, []);
  // the way to their pictures is opened before a page needs it
  useEffect(() => {
    for (const href of ["https://www.instagram.com", "https://static.cdninstagram.com", "https://platform.twitter.com", "https://cdn.bsky.app"]) {
      if (document.querySelector(`link[rel=preconnect][href="${href}"]`)) continue;
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = href;
      document.head.appendChild(l);
    }
  }, []);
  useEffect(() => {
    let on = true;
    loadBoot().then((j) => on && j?.sums && setSums(j.sums));
    const read = () =>
      document.visibilityState === "visible" &&
      fetch("/api/social?sums=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => on && j?.x && setSums(j))
        .catch(() => {});
    const id = setInterval(read, 60_000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, []);
  const setCat = (id) => {
    setCatState(id);
    try {
      localStorage.setItem(CAT_KEY, id);
    } catch {}
  };
  const keep = (id) => (early(), id !== "callouts" && setReady((r) => (r[id] ? r : { ...r, [id]: true })));
  useEffect(() => {
    if (!cat) return undefined;
    // the page being looked at first; the other ones are made ready once it is calm (not on phones, slow devices or saved data)
    SocialPage.preload();
    if (window.innerWidth < 900 || browserEase() || navigator.connection?.saveData) return undefined;
    const idle = (fn) => (typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 300));
    const a = setTimeout(() => idle(() => keep("insta")), cat === "callouts" ? 1500 : 2500);
    const b = setTimeout(() => idle(() => keep("x")), cat === "callouts" ? 3000 : 4000);
    const c = setTimeout(() => idle(() => keep("bsky")), cat === "callouts" ? 4500 : 5500);
    const d = setTimeout(() => idle(() => keep("news")), cat === "callouts" ? 6000 : 7000);
    return () => (clearTimeout(a), clearTimeout(b), clearTimeout(c), clearTimeout(d));
  }, [cat]);
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Community categories" className="comm-tabs grid grid-cols-5 gap-1 sm:gap-2 p-1.5 rounded-2xl border border-fuchsia-500/30 bg-[#07040d]">
        {CATS.map(([id, label, about, Icon, tone]) => {
          const on = cat === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              onMouseEnter={() => keep(id)}
              onTouchStart={() => keep(id)}
              onClick={() => setCat(id)}
              className={`soc-cat relative overflow-hidden rounded-xl px-1 sm:px-4 py-2 sm:py-3 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-3 text-center sm:text-left ${on ? "soc-cat-on" : "hover:bg-fuchsia-500/10"}`}
            >
              <span className={`shrink-0 grid place-items-center w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl soc-ico ${tone ? "" : "insta-mark"}`} style={tone ? { background: tone } : undefined}>
                <Icon className={tone ? "w-4 h-4 sm:w-5 sm:h-5" : "w-7 h-7 sm:w-10 sm:h-10"} />
              </span>
              <span className="min-w-0">
                <span className={`flex items-center justify-center sm:justify-start gap-1.5 font-black text-[11.5px] sm:text-base leading-tight ${on ? "text-white" : "text-purple-100/75"}`}>
                  {label}
                </span>
                <span className="hidden lg:block text-[11.5px] text-purple-100/50 truncate">{about}</span>
              </span>
            </button>
          );
        })}
      </div>
      {cat === "callouts" && <Callouts allCoins={allCoins} onChart={onChart} />}
      <div className="relative">
        {["x", "insta", "bsky", "news"].map(
          (id) =>
            (cat === id || ready[id]) && (
              <div key={id} className={cat === id ? "" : "soc-behind"} aria-hidden={cat !== id} ref={(el) => el && (el.inert = cat !== id)}>
                <SocialPage kind={KIND[id]} sums={sums} onOpen={onChart} on={cat === id} coins={allCoins} />
              </div>
            )
        )}
      </div>
    </div>
  );
}
