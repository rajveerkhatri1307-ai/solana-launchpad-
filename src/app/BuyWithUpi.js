"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, IndianRupee, ShieldCheck, CheckCircle2, Loader2 } from "lucide-react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { UPI_ON, ONMETA_KEY, ONMETA_ENV, SOLANA_CHAIN_ID, loadOnmeta, openUpi } from "./onmeta";

// "Add money with UPI": Onmeta's buy window, filled in with the visitor's own Solana address, SOL and
// UPI, so the SOL lands in their wallet. One window for the whole site (mounted once in page.js); any
// button opens it with openUpi({ amountInr }). Nothing shows until NEXT_PUBLIC_ONMETA_API_KEY is set.

const BOX_ID = "onmeta-widget";

export function UpiButton({ amountInr, label = "Add money with UPI", className = "", compact = false }) {
  if (!UPI_ON) return null;
  return (
    <button
      type="button"
      onClick={() => openUpi({ amountInr })}
      className={
        className ||
        `inline-flex items-center justify-center gap-1.5 rounded-lg font-black bg-orange-400 hover:bg-orange-300 text-black ${compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"}`
      }
    >
      <IndianRupee className="w-3.5 h-3.5" /> {label}
    </button>
  );
}

export default function BuyWithUpi() {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(null);
  const [state, setState] = useState("idle"); // idle | loading | ready | done | error
  const [err, setErr] = useState("");
  const [mounted, setMounted] = useState(false);
  const [evm, setEvm] = useState(null); // Futures: { address, chainId, token: "USDC", tokenAddress, label } (native USDC on Base/Arbitrum to an EVM address)
  const widget = useRef(null);
  const addr = evm?.address || publicKey?.toBase58() || "";
  const token = evm?.token || "SOL";

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const on = (e) => {
      setAmount(Number(e.detail?.amountInr) > 0 ? Math.ceil(Number(e.detail.amountInr)) : null);
      const x = e.detail?.evm;
      setEvm(x && /^0x[0-9a-fA-F]{40}$/.test(x.address || "") ? { address: x.address, chainId: String(x.chainId), token: String(x.token || "USDC"), tokenAddress: /^0x[0-9a-fA-F]{40}$/.test(x.tokenAddress || "") ? x.tokenAddress : "", label: String(x.label || "") } : null);
      setOpen(true);
    };
    window.addEventListener("pr:upi", on);
    return () => window.removeEventListener("pr:upi", on);
  }, []);

  // Needs a connected wallet: that address is where the SOL goes (Onmeta doesn't let people type one)
  useEffect(() => {
    if (open && !addr && !evm) setVisible(true);
  }, [open, addr, evm, setVisible]);

  useEffect(() => {
    if (!open || !addr || !UPI_ON) return;
    let off = false;
    setState("loading");
    setErr("");
    loadOnmeta()
      .then((OnMeta) => {
        if (off) return;
        const box = document.getElementById(BOX_ID);
        if (box) box.innerHTML = "";
        const w = new OnMeta({
          elementId: BOX_ID,
          apiKey: ONMETA_KEY,
          environment: ONMETA_ENV,
          walletAddress: addr,
          fiatType: "inr",
          ...(amount ? { fiatAmount: amount } : {}),
          chainId: evm?.chainId || SOLANA_CHAIN_ID,
          // an exact token contract (native USDC) when given: Onmeta then can't deliver a look-alike such as bridged USDC.e
          ...(evm?.tokenAddress ? { tokenAddress: evm.tokenAddress } : { tokenSymbol: token }),
          paymentMethod: "INR_UPI",
          theme: document.documentElement.classList.contains("light") ? "light" : "dark",
          metaData: { source: "createcrypto" },
        });
        w.init();
        w.on?.("ORDER_COMPLETED_EVENTS", () => {
          setState("done");
          window.dispatchEvent(new CustomEvent("pr:wallet-refresh"));
        });
        widget.current = w;
        setState("ready");
      })
      .catch((e) => {
        if (off) return;
        setState("error");
        setErr(e?.message || "The UPI window didn't load.");
      });
    return () => {
      off = true;
      const box = document.getElementById(BOX_ID);
      if (box) box.innerHTML = "";
      widget.current = null;
    };
  }, [open, addr, amount, evm, token]);

  if (!UPI_ON || !open || !mounted || !addr) return null;

  return createPortal(
    <div className="fixed inset-0 z-[1001] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Add money with UPI">
      <div className="absolute inset-0 bg-black/75" onClick={() => setOpen(false)} />
      <div className="relative w-full sm:max-w-[440px] h-[92vh] sm:h-[86vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-orange-400/30 bg-[#050b08]">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-emerald-900/60">
          <span className="w-8 h-8 rounded-xl grid place-items-center bg-orange-500/15 border border-orange-400/40">
            <IndianRupee className="w-4 h-4 text-orange-300" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-white font-black text-sm leading-tight">Add money with UPI</h2>
            <p className="text-[10.5px] text-emerald-200/60 truncate">
              {evm ? `${evm.token} on ${evm.label || "Base"}` : "SOL"} goes straight to {evm?.label ? "your Futures account" : "your wallet"} {addr.slice(0, 4)}…{addr.slice(-4)}
            </p>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="w-7 h-7 grid place-items-center rounded-full bg-white/5 hover:bg-white/10 text-emerald-100/70 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {state === "done" && (
          <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            Payment done. Your {token} is on its way to your wallet and usually arrives within minutes.
          </div>
        )}
        {state === "loading" && (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-emerald-200/70">
            <Loader2 className="w-4 h-4 animate-spin" /> Opening the UPI window…
          </div>
        )}
        {state === "error" && <p className="m-3 text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">{err}</p>}

        <div id={BOX_ID} className="flex-1 min-h-0 w-full [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:border-0" />

        <p className="flex items-start gap-1.5 px-4 py-2.5 border-t border-emerald-900/60 text-[10px] leading-relaxed text-emerald-200/55">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          Payments, KYC and prices are handled by Onmeta, an Indian on-ramp. CreateCrypto never holds your money. Pay with UPI, or IMPS bank transfer if your bank blocks UPI for crypto.
        </p>
      </div>
    </div>,
    document.body
  );
}
