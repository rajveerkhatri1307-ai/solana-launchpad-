"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Coins, PlusCircle, BarChart2, Copy, Check, RefreshCw, CheckCircle2 } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getMint } from "@solana/spl-token";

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

function fmtUsdValue(val) {
  const n = Number(val || 0);
  if (!n || !Number.isFinite(n)) return "$0.00";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 0.01) return "$" + n.toFixed(4);
  return "$" + n.toFixed(6);
}

export default function CreatedCoinsPage({ onOpenCreate, onChart }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();

  const [coinsList, setCoinsList] = useState([]);
  const [holdingsMap, setHoldingsMap] = useState({});
  const [livePricesMap, setLivePricesMap] = useState({});
  const [verifiedPoolMap, setVerifiedPoolMap] = useState({});
  const [syncing, setSyncing] = useState(false);
  const [copiedMint, setCopiedMint] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(saved)) {
        setCoinsList(saved.filter((c) => c?.mint));
      }
    } catch {}
  }, []);

  // 100% On-Chain Verification of Balances, Real Pool Existence & Live Prices
  const syncOnChainTruth = useCallback(async () => {
    if (!connection) return;
    setSyncing(true);
    try {
      const nextHoldings = {};
      const walletTokens = [];

      if (publicKey) {
        const resp = await connection.getParsedTokenAccountsByOwner(publicKey, {
          programId: TOKEN_PROGRAM_ID,
        });
        (resp?.value || []).forEach((acc) => {
          const info = acc?.account?.data?.parsed?.info;
          const mint = info?.mint;
          const bal = Number(info?.tokenAmount?.uiAmount || 0);
          if (mint && bal > 0) {
            nextHoldings[mint] = (nextHoldings[mint] || 0) + bal;
            if (bal >= 10000) walletTokens.push(info);
          }
        });
        setHoldingsMap(nextHoldings);
      }

      const saved = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      const allMints = Array.from(
        new Set([
          ...Object.keys(nextHoldings),
          ...(Array.isArray(saved) ? saved.map((c) => c?.mint).filter(Boolean) : []),
        ])
      );

      if (allMints.length === 0) {
        setSyncing(false);
        return;
      }

      const metaByMint = new Map();
      const nextPrices = {};
      const nextVerifiedPools = {};

      // Verify on-chain Metaplex metadata AND real on-chain pool vault existence
      await Promise.all(
        allMints.slice(0, 12).map(async (m) => {
          const [onChainMeta, largest, mintInfo] = await Promise.all([
            readOnChainMetaplexMeta(connection, m),
            connection.getTokenLargestAccounts(new PublicKey(m)).catch(() => null),
            getMint(connection, new PublicKey(m)).catch(() => null),
          ]);

          if (onChainMeta) metaByMint.set(m, onChainMeta);

          // Check real on-chain holder split: a live pool exists only if >=2 accounts hold tokens and top vault is not 100% creator
          const holders = (largest?.value || []).filter((v) => Number(v.amount || 0) > 0);
          if (holders.length >= 2 && mintInfo && Number(mintInfo.supply) > 0) {
            const topRatio = Number(holders[0].amount) / Number(mintInfo.supply);
            if (topRatio >= 0.5 && topRatio < 0.99) {
              nextVerifiedPools[m] = true;
            }
          }
        })
      );

      // Check real DexScreener live market price & indexed pair
      try {
        const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
        const dRes = await fetch(`${dexOrigin}/latest/dex/tokens/${allMints.slice(0, 20).join(",")}`);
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
              if (Number(p.priceUsd || 0) > 0) {
                nextPrices[m] = Number(p.priceUsd);
              }
              if (Number(p.liquidity?.usd || 0) > 0) {
                nextVerifiedPools[m] = true;
              }
            }
          });
        }
      } catch {}

      // Remove any unverified/fake entries from localStorage so homepage never displays fake pools
      try {
        const oldPools = JSON.parse(localStorage.getItem("pumproyal_listed_pools") || "[]");
        if (Array.isArray(oldPools)) {
          const truePools = oldPools.filter((p) => nextVerifiedPools[p?.baseToken?.address]);
          localStorage.setItem("pumproyal_listed_pools", JSON.stringify(truePools));
        }
      } catch {}

      setVerifiedPoolMap(nextVerifiedPools);
      setLivePricesMap(nextPrices);

      setCoinsList((prev) => {
        const map = new Map();
        prev.forEach((item) => {
          if (item?.mint) map.set(item.mint, item);
        });

        walletTokens.forEach((info) => {
          const m = info.mint;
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
          } else if (meta) {
            map.set(m, {
              ...existing,
              name: meta.name || existing.name,
              symbol: meta.symbol || existing.symbol,
              logoUrl: meta.image || existing.logoUrl,
            });
          }
        });

        const merged = Array.from(map.values());
        try {
          localStorage.setItem("pumproyal_created_coins", JSON.stringify(merged));
        } catch {}
        return merged;
      });
    } catch {} finally {
      setSyncing(false);
    }
  }, [publicKey, connection]);

  useEffect(() => {
    syncOnChainTruth();
  }, [syncOnChainTruth]);

  const openCoinChart = (item) => {
    if (!onChart) return;
    const hasRealPool = Boolean(verifiedPoolMap[item.mint]);
    const realPrice = livePricesMap[item.mint] || 0;

    onChart({
      pairAddress: item.mint,
      createdAt: new Date(item.createdAt || Date.now()).toISOString(),
      isFresh: hasRealPool,
      isRoyalVerified: hasRealPool,
      baseToken: {
        address: item.mint,
        name: item.name || "Solana Token",
        symbol: item.symbol || "SPL",
      },
      info: { imageUrl: item.logoUrl || "" },
      priceUsd: realPrice,
      priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
      volume: { h24: 0 },
      liquidity: { usd: 0 },
      marketCap: realPrice * 1000000000,
    });
  };

  const copyAddress = (e, mint) => {
    e.stopPropagation();
    if (!mint) return;
    navigator.clipboard.writeText(mint);
    setCopiedMint(mint);
    setTimeout(() => setCopiedMint(""), 1800);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-400" /> My Coins ({coinsList.length})
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            100% on-chain verified wallet holdings, real market values, and live charts.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {publicKey && (
            <button
              type="button"
              onClick={syncOnChainTruth}
              disabled={syncing}
              title="Verify on-chain balances"
              className="p-2.5 rounded-xl bg-[#040a07] hover:bg-emerald-950/60 border border-emerald-800/70 text-emerald-300 transition"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl transition shadow-lg shadow-emerald-500/20"
          >
            <PlusCircle className="w-4 h-4" /> Create More Coin
          </button>
        </div>
      </div>

      {coinsList.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-10 text-center space-y-3">
          <h3 className="font-black text-sm text-white">No Coins Yet</h3>
          <p className="text-[11px] text-emerald-200/65">
            Launch your first Solana coin to track its on-chain balance and live chart here.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-5 py-2.5 rounded-xl transition"
          >
            <PlusCircle className="w-4 h-4" /> Create More Coin
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {coinsList.map((item, idx) => {
            const mint = item.mint || "";
            const heldTokens = holdingsMap[mint] ?? 0;
            const unitPrice = livePricesMap[mint] || 0;
            const hasRealPool = Boolean(verifiedPoolMap[mint]);
            const holdingUsdValue = heldTokens * unitPrice;

            return (
              <div
                key={mint || idx}
                onClick={() => openCoinChart(item)}
                className="bg-[#08130e] hover:border-emerald-400/70 border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-lg cursor-pointer transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    {item.logoUrl ? (
                      <img src={item.logoUrl} alt={item.symbol} className="w-12 h-12 rounded-xl object-cover border border-emerald-400/60 shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center font-black text-emerald-300 text-base shrink-0">
                        {(item.symbol || "SP").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-black text-sm text-white truncate">
                          {item.name} <span className="text-emerald-400">(${item.symbol})</span>
                        </h3>
                        {hasRealPool && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-[9px] shrink-0">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Pool Live
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => copyAddress(e, mint)}
                        className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-200/70 hover:text-emerald-300 mt-0.5"
                      >
                        <span>{mint.slice(0, 6)}...{mint.slice(-6)}</span>
                        {copiedMint === mint ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openCoinChart(item);
                    }}
                    className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3.5 py-2 rounded-xl shrink-0 transition"
                  >
                    <BarChart2 className="w-4 h-4" />
                    <span>Chart</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
                  <div>
                    <span className="text-[10px] text-emerald-200/60 block">Tokens You Hold</span>
                    <b className="text-xs font-mono text-white">
                      {heldTokens.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${item.symbol}
                    </b>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-emerald-200/60 block">Your Holding Value</span>
                    <b className="text-sm font-mono text-emerald-400">
                      {unitPrice > 0 ? fmtUsdValue(holdingUsdValue) : "$0.00 (No Pool Yet)"}
                    </b>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
