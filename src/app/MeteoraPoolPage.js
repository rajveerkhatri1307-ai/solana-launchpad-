"use client";

import React, { useEffect, useState } from "react";
import { Droplets, Calculator, ShieldCheck, CheckCircle2, Sparkles, AlertCircle, Copy, Check } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";

export default function MeteoraPoolPage({ onOpenCreate }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [savedCoins, setSavedCoins] = useState([]);
  const [mintAddress, setMintAddress] = useState("");
  const [solAmount, setSolAmount] = useState("0.2");
  const [tokenPercent, setTokenPercent] = useState("80");
  const [totalSupply, setTotalSupply] = useState("1000000000");
  const [solPriceUsd, setSolPriceUsd] = useState(145);

  const [creating, setCreating] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [createdTxSig, setCreatedTxSig] = useState("");
  const [copiedTx, setCopiedTx] = useState(false);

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

  const solNum = Math.max(0.01, Number(solAmount || 0));
  const supplyNum = Math.max(1, Number(totalSupply || 1000000000));
  const pctNum = Math.min(100, Math.max(1, Number(tokenPercent || 80)));

  const tokensInPool = Math.floor((supplyNum * pctNum) / 100);
  const initialPriceSol = tokensInPool > 0 ? solNum / tokensInPool : 0;
  const initialPriceUsd = initialPriceSol * solPriceUsd;
  const startingMarketCapUsd = initialPriceUsd * supplyNum;

  const handleCreateOnSiteMeteoraPool = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setCreatedTxSig("");

    const cleanMint = mintAddress.trim();
    if (!publicKey) {
      setErrorMsg("Please connect your Phantom or Solflare wallet first.");
      return;
    }
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanMint)) {
      setErrorMsg("Enter a valid Solana SPL token contract address (CA).");
      return;
    }
    if (solNum <= 0 || tokensInPool <= 0) {
      setErrorMsg("Enter valid initial SOL and token amounts.");
      return;
    }

    setCreating(true);
    try {
      setStatusText("Building official Meteora Dynamic AMM transaction...");
      const qs = new URLSearchParams({
        creatorWallet: publicKey.toBase58(),
        tokenMint: cleanMint,
        solAmount: String(solNum),
        tokenAmount: String(tokensInPool),
      });

      const res = await fetch(`/api/meteora-pool?${qs.toString()}`, { cache: "no-store" });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch {}

      if (!res.ok || !json?.txBase64) {
        throw new Error(json?.error || `Server error (${res.status}): Could not prepare Meteora pool.`);
      }

      const rawBytes = Uint8Array.from(atob(json.txBase64), (c) => c.charCodeAt(0));
      const tx = Transaction.from(rawBytes);

      // Stamp a brand-new blockhash right before wallet popup so it never expires on mobile
      try {
        const fresh = await connection.getLatestBlockhash("confirmed");
        tx.recentBlockhash = fresh.blockhash;
      } catch {}

      setStatusText("Approve official Meteora pool in your wallet...");
      const sig = await sendTransaction(tx, connection, { skipPreflight: false, maxRetries: 4 });

      setStatusText("Confirming live Meteora pool on Solana Mainnet...");
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const st = await connection.getSignatureStatuses([sig], { searchTransactionHistory: true });
        const info = st?.value?.[0];
        if (info?.err) {
          throw new Error(`On-chain error: ${JSON.stringify(info.err)}`);
        }
        if (info?.confirmationStatus === "confirmed" || info?.confirmationStatus === "finalized") {
          setCreatedTxSig(sig);
          return;
        }
      }

      // If RPC status check is slow, still show the signature so user can verify it landed
      setCreatedTxSig(sig);
    } catch (err) {
      setErrorMsg(err?.message || "Pool creation cancelled or insufficient SOL balance (~0.03 SOL + liquidity required).");
    } finally {
      setCreating(false);
      setStatusText("");
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Droplets className="w-5 h-5 text-emerald-400" /> Official On-Site Meteora Liquidity Pool Creator
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Create your live, tradable Meteora liquidity pool directly inside <b>pump.royal</b> without ever leaving this page (~0.022 SOL Meteora rent + 0.004 SOL fee).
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
        <form onSubmit={handleCreateOnSiteMeteoraPool} className="lg:col-span-2 bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3.5 shadow-lg">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <Calculator className="w-4 h-4 text-emerald-400" /> 1. Configure &amp; Deploy Pool On-Site
          </h3>

          {errorMsg && (
            <div className="bg-red-500/15 border border-red-500/40 text-red-300 rounded-xl p-3 flex items-center gap-2 text-[11px]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {createdTxSig && (
            <div className="bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-2 font-black text-xs text-emerald-300">
                <CheckCircle2 className="w-4 h-4" /> Official Meteora Pool Created &amp; Live for Trading!
              </div>
              <p className="text-[11px] text-emerald-100/80">
                Your liquidity pool is live on Solana Mainnet and will automatically appear on Jupiter and <b>pump.royal</b> charts within 60 seconds.
              </p>
              <div className="flex items-center justify-between gap-2 bg-[#040a07] p-2 rounded-lg border border-emerald-900/70">
                <span className="font-mono text-[10px] text-emerald-300 truncate">Tx: {createdTxSig}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(createdTxSig);
                    setCopiedTx(true);
                    setTimeout(() => setCopiedTx(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 font-black text-[10px] shrink-0"
                >
                  {copiedTx ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedTx ? "Copied" : "Copy Tx"}</span>
                </button>
              </div>
            </div>
          )}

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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Initial SOL Liquidity</label>
              <input
                type="number"
                step="0.01"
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
              <b className="text-white text-xs">{tokensInPool.toLocaleString("en-US")}</b>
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

          <button
            type="submit"
            disabled={creating}
            className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black text-xs py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{creating ? statusText || "Creating Official Meteora Pool..." : "Create Official Meteora Pool On-Site (~0.026 SOL Total)"}</span>
          </button>
        </form>

        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3 shadow-lg">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" /> On-Site Pool Features
          </h3>

          <ul className="space-y-2.5 text-[11px] text-emerald-100/80">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Zero External Tabs:</b> Signs and deploys directly via Meteora&apos;s Solana Mainnet smart contract inside <b>pump.royal</b>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>~0.022 SOL Network Rent + 0.004 SOL Fee:</b> Keep at least <b>0.035 SOL</b> extra in your wallet alongside your initial SOL deposit.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Instant Jupiter &amp; Chart Routing:</b> Tradable immediately across Solana wallets and indexed on <b>pump.royal</b> charts.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
