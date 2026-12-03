"use client";

import React, { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Wallet, ExternalLink, Download, LogOut, X, Smartphone } from "lucide-react";

const RECOMMENDED_WALLETS = [
  {
    name: "Phantom",
    tag: "Most Popular",
    installUrl: "https://phantom.app",
    deepLink: (url) => `https://phantom.app{encodeURIComponent(url)}?ref=${encodeURIComponent(url)}`,
  },
  {
    name: "Solflare",
    tag: "Solana Native",
    installUrl: "https://solflare.com",
    deepLink: (url) => `https://solflare.com{encodeURIComponent(url)}?ref=${encodeURIComponent(url)}`,
  },
  {
    name: "Backpack",
    tag: "xNFT & Pro",
    installUrl: "https://backpack.app",
    deepLink: (url) => `https://backpack.app{encodeURIComponent(url)}`,
  },
  {
    name: "Trust Wallet",
    tag: "Mobile Multi-Chain",
    installUrl: "https://trustwallet.com",
    deepLink: (url) => `https://trustwallet.com{encodeURIComponent(url)}`,
  },
];

export default function WalletConnectButton() {
  const { publicKey, disconnect, connecting, wallets, select } = useWallet();
  const { setVisible } = useWalletModal();
  const [showMobilePicker, setShowMobilePicker] = useState(false);
  const [siteUrl, setSiteUrl] = useState("https://pump.royal");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSiteUrl(window.location.href);
    }
  }, new Array());

  const installedCount = (wallets || new Array()).filter(
    (w) => w.readyState === "Installed" || w.readyState === "Loadable"
  ).length;

  const handleClick = () => {
    const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (installedCount > 0) {
      setVisible(true);
    } else if (isMobile) {
      setShowMobilePicker(true);
    } else {
      setShowMobilePicker(true);
    }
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
          onClick={() => disconnect()}
          title="Disconnect Wallet"
          className="p-1 text-gray-400 hover:text-red-400 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3 py-2 rounded-xl shadow-md shadow-emerald-500/20 transition shrink-0"
      >
        <Wallet className="w-3.5 h-3.5" />
        <span>{connecting ? "Connecting..." : "Connect Wallet"}</span>
      </button>

      {showMobilePicker && (
        <div
          onClick={() => setShowMobilePicker(false)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
              <div className="flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <h3 className="font-black text-sm text-white">Connect or Install Solana Wallet</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMobilePicker(false)}
                className="p-1 text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-2.5">
              <p className="text-[11px] text-emerald-200/75">
                Already have a wallet on your phone? Tap <b className="text-white">Open App</b> to connect automatically—or install any wallet below:
              </p>

              <div className="space-y-2">
                {RECOMMENDED_WALLETS.map((w) => (
                  <div
                    key={w.name}
                    className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-black text-white text-xs">{w.name}</p>
                      <span className="text-[10px] text-emerald-400/80 font-bold">{w.tag}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={w.deepLink(siteUrl)}
                        className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[10px] px-2.5 py-1.5 rounded-lg transition"
                      >
                        <ExternalLink className="w-3 h-3" /> Open App
                      </a>
                      <a
                        href={w.installUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 bg-[#08130e] hover:bg-emerald-950 border border-emerald-700/70 text-emerald-300 font-bold text-[10px] px-2.5 py-1.5 rounded-lg transition"
                      >
                        <Download className="w-3 h-3" /> Install
                      </a>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowMobilePicker(false);
                  setVisible(true);
                }}
                className="w-full text-center text-[11px] text-emerald-300/80 hover:text-emerald-300 underline pt-1"
              >
                Or open standard browser wallet detector
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
