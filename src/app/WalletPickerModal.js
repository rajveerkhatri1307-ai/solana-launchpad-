"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { X, Search, ShieldCheck, Download, Smartphone, ChevronRight, Crown, Star, Zap, Loader2 } from "lucide-react";

// Popular Solana wallets. Installed ones appear automatically (Wallet Standard or adapters);
// the rest are offered as install links so visitors can see every option.
const CATALOG = [
  { name: "Phantom", url: "https://phantom.com/download", color: "#ab9ff2", tag: "Most popular" },
  { name: "Solflare", url: "https://solflare.com/download", color: "#fc7227", tag: "Popular" },
  { name: "Backpack", url: "https://backpack.app/downloads", color: "#e33e3f" },
  { name: "OKX Wallet", url: "https://www.okx.com/web3", color: "#111111" },
  { name: "Coinbase Wallet", url: "https://www.coinbase.com/wallet/downloads", color: "#0052ff" },
  { name: "Magic Eden", url: "https://wallet.magiceden.io", color: "#e42575" },
  { name: "Binance Wallet", url: "https://www.binance.com/en/web3wallet", color: "#f0b90b" },
  { name: "Glow", url: "https://glow.app", color: "#a855f7" },
  { name: "Exodus", url: "https://www.exodus.com/download", color: "#6b4cff" },
  { name: "Ledger", url: "https://www.ledger.com/ledger-live", color: "#333333" },
  { name: "Coin98", url: "https://coin98.com/wallet", color: "#d9b432" },
  { name: "SafePal", url: "https://www.safepal.com/download", color: "#4a21ef" },
  { name: "TokenPocket", url: "https://www.tokenpocket.pro/en/download/app", color: "#2980fe" },
  { name: "Nightly", url: "https://nightly.app/download", color: "#6067f9" },
  { name: "MathWallet", url: "https://mathwallet.org", color: "#000000" },
];

// Recommended for India: wallets where you can buy crypto inside the app and pay with UPI
// (Google Pay, PhonePe, Paytm or any UPI app) through their payment partners. KYC needed.
const RECOMMENDED = [
  { name: "Trust", url: "https://trustwallet.com/download", guide: "https://trustwallet.com/blog/announcements/local-payment-methods", color: "#0500ff", note: "Buy crypto in the app with UPI or IMPS" },
  { name: "Bitget Wallet", url: "https://web3.bitget.com/en/wallet-download", guide: "https://web3.bitget.com/en/academy/how-to-buy-usdt-in-india", color: "#00f0ff", note: "Buy crypto in the app with UPI" },
  { name: "Zengo", url: "https://zengo.com", guide: "https://zengo.com/buy/solana-sol/buy-sol-with-upi/", color: "#1f2a44", note: "Buy SOL in the app with UPI" },
];
const UPI_WALLETS = new Set(RECOMMENDED.map((r) => r.name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/wallet$/, "")));

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/wallet$/, "");

function Avatar({ icon, name, color, size = 32 }) {
  if (icon)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={icon} alt="" width={size} height={size} className="rounded-xl shrink-0" style={{ width: size, height: size }} />;
  return (
    <span className="rounded-xl shrink-0 grid place-items-center font-black text-white text-sm" style={{ width: size, height: size, background: color || "#10b981" }}>
      {name.slice(0, 1)}
    </span>
  );
}

export default function WalletPickerModal({ open, onClose }) {
  const { wallets, select, connect, connecting, connected, wallet: current } = useWallet();
  const [q, setQ] = useState("");
  const [pending, setPending] = useState("");
  const [err, setErr] = useState("");
  const [lastUsed, setLastUsed] = useState("");
  const wasConnecting = useRef(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  }, []);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setErr("");
    setPending("");
    // the wallet this browser used last (the adapter remembers it for auto-connect)
    try {
      const v = JSON.parse(localStorage.getItem("walletName") || "null");
      setLastUsed(typeof v === "string" ? v : "");
    } catch {
      setLastUsed("");
    }
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  const { ready, others, recommended } = useMemo(() => {
    const seen = new Set();
    const readyList = [];
    for (const w of wallets) {
      const st = w.readyState;
      if (st !== WalletReadyState.Installed && st !== WalletReadyState.Loadable) continue;
      const k = norm(w.adapter.name);
      if (seen.has(k) || UPI_WALLETS.has(k)) continue;
      seen.add(k);
      readyList.push({ name: w.adapter.name, icon: w.adapter.icon, installed: st === WalletReadyState.Installed, adapterName: w.adapter.name });
    }
    readyList.sort((a, b) => Number(b.installed) - Number(a.installed));
    const iconFor = (n) => wallets.find((w) => norm(w.adapter.name) === norm(n))?.adapter.icon;
    const rest = CATALOG.filter((c) => !seen.has(norm(c.name))).map((c) => ({ ...c, icon: iconFor(c.name) }));
    const recommended = RECOMMENDED.map((r) => {
      const w = wallets.find((x) => norm(x.adapter.name) === norm(r.name));
      const st = w?.readyState;
      return { ...r, icon: w?.adapter.icon, adapterName: w?.adapter.name, ready: st === WalletReadyState.Installed || st === WalletReadyState.Loadable };
    });
    return { ready: readyList, others: rest, recommended };
  }, [wallets]);

  const match = (n) => !q.trim() || n.toLowerCase().includes(q.trim().toLowerCase());
  const readyShown = ready.filter((w) => match(w.name));
  const othersShown = others.filter((w) => match(w.name));
  const recShown = recommended.filter((w) => match(w.name));
  const hasInstalled = ready.some((w) => w.installed);

  // One click connects: selecting a wallet starts the connection straight away (autoConnect), and
  // picking the wallet that is already selected but not connected asks it to connect again.
  // The window stays open while the wallet asks for approval, then closes once connected.
  const pick = (name) => {
    if (!name) return;
    setErr("");
    setPending(name);
    if (current?.adapter.name === name && !connected) {
      connect().catch((e) => setErr(e?.message || "Connection was cancelled. Try again."));
    } else {
      select(name);
    }
  };

  useEffect(() => {
    if (!open || !pending) return;
    if (connected && current?.adapter.name === pending) {
      setPending("");
      onClose();
      return;
    }
    if (connecting) wasConnecting.current = true;
    else if (wasConnecting.current) {
      wasConnecting.current = false;
      if (!connected) setErr("Connection was cancelled or failed. Tap the wallet to try again.");
    }
  }, [open, pending, connecting, connected, current, onClose]);

  // Quick connect: the wallet used last time if it's still here, else the only detected wallet
  const quick = useMemo(() => {
    const all = [...ready, ...recommended.filter((r) => r.ready).map((r) => ({ name: r.name, icon: r.icon, adapterName: r.adapterName, installed: true }))];
    const last = lastUsed && all.find((w) => w.adapterName === lastUsed);
    if (last) return { ...last, why: "Last used" };
    const installed = all.filter((w) => w.installed);
    return installed.length === 1 ? { ...installed[0], why: "Detected" } : null;
  }, [ready, recommended, lastUsed]);

  const here = typeof window !== "undefined" ? window.location.href : "";
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const deepLinks = [
    { name: "Phantom", color: "#ab9ff2", href: `https://phantom.app/ul/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(origin)}` },
    { name: "Solflare", color: "#fc7227", href: `https://solflare.com/ul/v1/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(origin)}` },
  ];

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Connect a wallet">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-[400px] max-h-[90vh] sm:max-h-[82vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-emerald-500/25 bg-gradient-to-b from-[#07140e] to-[#030806] shadow-[0_0_60px_rgba(16,185,129,0.18)]">
        <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-48 rounded-full bg-emerald-500/20 blur-3xl" />

        {/* header */}
        <div className="relative px-4 pt-4 pb-2.5">
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 w-7 h-7 grid place-items-center rounded-full bg-white/5 hover:bg-white/10 text-emerald-100/70 hover:text-white">
            <X className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl grid place-items-center bg-emerald-500/15 border border-emerald-500/30">
              <Crown className="w-4 h-4 text-emerald-400" />
            </span>
            <div>
              <h2 className="text-white font-black text-base leading-tight">Connect a wallet</h2>
              <p className="text-[11px] text-emerald-200/60">Choose how you want to connect to CreateCrypto</p>
            </div>
          </div>
          {ready.length + others.length > 6 && (
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-black/40 border border-emerald-900/70 px-3 h-9 focus-within:border-emerald-500/60">
              <Search className="w-4 h-4 text-emerald-200/40" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search wallets" className="flex-1 bg-transparent outline-none text-sm text-white placeholder:text-emerald-200/30" />
            </div>
          )}
        </div>

        <div className="relative overflow-y-auto px-4 pb-3 space-y-3">
          {/* quick connect */}
          {quick && !q && (
            <button
              type="button"
              onClick={() => pick(quick.adapterName)}
              className="w-full flex items-center gap-3 rounded-2xl px-3 py-2.5 border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-left"
            >
              <Avatar icon={quick.icon} name={quick.name} />
              <span className="flex-1 min-w-0">
                <span className="block text-white font-black text-sm truncate">Continue with {quick.name}</span>
                <span className="block text-[10px] text-emerald-200/60">{quick.why} · one click</span>
              </span>
              {connecting && pending === quick.adapterName ? (
                <Loader2 className="w-4 h-4 text-emerald-300 animate-spin" />
              ) : (
                <Zap className="w-4 h-4 text-emerald-300" />
              )}
            </button>
          )}
          {err && <p className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">{err}</p>}
          {/* recommended: pay with UPI */}
          {recShown.length > 0 && (
            <section>
              <p className="text-[10px] font-black tracking-widest text-orange-300 uppercase mb-1 flex items-center gap-1">
                <Star className="w-3 h-3 fill-orange-300" /> Recommended · Pay with UPI
              </p>
              <div className="flex flex-wrap items-center gap-1 mb-2">
                {["Google Pay", "PhonePe", "Paytm", "Any UPI app"].map((u) => (
                  <span key={u} className="text-[9px] font-bold text-orange-100/80 bg-orange-500/10 border border-orange-400/25 rounded-full px-2 py-0.5">
                    {u}
                  </span>
                ))}
              </div>
              <div className="space-y-1">
                {recShown.map((w) => (
                  <div key={w.name} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 border border-orange-400/30 bg-gradient-to-r from-orange-500/[0.10] to-emerald-500/[0.06]">
                    <Avatar icon={w.icon} name={w.name} color={w.color} />
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-1.5 text-white font-bold text-sm">
                        {w.name}
                        <span className="text-[8px] font-black text-orange-200 bg-orange-500/20 border border-orange-400/40 rounded px-1">UPI</span>
                      </span>
                      <a href={w.guide} target="_blank" rel="noreferrer" className="block text-[10px] text-orange-100/60 hover:text-orange-100 truncate">
                        {w.note} · how-to
                      </a>
                    </span>
                    {w.ready ? (
                      <button type="button" onClick={() => pick(w.adapterName)} className="shrink-0 text-[11px] font-black text-black bg-emerald-400 hover:bg-emerald-300 rounded-lg px-3 py-1.5">
                        {connecting && pending === w.adapterName ? "Connecting..." : "Connect"}
                      </button>
                    ) : (
                      <a href={w.url} target="_blank" rel="noreferrer" className="shrink-0 inline-flex items-center gap-1 text-[11px] font-black text-black bg-orange-300 hover:bg-orange-200 rounded-lg px-3 py-1.5">
                        <Download className="w-3 h-3" /> Get
                      </a>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-[9px] text-emerald-100/40 mt-1.5 leading-relaxed">Payments run through the wallet's partners and need KYC. Some banks limit UPI payments for crypto.</p>
            </section>
          )}

          {/* ready wallets */}
          {readyShown.length > 0 && (
            <section>
              <p className="text-[10px] font-black tracking-widest text-emerald-400/80 uppercase mb-2">{hasInstalled ? "Detected on this device" : "Available"}</p>
              <div className="space-y-1">
                {readyShown.map((w) => {
                  const active = current?.adapter.name === w.name;
                  return (
                    <button
                      key={w.name}
                      type="button"
                      onClick={() => pick(w.adapterName)}
                      className={`group w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 border transition-all text-left ${
                        active ? "border-emerald-400/70 bg-emerald-500/15" : "border-emerald-900/60 bg-white/[0.03] hover:border-emerald-500/60 hover:bg-emerald-500/10"
                      }`}
                    >
                      <Avatar icon={w.icon} name={w.name} />
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-1.5 text-white font-bold text-sm truncate">
                          {w.name}
                        </span>
                        <span className="block text-[10px] text-emerald-200/50">{w.installed ? "Ready to connect" : "Connect with the app"}</span>
                      </span>
                      {connecting && pending === w.adapterName ? (
                        <Loader2 className="w-4 h-4 text-emerald-300 animate-spin" />
                      ) : w.installed ? (
                        <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-2 py-0.5">Detected</span>
                      ) : null}
                      <ChevronRight className="w-4 h-4 text-emerald-200/30 group-hover:text-emerald-300" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* phone without an installed wallet: open the site inside a wallet app */}
          {isMobile && !hasInstalled && !q && (
            <section>
              <p className="text-[10px] font-black tracking-widest text-emerald-400/80 uppercase mb-2 flex items-center gap-1">
                <Smartphone className="w-3 h-3" /> On your phone
              </p>
              <div className="grid grid-cols-2 gap-2">
                {deepLinks.map((d) => (
                  <a key={d.name} href={d.href} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 border border-emerald-900/60 bg-white/[0.03] hover:border-emerald-500/60">
                    <Avatar icon={ready.concat(others).find((w) => w.name === d.name)?.icon} name={d.name} color={d.color} size={28} />
                    <span className="text-[11px] font-bold text-white leading-tight">Open in {d.name}</span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* everything else */}
          {othersShown.length > 0 && (
            <section>
              <p className="text-[10px] font-black tracking-widest text-emerald-200/50 uppercase mb-2">{readyShown.length ? "More wallets" : "Get a wallet"}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {othersShown.map((w) => (
                  <a
                    key={w.name}
                    href={w.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex items-center gap-2 rounded-xl px-2.5 py-2 border border-emerald-900/50 bg-white/[0.02] hover:border-emerald-500/50 hover:bg-emerald-500/5"
                  >
                    <Avatar icon={w.icon} name={w.name} color={w.color} size={26} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[12px] font-bold text-white truncate">{w.name}</span>
                      <span className="block text-[9px] text-emerald-200/40">{w.tag || "Install"}</span>
                    </span>
                    <Download className="w-3.5 h-3.5 text-emerald-200/30 group-hover:text-emerald-300 shrink-0" />
                  </a>
                ))}
              </div>
            </section>
          )}

          {readyShown.length + othersShown.length === 0 && <p className="text-center text-xs text-emerald-200/50 py-6">No wallet named “{q}”.</p>}
        </div>

        {/* footer */}
        <div className="relative border-t border-emerald-900/50 px-4 py-2.5 bg-black/30">
          <p className="flex items-start gap-2 text-[10px] text-emerald-200/50 leading-relaxed">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-px" />
            <span>
              CreateCrypto never sees your seed phrase or private key. Every transaction is shown in your wallet for you to approve.
              {!hasInstalled && !isMobile && (
                <>
                  {" "}New to Solana?{" "}
                  <a href="https://phantom.com/download" target="_blank" rel="noreferrer" className="text-emerald-400 font-bold hover:text-white">
                    Get Phantom
                  </a>
                  .
                </>
              )}
            </span>
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
