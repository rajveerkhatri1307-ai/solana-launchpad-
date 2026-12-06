"use client";

import React, { useEffect, useState } from "react";
import { Droplets, ExternalLink, Calculator, ShieldCheck, CheckCircle2, Sparkles, AlertCircle } from "lucide-react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";

const SOL_MINT = "So11111111111111111111111111111111111111112";

export default function MeteoraPoolPage({ onOpenCreate }) {
  const { connection } = useConnection();

  const [savedCoins, setSavedCoins] = useState([]);
  const [mintAddress, setMintAddress] = useState("");
  const [solAmount, setSolAmount] = useState("0.2");
  const [tokenPercent, setTokenPercent] = useState("80");
  const [totalSupply, setTotalSupply] = useState("1000000000");
  const [solPriceUsd, setSolPriceUsd] = useState(145);
  const [auditStatus, setAuditStatus] = useState(null); // { ok: boolean, msg: string }

  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(list) && list.length > 0) {
        setSavedCoins(list);
        setMintAddress(list[0].mint || "");
        if (list[0].supply) setTotalSupply(String(list[0].supply));
      }
    } catch {}

    fetch("https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price?symbol=SOLUSDT")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.price && Number(d.price) > 0) setSolPriceUsd(Number(d.price));
      })
      .catch(() => {});
  }, []);

  const cleanMint = mintAddress.trim();
  const isValidMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanMint);

  useEffect(() => {
    if (!isValidMint || !connection) {
      setAuditStatus(null);
      return;
    }
    let cancelled = false;
    getMint(connection, new PublicKey(cleanMint))
      .then((info) => {
        if (cancelled) return;
        if (info.freezeAuthority) {
          setAuditStatus({ ok: false, msg: "Freeze Authority is still active—revoke it before creating a pool." });
        } else {
          setAuditStatus({ ok: true, msg: `Verified SPL Mint (${info.decimals} decimals) • Freeze Authority Revoked ✓` });
        }
      })
      .catch(() => {
        if (!cancelled) setAuditStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [cleanMint, isValidMint, connection]);

  const solNum = Math.max(0.01, Number(solAmount || 0));
  const supplyNum = Math.max(1, Number(totalSupply || 1000000000));
  const pctNum = Math.min(100, Math.max(1, Number(tokenPercent || 80)));

  const tokensInPool = (supplyNum * pctNum) / 100;
  const initialPriceSol = tokensInPool > 0 ? solNum / tokensInPool : 0;
  const initialPriceUsd = initialPriceSol * solPriceUsd;
  const startingMarketCapUsd = initialPriceUsd * supplyNum;

  const meteoraPoolUrl = isValidMint
    ? `https://meteora.ag{encodeURIComponent(cleanMint)}&tokenB=${SOL_MINT}`
    : "https://meteora.ag";

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Droplets className="w-5 h-5 text-emerald-400" /> Meteora Liquidity Pool Launcher (~0.02 SOL Rent)
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Verify your SPL token on-chain, calculate starting price &amp; market cap, and launch your ~0.02 SOL Meteora pool.
          </p>
        </div>

        {onOpenCreate && (
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/50 text-emerald-300 hover:text-black font-black text-xs px-4 py-2.5 rounded-xl shrink-0 transition"
          >
            <Sparkles className="w-4 h-4" /> Mint New Coin First (0.01 SOL)
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3.5 shadow-lg">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <Calculator className="w-4 h-4 text-emerald-400" /> 1. Configure &amp; Verify Pool Parameters
          </h3>

          {savedCoins.length > 0 && (
            <div>
              <label className="text-[10px] font-bold text-emerald-200/75 block mb-1">
                Quick-Select From Your Minted Coins:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {savedCoins.map((c) => (
                  <button
                    key={c.mint}
                    type="button"
                    onClick={() => {
                      setMintAddress(c.mint);
                      if (c.supply) setTotalSupply(String(c.supply));
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition ${
                      mintAddress === c.mint
                        ? "bg-emerald-500 text-black border-emerald-400"
                        : "bg-[#040a07] border-emerald-900/70 text-emerald-200/80 hover:text-white"
                    }`}
                  >
                    {c.name} (${c.symbol})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">
              Your Solana Token Contract Address (CA) *
            </label>
            <input
              value={mintAddress}
              onChange={(e) => setMintAddress(e.target.value)}
              placeholder="Paste your SPL token mint address..."
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white font-mono text-[11px] outline-none"
            />
            {auditStatus && (
              <div
                className={`mt-1.5 flex items-center gap-1.5 text-[10px] font-bold ${
                  auditStatus.ok ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {auditStatus.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                <span>{auditStatus.msg}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Initial SOL Liquidity</label>
              <input
                type="number"
                step="0.05"
                min="0.01"
                value={solAmount}
                onChange={(e) => setSolAmount(e.target.value)}
                className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">% of Supply in Pool</label>
              <input
                type="number"
                min="1"
                max="100"
                value={tokenPercent}
                onChange={(e) => setTokenPercent(e.target.value)}
                className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Total Token Supply</label>
              <input
                type="number"
                value={totalSupply}
                onChange={(e) => setTotalSupply(e.target.value)}
                className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 text-center">
            <div>
              <span className="text-[10px] text-emerald-200/55 block">Tokens Added to Pool</span>
              <b className="text-white text-xs">{tokensInPool.toLocaleString("en-US", { maximumFractionDigits: 0 })}</b>
            </div>
            <div>
              <span className="text-[10px] text-emerald-200/55 block">Starting Token Price</span>
              <b className="text-emerald-300 text-xs">${initialPriceUsd.toFixed(8)}</b>
            </div>
            <div>
              <span className="text-[10px] text-emerald-200/55 block">Starting Market Cap</span>
              <b className="text-white text-xs">
                ${startingMarketCapUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
              </b>
            </div>
          </div>

          <a
            href={meteoraPoolUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs py-3 rounded-xl transition shadow-lg shadow-emerald-500/20"
          >
            <span>Launch Pre-Filled ~0.02 SOL Meteora Pool</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>

        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3 shadow-lg">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" /> Pool Launch Checklist
          </h3>

          <ul className="space-y-2.5 text-[11px] text-emerald-100/80">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Freeze Authority Revoked:</b> Automatically verified above before you open Meteora.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>~0.02 SOL Network Rent:</b> Keep at least <b>0.03 SOL</b> extra in your wallet for Solana account rent + gas.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Instant Live Indexing:</b> Within 60 seconds of creating your pool, your coin appears on <b>pump.royal</b> charts.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
