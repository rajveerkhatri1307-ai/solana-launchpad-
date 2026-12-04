"use client";

import React, { useEffect, useState } from "react";
import { X, Rocket, ShieldCheck, CheckCircle2, Copy, Check, Droplets, ExternalLink, AlertCircle, Sparkles, Megaphone, Users, BadgeCheck } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  MINT_SIZE,
  createInitializeMintInstruction,
  getMinimumBalanceForRentExemptMint,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  AuthorityType,
} from "@solana/spl-token";
import LogoPickerBox from "./LogoPickerBox";

const TREASURY_WALLET = "6h18oT2y311f21A910d0f3A8245B559887C1D7D12345";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [supply, setSupply] = useState("1000000000");
  const [decimals, setDecimals] = useState(6);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [verifiedBadge, setVerifiedBadge] = useState(true);
  const [vanitySuffix, setVanitySuffix] = useState("");
  const [customKeypair, setCustomKeypair] = useState(null);
  const [grinding, setGrinding] = useState(false);
  const [refWallet, setRefWallet] = useState("");

  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState("");

  const [launching, setLaunching] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [mintedCoin, setMintedCoin] = useState(null);
  const [copiedMint, setCopiedMint] = useState(false);
  const [copiedShill, setCopiedShill] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qRef = params.get("ref") || "";
      if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(qRef)) {
        localStorage.setItem("pumproyal_referrer", qRef);
        setRefWallet(qRef);
      } else {
        const savedRef = localStorage.getItem("pumproyal_referrer") || "";
        if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(savedRef)) setRefWallet(savedRef);
      }
    } catch {}
  }, []);

  const grindVanityAddress = () => {
    const clean = vanitySuffix.replace(/[^1-9A-HJ-NP-Za-km-z]/g, "").slice(0, 3);
    if (!clean) {
      setErrorMsg("Enter 1 to 3 valid characters (e.g. RYL, SOL, WIN) to grind a custom CA.");
      return;
    }
    setErrorMsg("");
    setGrinding(true);
    setTimeout(() => {
      let found = null;
      for (let i = 0; i < 65000; i++) {
        const kp = Keypair.generate();
        if (kp.publicKey.toBase58().endsWith(clean)) {
          found = kp;
          break;
        }
      }
      if (found) {
        setCustomKeypair(found);
      } else {
        setErrorMsg(`No match in 65k tries for "${clean}" — try 2 characters (e.g. "RY") for instant match!`);
      }
      setGrinding(false);
    }, 30);
  };

  const totalSolFee = verifiedBadge ? 0.02 : 0.01;

  const handleLaunch = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!publicKey) {
      setErrorMsg("Please connect your Phantom or Solflare wallet first.");
      return;
    }
    if (!name.trim() || !symbol.trim()) {
      setErrorMsg("Enter both a token name and ticker symbol.");
      return;
    }
    if (!logoFile) {
      setErrorMsg("Select or auto-generate a coin logo first.");
      return;
    }

    setLaunching(true);
    try {
      setStatusText("Uploading logo & metadata to decentralized IPFS...");
      let metadataUri = "";
      let uploadedImgUrl = logoPreview;

      try {
        const fd = new FormData();
        fd.append("file", logoFile);
        fd.append("name", name.trim());
        fd.append("symbol", symbol.trim().toUpperCase());
        fd.append("description", description.trim() || `${name.trim()} launched on pump.royal`);
        if (website.trim()) fd.append("website", website.trim());
        if (twitter.trim()) fd.append("twitter", twitter.trim());
        if (telegram.trim()) fd.append("telegram", telegram.trim());
        const upRes = await fetch("/api/upload", { method: "POST", body: fd });
        if (upRes.ok) {
          const upJson = await upRes.json();
          metadataUri = upJson.metadataUri || upJson.uri || "";
          if (upJson.imageUrl) uploadedImgUrl = upJson.imageUrl;
        }
      } catch {}

      setStatusText(`Building Solana SPL token & ${totalSolFee.toFixed(2)} SOL launch transaction...`);
      const mintKeypair = customKeypair || Keypair.generate();
      const mintPubkey = mintKeypair.publicKey;
      const lamports = await getMinimumBalanceForRentExemptMint(connection);
      const userAta = await getAssociatedTokenAddress(mintPubkey, publicKey);

      const cleanSupply = Math.max(1, Math.floor(Number(supply || 1000000000)));
      const rawAmount = BigInt(cleanSupply) * BigInt(Math.pow(10, Number(decimals)));

      const treasuryAddr = process.env.NEXT_PUBLIC_TREASURY_WALLET || TREASURY_WALLET;
      const tx = new Transaction();

      try {
        const treasuryPubkey = new PublicKey(treasuryAddr);
        const validRef =
          refWallet &&
          refWallet !== publicKey.toBase58() &&
          /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(refWallet)
            ? new PublicKey(refWallet)
            : null;

        // 0.01 SOL base fee (split 50/50 if valid referral) + 0.01 SOL Verified Badge goes 100% direct to you
        const badgeLamports = verifiedBadge ? Math.round(0.01 * LAMPORTS_PER_SOL) : 0;

        if (validRef) {
          tx.add(
            SystemProgram.transfer({
              fromPubkey: publicKey,
              toPubkey: treasuryPubkey,
              lamports: Math.round(0.005 * LAMPORTS_PER_SOL) + badgeLamports,
            }),
            SystemProgram.transfer({
              fromPubkey: publicKey,
              toPubkey: validRef,
              lamports: Math.round(0.005 * LAMPORTS_PER_SOL),
            })
          );
        } else {
          tx.add(
            SystemProgram.transfer({
              fromPubkey: publicKey,
              toPubkey: treasuryPubkey,
              lamports: Math.round(totalSolFee * LAMPORTS_PER_SOL),
            })
          );
        }
      } catch {}

      tx.add(
        SystemProgram.createAccount({
          fromPubkey: publicKey,
          newAccountPubkey: mintPubkey,
          space: MINT_SIZE,
          lamports,
          programId: TOKEN_PROGRAM_ID,
        }),
        createInitializeMintInstruction(mintPubkey, Number(decimals), publicKey, publicKey, TOKEN_PROGRAM_ID),
        createAssociatedTokenAccountInstruction(publicKey, userAta, publicKey, mintPubkey),
        createMintToInstruction(mintPubkey, userAta, publicKey, rawAmount)
      );

      if (revokeMint) {
        tx.add(createSetAuthorityInstruction(mintPubkey, publicKey, AuthorityType.MintTokens, null));
      }
      if (revokeFreeze) {
        tx.add(createSetAuthorityInstruction(mintPubkey, publicKey, AuthorityType.FreezeAccount, null));
      }

      setStatusText("Approve transaction in your Solana wallet...");
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      const sig = await sendTransaction(tx, connection, { signers: [mintKeypair] });
      setStatusText("Confirming on Solana Mainnet...");
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");

      const mintAddress = mintPubkey.toBase58();
      const createdRecord = {
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        mint: mintAddress,
        supply: cleanSupply,
        decimals: Number(decimals),
        website: website.trim(),
        twitter: twitter.trim(),
        telegram: telegram.trim(),
        isVerified: verifiedBadge,
        logoUrl: uploadedImgUrl,
        metadataUri,
        createdAt: Date.now(),
      };

      try {
        const existing = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
        const nextList = [createdRecord, ...(Array.isArray(existing) ? existing : [])];
        localStorage.setItem("pumproyal_created_coins", JSON.stringify(nextList));
      } catch {}

      setMintedCoin(createdRecord);
    } catch (err) {
      setErrorMsg(err?.message || "Transaction cancelled or failed. Please try again.");
    } finally {
      setLaunching(false);
      setStatusText("");
    }
  };

  const meteoraUrl = mintedCoin
    ? `https://meteora.ag{encodeURIComponent(mintedCoin.mint)}&tokenB=So11111111111111111111111111111111111111112`
    : "";

  const myReferralLink =
    typeof window !== "undefined" && publicKey
      ? `${window.location.origin}/?ref=${publicKey.toBase58()}`
      : "";

  const shillPackText = mintedCoin
    ? `🚀 ${mintedCoin.name} ($${mintedCoin.symbol}) IS LIVE ON SOLANA!\n\n✅ 100% Fair Supply (${Number(mintedCoin.supply).toLocaleString("en-US")})\n✅ Mint & Freeze Authorities Revoked (A+ Safe)\n${mintedCoin.isVerified ? "✅ Official pump.royal Verified Checkmark\n" : ""}📄 CA: ${mintedCoin.mint}\n👑 Track & Trade Live on pump.royal`
    : "";

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl my-auto">
        <div className="flex items-center justify-between px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div className="flex items-center gap-2">
            <Rocket className="w-4 h-4 text-emerald-400" />
            <h3 className="font-black text-sm text-white">Launch Solana SPL Token ({totalSolFee.toFixed(2)} SOL)</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {mintedCoin ? (
          <div className="p-5 space-y-3.5 text-center text-xs">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center mx-auto text-emerald-400">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <h4 className="font-black text-base text-white">
                {mintedCoin.name} (${mintedCoin.symbol}) Minted!
              </h4>
              <p className="text-[11px] text-emerald-200/70 mt-1">
                100% of your token supply is now in your wallet and saved under <b>My Coins</b>.
              </p>
            </div>

            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-emerald-300 truncate">{mintedCoin.mint}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(mintedCoin.mint);
                  setCopiedMint(true);
                  setTimeout(() => setCopiedMint(false), 1800);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-black text-[10px] shrink-0"
              >
                {copiedMint ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedMint ? "Copied" : "Copy CA"}</span>
              </button>
            </div>

            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 text-left space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-black text-[11px] text-emerald-300">
                  <Megaphone className="w-3.5 h-3.5" /> Viral X &amp; Telegram Launch Post
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(shillPackText);
                    setCopiedShill(true);
                    setTimeout(() => setCopiedShill(false), 2000);
                  }}
                  className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 font-black text-[10px]"
                >
                  {copiedShill ? "Copied Post!" : "Copy Shill Post"}
                </button>
              </div>
              <pre className="text-[10px] text-emerald-100/80 whitespace-pre-wrap font-sans bg-[#08130e] p-2 rounded-lg border border-emerald-950">
                {shillPackText}
              </pre>
            </div>

            <div className="bg-emerald-950/35 border border-emerald-500/40 rounded-xl p-3.5 space-y-2 text-left">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-black text-xs text-white">Next Step: Create ~0.02 SOL Meteora Liquidity Pool</span>
              </div>
              <p className="text-[11px] text-emerald-200/75">
                Pair your new token with SOL on Meteora (~0.02 SOL pool fee) so traders can buy and sell immediately. Also saved inside <b>My Coins</b>.
              </p>
              <a
                href={meteoraUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs py-2.5 rounded-xl transition"
              >
                <span>Create ~0.02 SOL Meteora Pool</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleLaunch} className="p-4 space-y-3 text-xs">
            {errorMsg && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-300 rounded-xl p-2.5 flex items-center gap-2 text-[11px]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Token Name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Royal Pepe"
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Ticker Symbol *</label>
                <input
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  placeholder="e.g. RYPE"
                  maxLength={10}
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white uppercase outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your token community & roadmap..."
                className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none resize-none"
              />
            </div>

            {/* Social Links: Website, X (Twitter), Telegram */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Website</label>
                <input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-2.5 py-1.5 text-[11px] text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">X (Twitter)</label>
                <input
                  value={twitter}
                  onChange={(e) => setTwitter(e.target.value)}
                  placeholder="https://x.com..."
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-2.5 py-1.5 text-[11px] text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Telegram</label>
                <input
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="https://t.me..."
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-2.5 py-1.5 text-[11px] text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Total Supply</label>
                <input
                  type="number"
                  value={supply}
                  onChange={(e) => setSupply(e.target.value)}
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Decimals</label>
                <input
                  type="number"
                  min={0}
                  max={9}
                  value={decimals}
                  onChange={(e) => setDecimals(Number(e.target.value))}
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
                />
              </div>
            </div>

            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-emerald-200/80">Custom Vanity Contract Ending (Free Bonus)</span>
                {customKeypair && (
                  <span className="text-[10px] font-mono font-black text-emerald-400">
                    ...{customKeypair.publicKey.toBase58().slice(-8)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={vanitySuffix}
                  onChange={(e) => {
                    setVanitySuffix(e.target.value);
                    setCustomKeypair(null);
                  }}
                  maxLength={3}
                  placeholder="e.g. RY or SOL (1-3 chars)"
                  className="flex-1 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
                />
                <button
                  type="button"
                  disabled={grinding}
                  onClick={grindVanityAddress}
                  className="inline-flex items-center gap-1 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-500/40 text-emerald-300 hover:text-black font-black text-[10px] px-3 py-1.5 rounded-lg transition shrink-0"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{grinding ? "Grinding..." : "Generate CA"}</span>
                </button>
              </div>
            </div>

            {/* +0.01 SOL Official Verified Badge Option (100% Direct to Treasury) */}
            <label className="flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-950/50 to-[#040a07] border border-emerald-500/50 rounded-xl p-2.5 cursor-pointer">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={verifiedBadge}
                  onChange={(e) => setVerifiedBadge(e.target.checked)}
                  className="accent-emerald-500"
                />
                <div>
                  <span className="font-black text-white text-[11px] inline-flex items-center gap-1">
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-400" /> Official Verified Checkmark Badge
                  </span>
                  <span className="text-[9px] text-emerald-200/75 block">
                    Displays verified badge on market table, charts &amp; spotlight (+0.01 SOL)
                  </span>
                </div>
              </div>
              <span className="font-black text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                +0.01 SOL
              </span>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 cursor-pointer">
                <input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-emerald-500" />
                <div>
                  <span className="font-bold text-white block text-[11px]">Revoke Mint</span>
                  <span className="text-[9px] text-emerald-300/70">Fixed supply (+Safety)</span>
                </div>
              </label>

              <label className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 cursor-pointer">
                <input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-emerald-500" />
                <div>
                  <span className="font-bold text-white block text-[11px]">Revoke Freeze</span>
                  <span className="text-[9px] text-emerald-300/70">Required for DEX pools</span>
                </div>
              </label>
            </div>

            {myReferralLink && (
              <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-[10px] text-emerald-200/80 truncate">
                    Earn <b>0.005 SOL (50%)</b> per friend launch
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(myReferralLink);
                    setCopiedRef(true);
                    setTimeout(() => setCopiedRef(false), 1800);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-black text-[10px] shrink-0"
                >
                  {copiedRef ? "Copied Link!" : "Copy Ref Link"}
                </button>
              </div>
            )}

            {/* Coin Logo Studio positioned at the very end */}
            <LogoPickerBox
              symbol={symbol}
              previewUrl={logoPreview}
              onSelectFile={(file, url) => {
                setLogoFile(file);
                setLogoPreview(url);
              }}
            />

            <button
              type="submit"
              disabled={launching}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black text-xs py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{launching ? statusText || "Launching..." : `Mint Coin Now (${totalSolFee.toFixed(2)} SOL)`}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
