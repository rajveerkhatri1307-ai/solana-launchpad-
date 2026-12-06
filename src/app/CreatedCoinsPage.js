"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Coins, PlusCircle, Copy, Check, Droplets, Sparkles, Flame, Send, Users, RefreshCw, Download } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  getMint,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createBurnInstruction,
  createTransferInstruction,
} from "@solana/spl-token";

export default function CreatedCoinsPage({ onOpenCreate, onOpenPool }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [createdList, setCreatedList] = useState([]);
  const [scanningWallet, setScanningWallet] = useState(false);
  const [importCa, setImportCa] = useState("");
  const [importing, setImporting] = useState(false);

  const [copiedMint, setCopiedMint] = useState("");
  const [copiedRef, setCopiedRef] = useState(false);

  const [activeAction, setActiveAction] = useState(null);
  const [burnAmount, setBurnAmount] = useState("1000000");
  const [airdropWallets, setAirdropWallets] = useState("");
  const [airdropEachAmount, setAirdropEachAmount] = useState("10000");
  const [busy, setBusy] = useState(false);
  const [txMsg, setTxMsg] = useState("");

  const persistCoins = (nextList) => {
    setCreatedList(nextList);
    try {
      localStorage.setItem("pumproyal_created_coins", JSON.stringify(nextList));
    } catch {}
  };

  // Load saved localStorage coins on mount
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(saved)) setCreatedList(saved);
    } catch {}
  }, []);

  // Automatically scan connected Phantom/Solflare wallet for minted SPL tokens on-chain
  const syncWalletTokens = useCallback(async () => {
    if (!publicKey || !connection) return;
    setScanningWallet(true);
    try {
      const resp = await connection.getParsedTokenAccountsByOwner(publicKey, {
        programId: TOKEN_PROGRAM_ID,
      });

      const candidates = (resp?.value || [])
        .map((acc) => acc?.account?.data?.parsed?.info)
        .filter((info) => info && Number(info?.tokenAmount?.uiAmount || 0) >= 10000);

      if (candidates.length === 0) {
        setScanningWallet(false);
        return;
      }

      const mints = candidates.map((c) => c.mint);
      const metaByMint = new Map();

      try {
        const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
        const dRes = await fetch(`${dexOrigin}/latest/dex/tokens/${mints.slice(0, 20).join(",")}`);
        if (dRes.ok) {
          const dJson = await dRes.json();
          (dJson?.pairs || []).forEach((p) => {
            const m = p.baseToken?.address;
            if (m && !metaByMint.has(m)) {
              metaByMint.set(m, {
                name: p.baseToken?.name || "",
                symbol: p.baseToken?.symbol || "",
                logoUrl: p.info?.imageUrl || "",
              });
            }
          });
        }
      } catch {}

      setCreatedList((prev) => {
        const map = new Map();
        prev.forEach((item) => {
          if (item?.mint) map.set(item.mint, item);
        });

        let added = false;
        candidates.forEach((info) => {
          const m = info.mint;
          if (!m || map.has(m)) return;
          const dex = metaByMint.get(m);
          map.set(m, {
            name: dex?.name || `SPL Token (${m.slice(0, 4)}...${m.slice(-4)})`,
            symbol: dex?.symbol || m.slice(0, 4).toUpperCase(),
            mint: m,
            supply: Number(info.tokenAmount?.uiAmount || 1000000000),
            decimals: Number(info.tokenAmount?.decimals ?? 6),
            logoUrl: dex?.logoUrl || "",
            createdAt: Date.now(),
          });
          added = true;
        });

        const merged = Array.from(map.values());
        if (added) {
          try {
            localStorage.setItem("pumproyal_created_coins", JSON.stringify(merged));
          } catch {}
        }
        return merged;
      });
    } catch {} finally {
      setScanningWallet(false);
    }
  }, [publicKey, connection]);

  useEffect(() => {
    syncWalletTokens();
  }, [syncWalletTokens]);

  // Manual 1-Click Import by Contract Address (CA)
  const handleImportByCa = async (e) => {
    e.preventDefault();
    const clean = importCa.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(clean)) {
      setTxMsg("Enter a valid Solana token contract address (CA) from your Phantom wallet.");
      return;
    }

    setImporting(true);
    setTxMsg("");
    try {
      const mintPk = new PublicKey(clean);
      const mintInfo = await getMint(connection, mintPk);
      const supplyNum = Math.round(Number(mintInfo.supply) / Math.pow(10, mintInfo.decimals)) || 1000000000;

      let tokenName = `SPL Token (${clean.slice(0, 4)}...${clean.slice(-4)})`;
      let tokenSym = clean.slice(0, 5).toUpperCase();
      let logoUrl = "";

      try {
        const sRes = await fetch(`/api/search?q=${encodeURIComponent(clean)}`);
        if (sRes.ok) {
          const sJson = await sRes.json();
          const hit = (sJson?.coins || [])[0];
          if (hit?.baseToken?.name) tokenName = hit.baseToken.name;
          if (hit?.baseToken?.symbol) tokenSym = hit.baseToken.symbol;
          if (hit?.info?.imageUrl) logoUrl = hit.info.imageUrl;
        }
      } catch {}

      const record = {
        name: tokenName,
        symbol: tokenSym,
        mint: clean,
        supply: supplyNum,
        decimals: mintInfo.decimals,
        logoUrl,
        createdAt: Date.now(),
      };

      const filtered = createdList.filter((x) => x.mint !== clean);
      persistCoins([record, ...filtered]);
      setImportCa("");
      setTxMsg(`Imported ${tokenName} ($${tokenSym}) into My Coins!`);
    } catch {
      setTxMsg("Could not find that SPL token mint on Solana Mainnet.");
    } finally {
      setImporting(false);
    }
  };

  const copyAddress = (mint) => {
    if (!mint) return;
    navigator.clipboard.writeText(mint);
    setCopiedMint(mint);
    setTimeout(() => setCopiedMint(""), 1800);
  };

  const handleBurnTokens = async (coin) => {
    if (!publicKey) {
      setTxMsg("Connect your creator wallet first.");
      return;
    }
    const amt = Number(burnAmount || 0);
    if (!amt || amt <= 0) return;

    setBusy(true);
    setTxMsg("Preparing on-chain SPL burn transaction...");
    try {
      const mintPk = new PublicKey(coin.mint);
      const userAta = await getAssociatedTokenAddress(mintPk, publicKey);
      const dec = Number(coin.decimals || 6);
      const rawAmt = BigInt(Math.floor(amt)) * BigInt(Math.pow(10, dec));

      const tx = new Transaction().add(createBurnInstruction(userAta, mintPk, publicKey, rawAmt));
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      setTxMsg(`Successfully burned ${amt.toLocaleString("en-US")} $${coin.symbol} permanently on-chain!`);
    } catch (err) {
      setTxMsg(err?.message || "Burn cancelled or failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleBatchAirdrop = async (coin) => {
    if (!publicKey) {
      setTxMsg("Connect your creator wallet first.");
      return;
    }
    const lines = airdropWallets
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s))
      .slice(0, 12);

    const perAmt = Number(airdropEachAmount || 0);
    if (lines.length === 0 || perAmt <= 0) {
      setTxMsg("Paste at least 1 valid Solana wallet address and token amount.");
      return;
    }

    setBusy(true);
    setTxMsg(`Building batch airdrop for ${lines.length} wallets...`);
    try {
      const mintPk = new PublicKey(coin.mint);
      const sourceAta = await getAssociatedTokenAddress(mintPk, publicKey);
      const dec = Number(coin.decimals || 6);
      const rawEach = BigInt(Math.floor(perAmt)) * BigInt(Math.pow(10, dec));

      const tx = new Transaction();
      for (const destStr of lines) {
        const destPk = new PublicKey(destStr);
        const destAta = await getAssociatedTokenAddress(mintPk, destPk);
        const info = await connection.getAccountInfo(destAta);
        if (!info) {
          tx.add(createAssociatedTokenAccountInstruction(publicKey, destAta, destPk, mintPk));
        }
        tx.add(createTransferInstruction(sourceAta, destAta, publicKey, rawEach));
      }

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      setTxMsg(`Sent ${perAmt.toLocaleString("en-US")} $${coin.symbol} each to ${lines.length} community wallets!`);
    } catch (err) {
      setTxMsg(err?.message || "Airdrop failed or cancelled.");
    } finally {
      setBusy(false);
    }
  };

  const referralUrl =
    typeof window !== "undefined" && publicKey
      ? `${window.location.origin}/?ref=${publicKey.toBase58()}`
      : "";

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-400" /> My Launched SPL Coins &amp; Creator Suite ({createdList.length})
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Auto-syncs with your connected Phantom/Solflare wallet or import any minted coin by Contract Address (`CA`).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {publicKey && (
            <button
              type="button"
              onClick={syncWalletTokens}
              disabled={scanningWallet}
              className="inline-flex items-center gap-1.5 bg-[#040a07] hover:bg-emerald-950/60 border border-emerald-800/70 text-emerald-300 font-black text-xs px-3 py-2.5 rounded-xl transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanningWallet ? "animate-spin" : ""}`} />
              <span>{scanningWallet ? "Scanning..." : "Sync Wallet"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl transition"
          >
            <PlusCircle className="w-4 h-4" /> Create New Coin (0.01 SOL)
          </button>
        </div>
      </div>

      {/* Import Previously Minted Coin by CA */}
      <form onSubmit={handleImportByCa} className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 flex flex-col sm:flex-row items-center gap-2">
        <span className="text-[11px] font-bold text-emerald-200/80 shrink-0">
          Missing an older coin? Paste CA from Phantom:
        </span>
        <input
          value={importCa}
          onChange={(e) => setImportCa(e.target.value)}
          placeholder="Paste Solana token mint address (CA)..."
          className="w-full flex-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white font-mono text-[11px] outline-none"
        />
        <button
          type="submit"
          disabled={importing}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/50 text-emerald-300 hover:text-black font-black text-xs px-4 py-2 rounded-xl shrink-0 transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{importing ? "Importing..." : "Import Coin"}</span>
        </button>
      </form>

      {referralUrl && (
        <div className="bg-gradient-to-r from-[#091c14] to-[#08130e] border border-emerald-500/40 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <span className="font-black text-xs text-white block">Your 50% Instant SOL Referral Link</span>
              <span className="text-[10px] text-emerald-200/70">
                Share your link—every coin minted through it sends <b>0.005 SOL</b> directly to your connected wallet automatically.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(referralUrl);
              setCopiedRef(true);
              setTimeout(() => setCopiedRef(false), 2000);
            }}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/50 text-emerald-300 hover:text-black font-black text-[11px] px-3.5 py-2 rounded-xl shrink-0 transition"
          >
            {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedRef ? "Referral Link Copied!" : "Copy Partner Link"}</span>
          </button>
        </div>
      )}

      {txMsg && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 rounded-xl p-3 font-bold text-[11px]">
          {txMsg}
        </div>
      )}

      {createdList.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-10 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-emerald-400 mx-auto" />
          <h3 className="font-black text-sm text-white">No Coins Loaded Yet</h3>
          <p className="text-[11px] text-emerald-200/65 max-w-md mx-auto">
            Connect the Phantom wallet you used to mint your coin (or paste its Contract Address above) to load it immediately.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-5 py-2.5 rounded-xl transition"
          >
            <PlusCircle className="w-4 h-4" /> Launch Your First Coin
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {createdList.map((item, idx) => {
            const mint = item.mint || "";
            const isBurnOpen = activeAction?.mint === mint && activeAction?.type === "burn";
            const isDropOpen = activeAction?.mint === mint && activeAction?.type === "airdrop";

            return (
              <div
                key={mint || idx}
                className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.logoUrl ? (
                      <img src={item.logoUrl} alt={item.symbol} className="w-10 h-10 rounded-xl object-cover border border-emerald-500/40 shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-400 text-sm shrink-0">
                        {(item.symbol || "SP").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-black text-sm text-white truncate">
                        {item.name || "Solana Token"} <span className="text-emerald-400">(${item.symbol || "SPL"})</span>
                      </h3>
                      <span className="text-[10px] text-emerald-200/60 block">
                        Supply: {Number(item.supply || 1000000000).toLocaleString("en-US")} • 100% Ownership
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyAddress(mint)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[10px] hover:text-white shrink-0"
                  >
                    {copiedMint === mint ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedMint === mint ? "Copied" : `${mint.slice(0, 4)}...${mint.slice(-4)}`}</span>
                  </button>
                </div>

                <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Droplets className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <span className="font-black text-[11px] text-white block">Add Liquidity (~0.026 SOL Total)</span>
                      <span className="text-[10px] text-emerald-200/60">Deploy official Meteora pool on-site</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenPool && onOpenPool()}
                    className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-3 py-2 rounded-lg shrink-0 transition"
                  >
                    <Droplets className="w-3.5 h-3.5" />
                    <span>Create On-Site Pool</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveAction(isBurnOpen ? null : { mint, type: "burn" })}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border font-black text-[11px] transition ${
                      isBurnOpen
                        ? "bg-red-500 text-white border-red-400"
                        : "bg-[#040a07] border-emerald-900/70 text-red-300 hover:border-red-400/60"
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" /> Burn Supply
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveAction(isDropOpen ? null : { mint, type: "airdrop" })}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border font-black text-[11px] transition ${
                      isDropOpen
                        ? "bg-emerald-500 text-black border-emerald-400"
                        : "bg-[#040a07] border-emerald-900/70 text-emerald-300 hover:border-emerald-400/60"
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" /> Batch Airdrop
                  </button>
                </div>

                {isBurnOpen && (
                  <div className="bg-[#040a07] border border-red-500/40 rounded-xl p-3 space-y-2">
                    <span className="font-black text-[11px] text-red-300 block">Permanently Burn ${item.symbol} Tokens</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={burnAmount}
                        onChange={(e) => setBurnAmount(e.target.value)}
                        className="flex-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleBurnTokens(item)}
                        className="bg-red-500 hover:bg-red-400 text-white font-black px-3 py-1.5 rounded-lg shrink-0"
                      >
                        {busy ? "Burning..." : "Burn Now"}
                      </button>
                    </div>
                  </div>
                )}

                {isDropOpen && (
                  <div className="bg-[#040a07] border border-emerald-500/40 rounded-xl p-3 space-y-2">
                    <span className="font-black text-[11px] text-emerald-300 block">Airdrop ${item.symbol} to Up to 12 Wallets</span>
                    <textarea
                      rows={2}
                      value={airdropWallets}
                      onChange={(e) => setAirdropWallets(e.target.value)}
                      placeholder="Paste Solana wallet addresses (comma or new line separated)..."
                      className="w-full bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none resize-none"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={airdropEachAmount}
                        onChange={(e) => setAirdropEachAmount(e.target.value)}
                        placeholder="Tokens per wallet"
                        className="flex-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleBatchAirdrop(item)}
                        className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-3 py-1.5 rounded-lg shrink-0"
                      >
                        {busy ? "Sending..." : "Send Airdrop"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
