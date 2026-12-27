"use client";

import React, { useState } from "react";
import { ArrowLeft, Copy, Check, ExternalLink, GraduationCap, CheckCircle2, Gift, Share2, Link2, BarChart2, Rocket } from "lucide-react";
import CoinLaunchDetails from "./CoinLaunchDetails";
import SupplyBox from "./SupplyBox";
import FirstBuyersKit from "./FirstBuyersKit";
import XKitBox from "./xkit/XKitBox";
import KingClaim from "./KingClaim";
import CoinSiteCard from "./site/CoinSiteCard";
import { useWallet } from "@solana/wallet-adapter-react";
import { refLink, REF_SHARE_BPS } from "./referral";
import { makeShareCard } from "./shareCard";
import { CREATOR_SHARE_PCT, GRADUATION_MCAP_USD } from "./curveSettings";
import { moneyAny } from "./currency";

// A full page for one coin launched on CreateCrypto (My Coins → ?mycoin=<mint>). Every figure is
// read on-chain (/api/curve: curve or graduated-pool price, SOL behind it, fees) or from the
// coin's real trades; nothing is estimated.

// in the visitor's currency (currency.js)
const usd = (n) => moneyAny(n);
const solFmt = (n, d = 3) => (Number(n) > 0 ? `${Number(n).toLocaleString("en-US", { maximumFractionDigits: d })} SOL` : "—");

export function meteoraLink(cv) {
  if (cv?.graduated && cv.dammPool) return { href: `https://app.meteora.ag/dammv2/${cv.dammPool}`, label: "View on Meteora" };
  return null;
}

function Stat({ label, value, sub, tone = "text-white" }) {
  return (
    <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
      <span className="text-[10px] text-emerald-200/55 block">{label}</span>
      <b className={`text-sm font-mono ${tone}`}>{value}</b>
      {sub && <span className="text-[10px] text-emerald-200/45 block">{sub}</span>}
    </div>
  );
}

function LinkBtn({ href, children, primary }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-black transition ${
        primary ? "bg-emerald-500 hover:bg-emerald-400 text-black" : "bg-[#040a07] border border-emerald-800 text-emerald-300 hover:text-white"
      }`}
    >
      {children} <ExternalLink className="w-3 h-3" />
    </a>
  );
}

export default function MyCoinPage({ coin, cv, solUsd, held, isCreator, onBack, onChart, onClaimFees, onClaimPoolFees, earnings, onClaimLock, onClaimAll, claiming, claimMsg }) {
  const lock = earnings && cv?.graduated ? { remaining: earnings.lockTokens, claimed: earnings.lockClaimed } : null;
  const curveFee = earnings ? earnings.curveSol : cv?.creatorFeeSol || 0;
  const poolFee = earnings?.poolSol || 0;
  const anything = curveFee > 0 || poolFee > 0 || lock?.remaining > 0;
  const [copied, setCopied] = useState("");
  const mint = coin.mint;
  const priceUsd = cv?.priceSol > 0 && solUsd > 0 ? cv.priceSol * solUsd : 0;
  const mcapUsd = cv?.mcapSol > 0 && solUsd > 0 ? cv.mcapSol * solUsd : 0;
  const mtr = meteoraLink(cv);
  const launched = cv?.launchedAt ? new Date(cv.launchedAt * 1000) : null;
  const { publicKey } = useWallet();
  // Shared links carry the sharer's wallet: they earn part of the site fee on trades they bring
  const pageUrl = typeof window !== "undefined" ? refLink(publicKey?.toBase58(), { coin: mint }) : "";
  const [card, setCard] = useState("");

  const copy = (text, key) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(""), 1500);
  };

  const shareText = `${coin.name || "My coin"} ($${coin.symbol || ""}) is live on CreateCrypto${mcapUsd > 0 ? ` at a ${mcapUsd >= 1000 ? `$${(mcapUsd / 1000).toFixed(1)}K` : `$${Math.round(mcapUsd)}`} market cap` : ""}. Buy it here:`;
  const enc = encodeURIComponent;
  const shareCard = async () => {
    setCard("Making picture…");
    const file = await makeShareCard({ mint, name: coin.name, symbol: coin.symbol, logoUrl: coin.logoUrl, mcapUsd, progress: cv?.progress, graduated: cv?.graduated, link: pageUrl });
    if (!file) return setCard("Couldn't make the picture");
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${shareText} ${pageUrl}` });
        return setCard("");
      }
    } catch {
      return setCard("");
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setCard("Picture saved");
    setTimeout(() => setCard(""), 2500);
  };

  return (
    <div className="space-y-3 text-xs">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-emerald-300 hover:text-white font-bold">
        <ArrowLeft className="w-4 h-4" /> My Coins
      </button>

      {/* Header */}
      <div className="bg-gradient-to-br from-emerald-500/10 via-[#08130e] to-yellow-500/5 border border-emerald-500/40 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center gap-4">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          {coin.logoUrl ? (
            <img src={coin.logoUrl} alt={coin.symbol} className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-emerald-400/60 shrink-0" />
          ) : (
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400/60 flex items-center justify-center font-black text-emerald-300 text-xl shrink-0">
              {(coin.symbol || "??").slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-black text-lg sm:text-xl text-white truncate">{coin.name || "Loading name..."}</h1>
              {coin.symbol && <span className="font-black text-emerald-400 text-sm">${coin.symbol}</span>}
              {cv?.graduated ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-yellow-500/15 border border-yellow-500/40 text-yellow-300 font-black text-[10px]">
                  <GraduationCap className="w-3 h-3" /> Graduated · Meteora pool
                </span>
              ) : cv ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 font-black text-[10px]">
                  <CheckCircle2 className="w-3 h-3" /> Live on bonding curve
                </span>
              ) : null}
            </div>
            <button type="button" onClick={() => copy(mint, "ca")} className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-emerald-200/70 hover:text-emerald-300 break-all text-left">
              {mint} {copied === "ca" ? <Check className="w-3 h-3 text-emerald-400 shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
            </button>
            {launched && <div className="text-[10px] text-emerald-200/45 mt-0.5">Launched {launched.toLocaleString()}</div>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 lg:justify-end">
          {mtr && <LinkBtn href={mtr.href} primary>{mtr.label}</LinkBtn>}
          <button type="button" onClick={() => onChart?.({ pairAddress: cv?.dammPool || cv?.pool || mint, baseToken: { address: mint, name: coin.name || "Solana Token", symbol: coin.symbol || "SPL" }, info: { imageUrl: coin.logoUrl || "" } })} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#040a07] border border-emerald-800 text-emerald-300 hover:text-white text-[11px] font-black">
            <BarChart2 className="w-3.5 h-3.5" /> Analyzer
          </button>
        </div>
      </div>

      {/* Live figures */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <Stat label="Price" value={usd(priceUsd)} sub={cv?.priceSol > 0 ? `${cv.priceSol.toExponential(3)} SOL` : null} />
        <Stat label="Market cap" value={usd(mcapUsd)} tone="text-emerald-400" />
        <Stat label={cv?.graduated ? "SOL in pool" : "SOL in curve"} value={solFmt(cv?.liquiditySol, 2)} sub={cv?.liquiditySol > 0 && solUsd > 0 ? usd(cv.liquiditySol * solUsd) : null} />
        <Stat label="Total supply" value={cv?.supply ? cv.supply.toLocaleString("en-US") : "—"} />
        <Stat label="You hold" value={held > 0 ? held.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "—"} sub={held > 0 && priceUsd > 0 ? usd(held * priceUsd) : null} />
        <Stat label="Progress" value={cv ? (cv.graduated ? "Graduated" : `${(cv.progress * 100).toFixed(1)}%`) : "—"} tone="text-yellow-400" />
      </div>

      {/* Curve progress & graduation */}
      {cv && (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-black text-white flex items-center gap-1.5">
              <Rocket className="w-4 h-4 text-emerald-400" /> {cv.graduated ? "Graduated" : "Bonding curve"}
            </span>
            <span className="text-[11px] text-emerald-200/70">
              {cv.graduated ? "Trading in a permanently locked Meteora pool" : `${cv.solRaised.toFixed(2)} / ${cv.solToGraduate.toFixed(2)} SOL raised`}
            </span>
          </div>
          <div className="h-3 rounded-full bg-emerald-950 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-emerald-500 to-yellow-400" style={{ width: `${cv.graduated ? 100 : Math.max(1, cv.progress * 100)}%` }} />
          </div>
          <p className="text-[11px] text-emerald-200/60">
            {cv.graduated
              ? `The coin trades in its Meteora pool, in every Solana wallet and on Jupiter. ${CREATOR_SHARE_PCT}% of the supply was released to the creator, who claims it on this page.`
              : cv.readyToGraduate
              ? "Target reached: Meteora is moving the coin into its pool now."
              : `Graduates at a ~$${GRADUATION_MCAP_USD.toLocaleString("en-US")} market cap, when ${(cv.solToGraduate - cv.solRaised).toFixed(2)} more SOL of buying comes in.`}
          </p>
        </div>
      )}

      {/* Creator earnings */}
      {isCreator && cv && (
        <div className="bg-[#08130e] border border-yellow-500/30 rounded-2xl p-4 space-y-3">
          <span className="font-black text-white flex items-center gap-1.5">
            <Gift className="w-4 h-4 text-yellow-400" /> Your earnings as creator
          </span>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-yellow-500/10 border border-yellow-500/40 rounded-xl p-3">
            <span className="text-[12px] text-yellow-100">
              Waiting for you: <b className="font-mono text-white">{(curveFee + poolFee).toFixed(4)} SOL</b>
              {lock?.remaining > 0 && <b className="text-yellow-300"> + {Math.round(lock.remaining).toLocaleString("en-US")} tokens</b>}
              <span className="block text-[10px] text-yellow-100/60">One tap, one wallet approval. Everything goes straight to your wallet.</span>
            </span>
            <button
              type="button"
              disabled={claiming || !anything}
              onClick={onClaimAll}
              className="px-5 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-black font-black text-[12px] disabled:opacity-40 shrink-0"
            >
              {claiming ? "Claiming..." : anything ? "Claim everything" : "Nothing to claim yet"}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-2">
              <span className="text-[10px] text-emerald-200/55 block">Unclaimed curve trading fees</span>
              <b className="text-sm font-mono text-white">{curveFee.toFixed(4)} SOL</b>
              <button
                type="button"
                disabled={claiming || !(curveFee > 0)}
                onClick={onClaimFees}
                className="w-full px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] disabled:opacity-40"
              >
                {claiming ? "Claiming..." : "Claim fees"}
              </button>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-2">
              <span className="text-[10px] text-emerald-200/55 block">Pool trading fees (after graduation)</span>
              <b className="text-sm font-mono text-white">{cv.graduated ? `${poolFee.toFixed(4)} SOL` : "Starts at graduation"}</b>
              <button
                type="button"
                disabled={claiming || !(cv.graduated && cv.dammPool && poolFee > 0)}
                onClick={onClaimPoolFees}
                className="w-full px-3 py-1.5 rounded-lg border border-emerald-500/60 text-emerald-200 font-black text-[11px] disabled:opacity-40"
              >
                Claim pool fees
              </button>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-2">
              <span className="text-[10px] text-emerald-200/55 block">Your free {CREATOR_SHARE_PCT}% of supply</span>
              <b className="text-sm text-white">
                {!cv.graduated
                  ? "Unlocks at graduation"
                  : !lock
                    ? "Checking…"
                    : lock.remaining > 0
                      ? `${Math.round(lock.remaining).toLocaleString("en-US")} ready`
                      : lock.claimed > 0
                        ? "Claimed ✓"
                        : "Being released…"}
              </b>
              {cv.graduated ? (
                lock?.remaining > 0 ? (
                  <button
                    type="button"
                    disabled={claiming}
                    onClick={onClaimLock}
                    className="w-full px-3 py-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-black font-black text-[11px] disabled:opacity-40"
                  >
                    {claiming ? "Claiming..." : `Claim my ${CREATOR_SHARE_PCT}%`}
                  </button>
                ) : lock?.claimed > 0 ? (
                  <div className="text-[10px] text-emerald-200/60">{Math.round(lock.claimed).toLocaleString("en-US")} tokens sent to your wallet.</div>
                ) : (
                  <div className="text-[10px] text-emerald-200/45">Your tokens are released into your lock right after graduation.</div>
                )
              ) : (
                <div className="text-[10px] text-emerald-200/45">{(cv.supply * CREATOR_SHARE_PCT / 100).toLocaleString("en-US")} tokens reserved for you</div>
              )}
            </div>
          </div>
          {claimMsg && <p className="text-[11px] text-emerald-200/80">{claimMsg}</p>}
        </div>
      )}

      {isCreator && (
        <div className="bg-[#08130e] border border-yellow-500/25 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-black text-white text-[14px]">Put your coin on the King of the Hill banner</p>
            <p className="text-[12px] text-emerald-100/60">24 hours at the top of the Home page, Markets and Pro Hub, seen by every visitor.</p>
          </div>
          <KingClaim mint={mint} name={coin.name} symbol={coin.symbol} />
        </div>
      )}

      {cv && <CoinSiteCard mint={mint} name={coin.name} symbol={coin.symbol} logo={coin.logoUrl} isCreator={isCreator} />}

      {isCreator && (
        <XKitBox title="Your coin's X kit" sub="Bio, pictures and first posts with your coin's link, written by AI." name={coin.name} symbol={coin.symbol} logo={coin.logoUrl} mint={mint} />
      )}

      {isCreator && !cv?.graduated && (
        <FirstBuyersKit mint={mint} creator={cv?.creator || publicKey?.toBase58() || ""} symbol={coin.symbol} pageUrl={pageUrl} shareText={shareText} onShareCard={shareCard} onCopyLink={() => copy(pageUrl, "link")} />
      )}

      {/* Share */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 flex flex-wrap items-center gap-2">
        <span className="font-black text-white flex items-center gap-1.5 mr-1">
          <Share2 className="w-4 h-4 text-emerald-400" /> Share
        </span>
        <a href={`https://wa.me/?text=${enc(`${shareText} ${pageUrl}`)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#25D366] text-black font-black text-[11px]">
          WhatsApp
        </a>
        <a href={`https://t.me/share/url?url=${enc(pageUrl)}&text=${enc(shareText)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#229ED9] text-white font-black text-[11px]">
          Telegram
        </a>
        <a href={`https://x.com/intent/post?text=${enc(shareText)}&url=${enc(pageUrl)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white text-black font-black text-[11px]">
          X
        </a>
        <button type="button" onClick={shareCard} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px]">
          {card || "Share picture"}
        </button>
        <button type="button" onClick={() => copy(pageUrl, "link")} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800 text-emerald-300 font-bold text-[11px]">
          {copied === "link" ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />} {copied === "link" ? "Copied" : "Copy link"}
        </button>
        <button
          type="button"
          onClick={() => (navigator.share ? navigator.share({ title: coin.name || "My coin", text: shareText, url: pageUrl }).catch(() => {}) : copy(`${shareText} ${pageUrl}`, "post"))}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800 text-emerald-300 font-bold text-[11px]"
        >
          {copied === "post" ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />} {copied === "post" ? "Copied" : "Share (X, Telegram, WhatsApp…)"}
        </button>
        <button type="button" onClick={() => copy(mint, "ca")} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800 text-emerald-300 font-bold text-[11px]">
          {copied === "ca" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {copied === "ca" ? "Copied" : "Copy contract address"}
        </button>
        {publicKey && REF_SHARE_BPS > 0 && (
          <p className="w-full text-[10px] text-emerald-200/60">
            Your links carry your wallet: you get {(REF_SHARE_BPS / 100).toFixed(2)}% of every trade people make in CreateCrypto's Buy/Sell box for 30 days after they open your link, sent straight to your wallet.
          </p>
        )}
      </div>

      <SupplyBox mint={mint} coin={cv?.split ? cv : null} />

      {/* Chart, wallet checklist, holders */}
      <CoinLaunchDetails mint={mint} name={coin.name} symbol={coin.symbol} logoUrl={coin.logoUrl} onOpenAnalyzer={onChart} curvePool={cv?.pool || ""} dammPool={cv?.dammPool || ""} graduated={Boolean(cv?.graduated)} hideLinks />
    </div>
  );
}
