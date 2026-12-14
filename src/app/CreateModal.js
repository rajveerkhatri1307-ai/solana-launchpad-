"use client";

import React, { useMemo, useRef, useState } from "react";
import { getTreasuryPubkey as getSiteTreasury } from "./treasury";
import { throneMemoIx } from "./KingSpotlight";
import {
  X,
  Rocket,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ExternalLink,
  Upload,
  Globe,
  Send,
  BadgeCheck,
  Crown,
} from "lucide-react";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  MINT_SIZE,
  getMinimumBalanceForRentExemptMint,
  createInitializeMintInstruction,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  AuthorityType,
} from "@solana/spl-token";

const TOKEN_METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

const MIN_SUPPLY = 100000000;
const MAX_SUPPLY = 10000000000;
const DEFAULT_SUPPLY = 1000000000;

const LOGO_THEMES = [
  { id: "emerald", label: "Emerald", c1: "#10b981", c2: "#042f2e", ring: "#6ee7b7", text: "#ecfdf5", badge: "💎" },
  { id: "rocket", label: "3D Rocket", c1: "#6366f1", c2: "#1e1b4b", ring: "#a5b4fc", text: "#ffffff", badge: "🚀" },
  { id: "fire", label: "Fire", c1: "#f97316", c2: "#7f1d1d", ring: "#fdba74", text: "#fff7ed", badge: "🔥" },
  { id: "gold", label: "Royal Gold", c1: "#eab308", c2: "#422006", ring: "#fde047", text: "#fefce8", badge: "👑" },
  { id: "cyber", label: "Cyber Neon", c1: "#ec4899", c2: "#3b0764", ring: "#f472b6", text: "#fdf2f8", badge: "⚡" },
  { id: "ocean", label: "Ocean", c1: "#06b6d4", c2: "#083344", ring: "#67e8f9", text: "#ecfeff", badge: "🌊" },
];

function formatSupplyLabel(num) {
  if (num >= 1e9) return `${Number((num / 1e9).toFixed(2))}B`;
  if (num >= 1e6) return `${Math.round(num / 1e6)}M`;
  return num.toLocaleString("en-US");
}

// Your treasury wallet (Hostinger NEXT_PUBLIC_TREASURY_WALLET, with the real wallet as backup), so
// the 1% allocation and fee are never skipped.
function getTreasuryPubkey() {
  return getSiteTreasury();
}

function buildThemedLogoDataUrl(symbol = "SPL", name = "Token", themeId = "emerald") {
  const theme = LOGO_THEMES.find((t) => t.id === themeId) || LOGO_THEMES[0];
  const label = (symbol || name || "SPL").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "SPL";
  const xmlNs = "http://" + ["www", "w3", "org"].join(".") + "/2000/svg";

  const svg = `<svg xmlns="${xmlNs}" width="256" height="256" viewBox="0 0 256 256">
    <defs>
      <radialGradient id="bg" cx="30%" cy="25%" r="80%">
        <stop offset="0%" stop-color="${theme.c1}"/>
        <stop offset="100%" stop-color="${theme.c2}"/>
      </radialGradient>
      <linearGradient id="gloss" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.35)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
      </linearGradient>
    </defs>
    <rect width="256" height="256" rx="52" fill="url(#bg)"/>
    <ellipse cx="128" cy="56" rx="92" ry="40" fill="url(#gloss)"/>
    <circle cx="128" cy="128" r="106" fill="none" stroke="${theme.ring}" stroke-opacity="0.45" stroke-width="5"/>
    <text x="50%" y="43%" dominant-baseline="middle" text-anchor="middle" font-size="48">${theme.badge}</text>
    <text x="50%" y="71%" dominant-baseline="middle" text-anchor="middle" fill="${theme.text}" font-family="Arial, sans-serif" font-weight="900" font-size="${label.length > 3 ? 44 : 54}">${label}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Metaplex limits are in bytes (name 32, symbol 10, uri 200); emoji or non-Latin letters take
// several bytes each, so cut by bytes without splitting a character, or the program rejects it.
function cutBytes(str, max) {
  const enc = new TextEncoder();
  let out = "";
  for (const ch of String(str)) {
    if (enc.encode(out + ch).length > max) break;
    out += ch;
  }
  return enc.encode(out);
}

function encodeCreateMetadataV3({ name, symbol, uri }) {
  const nameBytes = cutBytes(name, 32);
  const symBytes = cutBytes(symbol, 10);
  const uriBytes = cutBytes(uri, 200);

  const size = 1 + 4 + nameBytes.length + 4 + symBytes.length + 4 + uriBytes.length + 2 + 1 + 1 + 1 + 1 + 1;
  const buf = new Uint8Array(size);
  const view = new DataView(buf.buffer);
  let offset = 0;

  buf[offset++] = 33;
  view.setUint32(offset, nameBytes.length, true);
  offset += 4;
  buf.set(nameBytes, offset);
  offset += nameBytes.length;

  view.setUint32(offset, symBytes.length, true);
  offset += 4;
  buf.set(symBytes, offset);
  offset += symBytes.length;

  view.setUint32(offset, uriBytes.length, true);
  offset += 4;
  buf.set(uriBytes, offset);
  offset += uriBytes.length;

  view.setUint16(offset, 0, true);
  offset += 2;
  buf[offset++] = 0;
  buf[offset++] = 0;
  buf[offset++] = 0;
  buf[offset++] = 1;
  buf[offset++] = 0;

  return Buffer.from(buf.slice(0, offset));
}

export default function CreateModal({ onClose, onAddLiquidity }) {
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [creatorSupply, setCreatorSupply] = useState(DEFAULT_SUPPLY);
  const [decimals, setDecimals] = useState(6);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [royalVerified, setRoyalVerified] = useState(false);
  const [kingOfHill, setKingOfHill] = useState(false);
  const [logoTheme, setLogoTheme] = useState("emerald");
  const [uploadedLogo, setUploadedLogo] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [createdMint, setCreatedMint] = useState("");
  const [txSig, setTxSig] = useState("");

  const fileInputRef = useRef(null);

  const themedPreviewUrl = useMemo(
    () => buildThemedLogoDataUrl(symbol || "SPL", name || "Token", logoTheme),
    [symbol, name, logoTheme]
  );

  const effectiveLogo = uploadedLogo || imageUrl.trim() || themedPreviewUrl;

  // Total supply is what the creator picks; exactly 1% of it goes to the platform treasury
  // and 99% to the creator (e.g. 1B: 10M to pump.royal, 990M to the creator).
  const totalMintedSupply = Math.min(MAX_SUPPLY, Math.max(MIN_SUPPLY, Math.floor(Number(creatorSupply) || DEFAULT_SUPPLY)));
  const platformFeeTokens = Math.floor(totalMintedSupply / 100);
  const creatorTokens = totalMintedSupply - platformFeeTokens;

  const totalSolFee = Number((0.01 + (royalVerified ? 0.01 : 0) + (kingOfHill ? 1.0 : 0)).toFixed(2));

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setErrorMsg("Please select an image smaller than 3MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setUploadedLogo(reader.result);
        setImageUrl("");
        setErrorMsg("");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLaunch = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    const cleanName = name.trim();
    const cleanSym = symbol.trim().toUpperCase();
    if (!cleanName || !cleanSym) {
      setErrorMsg("Enter both a token name and ticker symbol.");
      return;
    }

    const provider =
      (typeof window !== "undefined" && (window.phantom?.solana || window.solflare || window.solana)) || null;
    if (!provider) {
      setErrorMsg("Install or unlock Phantom or Solflare wallet first.");
      return;
    }

    setBusy(true);
    try {
      setStatusMsg("Connecting wallet...");
      const resp = await provider.connect();
      const creatorPubkey = new PublicKey((resp?.publicKey || provider.publicKey).toString());
      const treasuryPubkey = getTreasuryPubkey();

      const rpcEndpoint =
        process.env.NEXT_PUBLIC_SOLANA_RPC_URL || // the site's Helius RPC (set on Hostinger)
        process.env.NEXT_PUBLIC_SOLANA_RPC ||
        "https://" + ["api", "mainnet-beta", "solana", "com"].join(".");
      const connection = new Connection(rpcEndpoint, "confirmed");

      setStatusMsg("Uploading metadata...");
      const metaRes = await fetch("/api/token-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          symbol: cleanSym,
          description: description.trim() || `${cleanName} ($${cleanSym}) launched on pump.royal`,
          image: effectiveLogo,
          website: website.trim(),
          twitter: twitter.trim(),
          telegram: telegram.trim(),
        }),
      });
      const metaJson = await metaRes.json().catch(() => ({}));
      // Without real metadata the coin would have no name/logo in wallets and explorers: stop here
      if (!metaRes.ok || !metaJson?.uri) {
        throw new Error(metaJson?.error || "Could not upload the coin's metadata. Please try again.");
      }
      const metadataUri = metaJson.uri;

      setStatusMsg("Building SPL mint transaction...");
      const mintKeypair = Keypair.generate();
      const mintPubkey = mintKeypair.publicKey;
      const mintRent = await getMinimumBalanceForRentExemptMint(connection);

      const creatorAta = getAssociatedTokenAddressSync(mintPubkey, creatorPubkey);
      const treasuryAta = getAssociatedTokenAddressSync(mintPubkey, treasuryPubkey);

      const [metadataPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("metadata"), TOKEN_METADATA_PROGRAM_ID.toBuffer(), mintPubkey.toBuffer()],
        TOKEN_METADATA_PROGRAM_ID
      );

      const decFactor = BigInt(10) ** BigInt(decimals);
      const creatorRaw = BigInt(creatorTokens) * decFactor;
      const treasuryRaw = BigInt(platformFeeTokens) * decFactor;

      const tx = new Transaction();

      {
        tx.add(
          SystemProgram.transfer({
            fromPubkey: creatorPubkey,
            toPubkey: treasuryPubkey,
            lamports: Math.round(totalSolFee * LAMPORTS_PER_SOL),
          })
        );
        // King of the Hill at launch: the memo makes the 1 SOL a throne claim on-chain,
        // so /api/king-throne crowns the new coin for every visitor
        if (kingOfHill) tx.add(throneMemoIx(creatorPubkey, mintPubkey.toBase58()));
      }

      tx.add(
        SystemProgram.createAccount({
          fromPubkey: creatorPubkey,
          newAccountPubkey: mintPubkey,
          space: MINT_SIZE,
          lamports: mintRent,
          programId: TOKEN_PROGRAM_ID,
        }),
        createInitializeMintInstruction(
          mintPubkey,
          decimals,
          creatorPubkey,
          revokeFreeze ? null : creatorPubkey
        )
      );

      tx.add(
        new TransactionInstruction({
          keys: [
            { pubkey: metadataPda, isSigner: false, isWritable: true },
            { pubkey: mintPubkey, isSigner: false, isWritable: false },
            { pubkey: creatorPubkey, isSigner: true, isWritable: false },
            { pubkey: creatorPubkey, isSigner: true, isWritable: true },
            { pubkey: creatorPubkey, isSigner: false, isWritable: false },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          ],
          programId: TOKEN_METADATA_PROGRAM_ID,
          data: encodeCreateMetadataV3({ name: cleanName, symbol: cleanSym, uri: metadataUri }),
        })
      );

      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(creatorPubkey, creatorAta, creatorPubkey, mintPubkey),
        createMintToInstruction(mintPubkey, creatorAta, creatorPubkey, creatorRaw)
      );

      if (treasuryRaw > 0n) {
        tx.add(
          createAssociatedTokenAccountIdempotentInstruction(creatorPubkey, treasuryAta, treasuryPubkey, mintPubkey),
          createMintToInstruction(mintPubkey, treasuryAta, creatorPubkey, treasuryRaw)
        );
      }

      if (revokeMint) {
        tx.add(createSetAuthorityInstruction(mintPubkey, creatorPubkey, AuthorityType.MintTokens, null));
      }

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = creatorPubkey;
      tx.partialSign(mintKeypair);

      setStatusMsg("Approve launch in your wallet...");
      const signedTx = await provider.signTransaction(tx);
      const signature = await connection.sendRawTransaction(signedTx.serialize(), { skipPreflight: false });

      setStatusMsg("Confirming on Solana mainnet...");
      await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");

      // Saved for "My Coins", the pool page and the Copilot. Only real facts: no price or
      // market cap until the coin has a pool and real trades.
      const hostedLogo = /^https?:/.test(metaJson.image || "") ? metaJson.image : "";
      const newCoinObj = {
        mint: mintPubkey.toBase58(),
        name: cleanName,
        symbol: cleanSym,
        logoUrl: hostedLogo,
        metadataUri,
        supply: totalMintedSupply,
        decimals,
        txSig: signature,
        pairAddress: mintPubkey.toBase58(),
        createdAt: Date.now(),
        isRoyalVerified: royalVerified,
        isKingOfHill: kingOfHill,
        kingExpiresAt: kingOfHill ? Date.now() + 24 * 60 * 60 * 1000 : null,
        baseToken: {
          address: mintPubkey.toBase58(),
          name: cleanName,
          symbol: cleanSym,
        },
        info: { imageUrl: hostedLogo },
        priceUsd: null,
        priceChange: {},
        volume: {},
        liquidity: {},
        marketCap: null,
      };

      try {
        const prev = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
        localStorage.setItem("pumproyal_created_coins", JSON.stringify([newCoinObj, ...prev]));
      } catch {}
      if (kingOfHill) {
        fetch("/api/king-throne", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sig: signature }) }).catch(() => {});
      }

      try {
        window.dispatchEvent(new CustomEvent("pumproyal:coin-created", { detail: { mint: mintPubkey.toBase58() } }));
      } catch {}
      setCreatedMint(mintPubkey.toBase58());
      setTxSig(signature);
      setStatusMsg("");
    } catch (err) {
      setErrorMsg(err?.message || "Transaction failed or rejected.");
      setStatusMsg("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl max-w-lg w-full p-5 shadow-2xl relative my-auto max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg bg-[#040a07] text-emerald-200/70 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>

        {createdMint ? (
          <div className="text-center space-y-4 py-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h3 className="text-xl font-black text-white">Token Launched on Solana!</h3>
            <p className="text-xs text-emerald-200/75">
              <b>{creatorTokens.toLocaleString("en-US")}</b> tokens minted to your wallet (Total Minted Supply:{" "}
              <b>{totalMintedSupply.toLocaleString("en-US")}</b>).
            </p>
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 text-left text-xs font-mono space-y-1.5">
              <div className="text-emerald-200/60 text-[10px]">MINT ADDRESS (CA)</div>
              <div className="text-emerald-300 break-all font-bold">{createdMint}</div>
            </div>
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 text-left text-[11px] text-amber-100 leading-relaxed">
              <b>Next step: add Meteora liquidity.</b> Your coin can't be bought or sold in Phantom, Trust or any wallet
              until it has a pool. It takes one click on the Liquidity page.
            </div>
            {onAddLiquidity && (
              <button
                type="button"
                onClick={() => onAddLiquidity(createdMint)}
                className="w-full px-5 py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-black"
              >
                Add Meteora Liquidity Now →
              </button>
            )}
            <div className="flex items-center justify-center gap-2 pt-2">
              <a
                href={`https://solscan.io/tx/${txSig}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#040a07] border border-emerald-700 text-emerald-300 text-xs font-bold"
              >
                <span>View on Solscan</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-emerald-500 text-black text-xs font-black"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleLaunch} className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <Rocket className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">Launch SPL Token on Solana</h2>
                <p className="text-[11px] text-emerald-200/65">Instant on-chain mint • Total supply {totalMintedSupply.toLocaleString("en-US")}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold uppercase text-emerald-200/70">Token Name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Royal Pepe"
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-emerald-200/70">Ticker Symbol *</label>
                <input
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  placeholder="e.g. RPEPE"
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white uppercase outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-emerald-200/70">
                Description <span className="text-emerald-200/40 font-normal normal-case">(Optional)</span>
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Project story, utility or community links..."
                className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-1.5 text-xs text-white outline-none"
              />
            </div>

            {/* Social Links with (Optional) labels */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold uppercase text-emerald-200/70 flex items-center gap-1">
                  <Globe className="w-3 h-3 text-emerald-400" />
                  <span>Website</span>
                  <span className="text-emerald-200/40 font-normal normal-case">(Optional)</span>
                </label>
                <input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-emerald-200/70 flex items-center gap-1">
                  <span className="font-black text-emerald-400">𝕏</span>
                  <span>X (Twitter)</span>
                  <span className="text-emerald-200/40 font-normal normal-case">(Optional)</span>
                </label>
                <input
                  value={twitter}
                  onChange={(e) => setTwitter(e.target.value)}
                  placeholder="https://x.com..."
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-emerald-200/70 flex items-center gap-1">
                  <Send className="w-3 h-3 text-emerald-400" />
                  <span>Telegram</span>
                  <span className="text-emerald-200/40 font-normal normal-case">(Optional)</span>
                </label>
                <input
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="https://t.me..."
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>

            {/* Creator Supply Slider Bar (100M to 10B, Default 1B Recommended) */}
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold uppercase text-emerald-200/75">
                  Total Supply (100M – 10B) · 99% to you, 1% platform
                </label>
                <span className="text-xs font-black font-mono text-emerald-400">
                  {totalMintedSupply.toLocaleString("en-US")} ({formatSupplyLabel(totalMintedSupply)})
                  {totalMintedSupply === DEFAULT_SUPPLY && (
                    <span className="ml-1.5 text-[9px] bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-1.5 py-0.5 rounded">
                      Recommended
                    </span>
                  )}
                </span>
              </div>

              <input
                type="range"
                min={MIN_SUPPLY}
                max={MAX_SUPPLY}
                step={100000000}
                value={totalMintedSupply}
                onChange={(e) => setCreatorSupply(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer h-2 bg-[#08130e] rounded-lg"
              />

              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { label: "100M", val: 100000000 },
                    { label: "500M", val: 500000000 },
                    { label: "1B ★", val: 1000000000 },
                    { label: "5B", val: 5000000000 },
                    { label: "10B", val: 10000000000 },
                  ].map((p) => {
                    const isSelected = totalMintedSupply === p.val;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setCreatorSupply(p.val)}
                        className={`px-2 py-0.5 rounded font-bold text-[10px] border transition ${
                          isSelected
                            ? "bg-emerald-500 text-black border-emerald-400"
                            : "bg-[#08130e] text-emerald-300 border-emerald-900/70 hover:border-emerald-500/50"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-emerald-200/60">Decimals</span>
                  <input
                    type="number"
                    min={0}
                    max={9}
                    value={decimals}
                    onChange={(e) => setDecimals(Number(e.target.value))}
                    className="w-14 bg-[#08130e] border border-emerald-900/70 rounded px-2 py-0.5 text-xs text-white font-mono text-center outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Authority Revokes */}
            <div className="flex items-center gap-4 text-[11px] text-emerald-200/80">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-emerald-500" />
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Revoke Mint Authority</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-emerald-500" />
                <span>Revoke Freeze Authority</span>
              </label>
            </div>

            {/* Optional Growth Boosts: Royal Verified Badge (+0.01 SOL) & King of the Hill (+1 SOL) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRoyalVerified((v) => !v)}
                className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between ${
                  royalVerified
                    ? "bg-emerald-500/15 border-emerald-400 text-white"
                    : "bg-[#040a07] border-emerald-900/70 text-emerald-200/75 hover:border-emerald-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <BadgeCheck className={`w-4 h-4 shrink-0 ${royalVerified ? "text-emerald-400" : "text-emerald-200/40"}`} />
                  <div>
                    <div className="text-[11px] font-black">Royal Verified Badge</div>
                    <div className="text-[9px] text-emerald-200/60">Optional • Top trust checkmark</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-black text-emerald-400">+0.01 SOL</span>
              </button>

              <button
                type="button"
                onClick={() => setKingOfHill((k) => !k)}
                className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between ${
                  kingOfHill
                    ? "bg-amber-500/15 border-amber-400 text-white"
                    : "bg-[#040a07] border-emerald-900/70 text-emerald-200/75 hover:border-amber-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Crown className={`w-4 h-4 shrink-0 ${kingOfHill ? "text-amber-400" : "text-emerald-200/40"}`} />
                  <div>
                    <div className="text-[11px] font-black">King of the Hill (24h)</div>
                    <div className="text-[9px] text-emerald-200/60">Optional • #1 Homepage Banner</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-black text-amber-400">+1 SOL</span>
              </button>
            </div>

            {/* Bottom Token Logo & Badge Studio (Fixed SVG Namespace + Upload Photo) */}
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-emerald-200/75">
                  Token Logo & Badge Studio <span className="text-emerald-200/40 font-normal normal-case">(Optional)</span>
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-[10px]"
                >
                  <Upload className="w-3 h-3" />
                  <span>Upload Photo</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                <img
                  src={effectiveLogo}
                  alt="Token Logo Preview"
                  className="w-16 h-16 rounded-2xl object-cover border border-emerald-500/40 shrink-0 bg-[#08130e] shadow-lg"
                />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex flex-wrap gap-1.5">
                    {LOGO_THEMES.map((t) => {
                      const active = !uploadedLogo && !imageUrl.trim() && logoTheme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setUploadedLogo("");
                            setImageUrl("");
                            setLogoTheme(t.id);
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                            active
                              ? "bg-emerald-500 text-black border-emerald-400"
                              : "bg-[#08130e] text-emerald-200/80 border-emerald-900/70 hover:text-white"
                          }`}
                        >
                          <span>{t.badge}</span>
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <input
                    value={imageUrl}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      if (e.target.value.trim()) setUploadedLogo("");
                    }}
                    placeholder="Or paste custom logo image URL (https://...)"
                    className="w-full bg-[#08130e] border border-emerald-900/60 focus:border-emerald-400 rounded-lg px-2.5 py-1 text-[11px] text-white outline-none"
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs p-2.5 rounded-lg flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{busy ? statusMsg || "Launching..." : `Launch Token (${totalSolFee} SOL + 1% Fee)`}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
