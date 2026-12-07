"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Coins, PlusCircle, Copy, Check, Droplets, Sparkles, Flame, Send, Users, RefreshCw, Download, BarChart2, CheckCircle2 } from "lucide-react";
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
    let offset = 65;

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

export default function CreatedCoinsPage({ onOpenCreate, onOpenPool, onChart }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [createdList, setCreatedList] = useState([]);
  const [listedPoolsMap, setListedPoolsMap] = useState({});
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

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      const pools = JSON.parse(localStorage.getItem("pumproyal_listed_pools") || "[]");
      const poolLookup = {};
      if (Array.isArray(pools)) {
        pools.forEach((p) => {
          const addr = p?.baseToken?.address;
          if (addr) poolLookup[addr] = p;
        });
      }
      setListedPoolsMap(poolLookup);

      // Merge any launched pool coins into createdList so both minted & pooled coins always show
      const byMint = new Map();
      if (Array.isArray(saved)) {
        saved.forEach((c) => {
          if (c?.mint) {
            const lp = poolLookup[c.mint];
            byMint.set(c.mint, {
              ...c,
              name: lp?.baseToken?.name || c.name,
              symbol: lp?.baseToken?.symbol || c.symbol,
              logoUrl: lp?.info?.imageUrl || c.logoUrl || "",
            });
          }
        });
      }
      if (Array.isArray(pools)) {
        pools.forEach((p) => {
          const m = p?.baseToken?.address;
          if (m && !byMint.has(m)) {
            byMint.set(m, {
              name: p.baseToken?.name || "Royal Coin",
              symbol: p.baseToken?.symbol || "ROYAL",
              mint: m,
              supply: 1000000000,
              decimals: 6,
              logoUrl: p.info?.imageUrl || "",
              createdAt: Date.now(),
            });
          }
        });
      }
      setCreatedList(Array.from(byMint.values()));
    } catch {}
  }, []);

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

      // Read on-chain Metaplex metadata for each token so real Name & 3D Logo appear
      await Promise.all(
        mints.slice(0, 12).map(async (m) => {
          const onChain = await readOnChainMetaplexMeta(connection, m);
          if (onChain) metaByMint.set(m, onChain);
        })
      );

      try {
        const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
        const dRes = await fetch(`${dexOrigin}/latest/dex/tokens/${mints.slice(0, 20).join(",")}`);
        if (dRes.ok) {
          const dJson = await dRes.json();
          (dJson?.pairs || []).forEach((p) => {
            const m = p.baseToken?.address;
            if (m) {
              const prev = metaByMint.get(m) || {};
              metaByMint.set(m, {
                name: prev.name || p.baseToken?.name || "",
                symbol: prev.symbol || p.baseToken?.symbol || "",
                image: prev.image || p.info?.imageUrl || "",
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

        let changed = false;
        candidates.forEach((info) => {
          const m = info.mint;
          if (!m) return;
          const meta = metaByMint.get(m);
          const existing = map.get(m);

          if (!existing) {
            map.set(m, {
              name: meta?.name || `SPL Token (${m.slice(0, 4)}...${m.slice(-4)})`,
              symbol: meta?.symbol || m.slice(0, 4).toUpperCase(),
              mint: m,
              supply: 1000000000,
              decimals: Number(info.tokenAmount?.decimals ?? 6),
              logoUrl: meta?.image || "",
              createdAt: Date.now(),
            });
            changed = true;
          } else if (meta && (!existing.logoUrl || existing.name.startsWith("SPL Token"))) {
            map.set(m, {
              ...existing,
              name: meta.name || existing.name,
              symbol: meta.symbol || existing.symbol,
              logoUrl: meta.image || existing.logoUrl,
            });
            changed = true;
          }
        });

        const merged = Array.from(map.values());
        if (changed) {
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

      const onChain = await readOnChainMetaplexMeta(connection, clean);
      let tokenName = onChain?.name || "";
      let tokenSym = onChain?.symbol || "";
      let logoUrl = onChain?.image || "";

      if (!tokenName || !logoUrl) {
        try {
          const sRes = await fetch(`/api/search?q=${encodeURIComponent(clean)}`);
          if (sRes.ok) {
            const sJson = await sRes.json();
            const hit = (sJson?.coins || [])[0];
            if (!tokenName && hit?.baseToken?.name) tokenName = hit.baseToken.name;
            if (!tokenSym && hit?.baseToken?.symbol) tokenSym = hit.baseToken.symbol;
            if (!logoUrl && hit?.info?.imageUrl) logoUrl = hit.info.imageUrl;
          }
        } catch {}
      }

      const record = {
        name: tokenName || `SPL Token (${clean.slice(0, 4)}...${clean.slice(-4)})`,
        symbol: tokenSym || clean.slice(0, 5).toUpperCase(),
        mint: clean,
        supply: supplyNum,
        decimals: mintInfo.decimals,
        logoUrl,
        createdAt: Date.now(),
      };

      const filtered = createdList.filter((x) => x.mint !== clean);
      persistCoins([record, ...filtered]);
      setImportCa("");
      setTxMsg(`Imported ${record.name} ($${record.symbol}) into My Coins!`);
    } catch {
      setTxMsg("Could not find that SPL token mint on Solana Mainnet.");
    } finally {
      setImporting(false);
    }
  };

  const openCoinChart = (item) => {
    if (!onChart) return;
    const activePool = listedPoolsMap[item.mint];
    if (activePool) {
      onChart(activePool);
      return;
    }
    onChart({
      pairAddress: item.mint,
      createdAt: new Date(item.createdAt || Date.now()).toISOString(),
      isFresh: true,
      isRoyalVerified: true,
      baseToken: {
        address: item.mint,
        name: item.name || "Royal Coin",
        symbol: item.symbol || "ROYAL",
      },
      info: { imageUrl: item.logoUrl || "" },
      priceUsd: 0.0000000018,
      priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
      volume: { h24: 0 },
      liquidity: { usd: 0 },
      marketCap: 1.8,
    });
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
            <Coins className="w-5 h-5 text-emerald-400" /> My Launched SPL Coins &amp; Liquidity Pools ({createdList.length})
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Shows every coin you minted or launched a liquidity pool for—click any coin to view its full live chart, market cap, and holders.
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
            const hasLivePool = Boolean(listedPoolsMap[mint]);
            const isBurnOpen = activeAction?.mint === mint && activeAction?.type === "burn";
            const isDropOpen = activeAction?.mint === mint && activeAction?.type === "airdrop";

            return (
              <div
                key={mint || idx}
                className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    onClick={() => openCoinChart(item)}
                    className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
                  >
                    {item.logoUrl ? (
                      <img src={item.logoUrl} alt={item.symbol} className="w-11 h-11 rounded-xl object-cover border border-emerald-400/60 shrink-0" />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center font-black text-emerald-300 text-sm shrink-0">
                        {(item.symbol || "SP").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-black text-sm text-white group-hover:text-emerald-300 truncate transition">
                          {item.name} <span className="text-emerald-400">(${item.symbol})</span>
                        </h3>
                        {hasLivePool && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-[9px] shrink-0">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Pool Live
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-emerald-200/60 block">
                        1,000,000,000 Supply • {hasLivePool ? "80% Market / 20% Equity" : "100% Creator Owned"}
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

                {/* Live Pool Status & Full Chart Action Bar */}
                <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Droplets className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <span className="font-black text-[11px] text-white block">
                        {hasLivePool ? "Meteora Liquidity Pool Active" : "Launch Liquidity Pool (~0.042 SOL)"}
                      </span>
                      <span className="text-[10px] text-emerald-200/60">
                        {hasLivePool ? "Listed live on pump.royal" : "80% Market Pool / 20% Creator Share"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openCoinChart(item)}
                      className="inline-flex items-center gap-1 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/50 text-emerald-300 hover:text-black font-black text-[11px] px-2.5 py-2 rounded-lg transition"
                    >
                      <BarChart2 className="w-3.5 h-3.5" />
                      <span>Chart</span>
                    </button>

                    {!hasLivePool && (
                      <button
                        type="button"
                        onClick={() => onOpenPool && onOpenPool()}
                        className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-3 py-2 rounded-lg transition"
                      >
                        <Droplets className="w-3.5 h-3.5" />
                        <span>Add Pool</span>
                      </button>
                    )}
                  </div>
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
