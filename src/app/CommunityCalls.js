"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Megaphone, Trophy, Users, Bell, BellOff, UserPlus, UserCheck, Clock, Share2, Copy, Check, Send } from "lucide-react";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { offerRef, refLink, REF_SHARE_BPS } from "./referral";

// Community callouts: anyone calls a coin with their own wallet (a tiny on-chain message, no payment),
// one call every 6 hours. Calls, the price at each call and the caller leaderboard come from /api/calls,
// which reads them from the chain. Visitors follow callers (this browser) and get alerts for their new calls.
// Opening a call makes its caller this visitor's referrer (first wins): callers earn 0.10% of the trades they bring.

const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const FOLLOW_KEY = "pr_follow_v1";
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

function readFollows() {
  try {
    const v = JSON.parse(localStorage.getItem(FOLLOW_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function Caller({ wallet, follows, onFollow, me }) {
  const on = follows.includes(wallet);
  return (
    <span className="inline-flex items-center gap-1 min-w-0">
      <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ background: `hsl(${hue(wallet)} 70% 55%)` }} />
      <span className="font-mono text-[11px] text-white/80 truncate">{wallet === me ? "You" : short(wallet)}</span>
      {wallet !== me && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFollow(wallet);
          }}
          title={on ? "Unfollow" : "Follow: get an alert for this caller's new calls"}
          className={`shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black ${on ? "bg-emerald-500/20 text-emerald-300" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}
        >
          {on ? <UserCheck className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />} {on ? "Following" : "Follow"}
        </button>
      )}
    </span>
  );
}

export default function CommunityCalls({ onChart }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const me = publicKey?.toBase58() || "";
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("latest");
  const [follows, setFollows] = useState([]);
  const [alerts, setAlerts] = useState(false);
  const [ca, setCa] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState("");
  const [, tick] = useState(0);
  const seen = useRef(null);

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
    // A link like ?hub=callouts&call=<mint> (from a creator's checklist) fills the form
    const pre = new URLSearchParams(window.location.search).get("call");
    if (pre && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pre)) setCa(pre);
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => load(), 30_000);
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => {
      clearInterval(id);
      clearInterval(t);
    };
  }, [load]);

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

  const waitMs = data?.nextCallAt ? data.nextCallAt - Date.now() : 0;

  const call = async (e) => {
    e.preventDefault();
    setMsg("");
    if (!publicKey) return setVisible(true);
    if (waitMs > 0) return setMsg(`One call every ${data?.gapHours || 6} hours. You can call again in ${left(waitMs)}.`);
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
      await load(true);
      setTimeout(() => load(true), 6000);
    } catch (err) {
      setMsg(/reject|cancel/i.test(String(err?.message)) ? "Cancelled in the wallet." : `Couldn't post the call: ${String(err?.message || err).slice(0, 120)}`);
    } finally {
      setBusy("");
    }
  };

  const openCall = (c) => {
    offerRef(c.wallet);
    onChart?.({ chainId: "solana", pairAddress: c.mint, baseToken: { address: c.mint, name: c.name || c.symbol || "Solana Token", symbol: c.symbol || "SPL" }, priceUsd: c.priceNow ? String(c.priceNow) : undefined, marketCap: c.mcapNow || undefined, info: { imageUrl: c.icon || "" } });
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

  const calls = useMemo(() => {
    const all = data?.calls || [];
    return tab === "following" ? all.filter((c) => follows.includes(c.wallet)) : tab === "mine" ? all.filter((c) => c.wallet === me) : all;
  }, [data, tab, follows, me]);

  const TABS = [
    { id: "latest", label: "Latest calls", icon: Megaphone },
    { id: "following", label: `Following${follows.length ? ` (${follows.length})` : ""}`, icon: Users },
    { id: "leaders", label: "Top callers", icon: Trophy },
    ...(me ? [{ id: "mine", label: "My calls", icon: UserCheck }] : []),
  ];

  return (
    <section className="space-y-3 bg-gradient-to-br from-fuchsia-500/[0.06] via-[#040a07] to-emerald-500/[0.05] border border-fuchsia-500/25 rounded-2xl p-3 sm:p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="inline-flex items-center gap-2 font-black text-lg sm:text-xl text-white">
            <Megaphone className="w-5 h-5 text-fuchsia-300" /> Community calls
          </h2>
          <p className="text-[11.5px] text-emerald-100/55">
            Call a coin with your wallet (one call every {data?.gapHours || 6} hours). Every call is on-chain and scored on the real price since. Callers earn{" "}
            {(REF_SHARE_BPS / 100).toFixed(2)}% of the trades their calls bring.
          </p>
        </div>
        <button type="button" onClick={toggleAlerts} title="Browser alerts when someone you follow calls a coin (while CreateCrypto is open)" className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black ${alerts ? "bg-fuchsia-500 text-black" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/80 hover:text-white"}`}>
          {alerts ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />} {alerts ? "Alerts on" : "Alerts for people I follow"}
        </button>
      </div>

      <form onSubmit={call} className="flex flex-col sm:flex-row gap-2 bg-[#08130e] border border-emerald-900/70 rounded-xl p-2">
        <input value={ca} onChange={(e) => setCa(e.target.value)} placeholder="Coin address to call" className="sm:flex-[3] min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-fuchsia-400 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none" />
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="Why? (e.g. strong community, dev active)" className="sm:flex-[2] min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-fuchsia-400 rounded-lg px-3 py-2 text-xs text-white outline-none" />
        <button type="submit" disabled={!!busy} className="inline-flex items-center justify-center gap-1.5 bg-fuchsia-500 hover:bg-fuchsia-400 text-black font-black text-xs px-4 py-2 rounded-lg shrink-0 disabled:opacity-50">
          <Send className="w-3.5 h-3.5" /> {busy || (!publicKey ? "Connect wallet to call" : waitMs > 0 ? `Next call in ${left(waitMs)}` : "Call it")}
        </button>
      </form>
      {msg && <div className="text-xs text-fuchsia-200/90 -mt-1">{msg}</div>}

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-black whitespace-nowrap ${tab === t.id ? "bg-fuchsia-500 text-black" : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "leaders" ? (
        <div className="overflow-x-auto">
          {!(data?.leaders || []).length ? (
            <div className="text-xs text-emerald-200/50 text-center py-8">No scored calls yet. A call is judged 15 minutes after it is made.</div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-emerald-200/50 text-left">
                  <th className="py-1.5 pr-2">#</th>
                  <th className="py-1.5 pr-2">Caller</th>
                  <th className="py-1.5 pr-2 text-right">Calls</th>
                  <th className="py-1.5 pr-2 text-right">Win rate</th>
                  <th className="py-1.5 pr-2 text-right">Typical move</th>
                  <th className="py-1.5 text-right">Best call</th>
                </tr>
              </thead>
              <tbody>
                {data.leaders.map((l, i) => (
                  <tr key={l.wallet} className="border-t border-emerald-900/40">
                    <td className="py-2 pr-2 font-black text-amber-300">{i + 1}</td>
                    <td className="py-2 pr-2">
                      <Caller wallet={l.wallet} follows={follows} onFollow={toggleFollow} me={me} />
                      {l.calls < 3 && <span className="ml-1 text-[9px] text-emerald-200/40">new</span>}
                    </td>
                    <td className="py-2 pr-2 text-right text-white">{l.calls}</td>
                    <td className="py-2 pr-2 text-right text-white">{Math.round((l.wins / l.calls) * 100)}%</td>
                    <td className={`py-2 pr-2 text-right font-black ${l.median >= 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(l.median)}</td>
                    <td className={`py-2 text-right font-black ${l.best.move >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {l.best.symbol ? `$${l.best.symbol} ` : ""}
                      {pct(l.best.move)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-[10.5px] text-emerald-200/40 mt-2">Ranked by the typical (median) move since call of each caller&apos;s calls in the last 30 days; callers with 3+ judged calls come first. Real prices only.</p>
        </div>
      ) : (
        <>
          {!data && <div className="text-xs text-emerald-200/50 text-center py-8">Loading calls…</div>}
          {data && calls.length === 0 && (
            <div className="text-xs text-emerald-200/50 text-center py-8">
              {tab === "following" ? "Follow callers from Latest calls or Top callers to see their calls here." : tab === "mine" ? "Your calls appear here, scored on the real price since." : "No calls yet. Be the first to call a coin."}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {calls.map((c) => (
              <div key={c.sig} onClick={() => openCall(c)} className="flex gap-3 p-2.5 rounded-xl bg-[#040a07] border border-fuchsia-500/25 hover:border-fuchsia-400/60 cursor-pointer">
                <TokenLogo src={c.icon} mint={c.mint} symbol={c.symbol} sizeClass="w-16 h-16 sm:w-20 sm:h-20 rounded-lg text-base shrink-0" />
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-black text-white text-sm truncate">{c.name || c.symbol || short(c.mint)}</span>
                    {c.symbol && <span className="text-xs font-bold text-emerald-200/60 shrink-0">(${c.symbol})</span>}
                  </div>
                  <Caller wallet={c.wallet} follows={follows} onFollow={toggleFollow} me={me} />
                  {c.note && <div className="text-[11px] font-bold text-fuchsia-200/90 truncate">“{c.note}”</div>}
                  <div className="flex items-center gap-1 text-[11px] text-emerald-100/50 min-w-0">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      called {ago(c.at)} ago{c.priceAt > 0 ? ` at ${formatExactPrice(c.priceAt)}` : ""}
                    </span>
                  </div>
                  <div className="mt-auto pt-1 flex items-center gap-1.5 text-[11px] whitespace-nowrap">
                    {c.mcapNow > 0 && <span className="font-black text-emerald-400">{usd(c.mcapNow)}</span>}
                    {c.move != null ? (
                      <span className={`font-black px-1.5 rounded ${c.move >= 0 ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>{pct(c.move)} since call</span>
                    ) : (
                      <span className="text-emerald-200/40">result pending</span>
                    )}
                    <span className="ml-auto flex gap-1 shrink-0">
                      <button
                        type="button"
                        title="Copy address"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard?.writeText(c.mint);
                          setCopied(c.mint);
                          setTimeout(() => setCopied(""), 1500);
                        }}
                        className="px-1.5 py-0.5 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300 font-bold inline-flex items-center gap-0.5"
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
                        className="p-1 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300"
                      >
                        {copied === c.sig ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
                      </button>
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
