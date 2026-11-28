"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { createAndMint, mplTokenMetadata, TokenStandard } from "@metaplex-foundation/mpl-token-metadata";
import { generateSigner, percentAmount, publicKey as umiPublicKey, sol, none } from "@metaplex-foundation/umi";
import { transferSol, setAuthority, AuthorityType } from "@metaplex-foundation/mpl-toolbox";
import { Copy, Check, ExternalLink, X } from "lucide-react";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "11111111111111111111111111111111";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [supply, setSupply] = useState("1000000000");
  const [file, setFile] = useState(null);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [minting, setMinting] = useState(false);
  const [mintAddress, setMintAddress] = useState("");
  const [copied, setCopied] = useState(false);

  const totalFee = (0.02 + (revokeMint ? 0.01 : 0) + (revokeFreeze ? 0.01 : 0)).toFixed(2);
  const numSupply = Number(supply) || 1000000000;
  const poolTokens96 = Math.floor(numSupply * 0.96).toLocaleString();
  const creatorTokens4 = Math.floor(numSupply * 0.04).toLocaleString();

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

      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "IPFS upload failed");

      const umi = createUmi(connection.rpcEndpoint).use(walletAdapterIdentity(wallet)).use(mplTokenMetadata());
      const mint = generateSigner(umi);
      const rawAmount = BigInt(supply) * BigInt(10 ** 6);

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

      if (revokeMint) {
        tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.MintTokens, newAuthority: none() }));
      }
      if (revokeFreeze) {
        tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.FreezeAccount, newAuthority: none() }));
      }
      tx = tx.add(transferSol(umi, { source: umi.identity, destination: umiPublicKey(TREASURY), amount: sol(Number(totalFee)) }));

      await tx.sendAndConfirm(umi);
      setMintAddress(mint.publicKey.toString());
    } catch (err) {
      alert("Minting failed: " + (err.message || "Check wallet balance"));
    } finally {
      setMinting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#13171d] border border-gray-700 rounded-lg w-full max-w-lg p-6">
        <div className="flex items-center justify-between border-b border-gray-800 pb-3 mb-4">
          <h2 className="text-base font-bold text-[#86efac]">[start a new coin]</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        {!mintAddress ? (
          <form onSubmit={handleCreateCoin} className="space-y-3 text-sm">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name (e.g. Chai Coin)" className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none" />
            <input required value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Ticker (e.g. CHAI)" className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none" />
            <input type="number" required value={supply} onChange={(e) => setSupply(e.target.value)} placeholder="Total Supply" className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none" />
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description..." className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none" />
            <input type="file" accept="image/*" required onChange={(e) => setFile(e.target.files ? e.target.files : null)} className="w-full text-xs text-gray-400" />
            <div className="pt-2 border-t border-gray-800 space-y-2 text-xs">
              <label className="flex items-center justify-between"><span>Revoke Mint Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} /></label>
              <label className="flex items-center justify-between"><span>Revoke Freeze Authority (+0.01 SOL)</span><input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} /></label>
            </div>
            <button type="submit" disabled={minting} className="w-full bg-[#86efac] text-black font-bold py-3 rounded mt-2 disabled:opacity-50">
              {minting ? "minting on solana..." : "launch coin (" + totalFee + " SOL)"}
            </button>
          </form>
        ) : (
          <div className="space-y-3 text-xs">
            <p className="text-[#86efac] font-bold text-sm">Minted {name} (${symbol}) Successfully!</p>
            <div className="flex items-center gap-2 bg-[#0b0e11] border border-gray-700 rounded p-2.5">
              <span className="truncate flex-1">{mintAddress}</span>
              <button onClick={() => { navigator.clipboard.writeText(mintAddress); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="flex items-center gap-1 bg-[#86efac] text-black font-bold px-2.5 py-1 rounded">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="bg-[#0b0e11] border border-gray-800 rounded p-3 space-y-1 text-gray-300">
              <p className="font-bold text-white">Launch Liquidity Guide (Keep 4% Like Pump.fun):</p>
              <p>1. Copy your Mint Address above & open Raydium CPMM Pool below.</p>
              <p>2. Deposit <span className="text-[#86efac] font-bold">{poolTokens96} {symbol} (96%)</span> + your starting SOL.</p>
              <p>3. Keep <span className="text-[#86efac] font-bold">{creatorTokens4} {symbol} (4%)</span> in your wallet.</p>
            </div>
            <a href="https://raydium.io" target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-2 bg-[#86efac] text-black font-bold py-3 rounded">
              Open Raydium CPMM Pool <ExternalLink className="w-4 h-4" />
            </a>
            <a href={"https://solscan.io" + mintAddress + "#holders"} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-2 bg-[#0b0e11] border border-gray-700 font-bold py-2.5 rounded text-[#86efac]">
              View Holders & Supply on Solscan <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
