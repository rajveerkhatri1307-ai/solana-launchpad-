"use client";

import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";

const ITEMS = [
  { title: "0% Transfer Tax", detail: "Standard SPL token standard with zero hidden buy/sell taxes." },
  { title: "100% Creator Supply", detail: "Every single minted token goes straight to your connected wallet." },
  { title: "Permanent IPFS", detail: "Logo & JSON metadata pinned permanently on Pinata IPFS." },
];

export default function CreatorBadgesBar() {
  const [selected, setSelected] = useState(0);

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-5 text-xs">
      <div className="flex flex-wrap gap-2 mb-3">
        {ITEMS.map((item, i) => (
          <button
            key={item.title}
            onClick={() => setSelected(i)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-extrabold transition ${
              selected === i ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/60 text-emerald-300"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" /> {item.title}
          </button>
        ))}
      </div>
      <p className="text-emerald-100/80">{ITEMS[selected].detail}</p>
    </div>
  );
}
