"use client";

import React, { useEffect, useState } from "react";
import { Users, CheckCircle2, Circle, Megaphone, Link2, Image as ImageIcon, Send, Pin } from "lucide-react";
import { PublicKey } from "@solana/web3.js";
import { REF_SHARE_BPS } from "./referral";

// "Get your first 10 buyers": a checklist on the creator's coin page. The buyer count is real: wallets
// holding the coin (/api/analyzer top holders), not counting the creator or program accounts (the curve's vault).
// Steps tick themselves when used and are kept per coin in this browser.

const GOAL = 10;

export default function FirstBuyersKit({ mint, creator, symbol, pageUrl, shareText, onShareCard, onCopyLink }) {
  const [buyers, setBuyers] = useState(null);
  const [done, setDone] = useState({});
  const key = `pr_first10_v1:${mint}`;

  useEffect(() => {
    try {
      setDone(JSON.parse(localStorage.getItem(key) || "{}") || {});
    } catch {}
  }, [key]);

  useEffect(() => {
    let off = false;
    const load = async () => {
      try {
        const d = await fetch(`/api/analyzer?mint=${mint}`, { cache: "no-store" }).then((r) => r.json());
        const list = Array.isArray(d?.holders) ? d.holders : null;
        if (!list || off) return;
        const n = list.filter((h) => {
          if (!h?.owner || h.owner === creator || !(Number(h.amount) > 0)) return false;
          try {
            return PublicKey.isOnCurve(new PublicKey(h.owner).toBytes());
          } catch {
            return false;
          }
        }).length;
        setBuyers({ n, capped: list.length >= 20 });
      } catch {}
    };
    load();
    const id = setInterval(load, 120_000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [mint, creator]);

  const mark = (id) => {
    const next = { ...done, [id]: Date.now() };
    setDone(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  };

  const enc = encodeURIComponent;
  const steps = [
    { id: "wa", icon: Send, title: "Send it to 3 WhatsApp groups", sub: "Friends and family groups bring the first buyers. The link opens your coin with a preview card.", href: `https://wa.me/?text=${enc(`${shareText} ${pageUrl}`)}`, cta: "Open WhatsApp" },
    { id: "tg", icon: Send, title: "Post in your Telegram groups", sub: "Crypto groups you are already in. Say why you made it, no profit promises.", href: `https://t.me/share/url?url=${enc(pageUrl)}&text=${enc(shareText)}`, cta: "Open Telegram" },
    { id: "x", icon: Send, title: "Post it on X and pin the post", sub: `Use $${symbol || "TICKER"} and the share picture. A pinned post keeps working.`, href: `https://x.com/intent/post?text=${enc(shareText)}&url=${enc(pageUrl)}`, cta: "Post on X" },
    { id: "pic", icon: ImageIcon, title: "Share the coin picture (Instagram story, status)", sub: "A picture with your logo and live market cap gets more taps than a bare link.", run: onShareCard, cta: "Share picture" },
    { id: "call", icon: Megaphone, title: "Call it on CreateCrypto", sub: "Your call goes to everyone who follows you and is scored on the real price.", href: `/?hub=callouts&call=${mint}`, cta: "Call it", same: true },
    { id: "pin", icon: Pin, title: "Pin the link in your own community", sub: "Your Telegram channel, Discord, YouTube or Instagram bio.", run: onCopyLink, cta: "Copy link" },
    { id: "ref", icon: Link2, title: "Ask 3 friends to share your link", sub: REF_SHARE_BPS > 0 ? `Anyone can earn ${(REF_SHARE_BPS / 100).toFixed(2)}% of the trades their own link brings: tell them to open the coin and share it from there.` : "More people sharing means more buyers. Trading on CreateCrypto is free (0% brokerage), so it is an easy ask.", run: onCopyLink, cta: "Copy link" },
  ];

  const n = buyers?.n ?? null;
  const reached = n != null && n >= GOAL;
  const doneCount = steps.filter((s) => done[s.id]).length;

  return (
    <div className="bg-gradient-to-br from-fuchsia-500/[0.07] via-[#08130e] to-emerald-500/[0.06] border border-fuchsia-500/30 rounded-2xl p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="font-black text-white flex items-center gap-1.5">
            <Users className="w-4 h-4 text-fuchsia-300" /> {reached ? "First 10 buyers reached" : "Get your first 10 buyers"}
          </div>
          <p className="text-[11px] text-emerald-200/60">Coins that reach 10 real buyers in their first hour are the ones traders notice. Do these once, today.</p>
        </div>
        <div className="text-right">
          <div className="text-2xl font-black text-white leading-none">
            {n == null ? "…" : buyers.capped && n >= 19 ? "20+" : n}
            <span className="text-sm text-emerald-200/50">/{GOAL}</span>
          </div>
          <div className="text-[10px] text-emerald-200/50">buyers (wallets holding it, not you)</div>
        </div>
      </div>
      <div className="h-2 rounded-full bg-[#040a07] overflow-hidden">
        <div className="h-full bg-gradient-to-r from-fuchsia-500 to-emerald-400" style={{ width: `${Math.min(100, ((n || 0) / GOAL) * 100)}%` }} />
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        {steps.map((s) => {
          const ok = Boolean(done[s.id]);
          const cls = `shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-black ${ok ? "bg-[#040a07] border border-emerald-800 text-emerald-300" : "bg-fuchsia-500 text-black hover:bg-fuchsia-400"}`;
          return (
            <div key={s.id} className={`flex items-start gap-2 p-2 rounded-xl border ${ok ? "border-emerald-700/50 bg-emerald-500/[0.05]" : "border-emerald-900/60 bg-[#040a07]"}`}>
              {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" /> : <Circle className="w-4 h-4 text-emerald-200/30 shrink-0 mt-0.5" />}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-black text-white flex items-center gap-1">
                  <s.icon className="w-3 h-3 text-fuchsia-300 shrink-0" /> {s.title}
                </div>
                <div className="text-[10.5px] text-emerald-200/55">{s.sub}</div>
              </div>
              {s.href ? (
                <a href={s.href} target={s.same ? undefined : "_blank"} rel="noreferrer" onClick={() => mark(s.id)} className={cls}>
                  {ok ? "Again" : s.cta}
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    s.run?.();
                    mark(s.id);
                  }}
                  className={cls}
                >
                  {ok ? "Again" : s.cta}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-emerald-200/45">
        {doneCount}/{steps.length} steps done. Never promise profits or pay people to buy: real buyers who believe in the coin are the ones who stay.
      </p>
    </div>
  );
}
