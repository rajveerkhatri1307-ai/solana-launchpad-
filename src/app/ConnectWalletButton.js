"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useWallet } from "@solana/wallet-adapter-react";
import { Wallet, X, CheckCircle2, ExternalLink, LogOut } from "lucide-react";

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
          className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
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
              Choose an eligible wallet to connect with <b className="text-white">pump.royal</b>:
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
                    <div>
                      <p className="font-black text-white text-xs">{w.name}</p>
                      <span className="text-[10px] text-emerald-300/70">{w.tag}</span>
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
