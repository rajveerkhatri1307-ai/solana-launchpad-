"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWallet } from "@solana/wallet-adapter-react";
import { Wallet, ExternalLink, LogOut, X, Copy, Check } from "lucide-react";
import { ELIGIBLE_WALLETS } from "./walletList";

export default function WalletConnectButton() {
  const { publicKey, disconnect, connecting, wallets, select, connect } = useWallet();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [siteOrigin, setSiteOrigin] = useState("https://CreateCrypto");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const autoTriedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") setSiteOrigin(window.location.origin);
  }, new Array());

  // Direct Auto-Connect for Phantom/Solflare In-App Browser & Desktop Extensions
  useEffect(() => {
    if (publicKey || connecting || autoTriedRef.current) return;
    if (typeof window !== "undefined" && localStorage.getItem("pumproyal_manual_disconnect") === "1") return;

    const timer = setTimeout(async () => {
      if (autoTriedRef.current || typeof window === "undefined") return;
      const phantomObj = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
      const solflareObj = window.solflare?.isSolflare ? window.solflare : null;

      if (phantomObj) {
        autoTriedRef.current = true;
        try {
          await phantomObj.connect();
          select("Phantom");
          await connect();
        } catch {}
        return;
      }

      if (solflareObj) {
        autoTriedRef.current = true;
        try {
          await solflareObj.connect();
          select("Solflare");
          await connect();
        } catch {}
        return;
      }

      const installed = (wallets || new Array()).find((w) => w.readyState === "Installed");
      if (installed) {
        autoTriedRef.current = true;
        try {
          select(installed.adapter.name);
          await installed.adapter.connect();
        } catch {}
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [publicKey, connecting, wallets, select, connect]);

  const handleWalletChoice = async (item) => {
    if (typeof window !== "undefined") localStorage.removeItem("pumproyal_manual_disconnect");
    const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    // 1. Direct provider connection if inside wallet browser or extension is installed
    if (item.adapterName === "Phantom" && typeof window !== "undefined" && (window.phantom?.solana || window.solana?.isPhantom)) {
      try {
        const p = window.phantom?.solana || window.solana;
        await p.connect();
        select("Phantom");
        setOpen(false);
        await connect();
        return;
      } catch {}
    }

    const match = (wallets || new Array()).find((w) => w.adapter.name.toLowerCase() === item.adapterName.toLowerCase());
    if (match && match.readyState === "Installed") {
      try {
        select(match.adapter.name);
        setOpen(false);
        await match.adapter.connect();
        return;
      } catch {}
    }

    // 2. Native App URI scheme on mobile (bypasses ISP DNS blocks on phantom.app)
    if (isMobile) {
      setOpen(false);
      window.location.href = item.nativeUri(siteOrigin);
      return;
    }

    // 3. Desktop store fallback
    window.open(item.installUrl, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  if (publicKey) {
    const addr = publicKey.toString();
    return (
      <div className="inline-flex items-center gap-1.5 bg-[#08130e] border border-emerald-500/50 rounded-xl px-2.5 py-1.5 text-xs">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span className="font-mono font-black text-emerald-300">{addr.slice(0, 4)}...{addr.slice(-4)}</span>
        <button type="button" onClick={() => { localStorage.setItem("pumproyal_manual_disconnect", "1"); disconnect(); }} className="p-1 text-gray-400 hover:text-red-400">
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3 py-2 rounded-xl shadow-md shadow-emerald-500/20 shrink-0">
        <Wallet className="w-3.5 h-3.5" />
        <span>{connecting ? "Connecting..." : "Connect Wallet"}</span>
      </button>

      {open && mounted && createPortal(
        <div onClick={() => setOpen(false)} className="fixed inset-0 z-[999] bg-black/85 flex items-center justify-center p-4 overflow-y-auto">
          <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl text-xs my-auto">
            <div className="flex items-center justify-between px-4 py-3.5 bg-[#050d0a] border-b border-emerald-900/60">
              <div className="flex items-center gap-2"><Wallet className="w-4 h-4 text-emerald-400" /><h3 className="font-black text-sm text-white">Eligible Solana Wallets</h3></div>
              <button type="button" onClick={() => setOpen(false)} className="p-1 text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 space-y-2.5">
              <p className="text-[11px] text-emerald-200/70">Choose an eligible wallet to connect with <b className="text-white">CreateCrypto</b>:</p>
              <div className="space-y-2">
                {ELIGIBLE_WALLETS.map((w) => {
                  const installed = (wallets || new Array()).some((ad) => ad.adapter.name.toLowerCase() === w.adapterName.toLowerCase() && ad.readyState === "Installed");
                  return (
                    <button key={w.name} type="button" onClick={() => handleWalletChoice(w)} className="w-full bg-[#040a07] hover:bg-emerald-950/50 border border-emerald-800/70 hover:border-emerald-400/70 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left transition">
                      <div className="flex items-center gap-3">
                        <div style={{ backgroundColor: w.bg }} className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-black text-sm shrink-0">{w.badge}</div>
                        <div><p className="font-black text-white text-xs">{w.name}</p><span className="text-[10px] text-emerald-200/60 block">{installed ? "Detected • Ready to Connect" : w.tag}</span></div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 shrink-0"><span>{installed ? "Connect" : "Open App"}</span><ExternalLink className="w-3 h-3" /></span>
                    </button>
                  );
                })}
              </div>
              <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 flex items-center justify-between gap-2">
                <span className="text-[10px] text-emerald-200/70">Or copy URL &amp; open inside Phantom&apos;s 🌐 browser tab:</span>
                <button type="button" onClick={() => { navigator.clipboard.writeText(siteOrigin); setCopiedUrl(true); setTimeout(() => setCopiedUrl(false), 2000); }} className="inline-flex items-center gap-1 bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-black text-[10px] px-2.5 py-1.5 rounded-lg shrink-0">
                  {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}<span>{copiedUrl ? "Copied!" : "Copy URL"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
