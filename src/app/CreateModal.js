"use client";

import React, { useMemo, useRef, useState } from "react";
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
  Wand2,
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
const DEFAULT_TREASURY = "11111111111111111111111111111111";

function getTreasuryPubkey() {
  const raw = String(process.env.NEXT_PUBLIC_TREASURY_WALLET || "").trim();
  try {
    if (raw && raw !== DEFAULT_TREASURY) return new PublicKey(raw);
  } catch {}
  return new PublicKey(DEFAULT_TREASURY);
}

function buildAutoLogoDataUrl(symbol = "SPL", name = "Token", seed = 0) {
  const palettes = [
    ["#10b981", "#064e3b", "#ecfdf5"],
    ["#3b82f6", "#1e3a8a", "#eff6ff"],
    ["#f59e0b", "#78350f", "#fffbeb"],
    ["#ec4899", "#831843", "#fdf2f8"],
    ["#8b5cf6", "#4c1d95", "#f5f3ff"],
    ["#14b8a6", "#134e4a", "#f0fdfa"],
  ];
  const hash = (symbol + name).split("").reduce((acc, ch) => acc + ch.charCodeAt(0), seed);
  const [c1, c2, textCol] = palettes[Math.abs(hash) % palettes.length];
  const label = (symbol || name || "SP").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "SPL";

  const svg = `<svg xmlns="http://w3.org" width="256" height="256" viewBox="0 0 256 256">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="256" height="256" rx="48" fill="url(#g)"/>
    <circle cx="128" cy="128" r="102" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="4"/>
    <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="${textCol}" font-family="Arial, sans-serif" font-weight="900" font-size="${label.length > 3 ? 58 : 72}">${label}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function encodeCreateMetadataV3({ name, symbol, uri }) {
  const enc = new TextEncoder();
  const nameBytes = enc.encode(name.slice(0, 32));
  const symBytes = enc.encode(symbol.slice(0, 10));
  const uriBytes = enc.encode(uri.slice(0, 200));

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

export default function CreateModal({ onClose }) {
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [uploadedLogo, setUploadedLogo] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [autoSeed, setAutoSeed] = useState(0);
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [creatorSupply, setCreatorSupply] = useState("1000000000");
  const [decimals, setDecimals] = useState(6);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [createdMint, setCreatedMint] = useState("");
  const [txSig, setTxSig] = useState("");

  const fileInputRef = useRef(null);

  const autoPreviewUrl = useMemo(
    () => buildAutoLogoDataUrl(symbol || "SPL", name || "Token", autoSeed),
    [symbol, name, autoSeed]
  );

  const effectiveLogo = uploadedLogo || imageUrl.trim() || autoPreviewUrl;

  const creatorTokens = Math.max(1000, Math.floor(Number(creatorSupply) || 1000000000));
  const platformFeeTokens = Math.floor(creatorTokens * 0.01);
  const totalMintedSupply = creatorTokens + platformFeeTokens;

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
      const metaJson = await metaRes.json();
      const metadataUri = metaJson?.uri || (effectiveLogo.startsWith("http") ? effectiveLogo : "https://pump.royal");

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

      if (treasuryPubkey.toBase58() !== DEFAULT_TREASURY) {
        tx.add(
          SystemProgram.transfer({
            fromPubkey: creatorPubkey,
            toPubkey: treasuryPubkey,
            lamports: Math.round(0.01 * LAMPORTS_PER_SOL),
          })
        );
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

      // Mint Creator Supply (1B) + 1% Platform Fee (10M) = 1.01B Total Supply
      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(creatorPubkey, creatorAta, creatorPubkey, mintPubkey),
        createMintToInstruction(mintPubkey, creatorAta, creatorPubkey, creatorRaw)
      );

      if (treasuryRaw > 0n && treasuryPubkey.toBase58() !== DEFAULT_TREASURY) {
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

      const newCoinObj = {
        pairAddress: mintPubkey.toBase58(),
        createdAt: Date.now(),
        isRoyalVerified: true,
        baseToken: {
          address: mintPubkey.toBase58(),
          name: cleanName,
          symbol: cleanSym,
        },
        info: { imageUrl: effectiveLogo },
        priceUsd: 0.0000042,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: 0 },
        liquidity: { usd: 0 },
        marketCap: Math.round(totalMintedSupply * 0.0000042),
      };

      try {
        const prev = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
        localStorage.setItem("pumproyal_created_coins", JSON.stringify([newCoinObj, ...prev]));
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
            <div className="flex items-center justify-center gap-2 pt-2">
              <a
                href={`https://solscan.io{txSig}`}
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

            {/* Auto Logo Preview + Photo Upload + Image URL */}
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 flex items-center gap-3">
              <img
                src={effectiveLogo}
                alt="Token Logo"
                className="w-14 h-14 rounded-xl object-cover border border-emerald-500/40 shrink-0 bg-black"
              />
              <div className="flex-1 space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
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
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedLogo("");
                      setImageUrl("");
                      setAutoSeed((s) => s + 1);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#08130e] border border-emerald-900/70 text-emerald-200/80 hover:text-white font-bold text-[10px]"
                  >
                    <Wand2 className="w-3 h-3 text-emerald-400" />
                    <span>Auto Logo</span>
                  </button>
                </div>
                <input
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    if (e.target.value.trim()) setUploadedLogo("");
                  }}
                  placeholder="Or paste logo image URL (https://...)"
                  className="w-full bg-[#08130e] border border-emerald-900/60 focus:border-emerald-400 rounded-lg px-2.5 py-1 text-[11px] text-white outline-none"
                />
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
              <label className="text-[10px] font-bold uppercase text-emerald-200/70">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Project story, utility or community links..."
                className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-1.5 text-xs text-white outline-none"
              />
            </div>

            {/* Social Links: Website, X (Twitter), Telegram */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold uppercase text-emerald-200/70 flex items-center gap-1">
                  <Globe className="w-3 h-3 text-emerald-400" /> Website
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
                  <span className="font-black text-emerald-400">𝕏</span> X (Twitter)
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
                  <Send className="w-3 h-3 text-emerald-400" /> Telegram
                </label>
                <input
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="https://t.me..."
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase text-emerald-200/70">Creator Supply</label>
                  <div className="flex items-center gap-1">
                    {[
                      { label: "1B", val: "1000000000" },
                      { label: "100M", val: "100000000" },
                      { label: "10M", val: "10000000" },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setCreatorSupply(preset.val)}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold text-[9px] hover:bg-emerald-500/30"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  value={creatorSupply}
                  onChange={(e) => setCreatorSupply(e.target.value)}
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-emerald-200/70">Decimals</label>
                <input
                  type="number"
                  min={0}
                  max={9}
                  value={decimals}
                  onChange={(e) => setDecimals(Number(e.target.value))}
                  className="w-full mt-1 bg-[#040a07] border border-emerald-900/70 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-emerald-200/80 pt-0.5">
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
              <span>{busy ? statusMsg || "Launching..." : "Launch Token (0.01 SOL + 1% Fee)"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
