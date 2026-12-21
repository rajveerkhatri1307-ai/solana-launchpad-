"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Wallet, Copy, Check, LogOut, RefreshCw, Coins, ExternalLink, IndianRupee } from "lucide-react";
import { UPI_ON, openUpi } from "./onmeta";

// Navbar wallet button. Not connected: "Select Wallet". Connected: the wallet's own icon
// (Phantom, Solflare, ...) instead of the address; the menu shows the address, copy, My Coins,
// change wallet and disconnect.
export default function NavWallet({ onMyCoins }) {
  const { publicKey, wallet, connected, connecting, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!connected || !publicKey) {
    return (
      <button
        type="button"
        onClick={() => setVisible(true)}
        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs"
      >
        <Wallet className="w-4 h-4" />
        {connecting ? "Connecting…" : "Select Wallet"}
      </button>
    );
  }

  const addr = publicKey.toBase58();
  const icon = wallet?.adapter?.icon;
  const name = wallet?.adapter?.name || "Wallet";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`${name} connected`}
        title={`${name} connected`}
        className="relative w-9 h-9 rounded-xl border border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/25 grid place-items-center"
      >
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={icon} alt="" className="w-6 h-6 rounded-lg" />
        ) : (
          <Wallet className="w-4 h-4 text-emerald-300" />
        )}
        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#050d0a]" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-emerald-500/25 bg-[#07140e] shadow-2xl p-2 z-50">
          <div className="flex items-center gap-2.5 px-2 py-2">
            {icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={icon} alt="" className="w-8 h-8 rounded-lg" />
            ) : (
              <Wallet className="w-6 h-6 text-emerald-300" />
            )}
            <div className="min-w-0">
              <div className="text-sm font-black text-white truncate">{name}</div>
              <div className="text-[11px] font-mono text-emerald-200/60">
                {addr.slice(0, 6)}…{addr.slice(-6)}
              </div>
            </div>
          </div>
          <div className="h-px bg-emerald-900/60 my-1" />
          {[
            {
              icon: copied ? Check : Copy,
              label: copied ? "Copied" : "Copy address",
              run: () => {
                navigator.clipboard?.writeText(addr).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              },
              keep: true,
            },
            ...(UPI_ON ? [{ icon: IndianRupee, label: "Add money with UPI", run: () => openUpi() }] : []),
            { icon: Coins, label: "My Coins", run: () => onMyCoins && onMyCoins() },
            { icon: RefreshCw, label: "Change wallet", run: () => setVisible(true) },
            { icon: LogOut, label: "Disconnect", run: () => disconnect().catch(() => {}), danger: true },
          ].map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => {
                it.run();
                if (!it.keep) setOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-bold text-left ${
                it.danger ? "text-red-300 hover:bg-red-500/10" : "text-emerald-100/85 hover:bg-emerald-500/10"
              }`}
            >
              <it.icon className="w-3.5 h-3.5" />
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
