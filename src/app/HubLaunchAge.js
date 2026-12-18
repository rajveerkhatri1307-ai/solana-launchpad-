"use client";

import React, { useMemo } from "react";
import { Hourglass, Rocket } from "lucide-react";
import { solanaDexCoins, num, fmtUsd } from "./hubPick";

// Where today's trading money goes by coin age, and by the launchpad that minted the coin
// (read from the mint address suffix launchpads use: "...pump" pump.fun, "...bonk" LetsBonk,
// "...BAGS" Bags, "...moon" Moonshot). Money shares only, never coin counts.
const AGES = [
  { label: "Under 1 hour", max: 3600e3 },
  { label: "1 – 6 hours", max: 6 * 3600e3 },
  { label: "6 – 24 hours", max: 24 * 3600e3 },
  { label: "1 – 7 days", max: 7 * 86400e3 },
  { label: "Older", max: Infinity },
];
const PADS = [
  { id: "pump", label: "pump.fun", test: (a) => a.endsWith("pump"), cls: "from-emerald-500 to-emerald-300" },
  { id: "bonk", label: "LetsBonk", test: (a) => a.endsWith("bonk"), cls: "from-amber-500 to-orange-300" },
  { id: "bags", label: "Bags", test: (a) => a.endsWith("BAGS"), cls: "from-sky-500 to-cyan-300" },
  { id: "moon", label: "Moonshot", test: (a) => a.endsWith("moon"), cls: "from-fuchsia-500 to-pink-300" },
  { id: "other", label: "Other mints", test: () => true, cls: "from-slate-500 to-slate-300" },
];
const toMs = (t) => {
  const n = typeof t === "number" ? t : Date.parse(t);
  return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : null;
};

function Bars({ rows, total }) {
  return rows.map((r) => {
    const share = total > 0 ? r.vol / total : 0;
    const up = r.vol > 0 ? Math.round((r.upVol / r.vol) * 100) : null;
    return (
      <div key={r.label} className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className="text-emerald-200/70">{r.label}</span>
          <span>
            <b className="text-white">{Math.round(share * 100)}%</b>
            <span className="text-emerald-200/40"> · {fmtUsd(r.vol)}</span>
            {up != null && <span className={up >= 50 ? "text-emerald-400" : "text-red-400"}> · {up}% in risers</span>}
          </span>
        </div>
        <div className="h-2 rounded-full bg-emerald-950 overflow-hidden">
          <div className={`h-full bg-gradient-to-r ${r.cls || "from-emerald-500 to-amber-400"}`} style={{ width: `${share * 100}%` }} />
        </div>
      </div>
    );
  });
}

export default function HubLaunchAge({ coins = [] }) {
  const pool = useMemo(() => solanaDexCoins(coins), [coins]);

  const { ages, ageTotal, pads, padTotal } = useMemo(() => {
    const ages = AGES.map((a) => ({ ...a, vol: 0, upVol: 0 }));
    const pads = PADS.map((p) => ({ ...p, vol: 0, upVol: 0 }));
    const now = Date.now();
    for (const c of pool) {
      const vol = num(c.volume?.h24);
      if (!(vol > 0)) continue;
      const up = (num(c.priceChange?.h24) ?? 0) > 0;
      const born = toMs(c.createdAt);
      if (born && born <= now) {
        const r = ages.find((a) => now - born < a.max);
        r.vol += vol;
        if (up) r.upVol += vol;
      }
      const p = pads.find((x) => x.test(c.baseToken.address));
      p.vol += vol;
      if (up) p.upVol += vol;
    }
    return {
      ages,
      ageTotal: ages.reduce((s, r) => s + r.vol, 0),
      pads: pads.filter((p) => p.vol > 0),
      padTotal: pads.reduce((s, r) => s + r.vol, 0),
    };
  }, [pool]);

  if (!ageTotal && !padTotal) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Hourglass className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-black text-white">Money by Coin Age</h3>
          <span className="text-[11px] text-emerald-200/50">share of 24h volume</span>
        </div>
        {ageTotal > 0 ? <Bars rows={ages} total={ageTotal} /> : <div className="text-[11px] text-emerald-200/40">Waiting for pool ages…</div>}
        <div className="text-[11px] text-emerald-200/45">Age = time since the coin&apos;s pool was created.</div>
      </div>
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Rocket className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-black text-white">Launchpad Share</h3>
          <span className="text-[11px] text-emerald-200/50">who minted today&apos;s traded coins</span>
        </div>
        <Bars rows={pads} total={padTotal} />
        <div className="text-[11px] text-emerald-200/45">Read from the mint address ending each launchpad gives its coins.</div>
      </div>
    </div>
  );
}
