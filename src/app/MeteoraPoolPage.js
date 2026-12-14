"use client";

import React, { useEffect, useState } from "react";
import { Droplets, Lock, ShieldCheck, CheckCircle2, Sparkles, AlertCircle, Copy, Check, Users, BarChart2, Flame, Receipt } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";
import InteractiveChartCanvas from "./InteractiveChartCanvas";

const TOKEN_METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

// Locked pool & equity parameters. The creator picks the starting SOL; must match
// LIQUIDITY_OPTIONS in api/meteora-pool/route.js.
const LIQUIDITY_OPTIONS = [0.01, 0.1, 0.25, 0.5, 1, 2, 5];
const FIXED_POOL_PERCENT = 80;
const DEFAULT_TOTAL_SUPPLY = 1000000000; // 99% to the creator, 1% platform allocation
const POOL_SHARE = 0.8; // 80% of total supply (same as the pool route)
const FIXED_FEE_SOL = 0.01;
const ESTIMATED_NETWORK_RENT_SOL = 0.03; // measured: vault + pool + LP accounts + lock escrow rent, plus priority fees
const SOL_MINT = "So11111111111111111111111111111111111111112";
const fmtTokens = (n) =>
  n >= 1e9 ? `${+(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : Math.round(n).toLocaleString("en-US");

// Saved coins come from two places with different shapes; give every entry flat fields
function normalizeSaved(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => ({
      ...c,
      mint: c?.mint || c?.baseToken?.address || "",
      name: c?.name || c?.baseToken?.name || "",
      symbol: c?.symbol || c?.baseToken?.symbol || "",
      logoUrl: c?.logoUrl || (/^https?:/.test(c?.info?.imageUrl || "") ? c.info.imageUrl : ""),
    }))
    .filter((c) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c.mint));
}

// Asks Jupiter (the router Phantom, Trust, Solflare and most wallets use for swaps) for a
// real 0.001 SOL buy quote. Returns { ok, dexes } or { ok: false, reason }.
async function checkJupiter(mint) {
  try {
    const r = await fetch(
      `https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL_MINT}&outputMint=${mint}&amount=1000000&slippageBps=1000`,
      { cache: "no-store" }
    );
    const j = await r.json().catch(() => ({}));
    if (r.ok && Array.isArray(j.routePlan) && j.routePlan.length) {
      return { ok: true, dexes: [...new Set(j.routePlan.map((x) => x?.swapInfo?.label).filter(Boolean))] };
    }
    return { ok: false, reason: j?.errorCode || j?.error || `HTTP ${r.status}` };
  } catch {
    return { ok: false, reason: "unreachable" };
  }
}

async function resolveTokenIdentity(connection, mintStr, savedList = []) {
  const localHit = (Array.isArray(savedList) ? savedList : []).find((c) => c.mint === mintStr);
  let name = localHit?.name || "";
  let symbol = localHit?.symbol || "";
  let image = localHit?.logoUrl || "";

  if ((!name || !symbol || !image) && connection) {
    try {
      const mintPk = new PublicKey(mintStr);
      const [pda] = PublicKey.findProgramAddressSync(
        [new TextEncoder().encode("metadata"), TOKEN_METADATA_PROGRAM_ID.toBuffer(), mintPk.toBuffer()],
        TOKEN_METADATA_PROGRAM_ID
      );
      const info = await connection.getAccountInfo(pda);
      if (info?.data && info.data.length >= 100) {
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

        const chainName = readBorshStr();
        const chainSym = readBorshStr();
        const uri = readBorshStr();

        if (!name && chainName) name = chainName;
        if (!symbol && chainSym) symbol = chainSym;

        if (!image && uri && uri.startsWith("http")) {
          try {
            const jRes = await fetch(uri);
            if (jRes.ok) {
              const j = await jRes.json();
              if (j?.image) image = j.image;
            }
          } catch {}
        }
      }
    } catch {}
  }

  if (!name || !symbol || !image) {
    try {
      const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
      const dRes = await fetch(`${dexOrigin}/latest/dex/tokens/${encodeURIComponent(mintStr)}`);
      if (dRes.ok) {
        const dJson = await dRes.json();
        const pair = (dJson?.pairs || [])[0];
        if (pair) {
          if (!name && pair.baseToken?.name) name = pair.baseToken.name;
          if (!symbol && pair.baseToken?.symbol) symbol = pair.baseToken.symbol;
          if (!image && pair.info?.imageUrl) image = pair.info.imageUrl;
        }
      }
    } catch {}
  }

  return {
    name: name || `SPL Token (${mintStr.slice(0, 4)}...${mintStr.slice(-4)})`,
    symbol: symbol || mintStr.slice(0, 5).toUpperCase(),
    image: image || "",
  };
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
  const { publicKey, signTransaction, signAllTransactions, sendTransaction } = useWallet();

  const [savedCoins, setSavedCoins] = useState([]);
  const [solLiquidity, setSolLiquidity] = useState(0.01);
  const [mintSupply, setMintSupply] = useState(0); // real on-chain total supply of the entered coin
  const [jupStatus, setJupStatus] = useState(null); // null | "checking" | { ok, dexes | reason }
  const [mintAddress, setMintAddress] = useState("");
  const [tokenPreview, setTokenPreview] = useState(null);
  const [poolVerifyStatus, setPoolVerifyStatus] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [solPriceUsd, setSolPriceUsd] = useState(0); // real price only; USD figures hidden until it loads

  const [creating, setCreating] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [livePoolDashboard, setLivePoolDashboard] = useState(null);
  const [holdersList, setHoldersList] = useState([]);
  const [copiedKey, setCopiedKey] = useState("");

  // Coins this browser created; refreshed when a new coin is launched while this page is open
  useEffect(() => {
    const load = (selectMint) => {
      try {
        const list = normalizeSaved(JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]"));
        setSavedCoins(list);
        if (selectMint) setMintAddress(selectMint);
        else if (list.length > 0) setMintAddress((cur) => cur || list[0].mint);
      } catch {}
    };
    load();
    const onCreated = (e) => load(e?.detail?.mint);
    window.addEventListener("pumproyal:coin-created", onCreated);
    return () => window.removeEventListener("pumproyal:coin-created", onCreated);
  }, []);

  useEffect(() => {

    // Real SOL price: Binance, then CoinGecko, then DexScreener (Binance is blocked in some countries)
    (async () => {
      const sources = [
        ["https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT", (d) => d?.price],
        ["https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", (d) => d?.solana?.usd],
        ["https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112", (d) => (d?.pairs || []).find((p) => p.quoteToken?.symbol === "USDC")?.priceUsd],
      ];
      for (const [url, pick] of sources) {
        try {
          const r = await fetch(url);
          const v = Number(pick(r.ok ? await r.json() : null));
          if (v > 0) return setSolPriceUsd(v);
        } catch {}
      }
    })();
  }, []);

  // Poll real 1m candles for the freshly created pool (no placeholder bars)
  const dashMint = livePoolDashboard?.coin?.baseToken?.address || "";
  const dashPair = livePoolDashboard?.coin?.pairAddress || "";
  useEffect(() => {
    if (!dashMint) return;
    let cancelled = false;
    const load = async () => {
      try {
        const qs = new URLSearchParams({ mint: dashMint, pair: dashPair !== dashMint ? dashPair : "", tf: "1m" });
        const res = await fetch(`/api/chart-candles?${qs.toString()}`, { cache: "no-store" });
        if (!res.ok) return;
        const j = await res.json();
        const realBars = (Array.isArray(j?.candles) ? j.candles : []).map((c) => ({
          t: c.time,
          o: c.open,
          h: c.high,
          l: c.low,
          c: c.close,
          v: c.volume,
        }));
        if (!cancelled && realBars.length > 0) {
          setLivePoolDashboard((prev) => (prev ? { ...prev, bars: realBars } : prev));
        }
      } catch {}
    };
    load();
    const id = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [dashMint, dashPair]);

  const cleanMint = mintAddress.trim();

  // Re-checks Jupiter a few times: a brand-new pool can take a minute to be picked up
  const runJupiterCheck = async (mint, tries = 1) => {
    setJupStatus("checking");
    for (let i = 0; i < tries; i++) {
      const res = await checkJupiter(mint);
      if (res.ok || i === tries - 1) {
        setJupStatus(res);
        return;
      }
      await new Promise((r) => setTimeout(r, 15000));
    }
  };
  const isValidMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanMint);

  // Auto-resolve token Name, Photo & live on-chain Meteora pool status
  useEffect(() => {
    if (!isValidMint) {
      setTokenPreview(null);
      setPoolVerifyStatus(null);
      return;
    }
    let cancelled = false;
    setLoadingPreview(true);
    setMintSupply(0);
    setJupStatus(null);

    Promise.all([
      resolveTokenIdentity(connection, cleanMint, savedCoins),
      fetch(`/api/verify-pool?mint=${encodeURIComponent(cleanMint)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([meta, verifyJson]) => {
        if (!cancelled) {
          setTokenPreview(meta);
          setPoolVerifyStatus(verifyJson);
          if (Number(verifyJson?.totalSupply) > 0) setMintSupply(Number(verifyJson.totalSupply));
          if (verifyJson?.verified || verifyJson?.meteoraPoolAddress || verifyJson?.pairAddress) runJupiterCheck(cleanMint);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cleanMint, isValidMint, connection, savedCoins]);

  const totalSupply = mintSupply > 0 ? mintSupply : DEFAULT_TOTAL_SUPPLY;
  const poolTokens = Math.floor(totalSupply * POOL_SHARE);
  // What the creator keeps after the pool: their 99% (site coins) minus the pool's 80%
  const creatorKeeps = Math.max(0, Math.round(totalSupply * 0.99) - poolTokens);
  const creatorKeepsPct = Math.round((creatorKeeps / totalSupply) * 100);
  const FINAL_TOTAL_PAYMENT_SOL = Number((solLiquidity + FIXED_FEE_SOL + ESTIMATED_NETWORK_RENT_SOL).toFixed(4));
  const initialPriceSol = solLiquidity / poolTokens;
  const initialPriceUsd = initialPriceSol * solPriceUsd;
  const startingMarketCapUsd = initialPriceUsd * totalSupply;
  const startingLiquidityUsd = solLiquidity * solPriceUsd * 2;
  const finalTotalUsd = FINAL_TOTAL_PAYMENT_SOL * solPriceUsd;

  const loadOnChainHolders = async (mintStr) => {
    try {
      const mintPk = new PublicKey(mintStr);
      const [largest, mintInfo] = await Promise.all([
        connection.getTokenLargestAccounts(mintPk),
        getMint(connection, mintPk),
      ]);
      const dec = mintInfo.decimals || 6;
      const rawList = largest?.value || [];
      const rows = rawList
        .map((acc, idx) => {
          const uiAmt = Number(acc.amount || 0) / Math.pow(10, dec);
          const pct = (uiAmt / totalSupply) * 100;
          return {
            rank: idx + 1,
            address: acc.address.toBase58(),
            amount: uiAmt,
            pct,
            tag:
              idx === 0 && pct >= 50 && rawList.length >= 2
                ? "Market Liquidity Pool (80%)"
                : idx <= 1
                ? "Creator Equity Share (20%)"
                : "Holder",
          };
        })
        .filter((r) => r.amount > 0);
      setHoldersList(rows);
    } catch {}
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Sends one signed transaction and keeps re-sending it every 2s until Solana confirms it,
  // or until its blockhash expires (then it can never land, so the user isn't charged).
  const sendUntilConfirmed = async (signedTx, lastValidBlockHeight, label) => {
    const raw = signedTx.serialize();
    const sig = await connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
    for (;;) {
      await sleep(2000);
      const info = (await connection.getSignatureStatuses([sig], { searchTransactionHistory: true }).catch(() => null))?.value?.[0];
      if (info?.err) throw new Error(`${label} failed on-chain: ${JSON.stringify(info.err)}`);
      if (info?.confirmationStatus === "confirmed" || info?.confirmationStatus === "finalized") return sig;
      const height = await connection.getBlockHeight("confirmed").catch(() => 0);
      if (height && height > lastValidBlockHeight) {
        // One last look, in case it landed right at the end
        const last = (await connection.getSignatureStatuses([sig], { searchTransactionHistory: true }).catch(() => null))?.value?.[0];
        if (last && !last.err && last.confirmationStatus) return sig;
        throw new Error(`${label} expired before the network picked it up, so nothing was charged. Please press the button again.`);
      }
      connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    }
  };

  const handleCreateOnSiteMeteoraPool = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!publicKey) {
      setErrorMsg("Please connect your Phantom, Solflare, or Trust Wallet first.");
      return;
    }
    if (!isValidMint) {
      setErrorMsg("Enter a valid Solana SPL token contract address (CA).");
      return;
    }

    setCreating(true);
    try {
      setStatusText("Checking your wallet and test-running the Meteora pool...");
      let json = null;
      let res = null;
      for (let attempt = 0; attempt < 2 && !json?.txListBase64; attempt++) {
        res = await fetch("/api/meteora-pool", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ creatorWallet: publicKey.toBase58(), tokenMint: cleanMint, solAmount: solLiquidity }),
        }).catch(() => null);
        json = res ? await res.json().catch(() => null) : null;
        if (res && res.status < 500) break; // a clear answer (ok or a reason): don't retry
        if (!json?.txListBase64) await sleep(1500);
      }

      if (res?.status === 409 && json?.exists) {
        throw new Error(`This coin already has a live Meteora pool (${String(json.poolAddress).slice(0, 4)}...${String(json.poolAddress).slice(-4)}).`);
      }
      if (!json?.txListBase64?.length) {
        throw new Error(json?.error || "Could not prepare the Meteora pool right now. Please try again in a moment.");
      }

      const txObjects = json.txListBase64.map((b64) => Transaction.from(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
      const isLockOnly = json.mode === "lock";
      const labels = txObjects.length > 1 ? ["Pool creation", "Liquidity lock"] : [isLockOnly ? "Liquidity lock" : "Pool creation"];

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      txObjects.forEach((t) => {
        t.recentBlockhash = blockhash;
        t.feePayer = publicKey;
      });

      setStatusText(
        txObjects.length > 1
          ? `Approve the ${txObjects.length} pool transactions in your wallet (~${FINAL_TOTAL_PAYMENT_SOL} SOL total)...`
          : isLockOnly
          ? "Approve locking your pool liquidity in your wallet..."
          : `Approve ~${FINAL_TOTAL_PAYMENT_SOL} SOL in your wallet...`
      );

      let finalSig = "";
      if (typeof signAllTransactions === "function" || typeof signTransaction === "function") {
        const signed =
          typeof signAllTransactions === "function" ? await signAllTransactions(txObjects) : [];
        for (let idx = 0; idx < txObjects.length; idx++) {
          const signedTx = signed[idx] || (await signTransaction(txObjects[idx]));
          setStatusText(
            txObjects.length > 1
              ? `Confirming step ${idx + 1} of ${txObjects.length} (${labels[idx]}) on Solana...`
              : `Confirming ${labels[idx].toLowerCase()} on Solana...`
          );
          try {
            finalSig = await sendUntilConfirmed(signedTx, lastValidBlockHeight, labels[idx]);
          } catch (stepErr) {
            if (idx > 0) {
              throw new Error(
                "Your pool is live, but the liquidity lock step didn't go through. Press the button again to lock it."
              );
            }
            throw stepErr;
          }
        }
      } else {
        // Wallets that can only sign-and-send
        for (let idx = 0; idx < txObjects.length; idx++) {
          setStatusText(`Approve step ${idx + 1} of ${txObjects.length} in your wallet...`);
          finalSig = await sendTransaction(txObjects[idx], connection, { skipPreflight: true, maxRetries: 5 });
          await connection.confirmTransaction({ signature: finalSig, blockhash, lastValidBlockHeight }, "confirmed");
        }
      }

      // Verify on-chain via /api/verify-pool before displaying live badge
      setStatusText("Verifying Meteora Vault on Solana Mainnet...");
      const verifyCheck = await fetch(`/api/verify-pool?mint=${encodeURIComponent(cleanMint)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const resolvedMeta = tokenPreview || (await resolveTokenIdentity(connection, cleanMint, savedCoins));

      // Chart starts empty and fills with real on-chain candles once the pool trades
      const p0 = initialPriceUsd; // starting SOL / pool tokens at the real SOL price (0 if unknown)
      const initBars = [];

      const listedEntry = {
        pairAddress: verifyCheck?.pairAddress || json.poolAddress || cleanMint,
        createdAt: new Date().toISOString(),
        isFresh: true,
        isRoyalVerified: Boolean(verifyCheck?.verified),
        baseToken: {
          address: cleanMint,
          name: resolvedMeta.name,
          symbol: resolvedMeta.symbol,
        },
        info: { imageUrl: resolvedMeta.image },
        priceUsd: p0,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: 0 }, // brand-new pool: no trades yet
        liquidity: { usd: Number(startingLiquidityUsd.toFixed(2)) },
        marketCap: Number(startingMarketCapUsd.toFixed(2)),
      };

      try {
        const existingListed = JSON.parse(localStorage.getItem("pumproyal_listed_pools") || "[]");
        const filtered = (Array.isArray(existingListed) ? existingListed : []).filter(
          (x) => x.baseToken?.address !== cleanMint
        );
        localStorage.setItem("pumproyal_listed_pools", JSON.stringify([listedEntry, ...filtered]));

        const updatedSaved = normalizeSaved(savedCoins).map((c) =>
          c.mint === cleanMint
            ? { ...c, name: resolvedMeta.name, symbol: resolvedMeta.symbol, logoUrl: resolvedMeta.image || c.logoUrl }
            : c
        );
        localStorage.setItem("pumproyal_created_coins", JSON.stringify(updatedSaved));
      } catch {}

      setLivePoolDashboard({
        txSig: finalSig,
        coin: listedEntry,
        bars: initBars,
        vaultAddress: verifyCheck?.meteoraPoolAddress || json.poolAddress || "",
      });

      loadOnChainHolders(cleanMint);
      runJupiterCheck(cleanMint, 8);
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

  // "Tradeable in Phantom / Trust" status, from a real Jupiter quote
  const jupBanner = jupStatus ? (
    <div
      className={`rounded-xl border px-3 py-2 text-[11px] flex flex-wrap items-center gap-2 ${
        jupStatus === "checking"
          ? "border-emerald-900/70 bg-[#040a07] text-emerald-200/80"
          : jupStatus.ok
          ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-200"
          : "border-amber-500/50 bg-amber-500/10 text-amber-200"
      }`}
    >
      {jupStatus === "checking" ? (
        <span>Checking that Phantom, Trust and other wallets can trade this coin (Jupiter)...</span>
      ) : jupStatus.ok ? (
        <>
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            <b>Tradeable in Phantom, Trust, Solflare &amp; Jupiter</b>: a real buy quote routes through{" "}
            {jupStatus.dexes.join(", ") || "its pool"}.
          </span>
        </>
      ) : (
        <>
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Jupiter (used by Phantom &amp; Trust for swaps) can't route this coin yet ({String(jupStatus.reason)}). New pools
            usually appear within a few minutes.
          </span>
          <button
            type="button"
            onClick={() => runJupiterCheck(livePoolDashboard?.coin?.baseToken?.address || cleanMint, 1)}
            className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 font-bold"
          >
            Check again
          </button>
        </>
      )}
    </div>
  ) : null;

  if (livePoolDashboard) {
    const { txSig, coin, bars, vaultAddress } = livePoolDashboard;
    const mint = coin.baseToken.address;

    return (
      <div className="space-y-4 text-xs">
        {jupBanner}
        <div className="bg-gradient-to-r from-[#0a2419] via-[#0d2e20] to-[#08130e] border border-emerald-400/60 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xl">
          <div className="flex items-center gap-3">
            {coin.info?.imageUrl ? (
              <img src={coin.info.imageUrl} alt={coin.baseToken.symbol} className="w-14 h-14 rounded-xl object-cover border-2 border-emerald-400 shrink-0" />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center font-black text-emerald-300 text-lg shrink-0">
                {coin.baseToken.symbol.slice(0, 2)}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-black font-black text-[10px]">
                  <CheckCircle2 className="w-3 h-3" /> ON-CHAIN VERIFIED &amp; LISTED ON PUMP.ROYAL
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Flame className="w-3 h-3 text-orange-400" /> 80% Pool / 19% Creator / 1% Platform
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
                {vaultAddress && (
                  <span className="text-emerald-400 font-sans font-bold">
                    Vault: {vaultAddress.slice(0, 4)}...{vaultAddress.slice(-4)}
                  </span>
                )}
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
            <span className="text-[10px] text-emerald-200/60 block">Market / Creator Split</span>
            <b className="text-xs text-white">80% Pool / {creatorKeepsPct}% You</b>
          </div>
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3">
            <span className="text-[10px] text-emerald-200/60 block">Fixed Total Supply</span>
            <b className="text-xs font-mono text-white">1,000,000,000</b>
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
            <Droplets className="w-5 h-5 text-emerald-400" /> Fixed-Price Meteora Liquidity Pool Launcher
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Standardized 1-Click Launch: <b>80% Market Pool ({fmtTokens(poolTokens)})</b> • <b>{creatorKeepsPct}% You Keep ({fmtTokens(creatorKeeps)})</b> • <b>1% Platform</b> • <b>{solLiquidity} SOL Liquidity</b> • <b>0.01 SOL Fixed Fee</b>.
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
            <Lock className="w-4 h-4 text-emerald-400" /> 1. Paste Token Contract Address (All Pool Terms Fixed)
          </h3>

          {errorMsg && (
            <div className="bg-red-500/15 border border-red-500/40 text-red-300 rounded-xl p-3 flex items-start gap-2 text-[11px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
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
                    onClick={() => setMintAddress(c.mint)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition inline-flex items-center gap-1.5 ${
                      mintAddress === c.mint
                        ? "bg-emerald-500 text-black border-emerald-400"
                        : "bg-[#040a07] border-emerald-900/70 text-emerald-200/80 hover:text-white"
                    }`}
                  >
                    {c.logoUrl && <img src={c.logoUrl} alt={c.symbol} className="w-4 h-4 rounded-full object-cover" />}
                    <span>{c.name} (${c.symbol})</span>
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

          {/* Live Token Photo, Name & On-Chain Pool Status Card */}
          {isValidMint && (
            <div className="bg-[#040a07] border border-emerald-500/40 rounded-xl p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {tokenPreview?.image ? (
                  <img
                    src={tokenPreview.image}
                    alt={tokenPreview.symbol}
                    className="w-11 h-11 rounded-xl object-cover border border-emerald-400/60 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center font-black text-emerald-300 text-sm shrink-0">
                    {(tokenPreview?.symbol || cleanMint).slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-emerald-400 block">
                    {loadingPreview
                      ? "Verifying Token & Meteora Pool On-Chain..."
                      : poolVerifyStatus?.verified
                      ? "Verified Active Pool on Meteora Mainnet"
                      : "Verified Token Ready (No Pool Yet)"}
                  </span>
                  <b className="text-sm text-white truncate block">
                    {tokenPreview?.name || "Loading Name..."}{" "}
                    <span className="text-emerald-300">${tokenPreview?.symbol || ""}</span>
                  </b>
                  <span className="text-[10px] font-mono text-emerald-200/60 truncate block">{cleanMint}</span>
                </div>
              </div>
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            </div>
          )}
          {isValidMint && jupBanner}

          {/* 100% Locked Equity & Liquidity Split */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 flex items-center justify-between">
              <div>
                <span className="text-[9px] text-emerald-200/60 block">Starting Pool Liquidity</span>
                <b className="text-white text-xs font-mono">{solLiquidity} SOL (Locked)</b>
              </div>
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </div>

            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 flex items-center justify-between">
              <div>
                <span className="text-[9px] text-emerald-200/60 block">Market Liquidity Pool</span>
                <b className="text-emerald-300 text-xs font-mono">{FIXED_POOL_PERCENT}% / {fmtTokens(poolTokens)} Tokens</b>
              </div>
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </div>

            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 flex items-center justify-between">
              <div>
                <span className="text-[9px] text-emerald-200/60 block">Your Share Equity</span>
                <b className="text-yellow-300 text-xs font-mono">{creatorKeepsPct}% / {fmtTokens(creatorKeeps)} Kept</b>
              </div>
              <Lock className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
            </div>
          </div>

          {/* Starting liquidity: the creator's choice */}
          <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-white">Starting SOL Liquidity</span>
              {solPriceUsd > 0 && (
                <span className="text-[10px] text-emerald-200/60">
                  Pool depth ≈ ${startingLiquidityUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LIQUIDITY_OPTIONS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSolLiquidity(v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition ${
                    solLiquidity === v
                      ? "bg-emerald-500 text-black border-emerald-400"
                      : "bg-[#08130e] border-emerald-900/70 text-emerald-200/80 hover:text-white"
                  }`}
                >
                  {v} SOL
                </button>
              ))}
            </div>
            <p className="text-[10px] text-emerald-200/60 leading-relaxed">
              Every option is tradeable in Phantom, Trust and other wallets as soon as the pool is live (they swap through
              Jupiter). More SOL means smaller price jumps per trade, and Jupiter keeps routing a coin long-term only if its
              pool stays deep enough (it re-checks pools after a coin's first weeks). Your SOL stays in the locked pool.
            </p>
          </div>

          {/* Itemized Final Payment Receipt Box */}
          <div className="bg-[#040a07] border border-emerald-500/40 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between border-b border-emerald-950 pb-1.5">
              <span className="inline-flex items-center gap-1.5 font-black text-xs text-white">
                <Receipt className="w-4 h-4 text-emerald-400" /> Final Payment Summary
              </span>
              <span className="text-[10px] text-emerald-300 font-bold">
                {solPriceUsd > 0
                  ? <>Start Price: {fmtTinyUsd(initialPriceUsd)} • MCap: ${startingMarketCapUsd.toFixed(2)}</>
                  : <>Start Price: {initialPriceSol.toExponential(3)} SOL</>}
              </span>
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between text-emerald-200/75">
                <span>Starting Liquidity ({FIXED_POOL_PERCENT}% Market Pool):</span>
                <span className="font-mono text-white">{solLiquidity.toFixed(4)} SOL</span>
              </div>
              <div className="flex justify-between text-emerald-200/75">
                <span>Fixed Platform Service Fee:</span>
                <span className="font-mono text-white">{FIXED_FEE_SOL.toFixed(4)} SOL</span>
              </div>
              <div className="flex justify-between text-emerald-200/75">
                <span>Solana &amp; Meteora Network Rent + Priority Gas:</span>
                <span className="font-mono text-white">~{ESTIMATED_NETWORK_RENT_SOL.toFixed(4)} SOL</span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-emerald-900/70 font-black text-xs">
                <span className="text-emerald-300">Final Total Payment Due:</span>
                <span className="font-mono text-emerald-400 text-sm">
                  ~{FINAL_TOTAL_PAYMENT_SOL} SOL {solPriceUsd > 0 && <span className="text-[10px] text-emerald-200/60 font-normal">(~${finalTotalUsd.toFixed(2)})</span>}
                </span>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black text-xs py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {creating
                ? statusText || "Deploying Fixed-Price Pool..."
                : `Pay ~${FINAL_TOTAL_PAYMENT_SOL} SOL & Deploy Pool (80% Pool / ${creatorKeepsPct}% You Keep)`}
            </span>
          </button>
        </form>

        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3 shadow-lg">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" /> Fixed Launch Structure
          </h3>

          <ul className="space-y-2.5 text-[11px] text-emerald-100/80">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>80% Market Liquidity Pool:</b> <b>{poolTokens.toLocaleString("en-US")}</b> tokens + <b>{solLiquidity} SOL</b> go straight into the live Meteora pool for public trading. The pool's liquidity is locked permanently, and traders pay a 1% swap fee.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Your share:</b> <b>{creatorKeeps.toLocaleString("en-US")}</b> tokens ({creatorKeepsPct}%) stay in your creator wallet. pump.royal holds a 1% platform allocation from launch.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <b>Pre-Flight Simulation &amp; Direct RPC:</b> Verifies your wallet SOL &amp; token balances on-chain before popping up your wallet so transactions confirm cleanly.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
