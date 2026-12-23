"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Megaphone, Trophy, Users, Bell, BellOff, UserPlus, UserCheck, Clock, Share2, Copy, Check, Send, Flame, Radio, X, Crown, Activity, Target, Star } from "lucide-react";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { offerRef, refLink } from "./referral";
import HubCallouts from "./HubCallouts";
import { useLiveQuotesVersion, withLiveQuote } from "./liveQuotes";

// Community: anyone calls a coin with their own wallet (a tiny on-chain message, no payment, one call every
// 2 hours). Calls, the real price at each call, the caller leaderboards (24h / 7d / 30d), hot coins and the
// community's stats come from /api/calls, which reads them from the chain. Visitors follow callers (this
// browser) and get alerts for their calls. The Signals tab is the automatic callout board (HubCallouts),
// built only from live market figures.

const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const FOLLOW_KEY = "pr_follow_v1";
const TAB_KEY = "pr_comm_tab_v1";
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

export default function CommunityPage({ allCoins = [], onChart }) {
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
  const seen = useRef(null);
  const formRef = useRef(null);
  const pickedTab = useRef(false); // the visitor (or a link) chose a tab

  const quotesVersion = useLiveQuotesVersion();
  const coins = useMemo(() => allCoins.map((c) => withLiveQuote(c)), [allCoins, quotesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const setTab = (id) => {
    pickedTab.current = true;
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
      if (["feed", "signals", "leaders", "hot", "following", "mine"].includes(saved)) {
        pickedTab.current = true;
        setTabState(saved);
      }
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

  // Nobody has called a coin yet: open on the live signal callouts so the page is never empty
  useEffect(() => {
    if (data && !pickedTab.current && !(data.calls || []).length) setTabState("signals");
  }, [data]);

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
      setCopied(c.sig);
      setTimeout(() => setCopied(""), 1500);
    }
  };
  const copyCa = (mint) => {
    navigator.clipboard?.writeText(mint);
    setCopied(mint);
    setTimeout(() => setCopied(""), 1500);
  };

  const allCalls = data?.calls || [];
  const calls = useMemo(() => {
    let list = tab === "following" ? allCalls.filter((c) => follows.includes(c.wallet)) : tab === "mine" ? allCalls.filter((c) => c.wallet === me) : allCalls;
    if (feedSort === "best") list = [...list].sort((a, b) => (b.move ?? -1e9) - (a.move ?? -1e9));
    else if (feedSort === "top") list = [...list].sort((a, b) => (a.caller?.rank ?? 1e9) - (b.caller?.rank ?? 1e9) || b.at - a.at);
    return list;
  }, [allCalls, tab, follows, me, feedSort]);

  const leaders = data?.leadersBy?.[period] || data?.leaders || [];
  const stats = data?.stats || null;
  const hot = data?.hot || [];
  const prof = profile ? { wallet: profile, stats: (data?.leadersBy?.month || []).find((l) => l.wallet === profile) || null, calls: allCalls.filter((c) => c.wallet === profile) } : null;

  const TABS = [
    { id: "feed", label: "Live calls", icon: Megaphone },
    { id: "signals", label: "Signals", icon: Radio },
    { id: "leaders", label: "Top callers", icon: Trophy },
    { id: "hot", label: "Hot coins", icon: Flame },
    { id: "following", label: `Following${follows.length ? ` (${follows.length})` : ""}`, icon: Users },
    ...(me ? [{ id: "mine", label: "My calls", icon: UserCheck }] : []),
  ];

  const callCard = (c) => (
    <div key={c.sig} onClick={() => openCall(c)} className="group flex flex-col gap-2 p-3 rounded-2xl bg-[#040a07] border border-fuchsia-500/20 hover:border-fuchsia-400/60 cursor-pointer transition-colors">
      {/* caller */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setProfile(c.wallet);
          }}
          className="flex items-center gap-1.5 min-w-0 hover:underline"
          title="See this caller's record"
        >
          <Avatar wallet={c.wallet} />
          <span className="font-mono text-[11px] text-white/85 truncate">{c.wallet === me ? "You" : short(c.wallet)}</span>
        </button>
        {c.caller?.rank && c.caller.rank <= 10 && (
          <span className="shrink-0 inline-flex items-center gap-0.5 text-[9.5px] font-black px-1 rounded bg-amber-500/15 text-amber-300">
            <Crown className="w-2.5 h-2.5" /> #{c.caller.rank}
          </span>
        )}
        {c.caller?.winRate != null && <span className="shrink-0 text-[9.5px] font-black text-emerald-200/60">{c.caller.winRate}% wins</span>}
        <span className="ml-auto shrink-0 flex items-center gap-1 text-[10.5px] text-emerald-100/45">
          <Clock className="w-3 h-3" /> {ago(c.at)}
        </span>
      </div>
      {/* coin */}
      <div className="flex gap-3 min-w-0">
        <TokenLogo src={c.icon} mint={c.mint} symbol={c.symbol} sizeClass="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl text-base shrink-0" />
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-black text-white text-[15px] truncate">{c.name || c.symbol || short(c.mint)}</span>
            {c.symbol && <span className="text-xs font-bold text-emerald-200/55 shrink-0">${c.symbol}</span>}
          </div>
          {c.note ? <div className="text-[12px] font-bold text-fuchsia-200/90 line-clamp-2 leading-snug">“{c.note}”</div> : <div className="text-[11px] text-emerald-200/35">No reason given</div>}
          <div className="mt-auto flex items-baseline gap-2 flex-wrap">
            {c.move != null ? (
              <span className={`text-lg font-black leading-none ${moveCls(c.move)}`}>{pct(c.move)}</span>
            ) : (
              <span className="text-[11px] font-bold text-emerald-200/40">result in {left(Math.max(60_000, c.at + 15 * 60_000 - Date.now()))}</span>
            )}
            <span className="text-[10.5px] text-emerald-200/50">since call</span>
          </div>
        </div>
      </div>
      {/* figures */}
      <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
        <div className="bg-[#08130e] rounded-lg px-2 py-1">
          <p className="text-emerald-200/45">Called at</p>
          <p className="font-mono text-white truncate">{c.priceAt > 0 ? formatExactPrice(c.priceAt) : "—"}</p>
        </div>
        <div className="bg-[#08130e] rounded-lg px-2 py-1">
          <p className="text-emerald-200/45">Mcap then</p>
          <p className="font-black text-white truncate">{c.mcapAt > 0 ? usd(c.mcapAt) : "—"}</p>
        </div>
        <div className="bg-[#08130e] rounded-lg px-2 py-1">
          <p className="text-emerald-200/45">Mcap now</p>
          <p className="font-black text-emerald-300 truncate">{c.mcapNow > 0 ? usd(c.mcapNow) : "—"}</p>
        </div>
      </div>
      {/* actions */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openCall(c, "buy");
          }}
          className="flex-1 py-1.5 rounded-lg text-[12px] font-black text-white"
          style={{ background: "#16c784" }}
        >
          Buy
        </button>
        <FollowBtn wallet={c.wallet} follows={follows} onFollow={toggleFollow} me={me} small />
        <button
          type="button"
          title="Copy address"
          onClick={(e) => {
            e.stopPropagation();
            copyCa(c.mint);
          }}
          className="px-2 py-1 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300 text-[10px] font-black inline-flex items-center gap-0.5"
        >
          {copied === c.mint ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} CA
        </button>
        <button
          type="button"
          title="Share this call"
          onClick={(e) => {
            e.stopPropagation();
            share(c);
          }}
          className="p-1.5 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300"
        >
          {copied === c.sig ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
        </button>
      </div>
    </div>
  );

  const Stat = ({ icon: Icon, label, value, sub, cls = "text-white" }) => (
    <div className="bg-black/30 border border-fuchsia-500/15 rounded-xl px-3 py-2 min-w-0">
      <p className="flex items-center gap-1 text-[10px] font-bold text-emerald-200/55 truncate">
        <Icon className="w-3 h-3" /> {label}
      </p>
      <p className={`font-black text-base leading-tight truncate ${cls}`}>{value}</p>
      {sub && <p className="text-[10px] text-emerald-200/45 truncate">{sub}</p>}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* header */}
      <section className="relative overflow-hidden rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/[0.12] via-[#06100c] to-emerald-500/[0.08] p-3.5 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 font-black text-xl sm:text-2xl text-white">
              <span className="relative flex w-2.5 h-2.5">
                <span className="absolute inset-0 rounded-full bg-fuchsia-400 animate-ping opacity-60" />
                <span className="relative w-2.5 h-2.5 rounded-full bg-fuchsia-400" />
              </span>
              Community
            </h1>
            <p className="text-[12px] text-emerald-100/60 mt-0.5 max-w-2xl">
              Call coins with your wallet, follow the best callers and see every call scored on the real price. Calls are on-chain, so nobody can edit or delete them, and
              coins that fail the safety check can&apos;t be called.
            </p>
          </div>
          <button type="button" onClick={toggleAlerts} title="Browser alerts when someone you follow calls a coin (while CreateCrypto is open)" className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black ${alerts ? "bg-fuchsia-500 text-black" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/80 hover:text-white"}`}>
            {alerts ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />} {alerts ? "Alerts on" : "Alerts for people I follow"}
          </button>
        </div>

        {stats?.calls24h > 0 && (
          <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Stat icon={Megaphone} label="Calls in 24h" value={stats.calls24h.toLocaleString("en-US")} sub={`One call per wallet every ${gap}h`} />
            <Stat icon={Users} label="Callers in 24h" value={stats.callers24h.toLocaleString("en-US")} sub="Different wallets" />
            <Stat icon={Target} label="Calls up since called" value={stats.winRate24h != null ? `${stats.winRate24h}%` : "—"} sub="Last 24h, judged after 15 min" cls={stats.winRate24h != null && stats.winRate24h >= 50 ? "text-emerald-400" : "text-white"} />
            <Stat icon={Star} label="Best call today" value={stats.best24h ? `${stats.best24h.symbol ? `$${stats.best24h.symbol} ` : ""}${pct(stats.best24h.move)}` : "—"} sub={stats.best24h ? `by ${short(stats.best24h.wallet)}` : "Waiting for judged calls"} cls={stats.best24h ? moveCls(stats.best24h.move) : "text-white"} />
          </div>
        )}

        {/* call box */}
        <form ref={formRef} onSubmit={call} className="mt-3 flex flex-col sm:flex-row gap-2 bg-[#08130e]/90 border border-fuchsia-500/25 rounded-xl p-2">
          <input value={ca} onChange={(e) => setCa(e.target.value)} placeholder="Coin address to call" aria-label="Coin address to call" className="sm:flex-[3] min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-fuchsia-400 rounded-lg px-3 py-2.5 text-xs text-white font-mono outline-none" />
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="Why? (e.g. strong community, dev active)" aria-label="Why are you calling it" className="sm:flex-[2] min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-fuchsia-400 rounded-lg px-3 py-2.5 text-xs text-white outline-none" />
          <button type="submit" disabled={!!busy} className="inline-flex items-center justify-center gap-1.5 bg-fuchsia-500 hover:bg-fuchsia-400 text-black font-black text-xs px-5 py-2.5 rounded-lg shrink-0 disabled:opacity-50">
            <Send className="w-3.5 h-3.5" /> {busy || (!publicKey ? "Connect wallet to call" : waitMs > 0 ? `Next call in ${left(waitMs)}` : "Call it")}
          </button>
        </form>
        <p className="mt-1.5 text-[10.5px] text-emerald-200/45">Free: only Solana&apos;s network fee (a fraction of a paisa). Your call is judged 15 minutes after you make it.</p>
        {msg && <div className="mt-1.5 text-xs text-fuchsia-200/90">{msg}</div>}
      </section>

      {/* tabs */}
      <div role="tablist" className="flex gap-1.5 overflow-x-auto no-scrollbar p-1 bg-[#08130e] border border-emerald-900/60 rounded-xl">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-black whitespace-nowrap ${tab === t.id ? "bg-fuchsia-500 text-black" : "text-emerald-200/70 hover:text-white"}`}>
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "signals" && <HubCallouts coins={coins} onChart={onChart} />}

      {(tab === "feed" || tab === "following" || tab === "mine") && (
        <div className="space-y-2">
          <div className="flex items-center justify-end gap-1 text-[11px]">
            <span className="text-emerald-200/50 font-bold mr-1">Sort</span>
            {[
              ["new", "Newest"],
              ["best", "Best since call"],
              ["top", "Top callers first"],
            ].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setFeedSort(id)} className={`px-2 py-1 rounded-md font-black ${feedSort === id ? "bg-white text-black" : "text-emerald-200/60 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
          {!data && <div className="text-xs text-emerald-200/50 text-center py-10 bg-[#08130e] border border-emerald-900/60 rounded-2xl">Loading calls…</div>}
          {data && calls.length === 0 && (
            <div className="text-xs text-emerald-200/50 text-center py-10 bg-[#08130e] border border-emerald-900/60 rounded-2xl">
              {tab === "following" ? "Follow callers from Live calls or Top callers to see their calls here." : tab === "mine" ? "Your calls appear here, scored on the real price since." : "No calls yet. Be the first to call a coin."}
              {tab === "feed" && (
                <button type="button" onClick={() => setTab("signals")} className="block mx-auto mt-2 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black">
                  See live signal callouts
                </button>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5">{calls.map(callCard)}</div>
        </div>
      )}

      {tab === "leaders" && (
        <div className="space-y-3">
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

      {tab === "hot" && (
        <div className="space-y-2">
          <p className="text-[11px] text-emerald-200/55">Coins called by the most different wallets in the last 24 hours.</p>
          {!hot.length && <div className="text-xs text-emerald-200/50 text-center py-10 bg-[#08130e] border border-emerald-900/60 rounded-2xl">No coins called in the last 24 hours yet.</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {hot.map((h, i) => (
              <div key={h.mint} onClick={() => openCall(h)} className="flex gap-3 p-3 rounded-2xl bg-[#040a07] border border-orange-500/25 hover:border-orange-400/60 cursor-pointer">
                <div className="relative shrink-0">
                  <TokenLogo src={h.icon} mint={h.mint} symbol={h.symbol} sizeClass="w-16 h-16 rounded-xl text-base" />
                  <span className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-orange-500 text-black text-[11px] font-black flex items-center justify-center">{i + 1}</span>
                </div>
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-black text-white text-sm truncate">{h.name || h.symbol || short(h.mint)}</span>
                    {h.symbol && <span className="text-xs font-bold text-emerald-200/55 shrink-0">${h.symbol}</span>}
                  </div>
                  <p className="text-[11px] font-black text-orange-300 flex items-center gap-1">
                    <Flame className="w-3 h-3" /> {h.callers} caller{h.callers === 1 ? "" : "s"}
                    {h.calls > h.callers ? ` · ${h.calls} calls` : ""}
                  </p>
                  {h.lastNote && <p className="text-[11px] text-fuchsia-200/80 truncate">“{h.lastNote}”</p>}
                  <div className="mt-auto flex items-center gap-2 text-[11px]">
                    {h.mcapNow > 0 && <span className="font-black text-emerald-300">{usd(h.mcapNow)}</span>}
                    {h.median != null && <span className={`font-black ${moveCls(h.median)}`}>{pct(h.median)} typical since call</span>}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCall(h, "buy");
                      }}
                      className="ml-auto px-2.5 py-1 rounded-md text-[11px] font-black text-white"
                      style={{ background: "#16c784" }}
                    >
                      Buy
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-emerald-200/40 leading-snug flex items-start gap-1.5">
        <Activity className="w-3.5 h-3.5 shrink-0 mt-px" />
        Calls are people&apos;s opinions, not advice. Results compare today&apos;s real price with the real price when each call was made. Opening a call makes its caller your inviter for 30 days.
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
