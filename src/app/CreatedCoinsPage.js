"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Coins, PlusCircle, BarChart2, Copy, Check, RefreshCw, CheckCircle2, Gift, GraduationCap, ExternalLink, ArrowRight } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import BN from "bn.js";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import MyCoinPage, { meteoraLink } from "./MyCoinPage";
import WalletHoldings from "./WalletHoldings";
import KingClaim from "./KingClaim";
import { CREATOR_SHARE_PCT, GRADUATION_MCAP_USD } from "./curveSettings";
import { buildClaimPoolFeeTxs } from "./poolFees";
import { buildClaimCreatorLockTx } from "./creatorLock";
import { readCreatorEarnings, buildCreatorClaims } from "./creatorClaims";
import { moneyAny } from "./currency";

// My Coins: every coin this browser launched, plus every coin the connected wallet launched on
// CreateCrypto's bonding curve (read from the curve program). Shows real curve progress, the
// creator's unclaimed trading fees (claimable here), graduation, and full details.

const STORE = "pumproyal_created_coins";
const isMint = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(s || ""));

function readSaved() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) || "[]");
    return (Array.isArray(list) ? list : [])
      .map((c) => ({
        ...c,
        mint: c?.mint || c?.baseToken?.address || "",
        name: c?.name || c?.baseToken?.name || "",
        symbol: c?.symbol || c?.baseToken?.symbol || "",
        logoUrl: c?.logoUrl || (/^https?:/.test(c?.info?.imageUrl || "") ? c.info.imageUrl : ""),
      }))
      .filter((c) => isMint(c.mint));
  } catch {
    return [];
  }
}

// in the visitor's currency (currency.js); null when there is no figure
const usd = (n) => moneyAny(n, null);

export default function CreatedCoinsPage({ onOpenCreate, onChart }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signAllTransactions } = useWallet();
  const [curve, setCurve] = useState({}); // mint -> /api/curve coin view
  const [claiming, setClaiming] = useState("");
  const [claimMsg, setClaimMsg] = useState({});
  const [earn, setEarn] = useState({}); // mint -> { curveSol, poolSol, lockTokens, lockClaimed } for the connected creator

  const [coins, setCoins] = useState([]);
  const [status, setStatus] = useState({}); // mint -> /api/verify-pool result
  const [holdings, setHoldings] = useState({}); // mint -> tokens the connected wallet holds
  const [syncing, setSyncing] = useState(false);
  const [copied, setCopied] = useState("");
  const [solUsd, setSolUsd] = useState(0);
  // The coin whose full page is open (?mycoin=<mint>, so it has its own link and Back works)
  const [openMint, setOpenMint] = useState("");
  useEffect(() => {
    const read = () => setOpenMint(new URLSearchParams(window.location.search).get("mycoin") || "");
    read();
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener("popstate", read);
      // Leaving My Coins: drop the coin from the address so other tabs don't reopen it
      const u = new URL(window.location.href);
      if (u.searchParams.has("mycoin")) {
        u.searchParams.delete("mycoin");
        window.history.replaceState({}, "", u);
      }
    };
  }, []);
  const openPage = (mint) => {
    const u = new URL(window.location.href);
    if (mint) u.searchParams.set("mycoin", mint);
    else u.searchParams.delete("mycoin");
    if (mint) window.history.pushState({}, "", u);
    else window.history.replaceState({}, "", u);
    setOpenMint(mint);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  // Coins launched in this browser; refreshed when a new one is created
  useEffect(() => {
    setCoins(readSaved());
    const onCreated = () => setCoins(readSaved());
    window.addEventListener("pumproyal:coin-created", onCreated);
    return () => window.removeEventListener("pumproyal:coin-created", onCreated);
  }, []);

  const checkCoin = useCallback(async (mint) => {
    const [j, cv] = await Promise.all([
      fetch(`/api/verify-pool?mint=${mint}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      fetch(`/api/curve?mint=${mint}&fresh=1`, { cache: "no-store" }).then((r) => r.json()).catch(() => null),
    ]);
    if (j && !j.error) setStatus((s) => ({ ...s, [mint]: j }));
    if (cv?.coin) setCurve((s) => ({ ...s, [mint]: cv.coin }));
    if (cv?.solUsd > 0) setSolUsd(cv.solUsd);
    return j;
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      let list = readSaved();
      const held = {};
      if (publicKey && connection) {
        const resp = await connection
          .getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID })
          .catch(() => null);
        (resp?.value || []).forEach((acc) => {
          const info = acc?.account?.data?.parsed?.info;
          const bal = Number(info?.tokenAmount?.uiAmount || 0);
          if (info?.mint && bal > 0) held[info.mint] = (held[info.mint] || 0) + bal;
        });
        setHoldings(held);
      }

      // Coins this wallet launched on the site's bonding curve (from any device)
      if (publicKey) {
        const mine = await fetch(`/api/curve?creator=${publicKey.toBase58()}`, { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null);
        const have = new Set(list.map((c) => c.mint));
        const added = (mine?.coins || []).filter((c) => !have.has(c.mint)).map((c) => ({ mint: c.mint, name: "", symbol: "", logoUrl: "", createdAt: Date.now(), launchType: "curve" }));
        (mine?.coins || []).forEach((c) => setCurve((s) => ({ ...s, [c.mint]: c })));
        if (added.length) {
          list = [...added, ...list];
          try {
            localStorage.setItem(STORE, JSON.stringify([...added, ...JSON.parse(localStorage.getItem(STORE) || "[]")]));
          } catch {}
        }
      }

      // Check each saved coin, plus wallet tokens it holds at least half of (older coins this
      // wallet launched on another device); other tokens in the wallet aren't "my coins"
      const known = new Set(list.map((c) => c.mint));
      const candidates = Object.keys(held).filter((m) => !known.has(m)).slice(0, 10);
      const results = await Promise.all([...list.map((c) => c.mint).slice(0, 20), ...candidates].map((m) => checkCoin(m)));
      const extra = [];
      candidates.forEach((m, i) => {
        const r = results[list.slice(0, 20).length + i];
        const supply = Number(r?.totalSupply || 0);
        if (supply > 0 && held[m] / supply >= 0.5) extra.push({ mint: m, name: "", symbol: "", logoUrl: "", createdAt: Date.now() });
      });
      if (extra.length) {
        list = [...list, ...extra];
        try {
          localStorage.setItem(STORE, JSON.stringify([...JSON.parse(localStorage.getItem(STORE) || "[]"), ...extra]));
        } catch {}
      }
      setCoins(list);

      // Fill in names/logos the browser didn't save (from the coin's real on-chain metadata)
      list
        .filter((c) => !c.name || !c.logoUrl)
        .slice(0, 6)
        .forEach(async (c) => {
          const a = await fetch(`/api/analyzer?mint=${c.mint}`).then((r) => r.json()).catch(() => null);
          const md = a?.safety?.metadata;
          if (!md) return;
          let image = "";
          if (/^https?:/.test(md.uri || "")) {
            image = await fetch(md.uri).then((r) => r.json()).then((j) => j?.image || "").catch(() => "");
          }
          setCoins((prev) => {
            const next = prev.map((x) =>
              x.mint === c.mint ? { ...x, name: x.name || md.name, symbol: x.symbol || md.symbol, logoUrl: x.logoUrl || image } : x
            );
            try {
              const saved = JSON.parse(localStorage.getItem(STORE) || "[]");
              localStorage.setItem(
                STORE,
                JSON.stringify(
                  saved.map((x) => {
                    const m = x?.mint || x?.baseToken?.address;
                    const n = next.find((y) => y.mint === m);
                    return n ? { ...x, mint: m, name: n.name, symbol: n.symbol, logoUrl: n.logoUrl } : x;
                  })
                )
              );
            } catch {}
            return next;
          });
        });
    } finally {
      setSyncing(false);
    }
  }, [publicKey, connection, checkCoin]);

  useEffect(() => {
    sync();
  }, [sync]);

  const copy = (e, mint) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(mint);
    setCopied(mint);
    setTimeout(() => setCopied(""), 1600);
  };

  // Creator's share of trading fees: claimed straight from the curve program to the wallet
  const claimFees = async (c) => {
    const cv = curve[c.mint];
    if (!publicKey || !cv?.pool) return;
    setClaiming(c.mint);
    setClaimMsg((m) => ({ ...m, [c.mint]: "" }));
    try {
      const client = new DynamicBondingCurveClient(connection, "confirmed");
      const tx = await client.creator.claimCreatorTradingFee({
        creator: publicKey,
        payer: publicKey,
        pool: new PublicKey(cv.pool),
        maxBaseAmount: new BN(0),
        maxQuoteAmount: new BN("18446744073709551615"),
      });
      tx.feePayer = publicKey;
      tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
      const sim = await connection.simulateTransaction(tx).catch(() => null);
      if (sim?.value?.err) throw new Error("Solana rejected the claim in a test run, so nothing was sent.");
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      setClaimMsg((m) => ({ ...m, [c.mint]: `Claimed ${cv.creatorFeeSol.toFixed(4)} SOL` }));
      checkCoin(c.mint);
      loadEarnings(c.mint, cv);
    } catch (err) {
      setClaimMsg((m) => ({ ...m, [c.mint]: err?.message || "Claim failed" }));
    } finally {
      setClaiming("");
    }
  };

  // Everything the connected creator can collect from a coin, read on-chain
  const loadEarnings = useCallback(
    async (mint, cv) => {
      if (!publicKey || !cv?.pool) return;
      try {
        const e = await readCreatorEarnings(connection, { pool: cv.pool, dammPool: cv.dammPool, mint, owner: publicKey, graduated: cv.graduated });
        setEarn((m) => ({ ...m, [mint]: e }));
      } catch {}
    },
    [connection, publicKey]
  );

  // "Claim everything": every claim worth sending, signed with one wallet approval, sent one by one
  const claimAll = async (c) => {
    const cv = curve[c.mint];
    if (!publicKey || !cv?.pool) return;
    setClaiming(c.mint);
    setClaimMsg((m) => ({ ...m, [c.mint]: "" }));
    try {
      const args = { pool: cv.pool, dammPool: cv.dammPool, mint: c.mint, owner: publicKey, graduated: cv.graduated };
      const e = await readCreatorEarnings(connection, args);
      const claims = await buildCreatorClaims(connection, args, e);
      if (!claims.length) throw new Error("Nothing to claim right now.");
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const ok = [];
      for (const cl of claims) {
        cl.tx.feePayer = publicKey;
        cl.tx.recentBlockhash = blockhash;
        const sim = await connection.simulateTransaction(cl.tx).catch(() => null);
        if (!sim?.value?.err) ok.push(cl);
      }
      if (!ok.length) throw new Error("Solana rejected the claims in a test run, so nothing was sent. Is this the wallet that launched the coin?");
      const done = [];
      if (signAllTransactions) {
        const signed = await signAllTransactions(ok.map((cl) => cl.tx));
        for (let i = 0; i < signed.length; i++) {
          const sig = await connection.sendRawTransaction(signed[i].serialize(), { skipPreflight: true, maxRetries: 3 });
          const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
          if (!res.value.err) done.push(ok[i].label);
        }
      } else {
        for (const cl of ok) {
          const sig = await sendTransaction(cl.tx, connection);
          await connection.confirmTransaction(sig, "confirmed");
          done.push(cl.label);
        }
      }
      setClaimMsg((m) => ({ ...m, [c.mint]: done.length ? `Claimed to your wallet: ${done.join(" + ")}` : "Nothing was claimed." }));
      checkCoin(c.mint);
      loadEarnings(c.mint, cv);
    } catch (err) {
      setClaimMsg((m) => ({ ...m, [c.mint]: err?.message || "Claim failed" }));
    } finally {
      setClaiming("");
    }
  };

  // The creator's 4%: the same claim Jupiter Lock's own site sends, simulated first
  const claimLock = async (c) => {
    const cv = curve[c.mint];
    if (!publicKey || !cv?.pool) return;
    setClaiming(c.mint);
    setClaimMsg((m) => ({ ...m, [c.mint]: "" }));
    try {
      const tx = await buildClaimCreatorLockTx(connection, cv.pool, c.mint, publicKey);
      tx.feePayer = publicKey;
      tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
      const sim = await connection.simulateTransaction(tx).catch(() => null);
      if (sim?.value?.err) throw new Error("Solana rejected the claim in a test run, so nothing was sent. Is this the wallet that launched the coin?");
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      const got = earn[c.mint]?.lockTokens || 0;
      setClaimMsg((m) => ({ ...m, [c.mint]: `Claimed ${Math.round(got).toLocaleString("en-US")} ${c.symbol || "tokens"} to your wallet` }));
      loadEarnings(c.mint, cv);
    } catch (err) {
      setClaimMsg((m) => ({ ...m, [c.mint]: err?.message || "Claim failed" }));
    } finally {
      setClaiming("");
    }
  };

  // After graduation: the creator's locked half of the Meteora pool earns trading fees
  const claimPoolFees = async (c) => {
    const cv = curve[c.mint];
    if (!publicKey || !cv?.dammPool) return;
    setClaiming(c.mint);
    setClaimMsg((m) => ({ ...m, [c.mint]: "" }));
    try {
      const txs = await buildClaimPoolFeeTxs(connection, new PublicKey(cv.dammPool), publicKey);
      if (!txs.length) throw new Error("This wallet has no position in the coin's pool.");
      for (const tx of txs) {
        tx.feePayer = publicKey;
        tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
        const sim = await connection.simulateTransaction(tx).catch(() => null);
        if (sim?.value?.err) throw new Error("Solana rejected the claim in a test run, so nothing was sent.");
        const sig = await sendTransaction(tx, connection);
        await connection.confirmTransaction(sig, "confirmed");
      }
      setClaimMsg((m) => ({ ...m, [c.mint]: "Pool fees claimed to your wallet" }));
      loadEarnings(c.mint, cv);
    } catch (err) {
      setClaimMsg((m) => ({ ...m, [c.mint]: err?.message || "Claim failed" }));
    } finally {
      setClaiming("");
    }
  };

  const openChart = (c) => {
    const st = status[c.mint];
    onChart?.({
      pairAddress: curve[c.mint]?.dammPool || st?.pairAddress || curve[c.mint]?.pool || c.mint,
      baseToken: { address: c.mint, name: c.name || "Solana Token", symbol: c.symbol || "SPL" },
      info: { imageUrl: c.logoUrl || "" },
      priceUsd: st?.livePriceUsd || null,
      marketCap: st?.liveMarketCapUsd || null,
      liquidity: st?.liveLiquidityUsd ? { usd: st.liveLiquidityUsd } : undefined,
    });
  };

  // Load a coin opened from a link that isn't in this browser's list yet
  useEffect(() => {
    if (openMint && isMint(openMint) && !curve[openMint]) checkCoin(openMint);
  }, [openMint, curve, checkCoin]);

  // Name, ticker and logo for the open coin: its on-chain metadata, else DexScreener's listing
  const [pageMeta, setPageMeta] = useState({});
  useEffect(() => {
    if (!openMint || !isMint(openMint)) return;
    const have = coins.find((x) => x.mint === openMint);
    if (have?.name && have?.logoUrl) return;
    let cancelled = false;
    (async () => {
      let meta = {};
      const a = await fetch(`/api/analyzer?mint=${openMint}`).then((r) => r.json()).catch(() => null);
      const md = a?.safety?.metadata;
      if (md?.name) {
        meta = { name: md.name, symbol: md.symbol };
        if (/^https?:/.test(md.uri || "")) meta.logoUrl = await fetch(md.uri).then((r) => r.json()).then((j) => j?.image || "").catch(() => "");
      }
      if (!meta.name || !meta.logoUrl) {
        const pairs = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${openMint}`).then((r) => r.json()).catch(() => []);
        const p = (Array.isArray(pairs) ? pairs : []).find((x) => x?.baseToken?.address === openMint);
        if (p) meta = { name: meta.name || p.baseToken.name, symbol: meta.symbol || p.baseToken.symbol, logoUrl: meta.logoUrl || p.info?.imageUrl || "" };
      }
      if (!cancelled) setPageMeta((m) => ({ ...m, [openMint]: meta }));
    })();
    return () => {
      cancelled = true;
    };
  }, [openMint, coins]);

  // Read the creator's earnings for every coin this wallet launched (list reminder + coin page)
  const creatorKey = coins
    .map((c) => curve[c.mint])
    .filter((cv) => cv && publicKey && cv.creator === publicKey.toBase58())
    .map((cv) => `${cv.mint}:${cv.graduated ? 1 : 0}`)
    .join(",");
  useEffect(() => {
    const mints = new Set(creatorKey ? creatorKey.split(",").map((k) => k.split(":")[0]) : []);
    if (openMint && curve[openMint] && publicKey && curve[openMint].creator === publicKey.toBase58()) mints.add(openMint);
    for (const m of mints) loadEarnings(m, curve[m]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creatorKey, openMint, curve[openMint]?.creator, loadEarnings]);
  const waiting = Object.entries(earn).reduce(
    (a, [, e]) => ({ sol: a.sol + (e.curveSol || 0) + (e.poolSol || 0), shares: a.shares + (e.lockTokens > 0 ? 1 : 0) }),
    { sol: 0, shares: 0 }
  );

  if (openMint && isMint(openMint)) {
    const saved = coins.find((x) => x.mint === openMint) || { mint: openMint, name: "", symbol: "", logoUrl: "" };
    const pm = pageMeta[openMint] || {};
    const c = { ...saved, name: saved.name || pm.name || "", symbol: saved.symbol || pm.symbol || "", logoUrl: saved.logoUrl || pm.logoUrl || "" };
    const cv = curve[openMint];
    return (
      <MyCoinPage
        coin={c}
        cv={cv}
        solUsd={solUsd}
        held={holdings[openMint] || 0}
        isCreator={Boolean(cv && publicKey && cv.creator === publicKey.toBase58())}
        onBack={() => openPage("")}
        onChart={onChart}
        onClaimFees={() => claimFees(c)}
        onClaimPoolFees={() => claimPoolFees(c)}
        earnings={earn[openMint]}
        onClaimLock={() => claimLock(c)}
        onClaimAll={() => claimAll(c)}
        claiming={claiming === openMint}
        claimMsg={claimMsg[openMint]}
      />
    );
  }

  return (
    <div className="space-y-4 text-xs">
      <WalletHoldings onChart={onChart} />
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-400" /> My Coins ({coins.length})
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Every coin you launch trades on its bonding curve right away. Track its progress to graduation and claim your trading fees here.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={sync}
            disabled={syncing}
            title="Refresh from Solana"
            className="p-2.5 rounded-xl bg-[#040a07] hover:bg-emerald-950/60 border border-emerald-800/70 text-emerald-300 transition"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl transition shadow-lg shadow-emerald-500/20"
          >
            <PlusCircle className="w-4 h-4" /> Launch a Coin
          </button>
        </div>
      </div>

      {(waiting.sol >= 0.0001 || waiting.shares > 0) && (
        <div className="bg-yellow-500/10 border border-yellow-500/40 rounded-2xl p-3 flex items-center gap-2 text-[12px] text-yellow-100">
          <Gift className="w-4 h-4 text-yellow-400 shrink-0" />
          <span>
            You have <b className="font-mono text-white">{waiting.sol.toFixed(4)} SOL</b> in creator fees
            {waiting.shares > 0 && (
              <>
                {" "}and your {CREATOR_SHARE_PCT}% on <b className="text-white">{waiting.shares}</b> coin{waiting.shares > 1 ? "s" : ""}
              </>
            )}{" "}
            to claim. Tap <b>Claim everything</b> on a coin below.
          </span>
        </div>
      )}

      {coins.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-10 text-center space-y-3">
          <h3 className="font-black text-sm text-white">No coins yet</h3>
          <p className="text-[11px] text-emerald-200/65">
            Launch your first Solana coin. It's tradeable in Phantom, Trust and every wallet the moment it's created.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-5 py-2.5 rounded-xl transition"
          >
            <PlusCircle className="w-4 h-4" /> Launch a Coin
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {coins.map((c) => {
            const st = status[c.mint];
            const cv = curve[c.mint];
            const hasPool = Boolean(cv || st?.meteoraPoolAddress || (st?.pairAddress && st.pairAddress !== c.mint));
            const checking = !st && !cv;
            const isCreator = Boolean(cv && publicKey && cv.creator === publicKey.toBase58());
            const held = holdings[c.mint] || 0;
            // On-chain curve/pool figures first (real, instant); DexScreener's for older coins
            const priceUsd = cv?.priceSol > 0 && solUsd > 0 ? cv.priceSol * solUsd : Number(st?.livePriceUsd || 0);
            const mcapUsd = cv?.mcapSol > 0 && solUsd > 0 ? cv.mcapSol * solUsd : Number(st?.liveMarketCapUsd || 0);
            const liqUsd = cv?.liquiditySol > 0 && solUsd > 0 ? cv.liquiditySol * solUsd : Number(st?.liveLiquidityUsd || 0);
            const value = held * priceUsd;
            const stats = [
              ["You hold", held > 0 ? `${held.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${c.symbol ? "$" + c.symbol : ""}` : null],
              ["Value", usd(value)],
              ["Price", usd(priceUsd)],
              ["Market cap", usd(mcapUsd)],
              [cv ? (cv.graduated ? "SOL in pool" : "SOL in curve") : "Liquidity", usd(liqUsd)],
            ].filter(([, v]) => v);

            return (
              <div key={c.mint} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {c.logoUrl ? (
                      <img src={c.logoUrl} alt={c.symbol} className="w-12 h-12 rounded-xl object-cover border border-emerald-400/60 shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center font-black text-emerald-300 text-base shrink-0">
                        {(c.symbol || "SP").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-black text-sm text-white truncate">
                          {c.name || "Loading name..."} {c.symbol && <span className="text-emerald-400">(${c.symbol})</span>}
                        </h3>
                        {checking ? (
                          <span className="text-[9px] text-emerald-200/50">checking on-chain...</span>
                        ) : cv?.graduated ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-[9px]">
                            <GraduationCap className="w-2.5 h-2.5" /> Graduated · Meteora pool
                          </span>
                        ) : cv ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-[9px]">
                            <CheckCircle2 className="w-2.5 h-2.5" /> On curve · tradeable
                          </span>
                        ) : hasPool ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-[9px]">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Pool live · tradeable
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-black text-[9px]">
                            No market
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => copy(e, c.mint)}
                        className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-200/70 hover:text-emerald-300 mt-0.5"
                      >
                        <span>{c.mint.slice(0, 6)}...{c.mint.slice(-6)}</span>
                        {copied === c.mint ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasPool && (
                      <button
                        type="button"
                        onClick={() => openChart(c)}
                        className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3.5 py-2 rounded-xl transition"
                      >
                        <BarChart2 className="w-4 h-4" /> Chart
                      </button>
                    )}
                    {meteoraLink(cv) && (
                      <a
                        href={meteoraLink(cv).href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#040a07] border border-emerald-800 text-emerald-300 hover:text-white font-bold text-xs"
                      >
                        {meteoraLink(cv).label} <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {hasPool && <KingClaim mint={c.mint} name={c.name} symbol={c.symbol} small />}
                    {cv && (
                      <a
                        href={`/site/${c.mint}`}
                        target="_blank"
                        rel="noopener"
                        title="The coin's free one-page website"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#040a07] border border-emerald-800 text-emerald-300 hover:text-white font-bold text-xs"
                      >
                        Website <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => openPage(c.mint)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-yellow-500 hover:bg-yellow-400 text-black font-black text-xs"
                    >
                      Open coin page <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {stats.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
                    {stats.map(([k, v]) => (
                      <div key={k}>
                        <span className="text-[10px] text-emerald-200/60 block">{k}</span>
                        <b className="text-xs font-mono text-white">{v}</b>
                      </div>
                    ))}
                  </div>
                )}

                {cv && (
                  <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-emerald-200/70">
                        {cv.graduated
                          ? "Graduated to a Meteora pool"
                          : `Bonding curve: ${cv.solRaised.toFixed(2)} / ${cv.solToGraduate.toFixed(2)} SOL raised`}
                      </span>
                      <b className="text-white font-mono">{cv.graduated ? "100%" : `${(cv.progress * 100).toFixed(1)}%`}</b>
                    </div>
                    <div className="h-2 rounded-full bg-emerald-950 overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${cv.graduated ? 100 : Math.max(1, cv.progress * 100)}%` }} />
                    </div>
                    <div className="text-[10px] text-emerald-200/55">
                      {cv.graduated
                        ? `Your ${CREATOR_SHARE_PCT}% unlocked at graduation into a Jupiter Lock account for your wallet; claim it at lock.jup.ag.`
                        : cv.readyToGraduate
                        ? "Target reached: Meteora is moving it into its pool now."
                        : `Graduates at a ~$${GRADUATION_MCAP_USD.toLocaleString("en-US")} market cap. Your ${CREATOR_SHARE_PCT}% unlocks then.`}
                    </div>
                    {isCreator && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] text-emerald-100">
                          Waiting for you:{" "}
                          <b className="font-mono text-white">
                            {((earn[c.mint]?.curveSol ?? cv.creatorFeeSol) + (earn[c.mint]?.poolSol || 0)).toFixed(4)} SOL
                          </b>
                          {earn[c.mint]?.lockTokens > 0 && (
                            <b className="text-yellow-300"> + your {CREATOR_SHARE_PCT}% ({Math.round(earn[c.mint].lockTokens).toLocaleString("en-US")} tokens)</b>
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={
                            claiming === c.mint ||
                            !((earn[c.mint]?.curveSol ?? cv.creatorFeeSol) > 0 || earn[c.mint]?.poolSol > 0 || earn[c.mint]?.lockTokens > 0)
                          }
                          onClick={() => claimAll(c)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-black font-black text-[11px] disabled:opacity-40"
                        >
                          <Gift className="w-3.5 h-3.5" /> {claiming === c.mint ? "Claiming..." : "Claim everything"}
                        </button>
                        {claimMsg[c.mint] && <span className="text-[10px] text-emerald-200/70">{claimMsg[c.mint]}</span>}
                      </div>
                    )}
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
