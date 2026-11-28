"use client";

import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { ShieldCheck, Search, AlertTriangle } from "lucide-react";

export default function TokenInspector() {
  const { connection } = useConnection();
  const [mintInput, setMintInput] = useState("");
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(false);

  const checkToken = async (e) => {
    e.preventDefault();
    if (!mintInput.trim()) return;
    setLoading(true);
    setInfo(null);
    try {
      const parsed = await connection.getParsedAccountInfo(new PublicKey(mintInput.trim()));
      const data = parsed.value?.data?.parsed?.info;
      if (!data) throw new Error("Not a valid SPL token mint");
      setInfo({
        supply: (Number(data.supply) / 10 ** data.decimals).toLocaleString(),
        decimals: data.decimals,
        mintRevoked: data.mintAuthority === null,
        freezeRevoked: data.freezeAuthority === null,
      });
    } catch (err) {
      setInfo({ error: err.message || "Invalid Solana address" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <ShieldCheck className="w-4 h-4" /> LIVE SPL TOKEN SAFETY & AUTHORITY CHECKER
      </div>
      <form onSubmit={checkToken} className="flex flex-col sm:flex-row gap-2.5 mb-4">
        <input
          value={mintInput}
          onChange={(e) => setMintInput(e.target.value)}
          placeholder="Paste any Solana Token Mint Address to verify safety..."
          className="flex-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-4 py-2.5 text-xs text-white outline-none"
        />
        <button type="submit" disabled={loading} className="flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-5 py-2.5 rounded-xl">
          <Search className="w-3.5 h-3.5" /> {loading ? "Scanning..." : "Inspect Token"}
        </button>
      </form>

      {info && (
        info.error ? (
          <p className="text-xs text-red-400 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {info.error}</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#040a07] border border-emerald-900/60 rounded-xl p-4 text-xs">
            <div><span className="text-emerald-200/50 block">Total Supply</span><b className="text-white">{info.supply}</b></div>
            <div><span className="text-emerald-200/50 block">Decimals</span><b className="text-white">{info.decimals}</b></div>
            <div><span className="text-emerald-200/50 block">Mint Authority</span><b className={info.mintRevoked ? "text-emerald-400" : "text-red-400"}>{info.mintRevoked ? "Revoked (Safe)" : "Active"}</b></div>
            <div><span className="text-emerald-200/50 block">Freeze Authority</span><b className={info.freezeRevoked ? "text-emerald-400" : "text-red-400"}>{info.freezeRevoked ? "Revoked (Safe)" : "Active"}</b></div>
          </div>
        )
      )}
    </div>
  );
}
