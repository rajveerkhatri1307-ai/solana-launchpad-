"use client";

import React from "react";
import { Image as ImageIcon, ExternalLink } from "lucide-react";

export default function DexBannerSpecs() {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs">
      <div>
        <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-1">
          <ImageIcon className="w-4 h-4" /> DEXSCREENER BANNER & PROFILE UPGRADE GUIDE
        </div>
        <p className="text-emerald-100/75">Prepare a <b>512×512px</b> square icon and <b>1500×500px</b> header banner so your coin stands out on DexScreener trending charts.</p>
      </div>
      <a href={"https://" + "://dexscreener.com"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700 text-emerald-300 font-bold px-4 py-2.5 rounded-xl shrink-0">
        DexScreener Marketplace <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
} 
