"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { createAndMint, mplTokenMetadata, TokenStandard } from "@metaplex-foundation/mpl-token-metadata";
import { generateSigner, percentAmount, publicKey as umiPublicKey, sol, none } from "@metaplex-foundation/umi";
import { transferSol, setAuthority, AuthorityType } from "@metaplex-foundation/mpl-toolbox";
import { Plus, LineChart, Wallet, ExternalLink, Copy, Check, X, Flame, Sparkles, TrendingUp, ArrowLeft, Users } from "lucide-react";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "11111111111111111111111111111111";

export default function AllInOneApp() {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [view, setView] = useState("home");
  const [trending, setTrending] = useState(new Array());
  const [newest, setNewest] = useState(new Array());
  const [tab, setTab] = useState("trending");
  const [loadingCoins, setLoadingCoins] = useState(true);
  const [chartCoin, setChartCoin] = useState(null);
  const [walletCoin, setWalletCoin] = useState(null);
  const [balance, setBalance] = useState(null);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState("");

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [supply, setSupply] = useState("1000000000");
  const [file, setFile] = useState(null);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [minting, setMinting] = useState(false);
  const [mintAddress, setMintAddress] = useState("");

  useEffect(() => {
    async function loadCoins() {
      try {
        const [bRes, lRes] = await Promise.all([
          fetch("https://dexscreener.com"),
          fetch("https://dexscreener.com"),
        ]);
        const boosts = await bRes.json();
        const latest = await lRes.json();
        const safeBoosts = Array.isArray(boosts) ? boosts : new Array();
        const safeLatest = Array.isArray(latest) ? latest : new Array();

        const tAddrs = Array.from(new Set(safeBoosts.filter((b) => b.chainId === "solana").map((b) => b.tokenAddress))).slice(0, 20);
        const nAddrs = Array.from(new Set(safeLatest.filter((b) => b.chainId === "solana").map((b) => b.tokenAddress))).slice(0, 20);

        const enrich = async (addrs) => {
          if (!addrs.length) return new Array();
          const res = await fetch(`https://dexscreener.com{addrs.join(",")}`);
          const data = await res.json();
          const map = new Map();
          (data.pairs || new Array()).forEach((p) => {
            if (p.chainId === "solana" && !map.has(p.baseToken.address)) map.set(p.baseToken.address, p);
          });
          return Array.from(map.values());
        };

        const [tList, nList] = await Promise.all([enrich(tAddrs), enrich(nAddrs)]);
        setTrending(tList);
        setNewest(nList);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingCoins(false);
      }
    }
    loadCoins();
    const id = setInterval(loadCoins, 30000);
    return () => clearInterval(id);
  }, new Array());

  const openWalletModal = async (coin) => {
    setWalletCoin(coin);
    setBalance(null);
    if (!wallet.publicKey) return;
    setChecking(true);
    try {
      const acc = await connection.getParsedTokenAccountsByOwner(wallet.publicKey, { mint: new PublicKey(coin.baseToken.address) });
      setBalance(acc.value.length > 0 ? acc.value.account.data.parsed.info.tokenAmount.uiAmountString || "0" : "0");
    } catch {
      setBalance("0");
    } finally {
      setChecking(false);
    }
  };

  const formatMoney = (num) => {
    if (!num) return "—";
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(1)}K`;
    return `$${num.toFixed(0)}`;
  };

  const totalFee = (0.02 + (revokeMint ? 0.01 : 0) + (revokeFreeze ? 0.01 : 0)).toFixed(2);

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

      if (revokeMint) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.MintTokens, newAuthority: none() }));
      if (revokeFreeze) tx = tx.add(setAuthority(umi, { owned: mint.publicKey, owner: umi.identity, authorityType: AuthorityType.FreezeAccount, newAuthority: none() }));
      tx = tx.add(transferSol(umi, { source: umi.identity, destination: umiPublicKey(TREASURY), amount: sol(Number(totalFee)) }));

      await tx.sendAndConfirm(umi);
      setMintAddress(mint.publicKey.toString());
    } catch (err) {
      alert(`Minting failed: ${err.message || "Check wallet balance"}`);
    } finally {
      setMinting(false);
    }
  };

  const gainers = Array.from(new Map([...trending, ...newest].map((c) => [c.baseToken.address, c])).values()).sort(
    (a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999)
  );
  const list = tab === "trending" ? trending : tab === "new" ? newest : gainers;
  const king = gainers || trending;

  return (
    <div className="min-h-screen bg-[#0b0e11] text-white flex flex-col justify-between">
      <header className="sticky top-0 z-30 bg-[#0b0e11]/95 backdrop-blur border-b border-gray-800 px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => setView("home")} className="text-lg md:text-xl font-bold text-[#86efac]">[pump.launch]</button>
          <div className="flex items-center gap-3">
            {view === "home" ? (
              <button onClick={() => { setMintAddress(""); setView("create"); }} className="flex items-center gap-1.5 bg-[#86efac] hover:bg-[#4ade80] text-black font-bold text-xs md:text-sm px-4 py-2.5 rounded">
                <Plus className="w-4 h-4" /> <span>create coin</span>
              </button>
            ) : (
              <button onClick={() => setView("home")} className="flex items-center gap-1.5 bg-[#13171d] border border-gray-700 text-[#86efac] font-bold text-xs md:text-sm px-4 py-2.5 rounded">
                <ArrowLeft className="w-4 h-4" /> <span>back to coins</span>
              </button>
            )}
            <WalletMultiButton />
          </div>
        </div>
      </header>

      {view === "home" ? (
        <main className="max-w-7xl w-full mx-auto px-4 py-8 flex-1">
          {king && (
            <div className="mb-8 bg-[#13171d] border border-[#86efac]/40 rounded-lg p-5 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="flex items-center gap-4">
                <img src={king.info?.imageUrl || "https://placehold.co"} alt={king.baseToken.name} className="w-16 h-16 rounded-lg object-cover border border-[#86efac]" />
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#86efac] font-bold mb-1"><Flame className="w-4 h-4" /> #1 SOLANA TOP MOVER</div>
                  <h2 className="text-xl font-bold">{king.baseToken.name} <span className="text-gray-400 text-sm">(${king.baseToken.symbol})</span></h2>
                  <div className="flex flex-wrap gap-4 text-xs text-gray-300 mt-1">
                    <span>Price: ${Number(king.priceUsd || 0).toFixed(6)}</span>
                    <span className="text-[#86efac] font-bold">Market Cap: {formatMoney(king.marketCap || king.fdv)}</span>
                    <span>24h Vol: {formatMoney(king.volume?.h24)}</span>
                    <span className={(king.priceChange?.h24 || 0) >= 0 ? "text-[#86efac]" : "text-red-400"}>24h: {(king.priceChange?.h24 || 0).toFixed(2)}%</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 w-full md:w-auto">
                <button onClick={() => setChartCoin(king)} className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-[#0b0e11] border border-gray-700 text-xs font-bold px-3.5 py-2.5 rounded"><LineChart className="w-4 h-4 text-[#86efac]" /> Chart</button>
                <a href={`https://solscan.io{king.baseToken.address}#holders`} target="_blank" rel="noreferrer" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-[#0b0e11] border border-gray-700 text-xs font-bold px-3.5 py-2.5 rounded"><Users className="w-4 h-4 text-[#86efac]" /> Holders</a>
Use code with caution.
<button onClick={() => openWalletModal(king)} className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-[#86efac] text-black text-xs font-bold px-4 py-2.5 rounded"> In Wallet


)}
<button onClick={() => setTab("trending")} className={flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold ${tab === "trending" ? "bg-[#86efac] text-black" : "bg-[#13171d] text-gray-300 border border-gray-800"}}> Trending Movers
<button onClick={() => setTab("new")} className={flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold ${tab === "new" ? "bg-[#86efac] text-black" : "bg-[#13171d] text-gray-300 border border-gray-800"}}> Newly Minted
<button onClick={() => setTab("gainers")} className={flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold ${tab === "gainers" ? "bg-[#86efac] text-black" : "bg-[#13171d] text-gray-300 border border-gray-800"}}> Top Gainers %
{loadingCoins ? (
Loading live Solana trending & newly minted coins...
) : (

{list.map((coin) => {
const chg = coin.priceChange?.h24 || 0;
return (


<img src={coin.info?.imageUrl || "https://placehold.co"} alt={coin.baseToken.name} className="w-14 h-14 rounded object-cover bg-[#0b0e11] border border-gray-700 shrink-0" />


{coin.baseToken.name}
<span className={text-xs font-bold px-1.5 py-0.5 rounded shrink-0 ${chg >= 0 ? "bg-[#86efac]/10 text-[#86efac]" : "bg-red-500/10 text-red-400"}}>{chg >= 0 ? +${chg.toFixed(1)}% : ${chg.toFixed(1)}%}
\({coin.baseToken.symbol} • \){Number(coin.priceUsd || 0).toFixed(6)}
MCap: {formatMoney(coin.marketCap || coin.fdv)}
•
Vol: {formatMoney(coin.volume?.h24)}




<button onClick={() => setChartCoin(coin)} className="flex items-center justify-center gap-1 bg-[#0b0e11] hover:bg-gray-900 border border-gray-700 text-[11px] py-2 rounded"> Chart
<a href={https://solscan.io{coin.baseToken.address}#holders} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 bg-[#0b0e11] hover:bg-gray-900 border border-gray-700 text-[11px] py-2 rounded"> Holders
<button onClick={() => openWalletModal(coin)} className="flex items-center justify-center gap-1 bg-[#86efac]/15 hover:bg-[#86efac] text-[#86efac] hover:text-black border border-[#86efac]/40 font-bold text-[11px] py-2 rounded"> Wallet


);
})}

)}
<button onClick={() => { setMintAddress(""); setView("create"); }} title="Create New Coin" className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-[#86efac] hover:bg-[#4ade80] text-black flex items-center justify-center shadow-2xl">



) : (


{!mintAddress ? (
<>
[start a new coin]
Non-custodial SPL token creator. 100% mints directly to your wallet.
<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name (e.g. Chai Coin)" className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none focus:border-[#86efac]" />
<input required value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Ticker (e.g. CHAI)" className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none focus:border-[#86efac]" />
<input type="number" required value={supply} onChange={(e) => setSupply(e.target.value)} placeholder="Total Supply" className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none focus:border-[#86efac]" />
<textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description..." className="w-full bg-[#0b0e11] border border-gray-700 rounded p-2.5 text-white outline-none focus:border-[#86efac]" />
<input type="file" accept="image/*" required onChange={(e) => setFile(e.target.files?. || null)} className="w-full text-xs text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:bg-[#86efac] file:text-black file:font-bold" />
Revoke Mint Authority (+0.01 SOL)<input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-[#86efac]" />
Revoke Freeze Authority (+0.01 SOL)<input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-[#86efac]" />
{minting ? "minting on solana..." : launch coin (${totalFee} SOL)}

</>
) : (
✓ {name} (${symbol}) Minted Successfully!
{mintAddress}
<button onClick={() => { navigator.clipboard.writeText(mintAddress); setCopied(mintAddress); setTimeout(() => setCopied(""), 2000); }} className="flex items-center gap-1 bg-[#86efac] text-black font-bold px-2.5 py-1 rounded">{copied === mintAddress ?  : }{copied === mintAddress ? "Copied" : "Copy"}

Next Steps to Make Your Coin Tradable & Show Market Cap:
1. Copy your Token Mint Address above.
1. Open Raydium Liquidity Pool below & connect your wallet.
1. Pair your tokens with SOL to open trading & live market cap.
Open Raydium Liquidity Pool 
<a href={https://solscan.io{mintAddress}#holders} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-2 bg-[#0b0e11] border border-gray-700 font-bold py-2.5 rounded text-[#86efac]">View Holders & Supply on Solscan 

)}


)}
{chartCoin && (



{chartCoin.baseToken.name} (${chartCoin.baseToken.symbol}) • MCap: {formatMoney(chartCoin.marketCap || chartCoin.fdv)}
<button onClick={() => setChartCoin(null)} className="text-gray-400 hover:text-white">

<iframe src={https://dexscreener.com{chartCoin.baseToken.address}?embed=1&theme=dark&trades=0&info=0} className="w-full h-full border-0" title="Live Chart" />


)}
{walletCoin && (



View {walletCoin.baseToken.symbol} in Your Wallet
<button onClick={() => setWalletCoin(null)} className="text-gray-400 hover:text-white">

Your Connected Wallet Balance:
{!wallet.publicKey ? Connect your Phantom/Solflare wallet at the top first. : checking ? Checking Solana blockchain... : {balance} {walletCoin.baseToken.symbol}}

Token Mint Address (Paste into Phantom or Trust Wallet):
{walletCoin.baseToken.address}
<button onClick={() => { navigator.clipboard.writeText(walletCoin.baseToken.address); setCopied(walletCoin.baseToken.address); setTimeout(() => setCopied(""), 2000); }} className="flex items-center gap-1 bg-[#86efac] text-black font-bold px-2.5 py-1 rounded shrink-0">{copied === walletCoin.baseToken.address ?  : }{copied === walletCoin.baseToken.address ? "Copied" : "Copy"}


<a href={https://solscan.io{walletCoin.baseToken.address}#holders} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-2 bg-[#0b0e11] border border-gray-700 text-xs font-bold py-2.5 rounded text-[#86efac]">View Holders & Info on Solscan 


)}
Non-custodial Solana SPL token creator & live market data viewer. We do not facilitate token swaps, custody assets, or hold liquidity.


);
}
5. Click **`Commit changes...`** → **`Commit changes`**.

---

### Step 2: Now Delete the Nested One (`src/app/api/upload/src/app/page.js`)
1. Open **`src/app/api/upload/src/app/page.js`** in GitHub.
2. Click the **`...` (three dots)** in the top right → **`Delete file`** → **`Commit changes`**.
3. Go to **Hostinger** and click **Redeploy**!

<FollowUp>
  Recreate **`src/app/page.js`** at the root, delete **`src/app/api/upload/src/app/page.js`**, and click **Redeploy** on Hostinger—let me know once your **live site opens**!
</FollowUp>
