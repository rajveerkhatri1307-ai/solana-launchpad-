"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useWallet } from "@solana/wallet-adapter-react";
import { Wallet, X, CheckCircle2, ExternalLink, LogOut } from "lucide-react";

function WalletBadge({ name }) {
  if (name === "Phantom") {
    return (
      <div className="w-8 h-8 rounded-lg bg-[#AB9FF2] flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white">
          <path d="M12 3C7.2 3 3.5 6.8 3.5 11.7c0 3.7 1.8 6.8 4.4 8.3.9.5 1.8-.3 1.7-1.3-.1-.7.4-1.2 1-1.1.9.2 1.9.2 2.8 0 .6-.1 1.1.4 1 1.1-.1 1 .8 1.8 1.7 1.3 2.6-1.5 4.4-4.6 4.4-8.3C20.5 6.8 16.8 3 12 3zm-2.5 8.5a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6zm5 0a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6z" />
        </svg>
      </div>
    );
  }
  if (name === "Solflare") {
    return (
      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#FC7226] to-[#FFAE33] flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white">
          <path d="M12 2.5 14.6 9l6.9.4-5.3 4.4 1.7 6.7L12 16.8l-5.9 3.7 1.7-6.7-5.3-4.4L9.4 9 12 2.5z" />
        </svg>
      </div>
    );
  }
  if (name === "Backpack") {
    return (
      <div className="w-8 h-8 rounded-lg bg-[#E33E3F] flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white">
          <path d="M9 5.5V4a3 3 0 0 1 6 0v1.5h1.5A2.5 2.5 0 0 1 19 8v10a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18V8a2.5 2.5 0 0 1 2.5-2.5H9zm2-1.5v1.5h2V4a1 1 0 0 0-2 0zm-2 9v3h6v-3H9z" />
        </svg>
      </div>
    );
  }
  if (name === "Coinbase Wallet") {
    return (
      <div className="w-8 h-8 rounded-lg bg-[#0052FF] flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-white">
          <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-2.2 6.8h4.4a.8.8 0 0 1 .8.8v2.8a.8.8 0 0 1-.8.8H9.8a.8.8 0 0 1-.8-.8v-2.8a.8.8 0 0 1 .8-.8z" />
        </svg>
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-lg bg-[#0500FF] flex items-center justify-center shrink-0">
      <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-white stroke-2">
        <path d="M12 3.5 19 6.5v5.2c0 4.6-3 7.7-7 8.8-4-1.1-7-4.2-7-8.8V6.5l7-3z" />
      </svg>
    </div>
  );
}

const ELIGIBLE_WALLETS = [
  { name: "Phantom", tag: "Recommended", url: "https://phantom.app" },
  { name: "Solflare", tag: "Solana Native", url: "https://solflare.com" },
  { name: "Backpack", tag: "xNFT Wallet", url: "https://backpack.app" },
  { name: "Coinbase Wallet", tag: "Multi-Chain", url: "https://coinbase.com" },
  { name: "Trust Wallet", tag: "Mobile & Web", url: "https://trustwallet.com" },
];

export default function ConnectWalletButton() {
  const { wallets, select, connect, disconnect, publicKey, connected } = useWallet();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, new Array());

  const addr = publicKey ? publicKey.toString() : "";

  const handlePick = async (item) => {
    const found = wallets.find((w) => w.adapter.name.toLowerCase().includes(item.name.toLowerCase()));
    if (found) {
      try {
        select(found.adapter.name);
        await connect();
        setOpen(false);
        return;
      } catch {}
    }
    window.open(item.url, "_blank", "noreferrer");
  };

  if (connected && addr) {
    return (
      <button
        type="button"
        onClick={() => disconnect()}
        title="Click to Disconnect Wallet"
        className="inline-flex items-center gap-1.5 bg-emerald-500/15 hover:bg-red-500/20 border border-emerald-500/50 hover:border-red-400 text-emerald-300 hover:text-red-300 font-black text-[11px] px-3 py-1.5 rounded-lg transition"
      >
        <Wallet className="w-3.5 h-3.5 text-emerald-400" />
        <span>{addr.slice(0, 4)}...{addr.slice(-4)}</span>
        <LogOut className="w-3 h-3 opacity-70" />
      </button>
    );
  }

  const modal = open && mounted
    ? createPortal(
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-sm p-5 space-y-3 shadow-2xl text-xs my-auto"
          >
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-2.5">
              <h3 className="font-black text-sm text-white flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-emerald-400" /> Eligible Solana Wallets
              </h3>
              <button type="button" onClick={() => setOpen(false)} className="text-gray-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-[11px] text-emerald-100/70">
              Choose an eligible wallet to connect with <b className="text-white">CreateCrypto</b>:
            </p>

            <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-0.5">
              {ELIGIBLE_WALLETS.map((w) => {
                const isDetected = wallets.some(
                  (installed) =>
                    installed.adapter.name.toLowerCase().includes(w.name.toLowerCase()) &&
                    installed.readyState === "Installed"
                );
                return (
                  <button
                    key={w.name}
                    type="button"
                    onClick={() => handlePick(w)}
                    className="w-full flex items-center justify-between bg-[#040a07] hover:bg-emerald-950/60 border border-emerald-900/70 hover:border-emerald-400 rounded-xl px-3.5 py-2.5 text-left transition"
                  >
                    <div className="flex items-center gap-3">
                      <WalletBadge name={w.name} />
                      <div>
                        <p className="font-black text-white text-xs">{w.name}</p>
                        <span className="text-[10px] text-emerald-300/70">{w.tag}</span>
                      </div>
                    </div>
                    {isDetected ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-md">
                        <CheckCircle2 className="w-3 h-3" /> Detected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-200/60">
                        Connect <ExternalLink className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                );
              })}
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
        className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-3 py-1.5 rounded-lg shadow-sm transition"
      >
        <Wallet className="w-3.5 h-3.5" />
        <span>Select Wallet</span>
      </button>
      {modal}
    </>
  );
}
