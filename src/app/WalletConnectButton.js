"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWallet } from "@solana/wallet-adapter-react";
import { Wallet, ExternalLink, LogOut, X } from "lucide-react";

const ELIGIBLE_WALLETS = [
  {
    name: "Phantom",
    adapterName: "Phantom",
    tag: "Recommended",
    bg: "#ab9ff2",
    badge: "👻",
    installUrl: "https://phantom.app",
    deepLink: (url) => `https://phantom.app{encodeURIComponent(url)}?ref=${encodeURIComponent(url)}`,
  },
  {
    name: "Solflare",
    adapterName: "Solflare",
    tag: "Solana Native",
    bg: "#fc7227",
    badge: "★",
    installUrl: "https://solflare.com",
    deepLink: (url) => `https://solflare.com{encodeURIComponent(url)}?ref=${encodeURIComponent(url)}`,
  },
  {
    name: "Backpack",
    adapterName: "Backpack",
    tag: "xNFT Wallet",
    bg: "#e33e3f",
    badge: "🎒",
    installUrl: "https://backpack.app",
    deepLink: (url) => `https://backpack.app{encodeURIComponent(url)}`,
  },
  {
    name: "Coinbase Wallet",
    adapterName: "Coinbase Wallet",
    tag: "Multi-Chain",
    bg: "#0052ff",
    badge: "◎",
    installUrl: "https://coinbase.com",
    deepLink: (url) => `https://cb-w.com{encodeURIComponent(url)}`,
  },
  {
    name: "Trust Wallet",
    adapterName: "Trust Wallet",
    tag: "Mobile & Web",
    bg: "#0500ff",
    badge: "🛡️",
    installUrl: "https://trustwallet.com",
    deepLink: (url) => `https://trustwallet.com{encodeURIComponent(url)}`,
  },
];

export default function WalletConnectButton() {
  const { publicKey, disconnect, connecting, wallets, select, connect } = useWallet();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [siteUrl, setSiteUrl] = useState("https://pump.royal");
  const autoTriedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") setSiteUrl(window.location.href);
  }, new Array());

  useEffect(() => {
    if (publicKey || connecting || autoTriedRef.current) return;
    if (typeof window !== "undefined" && localStorage.getItem("pumproyal_manual_disconnect") === "1") return;

    const installed = (wallets || new Array()).find((w) => w.readyState === "Installed");
    if (installed) {
      autoTriedRef.current = true;
      select(installed.adapter.name);
      const timer = setTimeout(() => {
        connect().catch(() => {});
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [publicKey, connecting, wallets, select, connect]);

  const handleWalletChoice = async (item) => {
    if (typeof window !== "undefined") localStorage.removeItem("pumproyal_manual_disconnect");
    const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const match = (wallets || new Array()).find(
      (w) => w.adapter.name.toLowerCase() === item.adapterName.toLowerCase()
    );

    if (match && match.readyState === "Installed") {
      try {
        select(match.adapter.name);
        setOpen(false);
        setTimeout(() => { connect().catch(() => {}); }, 120);
        return;
      } catch {}
    }

    if (isMobile) {
      window.location.href = item.deepLink(siteUrl);
    } else {
      window.open(item.installUrl, "_blank", "noopener,noreferrer");
    }
    setOpen(false);
  };

  const handleDisconnect = () => {
    if (typeof window !== "undefined") localStorage.setItem("pumproyal_manual_disconnect", "1");
    disconnect();
  };

  if (publicKey) {
    const addr = publicKey.toString();
    return (
      <div className="inline-flex items-center gap-1.5 bg-[#08130e] border border-emerald-500/50 rounded-xl px-2.5 py-1.5 text-xs">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span className="font-mono font-black text-emerald-300">
          {addr.slice(0, 4)}...{addr.slice(-4)}
        </span>
        <button
          type="button"
          onClick={handleDisconnect}
          title="Disconnect Wallet"
          className="p-1 text-gray-400 hover:text-red-400 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const modalNode =
    open && mounted
      ? createPortal(
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[999] bg-black/85 flex items-center justify-center p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl text-xs my-auto"
            >
              <div className="flex items-center justify-between px-4 py-3.5 bg-[#050d0a] border-b border-emerald-900/60">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-400" />
                  <h3 className="font-black text-sm text-white">Eligible Solana Wallets</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1 text-gray-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 space-y-2.5">
                <p className="text-[11px] text-emerald-200/70">
                  Choose an eligible wallet to connect with <b className="text-white">pump.royal</b>:
                </p>

                <div className="space-y-2">
                  {ELIGIBLE_WALLETS.map((w) => {
                    const installed = (wallets || new Array()).some(
                      (ad) =>
                        ad.adapter.name.toLowerCase() === w.adapterName.toLowerCase() &&
                        ad.readyState === "Installed"
                    );
                    return (
                      <button
                        key={w.name}
                        type="button"
                        onClick={() => handleWalletChoice(w)}
                        className="w-full bg-[#040a07] hover:bg-emerald-950/50 border border-emerald-800/70 hover:border-emerald-400/70 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left transition"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            style={{ backgroundColor: w.bg }}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-black text-sm shrink-0 shadow-sm"
                          >
                            {w.badge}
                          </div>
                          <div>
                            <p className="font-black text-white text-xs">{w.name}</p>
                            <span className="text-[10px] text-emerald-200/60 block">
                              {installed ? "Detected • Ready to Connect" : w.tag}
                            </span>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 shrink-0">
                          <span>{installed ? "Connect" : "Connect / Install"}</span>
                          <ExternalLink className="w-3 h-3" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3 py-2 rounded-xl shadow-md shadow-emerald-500/20 transition shrink-0"
      >
        <Wallet className="w-3.5 h-3.5" />
        <span>{connecting ? "Connecting..." : "Connect Wallet"}</span>
      </button>
      {modalNode}
    </>
  );
}
