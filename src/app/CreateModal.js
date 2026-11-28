"use client";

import React, { useState, useRef } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { createAndMint, mplTokenMetadata, TokenStandard } from "@metaplex-foundation/mpl-token-metadata";
import { generateSigner, percentAmount, publicKey as umiPublicKey, sol, none } from "@metaplex-foundation/umi";
import { transferSol, setAuthority, AuthorityType } from "@metaplex-foundation/mpl-toolbox";
import { X, Lock, ImagePlus } from "lucide-react";
import MintSuccessView from "./MintSuccessView";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "11111111111111111111111111111111";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const fileRef = useRef(null);

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [status, setStatus] = useState("");
  const [mintAddress, setMintAddress] = useState("");

  const pickPhoto = (e) => {
    const f = e.target.files?.item(0) || null;
    if (!f) return;
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const launchCoin = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey) return alert("Connect your Phantom or Solflare wallet first!");
    if (!file) return alert("Tap the box at the top to add your coin photo!");
    try {
      setStatus("1/3 Uploading logo to IPFS...");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", name.trim());
      fd.append("symbol", symbol.trim());
      fd.append("description", description.trim());
      fd.append("website", website.trim());
      fd.append("twitter", twitter.trim());
      fd.append("telegram", telegram.trim());

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      const upRes = await fetch("/api/upload", { method: "POST", body: fd, signal: ctrl.signal });
      clearTimeout(timer);
      const upData = await upRes.json();
      if (!upRes.ok) throw new Error(upData.error || "Pinata IPFS upload failed");

      setStatus("2/3 Approve transaction in Phantom...");
      const umi = createUmi(connection.rpcEndpoint).use(walletAdapterIdentity(wallet)).use(mplTokenMetadata());
      const mint = generateSigner(umi);
      let tx = createAndMint(umi, {
        mint, authority: umi.identity, name: name.trim(), symbol: symbol.trim(), uri: upData.uri,
        sellerFeeBasisPoints: percentAmount(0), decimals: 6, amount: BigInt("1000000000") * BigInt(1000000),
        tokenOwner: umi.identity.publicKey, tokenStandard: TokenStandard.Fungible,
      });
      if (revokeMint) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.MintTokens, newAuthority: none() }));
      if (revokeFreeze) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.FreezeAccount, newAuthority: none() }));
      tx = tx.add(transferSol(umi, { source: umi.identity, destination: umiPublicKey(TREASURY), amount: sol(0.01) }));

      const built = await tx.buildAndSign(umi);
      setStatus("3/3 Confirming on Solana Mainnet...");
      const sig = await umi.rpc.sendTransaction(built, { skipPreflight: true });
      const bh = await umi.rpc.getLatestBlockhash();
      await umi.rpc.confirmTransaction(sig, { strategy: { type: "blockhash", ...bh }, commitment: "confirmed" });
      setMintAddress(mint.publicKey.toString());
    } catch (err) {
      alert("Error: " + (err.name === "AbortError" ? "IPFS upload timed out—check PINATA_JWT in Hostinger." : err.message || "Transaction failed"));
    } finally {
      setStatus("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3 mb-4">
          <h2 className="text-base font-black text-emerald-400">[start a new coin]</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        {mintAddress ? (
          <MintSuccessView name={name} symbol={symbol} mintAddress={mintAddress} />
        ) : (
          <form onSubmit={launchCoin} className="space-y-3 text-xs">
            <div onClick={() => fileRef.current?.click()} className="flex flex-col items-center justify-center w-full h-36 bg-[#040a07] hover:bg-emerald-950/40 border-2 border-dashed border-emerald-500/60 rounded-2xl cursor-pointer p-3 text-center">
              {preview ? (
                <><img src={preview} alt="Preview" className="w-16 h-16 rounded-full object-cover border-2 border-emerald-400" /><span className="text-[11px] font-bold text-emerald-300 mt-1">Tap to change photo</span></>
              ) : (
                <><div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mb-1"><ImagePlus className="w-8 h-8" /></div><span className="font-black text-sm text-white">Tap to Add Coin Photo</span><span className="text-[11px] text-emerald-200/60">PNG, JPG, GIF or WEBP</span></>
              )}
              <input ref={fileRef} type="file" accept="image/*" onChange={pickPhoto} className="hidden" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
              <input required value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Ticker ($SYMBOL)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            </div>
            <div className="bg-[#040a07] border border-emerald-700/60 rounded-xl p-2.5 text-emerald-300 font-bold flex justify-between">
              <span className="flex items-center gap-1"><Lock className="w-3.5 h-3.5" /> Fixed Supply:</span>
              <span className="text-white">1,000,000,000 (6 Decimals)</span>
            </div>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Coin story..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            <div className="grid grid-cols-3 gap-2">
              <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Website" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={twitter} onChange={(e) => setTwitter(e.target.value)} placeholder="X / Twitter" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
              <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="Telegram" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white outline-none" />
            </div>
            <div className="pt-2 border-t border-emerald-900/50 space-y-2">
              <label className="flex items-center justify-between"><span>Revoke Mint Authority (Free)</span><input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-emerald-400" /></label>
              <label className="flex items-center justify-between"><span>Revoke Freeze Authority (Free)</span><input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-emerald-400" /></label>
            </div>
            <button type="submit" disabled={Boolean(status)} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl disabled:opacity-60">
              {status || "Launch Coin (0.01 SOL)"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
