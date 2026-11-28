"use client";

import React, { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Wifi } from "lucide-react";

export default function RpcHealthCheck() {
  const { connection } = useConnection();
  const [ms, setMs] = useState(null);

  useEffect(() => {
    const start = Date.now();
    connection.getSlot().then(() => setMs(Date.now() - start)).catch(() => setMs(null));
  }, [connection]);

  return (
    <div className="inline-flex items-center gap-1.5 bg-[#08130e] border border-emerald-900/60 px-3 py-1.5 rounded-xl text-[11px] text-emerald-200/80">
      <Wifi className="w-3.5 h-3.5 text-emerald-400" />
      <span>RPC: <b className="text-emerald-400">{ms ? ms + "ms" : "Connected"}</b></span>
    </div>
  );
} 
