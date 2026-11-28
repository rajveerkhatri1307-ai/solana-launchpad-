"use client";

import React, { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Clock } from "lucide-react";

export default function EpochClock() {
  const { connection } = useConnection();
  const [epoch, setEpoch] = useState(null);

  useEffect(() => {
    connection.getEpochInfo().then((info) => {
      const pct = ((info.slotIndex / info.slotsInEpoch) * 100).toFixed(1);
      setEpoch({ num: info.epoch, pct });
    }).catch(() => {});
  }, [connection]);

  if (!epoch) return null;

  return (
    <div className="hidden xl:inline-flex items-center gap-2 bg-[#08130e] border border-emerald-900/60 px-3 py-1.5 rounded-xl text-[11px] text-emerald-200/80">
      <Clock className="w-3.5 h-3.5 text-emerald-400" />
      <span>Epoch <b className="text-white">#{epoch.num}</b> ({epoch.pct}%)</span>
    </div>
  );
} 
