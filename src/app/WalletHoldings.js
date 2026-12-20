"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Wallet, RefreshCw, ArrowUpRight, ArrowDownRight, Clock } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import TokenLogo from "./TokenLogo";
import { savedTrades } from "./jupiterSwap";
import { savedXTrades } from "./lifi";

// My wallet: every coin the connected Solana wallet holds right now (read from Solana, both token
// programs), valued at Jupiter's live price, plus the trades made on this site. Coins bought here
// land in the visitor's own wallet, so this is simply what the wallet holds.

const SOL_MINT = "So11111111111111111111111111111111111111112";

const usd = (v) => {
  if (!(v > 0)) return "—";
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(3)}`;
  return "<$0.01";
};
const amt = (n) => {
  const v = Number(n);
  if (!(v > 0)) return "0";
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return v.toFixed(2);
  return v.toPrecision(3);
};

// Names, logos and live prices from Jupiter, 50 coins per request, 4 requests at a time
// (at most 400 coins: wallets holding thousands of airdropped tokens stay fast).
async function tokenInfo(mints) {
  const out = {};
  const parts = [];
  for (let i = 0; i < Math.min(mints.length, 400); i += 50) parts.push(mints.slice(i, i + 50));
  for (let i = 0; i < parts.length; i += 4) {
    await Promise.all(
      parts.slice(i, i + 4).map(async (part) => {
        try {
          const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${part.join(",")}`);
          const list = r.ok ? await r.json() : [];
          for (const t of Array.isArray(list) ? list : []) if (t?.id) out[t.id] = t;
        } catch {}
      })
    );
  }
  return out;
}

export default function WalletHoldings({ onChart }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [rows, setRows] = useState(null);
  const [sol, setSol] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [showSmall, setShowSmall] = useState(false);
  const [trades, setTrades] = useState([]);
  const [xtrades, setXtrades] = useState([]);

  const load = useCallback(async () => {
    if (!publicKey || !connection) return;
    setLoading(true);
    setErr("");
    try {
      // The site's server reads the wallet through its own RPC (Helius); the browser's
      // connection is the backup.
      let solAmt = 0;
      const byMint = {};
      let viaServer = false;
      try {
        const r = await fetch(`/api/wallet-tokens?owner=${publicKey.toBase58()}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (d && Array.isArray(d.tokens)) {
          solAmt = Number(d.sol) || 0;
          for (const t of d.tokens) byMint[t.mint] = Number(t.amount) || 0;
          viaServer = true;
        }
      } catch {}
      if (!viaServer) {
        const [lamports, a, b] = await Promise.all([
          connection.getBalance(publicKey),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID }),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] })),
        ]);
        solAmt = lamports / 1e9;
        for (const acc of [...(a?.value || []), ...(b?.value || [])]) {
          const info = acc?.account?.data?.parsed?.info;
          const ui = Number(info?.tokenAmount?.uiAmountString ?? info?.tokenAmount?.uiAmount ?? 0);
          if (!info?.mint || !(ui > 0)) continue;
          byMint[info.mint] = (byMint[info.mint] || 0) + ui;
        }
      }
      const mints = Object.keys(byMint);
      const info = await tokenInfo([SOL_MINT, ...mints]);
      setSol({ amount: solAmt, value: solAmt * (Number(info[SOL_MINT]?.usdPrice) || 0) });
      setRows(
        mints
          .map((m) => {
            const t = info[m] || {};
            const price = Number(t.usdPrice) || 0;
            return { mint: m, amount: byMint[m], symbol: t.symbol || m.slice(0, 4), name: t.name || "", icon: t.icon || "", price, value: byMint[m] * price };
          })
          .sort((x, y) => y.value - x.value || y.amount - x.amount)
      );
    } catch {
      setErr("Couldn't read your wallet right now. Try Refresh in a moment.");
    } finally {
      setLoading(false);
    }
    setTrades(savedTrades(publicKey.toBase58()));
    setXtrades(savedXTrades());
  }, [publicKey, connection]);

  useEffect(() => {
    setRows(null);
    setSol(null);
    if (!publicKey) return;
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    return () => clearInterval(id);
  }, [publicKey, load]);

  const open = (r) => onChart?.({ baseToken: { address: r.mint, symbol: r.symbol, name: r.name || r.symbol }, pairAddress: "", priceUsd: r.price || 0 });

  if (!publicKey) {
    return (
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-black text-sm text-white flex items-center gap-2"><Wallet className="w-4 h-4 text-emerald-400" /> My wallet</h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">Connect your wallet to see every coin you hold and the trades you made here.</p>
        </div>
        <button type="button" onClick={() => setVisible(true)} className="shrink-0 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl">
          Connect wallet
        </button>
      </div>
    );
  }

  const list = rows || [];
  const big = list.filter((r) => r.value >= 0.01);
  const small = list.filter((r) => r.value < 0.01);
  const shown = showSmall ? list : big;
  const total = (sol?.value || 0) + list.reduce((s, r) => s + (r.value || 0), 0);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-black text-sm text-white flex items-center gap-2"><Wallet className="w-4 h-4 text-emerald-400" /> My wallet</h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Coins in {publicKey.toBase58().slice(0, 4)}…{publicKey.toBase58().slice(-4)}, read live from Solana. Coins you buy here land in this wallet.
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[10px] text-emerald-200/60">Total</p>
          <p className="font-black text-white text-sm">{rows ? usd(total) : "…"}</p>
        </div>
        <button type="button" onClick={load} disabled={loading} title="Refresh" className="p-2 rounded-xl bg-[#040a07] border border-emerald-800/70 text-emerald-300 shrink-0">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {err && <p className="text-[11px] text-amber-200">{err}</p>}

      <div className="divide-y divide-emerald-900/50">
        {sol && (
          <div className="flex items-center gap-2.5 py-2">
            <TokenLogo mint={SOL_MINT} symbol="SOL" sizeClass="w-8 h-8 rounded-full text-xs" />
            <div className="min-w-0 flex-1">
              <p className="font-black text-white text-xs">SOL</p>
              <p className="text-[10px] text-emerald-200/60">Solana</p>
            </div>
            <div className="text-right">
              <p className="font-black text-white text-xs">{amt(sol.amount)} SOL</p>
              <p className="text-[10px] text-emerald-200/60">{usd(sol.value)}</p>
            </div>
          </div>
        )}
        {shown.map((r) => (
          <button key={r.mint} type="button" onClick={() => open(r)} className="w-full flex items-center gap-2.5 py-2 text-left hover:bg-emerald-950/30 rounded-lg">
            <TokenLogo src={r.icon} mint={r.mint} symbol={r.symbol} sizeClass="w-8 h-8 rounded-full text-xs" />
            <div className="min-w-0 flex-1">
              <p className="font-black text-white text-xs truncate">{r.symbol}</p>
              <p className="text-[10px] text-emerald-200/60 truncate">{r.name || `${r.mint.slice(0, 6)}…`}</p>
            </div>
            <div className="text-right">
              <p className="font-black text-white text-xs">{amt(r.amount)} {r.symbol}</p>
              <p className="text-[10px] text-emerald-200/60">{r.price > 0 ? usd(r.value) : "No price yet"}</p>
            </div>
          </button>
        ))}
        {rows && list.length === 0 && <p className="py-3 text-[11px] text-emerald-200/60">No coins in this wallet yet. Coins you buy on any coin page appear here.</p>}
        {!rows && !err && <p className="py-3 text-[11px] text-emerald-200/60">Reading your wallet…</p>}
      </div>
      {small.length > 0 && (
        <button type="button" onClick={() => setShowSmall((v) => !v)} className="text-[11px] font-bold text-emerald-300">
          {showSmall ? "Hide small balances" : `Show ${small.length} small balance${small.length > 1 ? "s" : ""} (under $0.01)`}
        </button>
      )}

      {(trades.length > 0 || xtrades.length > 0) && (
        <div className="pt-1">
          <p className="text-[10px] font-black text-emerald-200/60 mb-1">My trades on pump.royal</p>
          <div className="space-y-1 max-h-56 overflow-y-auto">
            {trades.slice(0, 20).map((t) => (
              <div key={t.signature || t.t} className="flex items-center justify-between gap-2 text-[11px] bg-black/30 rounded-md px-2 py-1.5">
                <span className="flex items-center gap-1.5 min-w-0">
                  {t.side === "buy" ? <ArrowDownRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <ArrowUpRight className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                  <span className="text-white truncate">
                    {t.kind === "limit" ? "Limit " : ""}
                    {t.side === "buy" ? `Bought ${amt(t.got)} ${t.symbol} for ${amt(t.spent)} SOL` : `Sold ${amt(t.spent)} ${t.symbol} for ${amt(t.got)} SOL`}
                  </span>
                </span>
                <span className="text-emerald-200/50 shrink-0">{t.t ? new Date(t.t).toLocaleDateString() : ""}</span>
              </div>
            ))}
            {xtrades.slice(0, 20).map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 text-[11px] bg-black/30 rounded-md px-2 py-1.5">
                <span className="text-white truncate">{t.text}</span>
                <span className={`shrink-0 font-black ${t.status === "DONE" ? "text-emerald-300" : t.status === "FAILED" ? "text-red-300" : "text-amber-200"}`}>
                  {t.status === "DONE" ? "Arrived" : t.status === "FAILED" ? "Refund/failed" : <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> On its way</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
