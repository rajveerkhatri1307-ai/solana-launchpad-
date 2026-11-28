"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { ExternalLink, Copy, Check, X } from "lucide-react";

export default function WalletModal({ coin, onClose }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState(null);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!publicKey || !coin) return;
    setChecking(true);
    connection
      .getParsedTokenAccountsByOwner(publicKey, { mint: new PublicKey(coin.baseToken.address) })
      .then((acc) => {
        setBalance(acc.value.length > 0 ? acc.value[0].account.data.parsed.info.tokenAmount.uiAmountString || "0" : "0");
      })
      .catch(() => setBalance("0"))
      .finally(() => setChecking(false));
  }, [publicKey, coin, connection]);

  if (!coin) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
          <span className="font-bold text-sm text-emerald-400">View {coin.baseToken.symbol} in Your Wallet</span>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-xs">
          <p className="text-emerald-200/60 mb-1">Your Connected Wallet Balance:</p>
          <p className="font-bold text-emerald-400">
            {!publicKey ? "Connect your Phantom/Solflare wallet first." : checking ? "Checking Solana..." : `${balance} ${coin.baseToken.symbol}`}
          </p>
        </div>
        <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2 text-xs">
          <span className="truncate flex-1">{coin.baseToken.address}</span>
          <button
            onClick={() => {
              navigator.clipboard.writeText(coin.baseToken.address);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="flex items-center gap-1 bg-emerald-500 text-black font-bold px-2.5 py-1 rounded-lg shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <a
          href={"https://" + "solscan.io/token/" + coin.baseToken.address + "#holders"}
          target="_blank"
          rel="noreferrer"
          className="w-full flex items-center justify-center gap-2 bg-[#040a07] border border-emerald-800/60 text-xs font-bold py-2.5 rounded-xl text-emerald-400"
        >
          View Holders & Info on Solscan <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
