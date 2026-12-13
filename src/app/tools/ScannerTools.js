"use client";

import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Users, Database, ExternalLink, ShieldAlert, CheckCircle2, Copy } from "lucide-react";
import { analyzeWhaleConcentration } from "./rpcScanners";

export default function ScannerTools() {
  const { connection } = useConnection();
  const [ca, setCa] = useState("");
  const [whaleData, setWhaleData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState("");

  const runWhaleScan = async () => {
    if (!ca.trim()) return alert("Paste a Solana Token Mint (CA) first!");
    setLoading(true);
    try {
      setWhaleData(await analyzeWhaleConcentration(connection, ca));
    } catch (e) {
      alert(e.message || "Invalid Solana mint address");
    } finally {
      setLoading(false);
    }
  };

  const copyUrl = (label, url) => {
    navigator.clipboard.writeText(url);
    setCopiedLink(label);
    setTimeout(() => setCopiedLink(""), 1800);
  };

  const cleanCa = ca.trim() || "So11111111111111111111111111111111111111112";

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3 flex flex-col sm:flex-row gap-2">
        <input
          value={ca}
          onChange={(e) => setCa(e.target.value)}
          placeholder="Paste Any Solana Token Mint (CA) to run Tools #7–#12..."
          className="flex-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-white font-mono outline-none"
        />
        <button
          type="button"
          disabled={loading}
          onClick={runWhaleScan}
          className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-4 py-2 rounded-lg shrink-0"
        >
          {loading ? "Scanning On-Chain..." : "Analyze Holders & Supply"}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* 7. Top-10 Whale Concentration Analyzer */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
          <h3 className="font-black text-white flex items-center gap-1.5">
            <Users className="w-4 h-4 text-emerald-400" /> 7. Top-10 Whale Concentration
          </h3>
          {whaleData ? (
            <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px]">
              <p>
                Top 10 Holders Own:{" "}
                <b className={whaleData.top10Pct > 35 ? "text-red-400" : "text-emerald-400"}>
                  {whaleData.top10Pct.toFixed(2)}%
                </b>
              </p>
              <p className="text-emerald-200/60">
                {whaleData.top10Pct > 35 ? "High whale concentration risk" : "Healthy decentralized distribution"}
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-emerald-200/60">Checks real-time top-10 wallet share via Helius RPC.</p>
          )}
        </div>

        {/* 8. Live Supply & Decimals Auditor */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
          <h3 className="font-black text-white flex items-center gap-1.5">
            <Database className="w-4 h-4 text-emerald-400" /> 8. Live Supply & Decimals Auditor
          </h3>
          {whaleData ? (
            <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px]">
              <p>Exact Supply: <b className="text-white">{whaleData.totalSupply.toLocaleString("en-US")}</b></p>
              <p>SPL Decimals: <b className="text-emerald-400">{whaleData.decimals}</b></p>
            </div>
          ) : (
            <p className="text-[11px] text-emerald-200/60">Reads verified mint supply & decimal precision on-chain.</p>
          )}
        </div>

        {/* 9. Largest Single Whale Detector */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
          <h3 className="font-black text-white flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-yellow-400" /> 9. #1 Largest Wallet Detector
          </h3>
          {whaleData && whaleData.top10.at(0) ? (
            <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px]">
              <p>Top Account: <b className="text-white font-mono">{whaleData.top10.at(0).address.slice(0, 8)}...</b></p>
              <p>Share: <b className="text-yellow-400">{whaleData.top10.at(0).pct.toFixed(2)}%</b></p>
            </div>
          ) : (
            <p className="text-[11px] text-emerald-200/60">Identifies the single largest holder or liquidity pool.</p>
          )}
        </div>

        {/* 10. Solscan Proof Link Builder */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
          <div>
            <h3 className="font-black text-white flex items-center gap-1.5">
              <ExternalLink className="w-4 h-4 text-emerald-400" /> 10. Solscan Proof Link
            </h3>
            <p className="text-[11px] text-emerald-200/60 mt-1">1-click shareable Solscan verification URL for Telegram.</p>
          </div>
          <button
            type="button"
            onClick={() => copyUrl("solscan", `https://solscan.io/token/${cleanCa}`)}
            className="w-full inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-black py-2 rounded-lg"
          >
            <Copy className="w-3.5 h-3.5" /> {copiedLink === "solscan" ? "Copied Solscan URL!" : "Copy Solscan Link"}
          </button>
        </div>

        {/* 11. DexScreener Chart Deep-Link */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
          <div>
            <h3 className="font-black text-white flex items-center gap-1.5">
              <ExternalLink className="w-4 h-4 text-emerald-400" /> 11. DexScreener Pair Link
            </h3>
            <p className="text-[11px] text-emerald-200/60 mt-1">Direct Solana pair chart URL for X / Twitter posts.</p>
          </div>
          <button
            type="button"
            onClick={() => copyUrl("dex", `https://dexscreener.com/solana/${cleanCa}`)}
            className="w-full inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-black py-2 rounded-lg"
          >
            <Copy className="w-3.5 h-3.5" /> {copiedLink === "dex" ? "Copied DexScreener URL!" : "Copy DexScreener Link"}
          </button>
        </div>

        {/* 12. Rug-Safety Trust Checklist */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-1.5">
          <h3 className="font-black text-white flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" /> 12. Rug-Trust Score
          </h3>
          <p className="text-[11px] text-emerald-200/75">
            {whaleData
              ? whaleData.top10Pct <= 35
                ? "PASSED: Top-10 distribution under 35% threshold."
                : "WARNING: Top-10 wallets hold over 35% of supply."
              : "Run scan above to compute instant distribution trust score."}
          </p>
        </div>
      </div>
    </div>
  );
}
