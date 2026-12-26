"use client";

// Pro Hub → Radar: what is happening in the market right now, in 32 cards (hub/cards/Radar.js), in eight groups.
// Every card names its source; a card mounts and asks for data only when it comes near the screen.
// Link: ?hub=radar (&f=rfees opens one card).
import React, { useEffect, useState } from "react";
import { Zap, Bitcoin, LineChart, Network, Wrench, Store, Globe2, Megaphone } from "lucide-react";
import { Flow } from "./cards/Cards";
import { SET } from "./cards/Radar";

const GROUPS = [
  ["sol", "Solana right now", Zap, "pump.fun's real trades of listed, scam-checked coins, last 15 minutes", ["rfast", "rbuys", "rsells", "rin", "rout", "rbusy", "rpress", "rnewc", "rcurve"]],
  ["big", "Big coins on Binance", Bitcoin, "BTC, ETH and SOL: trades, the order book, today's hours", ["rwhale", "rtaker", "rwalls", "rbook", "rsessions", "rwild"]],
  ["cex", "Exchanges", Store, "This hour's biggest movers and new listings on Binance, OKX, Bybit and more", ["rcex", "rlisted"]],
  ["chains", "Other chains", Globe2, "Ethereum, Base, BNB Chain and 30+ more: this hour's movers, new pools, each chain's mood", ["rchup", "rchmood", "rchnew"]],
  ["fut", "Futures and options", LineChart, "Lighter's markets (free to trade here), funding on four exchanges, Deribit's options", ["roi", "rfmove", "rfund", "rfgap", "ropt"]],
  ["calls", "Callouts", Megaphone, "What was called in the last hour, and the best calls of the day", ["rcall", "rcbest"]],
  ["net", "Networks", Network, "What sending and swapping cost right now", ["rfees", "rbtcq"]],
  ["tools", "Tools", Wrench, "Search trends, the market's clock, a rupee converter", ["rsearch", "rclock", "rconv"]],
];

export default function HubRadar({ onChart }) {
  const [first] = useState(() => {
    try {
      const f = window.__prRadarCard || new URLSearchParams(window.location.search).get("f");
      window.__prRadarCard = null;
      return SET[f] ? f : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!first) return;
    const go = () => document.getElementById(`f-${first}`)?.scrollIntoView({ block: "start" });
    const t = [80, 700, 1800].map((ms) => setTimeout(go, ms));
    return () => t.forEach(clearTimeout);
  }, [first]);
  const jump = (id) => document.getElementById(`rg-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  return (
    <div className="space-y-4">
      <div className="pt-1">
        <h2 className="text-[18px] font-black text-white leading-tight">Radar</h2>
        <p className="text-[13px] text-emerald-200/65 mt-1 max-w-3xl leading-snug">What is happening in the market this minute: the biggest trades, where money flows, order books, futures bets, network fees and the market&apos;s clock. All real, refreshed on its own.</p>
      </div>
      <div className="md:sticky md:top-[69px] z-20 -mx-1 px-1 py-1.5 bg-[#020604]/95 flex gap-1.5 overflow-x-auto no-scrollbar">
        {GROUPS.map(([id, name, Icon]) => (
          <button key={id} type="button" onClick={() => jump(id)} className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-900/70 bg-[#08130e] text-[12px] font-bold text-emerald-100/80 hover:text-white hover:border-emerald-500/60">
            <Icon className="w-3.5 h-3.5" />
            {name}
          </button>
        ))}
      </div>
      {GROUPS.map(([id, name, Icon, note, ids]) => (
        <section key={id} id={`rg-${id}`} className="scroll-mt-32 space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center">
              <Icon className="w-4 h-4 text-emerald-300" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-black text-white leading-tight">{name}</span>
              <span className="block text-[11.5px] text-emerald-200/55 leading-tight">{note}</span>
            </span>
          </div>
          <Flow ids={ids} of={(i) => SET[i]} ctx={{ onChart }} first={first} />
        </section>
      ))}
    </div>
  );
}
