"use client";

import React, { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Cpu } from "lucide-react";

export default function SolanaTpsMeter() {
  const { connection } = useConnection();
  const [tps, setTps] = useState(null);

  useEffect(() => {
    connection.getRecentPerformanceSamples(1).then((samples) => {
      if (samples && samples[0] && samples[0].samplePeriodSecs > 0) {
        setTps(Math.round(samples[0].numTransactions / samples[0].samplePeriodSecs));
      }
    }).catch(() => {});
  }, [connection]);

  if (!tps) return null;

  return (
    <div className="hidden 2xl:inline-flex items-center gap-1.5 bg-[#08130e] border border-emerald-900/60 px-3 py-1.5 rounded-xl text-[11px] text-emerald-200/80">
      <Cpu className="w-3.5 h-3.5 text-emerald-400" />
      <span>TPS: <b className="text-emerald-400">{tps.toLocaleString()}</b></span>
    </div>
  );
} 
