"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { createAndMint, mplTokenMetadata, TokenStandard } from "@metaplex-foundation/mpl-token-metadata";
import { generateSigner, percentAmount, publicKey as umiPublicKey, sol, none } from "@metaplex-foundation/umi";
import { transferSol, setAuthority, AuthorityType } from "@metaplex-foundation/mpl-toolbox";
import { Copy, Check, ExternalLink, X, Share2, Lock } from "lucide-react";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "11111111111111111111111111111111";
const FIXED_SUPPLY = "1000000000";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [file, setFile] = useState(null);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [minting, setMinting] = useState(false);
  const [mintAddress, setMintAddress] = useState("");
  const [copied, setCopied] = useState(false);

  const totalFee = (0.02 + (revokeMint ? 0.01 : 0) + (revokeFreeze ? 0.01 : 0)).toFixed(2);
  const poolTokens96 = "960,000,000";
  const creatorTokens4 = "40,000,000";

  const handleCreateCoin = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey || !file) return alert("Connect your wallet and upload a coin image!");
    setMinting(true);
    setMintAddress("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", name);
      formData.append("symbol", symbol);
      formData.append("description", description);
      formData.append("website", website);
      formData.append("twitter", twitter);
      formData.append("telegram", telegram);

      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "IPFS upload failed");

      const umi = createUmi(connection.rpcEndpoint).use(walletAdapterIdentity(wallet)).use(mplTokenMetadata());
      const mint = generateSigner(umi);
      const rawAmount = BigInt(FIXED_SUPPLY) * BigInt(10 ** 6);

      let tx = createAndMint(umi, {
        mint,
        authority: umi.identity,
        name,
        symbol,
        uri: uploadData.uri,
        sellerFeeBasisPoints: percentAmount(0),
        decimals: 6,
        amount: rawAmount,
        tokenOwner: umi.identity.publicKey,
        tokenStandard: TokenStandard.Fungible,
      });

      if (revokeMint) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.MintTokens, newAuthority: none() }));
      if (revokeFreeze) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.FreezeAccount, newAuthority: none() }));
      tx = tx.add(transferSol(umi, { source: umi.identity, destination: umiPublicKey(TREASURY), amount: sol(Number(totalFee)) }));

      await tx.sendAndConfirm(umi);
      setMintAddress(mint.publicKey.toString());
    } catch (err) {
      alert("Minting failed: " + (err.message || "Check wallet balance"));
    } finally {
      setMinting(false);
    }
  };

  const shareText = encodeURIComponent(`Just launched $${symbol} (${name}) on Solana with a fixed 1B supply & 100% revoked Mint & Freeze authorities! Mint: ${mintAddress}`);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3 mb-4">
          <h2 className="text-base font-black text-emerald-400">[start a new coin]</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        {!mintAddress ? (
          <form onSubmit={handleCreateCoin} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name (e.g. Royal Pepe)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
              <input required value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Ticker (e.g. RPEPE)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            </div>
            <div className="w-full bg-[#040a07] border border-emerald-700/60 rounded-xl p-2.5 text-emerald-300 font-bold flex items-center justify-between">
              <span className="flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-emerald-400" /> Fixed Supply (Standard):</span>
              <span className="text-white">1,000,000,000 (6 Decimals)</span>
            </div>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Coin story / description..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            <div className="grid grid-cols-3 gap-2">
              <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Website (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={twitter} onChange={(e) => setTwitter(e.target.value)} placeholder="X / Twitter (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="Telegram (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
            </div>
            <input type="file" accept="image/*" required onChange={(e) => setFile(e.target.files ? e.target.files : null)} className="w-full text-xs text-emerald-200/70 pt-1" />
            <div className="pt-2 border-t border-emerald-900/50 space-y-2">
              <label className="flex items-center justify-between"><span>Revoke Mint Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-emerald-400" /></label>
              <label className="flex items-center justify-between"><span>Revoke Freeze Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-emerald-400" /></label>
            </div>
            <button type="submit" disabled={minting} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl mt-2 disabled:opacity-50">
              {minting ? "Minting 1B Supply..." : "Launch Coin (" + totalFee + " SOL)"}
            </button>
          </form>
        ) : (
          <div className="space-y-3 text-xs">
            <p className="text-emerald-400 font-black text-sm">✓ Minted 1,000,000,000 {name} (${symbol})!</p>
            <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
              <span className="truncate flex-1">{mintAddress}</span>
              <button onClick={() => { navigator.clipboard.writeText(mintAddress); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="flex items-center gap-1 bg-emerald-500 text-black font-bold px-2.5 py-1 rounded-lg">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-1 text-emerald-100/80">
              <p className="font-bold text-white">Launch Liquidity Guide (Keep 4% Like Pump.fun):</p>
              <p>1. Deposit <b className="text-emerald-400">{poolTokens96} {symbol} (96%)</b> + starting SOL on Raydium CPMM.</p>
              <p>2. Keep <b className="text-emerald-400">{creatorTokens4} {symbol} (4%)</b> in your wallet.</p>
            </div>
            <a href={"https" + "://raydium.io/liquidity/create-pool/"} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-2 bg-emerald-500 text-black font-black py-3 rounded-xl">
              Open Raydium CPMM Pool <ExternalLink className="w-4 h-4" />
            </a>
            <div className="grid grid-cols-2 gap-2">
              <a href={"https" + "://solscan.io/token/" + mintAddress + "#holders"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-emerald-400">
                Solscan Holders <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a href={"https" + "://://x.com" + shareText} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-white">
                Share on X <Share2 className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { createAndMint, mplTokenMetadata, TokenStandard } from "@metaplex-foundation/mpl-token-metadata";
import { generateSigner, percentAmount, publicKey as umiPublicKey, sol, none } from "@metaplex-foundation/umi";
import { transferSol, setAuthority, AuthorityType } from "@metaplex-foundation/mpl-toolbox";
import { Copy, Check, ExternalLink, X, Share2, Lock } from "lucide-react";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "11111111111111111111111111111111";
const FIXED_SUPPLY = "1000000000";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [file, setFile] = useState(null);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [minting, setMinting] = useState(false);
  const [mintAddress, setMintAddress] = useState("");
  const [copied, setCopied] = useState(false);

  const totalFee = (0.02 + (revokeMint ? 0.01 : 0) + (revokeFreeze ? 0.01 : 0)).toFixed(2);
  const poolTokens96 = "960,000,000";
  const creatorTokens4 = "40,000,000";

  const handleCreateCoin = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey || !file) return alert("Connect your wallet and upload a coin image!");
    setMinting(true);
    setMintAddress("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", name);
      formData.append("symbol", symbol);
      formData.append("description", description);
      formData.append("website", website);
      formData.append("twitter", twitter);
      formData.append("telegram", telegram);

      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "IPFS upload failed");

      const umi = createUmi(connection.rpcEndpoint).use(walletAdapterIdentity(wallet)).use(mplTokenMetadata());
      const mint = generateSigner(umi);
      const rawAmount = BigInt(FIXED_SUPPLY) * BigInt(10 ** 6);

      let tx = createAndMint(umi, {
        mint,
        authority: umi.identity,
        name,
        symbol,
        uri: uploadData.uri,
        sellerFeeBasisPoints: percentAmount(0),
        decimals: 6,
        amount: rawAmount,
        tokenOwner: umi.identity.publicKey,
        tokenStandard: TokenStandard.Fungible,
      });

      if (revokeMint) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.MintTokens, newAuthority: none() }));
      if (revokeFreeze) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.FreezeAccount, newAuthority: none() }));
      tx = tx.add(transferSol(umi, { source: umi.identity, destination: umiPublicKey(TREASURY), amount: sol(Number(totalFee)) }));

      await tx.sendAndConfirm(umi);
      setMintAddress(mint.publicKey.toString());
    } catch (err) {
      alert("Minting failed: " + (err.message || "Check wallet balance"));
    } finally {
      setMinting(false);
    }
  };

  const shareText = encodeURIComponent(`Just launched $${symbol} (${name}) on Solana with a fixed 1B supply & 100% revoked Mint & Freeze authorities! Mint: ${mintAddress}`);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3 mb-4">
          <h2 className="text-base font-black text-emerald-400">[start a new coin]</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        {!mintAddress ? (
          <form onSubmit={handleCreateCoin} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name (e.g. Royal Pepe)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
              <input required value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Ticker (e.g. RPEPE)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            </div>
            <div className="w-full bg-[#040a07] border border-emerald-700/60 rounded-xl p-2.5 text-emerald-300 font-bold flex items-center justify-between">
              <span className="flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-emerald-400" /> Fixed Supply (Standard):</span>
              <span className="text-white">1,000,000,000 (6 Decimals)</span>
            </div>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Coin story / description..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            <div className="grid grid-cols-3 gap-2">
              <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Website (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={twitter} onChange={(e) => setTwitter(e.target.value)} placeholder="X / Twitter (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="Telegram (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
            </div>
            <input type="file" accept="image/*" required onChange={(e) => setFile(e.target.files ? e.target.files : null)} className="w-full text-xs text-emerald-200/70 pt-1" />
            <div className="pt-2 border-t border-emerald-900/50 space-y-2">
              <label className="flex items-center justify-between"><span>Revoke Mint Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-emerald-400" /></label>
              <label className="flex items-center justify-between"><span>Revoke Freeze Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-emerald-400" /></label>
            </div>
            <button type="submit" disabled={minting} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl mt-2 disabled:opacity-50">
              {minting ? "Minting 1B Supply..." : "Launch Coin (" + totalFee + " SOL)"}
            </button>
          </form>
        ) : (
          <div className="space-y-3 text-xs">
            <p className="text-emerald-400 font-black text-sm">✓ Minted 1,000,000,000 {name} (${symbol})!</p>
            <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
              <span className="truncate flex-1">{mintAddress}</span>
              <button onClick={() => { navigator.clipboard.writeText(mintAddress); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="flex items-center gap-1 bg-emerald-500 text-black font-bold px-2.5 py-1 rounded-lg">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-1 text-emerald-100/80">
              <p className="font-bold text-white">Launch Liquidity Guide (Keep 4% Like Pump.fun):</p>
              <p>1. Deposit <b className="text-emerald-400">{poolTokens96} {symbol} (96%)</b> + starting SOL on Raydium CPMM.</p>
              <p>2. Keep <b className="text-emerald-400">{creatorTokens4} {symbol} (4%)</b> in your wallet.</p>
            </div>
            <a href={"https" + "://raydium.io/liquidity/create-pool/"} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-2 bg-emerald-500 text-black font-black py-3 rounded-xl">
              Open Raydium CPMM Pool <ExternalLink className="w-4 h-4" />
            </a>
            <div className="grid grid-cols-2 gap-2">
              <a href={"https" + "://solscan.io/token/" + mintAddress + "#holders"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-emerald-400">
                Solscan Holders <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a href={"https" + "://://x.com" + shareText} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-white">
                Share on X <Share2 className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { createAndMint, mplTokenMetadata, TokenStandard } from "@metaplex-foundation/mpl-token-metadata";
import { generateSigner, percentAmount, publicKey as umiPublicKey, sol, none } from "@metaplex-foundation/umi";
import { transferSol, setAuthority, AuthorityType } from "@metaplex-foundation/mpl-toolbox";
import { Copy, Check, ExternalLink, X, Share2, Lock } from "lucide-react";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "11111111111111111111111111111111";
const FIXED_SUPPLY = "1000000000";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [file, setFile] = useState(null);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [minting, setMinting] = useState(false);
  const [mintAddress, setMintAddress] = useState("");
  const [copied, setCopied] = useState(false);

  const totalFee = (0.02 + (revokeMint ? 0.01 : 0) + (revokeFreeze ? 0.01 : 0)).toFixed(2);
  const poolTokens96 = "960,000,000";
  const creatorTokens4 = "40,000,000";

  const handleCreateCoin = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey || !file) return alert("Connect your wallet and upload a coin image!");
    setMinting(true);
    setMintAddress("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", name);
      formData.append("symbol", symbol);
      formData.append("description", description);
      formData.append("website", website);
      formData.append("twitter", twitter);
      formData.append("telegram", telegram);

      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "IPFS upload failed");

      const umi = createUmi(connection.rpcEndpoint).use(walletAdapterIdentity(wallet)).use(mplTokenMetadata());
      const mint = generateSigner(umi);
      const rawAmount = BigInt(FIXED_SUPPLY) * BigInt(10 ** 6);

      let tx = createAndMint(umi, {
        mint,
        authority: umi.identity,
        name,
        symbol,
        uri: uploadData.uri,
        sellerFeeBasisPoints: percentAmount(0),
        decimals: 6,
        amount: rawAmount,
        tokenOwner: umi.identity.publicKey,
        tokenStandard: TokenStandard.Fungible,
      });

      if (revokeMint) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.MintTokens, newAuthority: none() }));
      if (revokeFreeze) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.FreezeAccount, newAuthority: none() }));
      tx = tx.add(transferSol(umi, { source: umi.identity, destination: umiPublicKey(TREASURY), amount: sol(Number(totalFee)) }));

      await tx.sendAndConfirm(umi);
      setMintAddress(mint.publicKey.toString());
    } catch (err) {
      alert("Minting failed: " + (err.message || "Check wallet balance"));
    } finally {
      setMinting(false);
    }
  };

  const shareText = encodeURIComponent(`Just launched $${symbol} (${name}) on Solana with a fixed 1B supply & 100% revoked Mint & Freeze authorities! Mint: ${mintAddress}`);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3 mb-4">
          <h2 className="text-base font-black text-emerald-400">[start a new coin]</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        {!mintAddress ? (
          <form onSubmit={handleCreateCoin} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name (e.g. Royal Pepe)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
              <input required value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Ticker (e.g. RPEPE)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            </div>
            <div className="w-full bg-[#040a07] border border-emerald-700/60 rounded-xl p-2.5 text-emerald-300 font-bold flex items-center justify-between">
              <span className="flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-emerald-400" /> Fixed Supply (Standard):</span>
              <span className="text-white">1,000,000,000 (6 Decimals)</span>
            </div>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Coin story / description..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            <div className="grid grid-cols-3 gap-2">
              <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Website (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={twitter} onChange={(e) => setTwitter(e.target.value)} placeholder="X / Twitter (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="Telegram (opt)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
            </div>
            <input type="file" accept="image/*" required onChange={(e) => setFile(e.target.files ? e.target.files : null)} className="w-full text-xs text-emerald-200/70 pt-1" />
            <div className="pt-2 border-t border-emerald-900/50 space-y-2">
              <label className="flex items-center justify-between"><span>Revoke Mint Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-emerald-400" /></label>
              <label className="flex items-center justify-between"><span>Revoke Freeze Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-emerald-400" /></label>
            </div>
            <button type="submit" disabled={minting} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl mt-2 disabled:opacity-50">
              {minting ? "Minting 1B Supply..." : "Launch Coin (" + totalFee + " SOL)"}
            </button>
          </form>
        ) : (
          <div className="space-y-3 text-xs">
            <p className="text-emerald-400 font-black text-sm">✓ Minted 1,000,000,000 {name} (${symbol})!</p>
            <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
              <span className="truncate flex-1">{mintAddress}</span>
              <button onClick={() => { navigator.clipboard.writeText(mintAddress); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="flex items-center gap-1 bg-emerald-500 text-black font-bold px-2.5 py-1 rounded-lg">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-1 text-emerald-100/80">
              <p className="font-bold text-white">Launch Liquidity Guide (Keep 4% Like Pump.fun):</p>
              <p>1. Deposit <b className="text-emerald-400">{poolTokens96} {symbol} (96%)</b> + starting SOL on Raydium CPMM.</p>
              <p>2. Keep <b className="text-emerald-400">{creatorTokens4} {symbol} (4%)</b> in your wallet.</p>
            </div>
            <a href={"https" + "://raydium.io/liquidity/create-pool/"} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-2 bg-emerald-500 text-black font-black py-3 rounded-xl">
              Open Raydium CPMM Pool <ExternalLink className="w-4 h-4" />
            </a>
            <div className="grid grid-cols-2 gap-2">
              <a href={"https" + "://solscan.io/token/" + mintAddress + "#holders"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-emerald-400">
                Solscan Holders <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a href={"https" + "://://x.com" + shareText} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-white">
                Share on X <Share2 className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
