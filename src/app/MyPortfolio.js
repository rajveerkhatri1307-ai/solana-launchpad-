"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Wallet, ExternalLink, RefreshCw } from "lucide-react";

export default function MyPortfolio() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [tokens, setTokens] = useState(new Array());
  const [loading, setLoading] = useState(false);

  const fetchTokens = async () => {
    if (!publicKey) return;
    setLoading(true);
    try {
      const res = await connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID });
      const held = res.value
        .map((item) => item.account.data.parsed.info)
        .filter((info) => Number(info.tokenAmount.uiAmount) > 0)
        .slice(0, 12);
      setTokens(held);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTokens();
  }, [publicKey]);

  if (!publicKey) return null;

  return (
    <div className="mb-8 rounded-2xl bg-[#07150f] border border-emerald-500/40 p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-black text-emerald-400 flex items-center gap-1.5">
          <Wallet className="w-4 h-4" /> YOUR WALLET TOKENS ({tokens.length})
        </span>
        <button onClick={fetchTokens} className="text-xs text-emerald-300 hover:text-white flex items-center gap-1">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      {tokens.length === 0 ? (
        <p className="text-xs text-emerald-200/60">No SPL tokens found in this wallet yet. Mint your first coin above!</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
          {tokens.map((t) => (
            <div key={t.mint} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 flex items-center justify-between">
              <div className="truncate pr-2">
                <span className="text-emerald-400 font-black block">{Number(t.tokenAmount.uiAmount).toLocaleString()}</span>
                <span className="text-[11px] text-emerald-200/50">{t.mint.slice(0, 6)}...{t.mint.slice(-4)}</span>
              </div>
              <a href={"https://solscan.io/token/" + t.mint} target="_blank" rel="noreferrer" className="text-emerald-400 hover:text-white">
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
