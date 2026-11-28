"use client";

import React, { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Smartphone, ExternalLink } from "lucide-react";

export default function WalletDeepLinks() {
  const { publicKey } = useWallet();
  const [siteUrl, setSiteUrl] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") setSiteUrl(encodeURIComponent(window.location.href));
  }, new Array());

  if (publicKey || !siteUrl) return null;

  const phantomDeep = "https" + "://phantom.app/ul/browse/" + siteUrl;
  const solflareDeep = "https" + "://://solflare.com" + siteUrl;

  return (
    <div className="md:hidden mb-6 rounded-2xl bg-[#07150f] border border-emerald-500/40 p-4 text-xs space-y-2.5">
      <div className="flex items-center gap-2 font-black text-emerald-400">
        <Smartphone className="w-4 h-4" /> MOBILE WALLET DEEP-LINK
      </div>
      <p className="text-emerald-100/75">Tap below to open this dApp directly inside your mobile wallet browser for instant 1-tap minting:</p>
      <div className="grid grid-cols-2 gap-2">
        <a href={phantomDeep} className="flex items-center justify-center gap-1 bg-emerald-500 text-black font-black py-2.5 rounded-xl">
          Open in Phantom <ExternalLink className="w-3.5 h-3.5" />
        </a>
        <a href={solflareDeep} className="flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700 text-emerald-300 font-bold py-2.5 rounded-xl">
          Open in Solflare <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
