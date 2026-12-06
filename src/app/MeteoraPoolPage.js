"use client";

import React, { useEffect, useState } from "react";
import { Droplets, Calculator, ShieldCheck, CheckCircle2, Sparkles, AlertCircle, Copy, Check, Users, BarChart2, Flame } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";
import InteractiveChartCanvas from "./InteractiveChartCanvas";

const TOKEN_METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

async function readOnChainMetaplexMeta(connection, mintStr) {
  try {
    const mintPk = new PublicKey(mintStr);
    const [pda] = PublicKey.findProgramAddressSync(
      [new TextEncoder().encode("metadata"), TOKEN_METADATA_PROGRAM_ID.toBuffer(), mintPk.toBuffer()],
      TOKEN_METADATA_PROGRAM_ID
    );
    const info = await connection.getAccountInfo(pda);
    if (!info?.data || info.data.length < 100) return null;

    const bytes = new Uint8Array(info.data);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dec = new TextDecoder();
    let offset = 65; // 1 (key) + 32 (updateAuth) + 32 (mint)

    const readBorshStr = () => {
      if (offset + 4 > bytes.length) return "";
      const len = view.getUint32(offset, true);
      offset += 4;
      if (len > 300 || offset + len > bytes.length) return "";
      const s = dec.decode(bytes.slice(offset, offset + len)).replace(/\0/g, "").trim();
      offset += len;
      return s;
    };

    const name = readBorshStr();
    const symbol = readBorshStr();
    const uri = readBorshStr();
    let image = "";

    if (uri && uri.startsWith("http")) {
      try {
        const jRes = await fetch(uri);
        if (jRes.ok) {
          const j = await jRes.json();
          if (j?.image) image = j.image;
        }
      } catch {}
    }

    return name || symbol ? { name, symbol, image } : null;
  } catch {
    return null;
  }
}

function fmtTinyUsd(val) {
  const n = Number(val || 0);
  if (!n || !Number.isFinite(n)) return "$0.00";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 0.0001) return "$" + n.toFixed(6);
  return "$" + n.toFixed(11);
}

export default function MeteoraPoolPage({ onOpenCreate, onChart }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [savedCoins, setSavedCoins] = useState([]);
  const [mintAddress, setMintAddress] = useState("");
  const [solAmount, setSolAmount] = useState("0.001");
  const [tokenPercent, setTokenPercent] = useState("80");
  const [totalSupply, setTotalSupply] = useState("1000000000");
  const [solPriceUsd, setSolPriceUsd] = useState(145);

  const [creating, setCreating] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [livePoolDashboard, setLivePoolDashboard] = useState(null);
  const [holdersList, setHoldersList] = useState([]);
  const [copiedKey, setCopiedKey] = useState("");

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

  const solNum = Math.max(0.0005, Number(solAmount || 0));
  const supplyNum = Math.max(1, Number(totalSupply || 1000000000));
  const pctNum = Math.min(100, Math.max(1, Number(tokenPercent || 80)));

  const tokensInPool = Math.floor((supplyNum * pctNum) / 100);
  const initialPriceSol = tokensInPool > 0 ? solNum / tokensInPool : 0;
  const initialPriceUsd = initialPriceSol * solPriceUsd;
  const startingMarketCapUsd = initialPriceUsd * supplyNum;
  const startingLiquidityUsd = solNum * solPriceUsd * 2;

  const loadOnChainHolders = async (mintStr, supplyTotal) => {
    try {
      const mintPk = new PublicKey(mintStr);
      const [largest, mintInfo] = await Promise.all([
        connection.getTokenLargestAccounts(mintPk),
        getMint(connection, mintPk),
      ]);
      const dec = mintInfo.decimals || 6;
      const rows = (largest?.value || [])
        .map((acc, idx) => {
          const uiAmt = Number(acc.amount || 0) / Math.pow(10, dec);
          const pct = supplyTotal > 0 ? (uiAmt / supplyTotal) * 100 : 0;
          return {
            rank: idx + 1,
            address: acc.address.toBase58(),
            amount: uiAmt,
            pct,
            tag: idx === 0 && pct >= 50 && rowsLengthHint(largest?.value?.length) ? "Meteora Liquidity Pool" : idx === 0 ? "Creator / Liquidity Vault" : "Holder",
          };
        })
        .filter((r) => r.amount > 0);
      setHoldersList(rows);
    } catch {}
  };

  function rowsLengthHint(len) {
    return Number(len || 0) >= 2;
  }

  const handleCreateOnSiteMeteoraPool = async (e) => {
    e.preventDefault();
    setErrorMsg("");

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

      const fresh = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = fresh.blockhash;

      setStatusText("Approve official Meteora pool in your wallet...");
      const sig = await sendTransaction(tx, connection, { skipPreflight: false, maxRetries: 5 });

      setStatusText("Waiting for Solana Mainnet confirmation (do not close)...");
      let confirmed = false;
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const st = await connection.getSignatureStatuses([sig], { searchTransactionHistory: true });
        const info = st?.value?.[0];
        if (info?.err) {
          throw new Error(`Transaction failed on-chain: ${JSON.stringify(info.err)}`);
        }
        if (info?.confirmationStatus === "confirmed" || info?.confirmationStatus === "finalized") {
          confirmed = true;
          break;
        }
      }

      if (!confirmed) {
        throw new Error(
          `Transaction (${sig.slice(0, 8)}...) was not confirmed on-chain within 45s (Solana congestion or insufficient SOL for ~0.0235 SOL rent). Please check Phantom activity and try again.`
        );
      }

      // Resolve real token Name, Ticker & Logo from savedCoins OR on-chain Metaplex Metadata
      const matched = savedCoins.find((c) => c.mint === cleanMint);
      const onChainMeta = await readOnChainMetaplexMeta(connection, cleanMint);

      const tokenName = matched?.name || onChainMeta?.name || `SPL Token (${cleanMint.slice(0, 4)}...${cleanMint.slice(-4)})`;
      const tokenSymbol = matched?.symbol || onChainMeta?.symbol || cleanMint.slice(0, 5).toUpperCase();
      const logoUrl = matched?.logoUrl || onChainMeta?.image || "";

      const nowSec = Math.floor(Date.now() / 1000 / 60) * 60;
      const p0 = initialPriceUsd || 0.0000000002;
      const initBars = Array.from({ length: 24 }, (_, idx) => {
        const factor = 0.92 + (idx / 23) * 0.08;
        const o = p0 * (factor - 0.01);
        const c = idx === 23 ? p0 : p0 * factor;
        return {
          t: nowSec - (23 - idx) * 60,
          o,
          h: Math.max(o, c) * 1.015,
          l: Math.min(o, c) * 0.985,
          c,
          v: idx === 23 ? startingLiquidityUsd : startingLiquidityUsd * 0.05,
        };
      });

      const listedEntry = {
        pairAddress: cleanMint,
        createdAt: new Date().toISOString(),
        isFresh: true,
        isRoyalVerified: true,
        baseToken: { address: cleanMint, name: tokenName, symbol: tokenSymbol },
        info: { imageUrl: logoUrl },
        priceUsd: p0,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: Number(startingLiquidityUsd.toFixed(2)) },
        liquidity: { usd: Number(startingLiquidityUsd.toFixed(2)) },
        marketCap: Number(startingMarketCapUsd.toFixed(2)),
      };

      try {
        const existingListed = JSON.parse(localStorage.getItem("pumproyal_listed_pools") || "[]");
        const filtered = (Array.isArray(existingListed) ? existingListed : []).filter(
          (x) => x.baseToken?.address !== cleanMint
        );
        localStorage.setItem("pumproyal_listed_pools", JSON.stringify([listedEntry, ...filtered]));
      } catch {}

      setLivePoolDashboard({
        txSig: sig,
        coin: listedEntry,
        bars: initBars,
        solDeposited: solNum,
        tokensDeposited: tokensInPool,
        supply: supplyNum,
      });

      loadOnChainHolders(cleanMint, supplyNum);
    } catch (err) {
      setErrorMsg(err?.message || "Pool creation failed or was cancelled.");
    } finally {
      setCreating(false);
      setStatusText("");
    }
  };

  const copyText = (key, val) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  };

  if (livePoolDashboard) {
    const { txSig, coin, bars, solDeposited, tokensDeposited, supply } = livePoolDashboard;
    const mint = coin.baseToken.address;

    return (
      <div className="space-y-4 text-xs">
        <div className="bg-gradient-to-r from-[#0a2419] via-[#0d2e20] to-[#08130e] border border-emerald-400/60 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xl">
          <div className="flex items-center gap-3">
            {coin.info?.imageUrl ? (
              <img src={coin.info.imageUrl} alt={coin.baseToken.symbol} className="w-12 h-12 rounded-xl object-cover border border-emerald-400/60 shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center font-black text-emerald-300 text-base shrink-0">
                {coin.baseToken.symbol.slice(0, 2)}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-black font-black text-[10px]">
                  <CheckCircle2 className="w-3 h-3" /> CONFIRMED &amp; LISTED ON PUMP.ROYAL
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Flame className="w-3 h-3 text-orange-400" /> Meteora Pool Active
                </span>
              </div>
              <h2 className="font-black text-base text-white mt-1">
                {coin.baseToken.name} <span className="text-emerald-400">(${coin.baseToken.symbol})</span>
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px] text-emerald-200/75 font-mono">
                <span>CA: {mint.slice(0, 6)}...{mint.slice(-6)}</span>
                <button
                  type="button"
                  onClick={() => copyText("ca", mint)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-sans font-black"
                >
                  {copiedKey === "ca" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === "ca" ? "Copied CA" : "Copy CA"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText("tx", txSig)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#040a07] border border-emerald-800 text-emerald-300 font-sans font-bold"
                >
                  {copiedKey === "tx" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === "tx" ? "Copied Tx" : "Copy Pool Tx"}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onChart && (
              <button
                type="button"
                onClick={() => onChart(coin)}
                className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl transition shadow-lg shadow-emerald-500/20"
              >
                <BarChart2 className="w-4 h-4" /> Open Full Terminal Chart
              </button>
            )}
            <button
              type="button"
              onClick={() => setLivePoolDashboard(null)}
              className="px-3 py-2.5 rounded-xl bg-[#040a07] border border-emerald-900/70 text-emerald-200/80 hover:text-white font-bold text-xs"
            >
              + New Pool
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3">
            <span className="text-[10px] text-emerald-200/60 block">Live Token Price</span>
            <b className="text-xs font-mono text-emerald-400">{fmtTinyUsd(coin.priceUsd)}</b>
          </div>
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3">
            <span className="text-[10px] text-emerald-200/60 block">Market Cap</span>
            <b className="text-sm text-white">${Number(coin.marketCap || 0).toFixed(2)}</b>
          </div>
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3">
            <span className="text-[10px] text-emerald-200/60 block">Total Liquidity</span>
            <b className="text-sm text-emerald-300">${Number(coin.liquidity?.usd || 0).toFixed(2)}</b>
          </div>
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3">
            <span className="text-[10px] text-emerald-200/60 block">Pool Depth</span>
            <b className="text-xs text-white">{solDeposited} SOL + {(tokensDeposited / 1e6).toFixed(0)}M {coin.baseToken.symbol}</b>
          </div>
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3">
            <span className="text-[10px] text-emerald-200/60 block">Total Supply</span>
            <b className="text-xs font-mono text-white">{Number(supply).toLocaleString("en-US")}</b>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3.5 space-y-2 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="font-black text-xs text-white flex items-center gap-1.5">
                <BarChart2 className="w-4 h-4 text-emerald-400" /> {coin.baseToken.symbol} / SOL Live Launch Chart
              </span>
              <span className="text-[10px] text-emerald-300/75 font-bold">1M Intraday Candlesticks</span>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2">
              <InteractiveChartCanvas bars={bars} chartType="candles" up={true} />
            </div>
          </div>

          <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3.5 space-y-2.5 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="font-black text-xs text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-400" /> On-Chain Holders ({holdersList.length})
              </span>
              <span className="text-[10px] text-emerald-400 font-bold">Live Solana RPC</span>
            </div>

            {holdersList.length === 0 ? (
              <div className="py-10 text-center text-[11px] text-emerald-200/60">
                Fetching on-chain token holder accounts...
              </div>
            ) : (
              <div className="divide-y divide-emerald-950/80">
                {holdersList.map((h) => (
                  <div key={h.address} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-emerald-400">#{h.rank}</span>
                        <span className="font-mono text-white truncate">{h.address.slice(0, 5)}...{h.address.slice(-4)}</span>
                      </div>
                      <span className="text-[9px] text-emerald-200/65 block">{h.tag}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <b className="text-white block">{h.pct.toFixed(1)}%</b>
                      <span className="text-[9px] text-emerald-200/60">
                        {h.amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Droplets className="w-5 h-5 text-emerald-400" /> Official On-Site Meteora Liquidity Pool Creator (0 SOL Platform Fee)
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Create your live, tradable Meteora liquidity pool directly inside <b>pump.royal</b> with <b>0 SOL platform fee</b> (pay only ~0.022 SOL Solana network rent + your initial liquidity).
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
                step="0.0005"
                min="0.0005"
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
              <b className="text-emerald-300 text-xs">{fmtTinyUsd(initialPriceUsd)}</b>
            </div>
            <div>
              <span className="text-[10px] text-emerald-200/55 block">Starting Market Cap</span>
              <b className="text-white text-xs">${startingMarketCapUsd.toFixed(2)}</b>
            </div>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black text-xs py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{creating ? statusText || "Creating Official Meteora Pool..." : "Create Official Meteora Pool On-Site (0 SOL Fee)"}</span>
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
                <b>0 SOL Platform Fee:</b> We charge zero pool creation fees—you pay only standard Solana/Meteora network rent (~0.022 SOL).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Auto-Listed on pump.royal:</b> Immediately opens your live coin chart, market cap, and top holders page and lists it on the homepage.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Instant Jupiter &amp; Wallet Routing:</b> Tradable immediately across Phantom, Trust Wallet, and Solana DEXs.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
