"use client";

import React from "react";
import { CheckCircle2, XCircle, Crown } from "lucide-react";

const ROWS = [
  { feature: "100% Supply Delivered to Your Wallet", royal: true, others: false },
  { feature: "Zero Bonding-Curve Sniper Bots", royal: true, others: false },
  { feature: "Instant Mint & Freeze Authority Revoke", royal: true, others: true },
  { feature: "Choose Exact Pool % (e.g., 96% Pool / 4% Kept)", royal: true, others: false },
  { feature: "Non-Custodial (You Own Full Control)", royal: true, others: false },
];

export default function TokenCompare() {
  return (
    <div className="my-10 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <Crown className="w-4 h-4 text-yellow-400" /> WHY CREATORS CHOOSE CREATECRYPTO
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-emerald-900/60 text-emerald-200/60">
              <th className="py-2.5">Launchpad Feature</th>
              <th className="py-2.5 text-emerald-400 font-black">CreateCrypto</th>
              <th className="py-2.5">Bonding Curve Sites</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-950/60">
            {ROWS.map((r, i) => (
              <tr key={i}>
                <td className="py-3 font-bold text-white">{r.feature}</td>
                <td className="py-3">{r.royal ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400" />}</td>
                <td className="py-3">{r.others ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400/70" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
