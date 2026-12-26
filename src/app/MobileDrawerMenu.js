"use client";

import React, { useState } from "react";
import { Menu, X, Rocket, Flame, ExternalLink } from "lucide-react";

export default function MobileDrawerMenu({ onOpenCreate, onOpenBurn, setSection }) {
  const [open, setOpen] = useState(false);

  const go = (sec) => {
    setSection(sec);
    setOpen(false);
  };

  return (
    <div className="md:hidden">
      <button onClick={() => setOpen(true)} className="p-2 rounded-xl bg-[#08130e] border border-emerald-800/60 text-emerald-400">
        <Menu className="w-5 h-5" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex justify-end">
          <div className="w-72 bg-[#07150f] border-l border-emerald-800/60 p-5 flex flex-col justify-between h-full">
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
                <span className="font-black text-emerald-400 text-sm">CreateCrypto Menu</span>
                <button onClick={() => setOpen(false)} className="text-gray-400"><X className="w-5 h-5" /></button>
              </div>
              <button onClick={() => { setOpen(false); onOpenCreate(); }} className="w-full flex items-center gap-2 bg-emerald-500 text-black font-black p-3 rounded-xl">
                <Rocket className="w-4 h-4" /> Start a New Coin
              </button>
              <button onClick={() => { setOpen(false); onOpenBurn(); }} className="w-full flex items-center gap-2 bg-orange-500/20 text-orange-300 border border-orange-500/40 font-bold p-3 rounded-xl">
                <Flame className="w-4 h-4" /> Burn Token Supply
              </button>
              <button onClick={() => go("market")} className="w-full text-left p-3 rounded-xl bg-[#040a07] font-bold text-white">🔥 Live Market</button>
              <button onClick={() => go("tools")} className="w-full text-left p-3 rounded-xl bg-[#040a07] font-bold text-white">🛠️ Creator Tools</button>
              <button onClick={() => go("calculators")} className="w-full text-left p-3 rounded-xl bg-[#040a07] font-bold text-white">📊 Launch simulators</button>
            </div>
            <a href={"https://" + "raydium.io/liquidity/create-pool/"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-400 border border-emerald-800/60 p-3 rounded-xl">
              Open Raydium CPMM <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
