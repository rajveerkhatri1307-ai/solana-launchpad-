"use client";

// The picture a card shows for the moment before Instagram's own is there (or for good, when a browser or its blocker
// refuses Instagram): the coin a reel became, with its own logo. Drawn by this site, so it needs nobody's answer.
import React from "react";
import { Play, ImageIcon } from "lucide-react";
import TokenLogo from "../TokenLogo";

const TONES = [["#22c55e", "#7c3aed"], ["#f59e0b", "#db2777"], ["#0ea5e9", "#6d28d9"], ["#a855f7", "#2563eb"], ["#f43f5e", "#f59e0b"], ["#14b8a6", "#7c3aed"]];

export default function Poster({ post }) {
  const coin = post.cs?.[0];
  const [a, b] = TONES[(post.id.charCodeAt(3) + post.id.charCodeAt(6)) % TONES.length];
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden text-center" style={{ background: `radial-gradient(120% 80% at 20% 0%, ${a}55, transparent 60%), radial-gradient(120% 90% at 90% 100%, ${b}77, transparent 62%), #12081f` }}>
      <span className="soc-shine" />
      <span className="relative h-full flex flex-col items-center justify-center gap-3 px-5">
        {coin ? (
          <TokenLogo src={coin.i} mint={coin.a} symbol={coin.y} hd sizeClass="w-32 h-32 rounded-3xl text-3xl" />
        ) : (
          <span className="grid place-items-center w-20 h-20 rounded-3xl" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}>
            {post.pl ? <Play className="w-9 h-9" style={{ color: "#fff", fill: "#fff" }} /> : <ImageIcon className="w-9 h-9" style={{ color: "#fff" }} />}
          </span>
        )}
        {coin && (
          <span className="block min-w-0 max-w-full">
            <span className="block font-black text-lg leading-tight truncate" style={{ color: "#fff" }}>${coin.y}</span>
            <span className="block text-[12.5px] mt-0.5 truncate" style={{ color: "rgba(255,255,255,0.72)" }}>{coin.n}</span>
          </span>
        )}
      </span>
    </div>
  );
}
