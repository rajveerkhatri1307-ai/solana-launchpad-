"use client";

import { UpiButton } from "./BuyWithUpi";
import CopyText from "./CopyText";
import React, { useEffect, useMemo, useRef, useState } from "react";
import LiveCoinPreview from "./LiveCoinPreview";
import { getTreasuryPubkey as getSiteTreasury } from "./treasury";
import { throneMemoIx } from "./KingSpotlight";
import { lazyPart } from "./lazyPart";
import { restDecor } from "./speedWatch";
import {
  X,
  Check,
  Rocket,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ExternalLink,
  Upload,
  Globe,
  Send,
  Crown,
  Wand2,
} from "lucide-react";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import BN from "bn.js";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import {
  CURVE_SUPPLY,
  START_MCAP_USD,
  GRADUATION_MCAP_USD,
  TREASURY_SHARE_PCT,
  CREATOR_SHARE_PCT,
  CREATOR_FEE_SPLIT_PCT,
  TRADE_FEE_PCT,
  LAUNCH_FEE_SOL,
  MIN_FIRST_BUY_USD,
} from "./curveSettings";

// The AI logo maker loads when it is opened (its pictures and letters are drawn in the visitor's browser)
const LogoMaker = lazyPart(
  () => import("./logo/LogoMaker"),
  () => <div className="fixed inset-0 z-[95] bg-black/85 flex items-center justify-center text-sm text-emerald-200/80">Opening the logo maker…</div>
);

// Solana account costs of a curve launch (coin, metadata, curve accounts), measured on mainnet
const ACCOUNT_COSTS_SOL = 0.016;

const LOGO_THEMES = [
  { id: "emerald", label: "Emerald", c1: "#10b981", c2: "#042f2e", ring: "#6ee7b7", text: "#ecfdf5", badge: "💎" },
  { id: "rocket", label: "3D Rocket", c1: "#6366f1", c2: "#1e1b4b", ring: "#a5b4fc", text: "#ffffff", badge: "🚀" },
  { id: "fire", label: "Fire", c1: "#f97316", c2: "#7f1d1d", ring: "#fdba74", text: "#fff7ed", badge: "🔥" },
  { id: "gold", label: "Royal Gold", c1: "#eab308", c2: "#422006", ring: "#fde047", text: "#fefce8", badge: "👑" },
  { id: "cyber", label: "Cyber Neon", c1: "#ec4899", c2: "#3b0764", ring: "#f472b6", text: "#fdf2f8", badge: "⚡" },
  { id: "ocean", label: "Ocean", c1: "#06b6d4", c2: "#083344", ring: "#67e8f9", text: "#ecfeff", badge: "🌊" },
];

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

// Built-in logo styles are drawn as SVG; wallets and trading apps want a picture file, so the
// launch turns the style into a 512px PNG before uploading it.
async function svgToPngDataUrl(svgUrl) {
  const img = new Image();
  img.src = svgUrl;
  await img.decode();
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  canvas.getContext("2d").drawImage(img, 0, 0, size, size);
  return canvas.toDataURL("image/png");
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

export default function CreateModal({ onClose, onOpenMyCoins, openLogo = false }) {
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [firstBuyUsd, setFirstBuyUsd] = useState(MIN_FIRST_BUY_USD);
  const [curve, setCurve] = useState(null); // /api/curve: launch config + live SOL price
  const [kingOfHill, setKingOfHill] = useState(false);
  const [logoTheme, setLogoTheme] = useState("emerald");
  const [uploadedLogo, setUploadedLogo] = useState("");
  const [uploadedName, setUploadedName] = useState("");
  const [logoMaker, setLogoMaker] = useState(openLogo);
  useEffect(() => restDecor(), []); // the glows behind this window rest while it is open
  useEffect(() => {
    const t = setTimeout(() => LogoMaker.preload(), 1500);
    return () => clearTimeout(t);
  }, []);
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [createdMint, setCreatedMint] = useState("");
  const [txSig, setTxSig] = useState("");
  const [launchInfo, setLaunchInfo] = useState(null); // first buy, for the success screen

  const fileInputRef = useRef(null);

  const themedPreviewUrl = useMemo(
    () => buildThemedLogoDataUrl(symbol || "SPL", name || "Token", logoTheme),
    [symbol, name, logoTheme]
  );

  const effectiveLogo = uploadedLogo || imageUrl.trim() || themedPreviewUrl;
  const activeTheme = LOGO_THEMES.find((t) => t.id === logoTheme) || LOGO_THEMES[0];

  useEffect(() => {
    fetch("/api/curve", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setCurve(j && !j.error ? j : null))
      .catch(() => setCurve(null));
  }, []);

  const solUsd = Number(curve?.solUsd || 0);
  const buyUsd = Math.max(MIN_FIRST_BUY_USD, Number(firstBuyUsd) || 0);
  const buySol = solUsd > 0 ? buyUsd / solUsd : 0;
  // Tokens at the starting price (the first buy moves it only slightly); minus the 1% fee
  const estTokens = solUsd > 0 ? Math.floor((buyUsd * (1 - TRADE_FEE_PCT / 100)) / (START_MCAP_USD / CURVE_SUPPLY)) : 0;
  const extrasSol = kingOfHill ? 1.0 : 0;
  const launchTotalSol = (buy) => LAUNCH_FEE_SOL + ACCOUNT_COSTS_SOL + buy + extrasSol;
  const totalSol = launchTotalSol(buySol);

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
        setUploadedName(file.name || "");
        setImageUrl("");
        setErrorMsg("");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = ""; // the same file can be picked again after removing it
  };

  // Remove the uploaded photo: the logo styles and link box come back
  const removePhoto = () => {
    setUploadedLogo("");
    setUploadedName("");
    if (fileInputRef.current) fileInputRef.current.value = "";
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
      let logoForUpload = effectiveLogo;
      if (/^data:image\/svg/i.test(logoForUpload)) {
        logoForUpload = await svgToPngDataUrl(logoForUpload).catch(() => "");
        if (!logoForUpload) throw new Error("Couldn't prepare the logo. Please upload a photo instead.");
      }
      const metaRes = await fetch("/api/token-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          symbol: cleanSym,
          description: description.trim() || `${cleanName} ($${cleanSym}) launched on CreateCrypto`,
          image: logoForUpload,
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

      setStatusMsg("Building your bonding-curve launch...");
      const curveInfo = await fetch("/api/curve", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      const configAddr = curveInfo?.config?.address;
      if (!configAddr) throw new Error("Launches are being set up right now. Please try again in a little while.");
      const liveSolUsd = Number(curveInfo?.solUsd || 0);
      if (!(liveSolUsd > 0)) throw new Error("Couldn't load the live SOL price. Please try again.");
      const buyUsd = Math.max(MIN_FIRST_BUY_USD, Number(firstBuyUsd) || MIN_FIRST_BUY_USD);
      const buyLamports = Math.ceil((buyUsd / liveSolUsd) * LAMPORTS_PER_SOL);

      const mintKeypair = Keypair.generate();
      const mintPubkey = mintKeypair.publicKey;
      const client = new DynamicBondingCurveClient(connection, "confirmed");
      // One transaction: the curve program creates the coin (name, logo, 1B supply, no mint
      // authority, 5% reserved for CreateCrypto, 5% locked for the creator), charges the 0.01 SOL
      // launch fee, and makes the creator's first buy (at least $1).
      const tx = await client.creator.createPoolWithFirstBuy({
        createPoolParam: {
          baseMint: mintPubkey,
          config: new PublicKey(configAddr),
          name: cleanName,
          symbol: cleanSym,
          uri: metadataUri,
          payer: creatorPubkey,
          poolCreator: creatorPubkey,
        },
        firstBuyParam: {
          buyer: creatorPubkey,
          buyAmount: new BN(buyLamports),
          minimumAmountOut: new BN(1),
          referralTokenAccount: null,
        },
      });
      if (extrasSol > 0) {
        tx.add(
          SystemProgram.transfer({
            fromPubkey: creatorPubkey,
            toPubkey: treasuryPubkey,
            lamports: Math.round(extrasSol * LAMPORTS_PER_SOL),
          })
        );
        // King of the Hill at launch: the memo makes the 1 SOL a throne claim on-chain,
        // so /api/king-throne crowns the new coin for every visitor
        if (kingOfHill) tx.add(throneMemoIx(creatorPubkey, mintPubkey.toBase58()));
      }

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = creatorPubkey;
      tx.partialSign(mintKeypair);

      // Check it on Solana before the wallet asks, so a shortfall is explained instead of failing
      setStatusMsg("Checking the launch on Solana...");
      const sim = await connection.simulateTransaction(tx).catch(() => null);
      if (sim?.value?.err) {
        const logs = (sim.value.logs || []).join(" ");
        if (/insufficient lamports|insufficient funds|0x1\b/i.test(logs) || JSON.stringify(sim.value.err).includes("InsufficientFunds")) {
          throw new Error(`Not enough SOL. You need about ${launchTotalSol(buyLamports / LAMPORTS_PER_SOL).toFixed(3)} SOL in this wallet.`);
        }
        throw new Error("Solana rejected the launch in a test run, so nothing was sent. Please try again.");
      }

      setStatusMsg("Approve launch in your wallet...");
      const signedTx = await provider.signTransaction(tx);
      const raw = signedTx.serialize();
      const signature = await connection.sendRawTransaction(raw, { skipPreflight: false });

      // Re-send until Solana confirms it or the blockhash expires
      setStatusMsg("Confirming on Solana mainnet...");
      let confirmed = false;
      const resend = setInterval(() => connection.sendRawTransaction(raw, { skipPreflight: true }).catch(() => {}), 2000);
      try {
        const res = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
        if (res?.value?.err) throw new Error("The launch failed on Solana. Nothing was created.");
        confirmed = true;
      } finally {
        clearInterval(resend);
      }
      if (!confirmed) throw new Error("The launch expired before Solana confirmed it. Nothing was charged; please try again.");

      // Saved for "My Coins" and the Copilot. Only real facts: price and market cap come
      // from the live curve, never from here.
      const hostedLogo = /^https?:/.test(metaJson.image || "") ? metaJson.image : "";
      const newCoinObj = {
        mint: mintPubkey.toBase58(),
        name: cleanName,
        symbol: cleanSym,
        logoUrl: hostedLogo,
        metadataUri,
        supply: CURVE_SUPPLY,
        decimals: 6,
        launchType: "curve",
        txSig: signature,
        pairAddress: mintPubkey.toBase58(),
        createdAt: Date.now(),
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
      setLaunchInfo({ buySol: buyLamports / LAMPORTS_PER_SOL, buyUsd, extras: [kingOfHill && "King of the Hill (24h)"].filter(Boolean) });
      setStatusMsg("");
    } catch (err) {
      setErrorMsg(err?.message || "Transaction failed or rejected.");
      setStatusMsg("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
      {logoMaker && (
        <LogoMaker
          name={name}
          symbol={symbol}
          description={description}
          onName={setName}
          onSymbol={setSymbol}
          onClose={() => setLogoMaker(false)}
          onUse={(png, title) => {
            setUploadedLogo(png);
            setUploadedName(title);
            setImageUrl("");
            setErrorMsg("");
            setLogoMaker(false);
          }}
        />
      )}
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl max-w-4xl w-full p-5 shadow-2xl shadow-emerald-900/30 relative my-auto max-h-[94vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg bg-[#040a07] text-emerald-200/70 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>

        {createdMint ? (
          <div className="trade-success-card text-center space-y-4 py-4 max-w-lg mx-auto">
            <div className="relative mx-auto w-16 h-16">
              <span className="trade-success-ring absolute inset-0 rounded-full bg-emerald-400/30" />
              <span className="trade-success-check absolute inset-0 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-500/30">
                <Check className="w-9 h-9 text-black" strokeWidth={3} />
              </span>
            </div>
            <div>
              <h3 className="text-xl font-black text-white">Coin launched successfully!</h3>
              <p className="text-xs text-emerald-200/75 mt-1">
                ${symbol.trim().toUpperCase()} is live on Solana and trading on its bonding curve right now, in Phantom, Trust and on CreateCrypto.
              </p>
            </div>
            <div className="bg-black/30 rounded-xl p-3 text-left text-[12px] space-y-1.5">
              <div className="flex justify-between gap-3"><span className="text-emerald-200/60">Coin</span><span className="font-bold text-white text-right">{name.trim()} (${symbol.trim().toUpperCase()})</span></div>
              {launchInfo && (
                <div className="flex justify-between gap-3"><span className="text-emerald-200/60">Your first buy</span><span className="font-bold text-white text-right">{launchInfo.buySol.toFixed(4)} SOL (≈${Number(launchInfo.buyUsd).toFixed(2)}), in your wallet</span></div>
              )}
              <div className="flex justify-between gap-3"><span className="text-emerald-200/60">Launch fee</span><span className="font-bold text-white">{LAUNCH_FEE_SOL} SOL</span></div>
              {launchInfo?.extras?.length > 0 && (
                <div className="flex justify-between gap-3"><span className="text-emerald-200/60">Boosts</span><span className="font-bold text-white text-right">{launchInfo.extras.join(", ")}</span></div>
              )}
            </div>
            <div className="max-w-[300px] mx-auto">
              <LiveCoinPreview
                logo={effectiveLogo}
                name={name.trim()}
                symbol={symbol.trim()}
                accent={activeTheme.c1}
                ring={activeTheme.ring}
                startMcap={START_MCAP_USD}
                gradMcap={GRADUATION_MCAP_USD}
              />
            </div>
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 text-left text-xs font-mono space-y-1.5">
              <div className="text-emerald-200/60 text-[10px]">CONTRACT ADDRESS (CA)</div>
              <div className="text-emerald-300 break-all font-bold">{createdMint}</div>
            </div>
            <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-3 text-left text-[11px] text-emerald-100 leading-relaxed space-y-1">
              <div>• It graduates to a Meteora pool automatically at a ~${GRADUATION_MCAP_USD.toLocaleString("en-US")} market cap.</div>
              <div>• You earn {CREATOR_FEE_SPLIT_PCT}% of every trading fee from now on, and {CREATOR_SHARE_PCT}% of the supply unlocks for you at graduation.</div>
              <div>• Track progress and claim your fees in My Coins.</div>
            </div>
            {onOpenMyCoins && (
              <button
                type="button"
                onClick={() => onOpenMyCoins(createdMint)}
                className="w-full px-5 py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-black"
              >
                Open My Coins →
              </button>
            )}
            <div className="flex items-center justify-center gap-2 pt-2">
              <CopyText
                value={txSig}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#040a07] border border-emerald-700 text-emerald-300 text-xs font-bold"
              >
                Copy transaction ID
              </CopyText>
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
                <h2 className="text-base font-black text-white">Launch a Coin on Solana</h2>
                <p className="text-[11px] text-emerald-200/65">Bonding curve • tradeable instantly • graduates to Meteora at ~${GRADUATION_MCAP_USD.toLocaleString("en-US")}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-start">
              {/* Left: live animated preview + logo */}
              <div className="space-y-3 lg:sticky lg:top-0">
                <LiveCoinPreview
                  logo={effectiveLogo}
                  name={name.trim()}
                  symbol={symbol.trim()}
                  accent={activeTheme.c1}
                  ring={activeTheme.ring}
                  startMcap={START_MCAP_USD}
                  gradMcap={GRADUATION_MCAP_USD}
                  firstBuyTokens={estTokens}
                />

              </div>

              {/* Right: details, first buy, boosts, launch */}
              <div className="space-y-3 min-w-0">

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

            {/* Logo, last: upload a photo, or pick a style / paste a link. Once a photo is
                uploaded only the photo and a remove button show; removing it brings the options back. */}
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              {uploadedLogo ? (
                <div className="flex items-center gap-3">
                  <div className="relative shrink-0">
                    <img
                      src={uploadedLogo}
                      alt="Your coin's logo"
                      className="w-14 h-14 rounded-xl object-cover border border-emerald-500/40"
                    />
                    <button
                      type="button"
                      onClick={removePhoto}
                      aria-label="Remove photo"
                      title="Remove photo"
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-500 hover:bg-red-400 text-white flex items-center justify-center shadow-lg"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase text-emerald-200/75">Logo</div>
                    <div className="text-[11px] text-white font-semibold truncate">{uploadedName || "Your photo"}</div>
                    <div className="text-[10px] text-emerald-200/55">Tap ✕ to remove it and choose another.</div>
                  </div>
                  {/-logo\.png$/.test(uploadedName) ? (
                    <button type="button" onClick={() => setLogoMaker(true)} className="ml-auto shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 font-bold text-[10px]">
                      <Wand2 className="w-3 h-3" /> Change
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase text-emerald-200/75">
                      Logo <span className="text-emerald-200/40 font-normal normal-case">(PNG, JPG or animated GIF)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-[10px]"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload Photo</span>
                    </button>
                  </div>
                  <button type="button" onClick={() => setLogoMaker(true)} className="group w-full flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 to-fuchsia-500/15 px-3 py-2.5 text-left hover:border-emerald-400 transition">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-fuchsia-500"><Wand2 className="w-4 h-4 text-black" /></span>
                    <span className="min-w-0">
                      <span className="block text-[12px] font-black text-white">Design my logo with AI <span className="ml-1 rounded bg-emerald-500 px-1 py-px text-[9px] font-black text-black align-middle">FREE</span></span>
                      <span className="block text-[10px] text-emerald-200/70">Describe it in English or Hindi, get finished logos in a second, change anything by chat.</span>
                    </span>
                  </button>
                  <div className="space-y-2 min-w-0">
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
                </>
              )}
            </div>

            {/* How every CreateCrypto coin launches (fixed settings on Meteora's bonding curve) */}
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
              <div className="text-[10px] font-bold uppercase text-emerald-200/75">How your coin launches</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-emerald-100/90">
                <div>Supply: <b className="text-white">1,000,000,000</b></div>
                <div>Starts at: <b className="text-white">~${START_MCAP_USD.toLocaleString("en-US")}</b> mcap</div>
                <div>Graduates at: <b className="text-white">~${GRADUATION_MCAP_USD.toLocaleString("en-US")}</b> mcap</div>
                <div>Mint authority: <b className="text-white">none</b> (fixed supply)</div>
                <div>You get: <b className="text-white">{CREATOR_SHARE_PCT}%</b> at graduation</div>
                <div>Your fee share: <b className="text-white">{CREATOR_FEE_SPLIT_PCT}%</b> of trading fees</div>
              </div>
              <div className="text-[10px] text-emerald-200/55">
                {TREASURY_SHARE_PCT}% of supply is reserved for CreateCrypto and released at graduation. Trading fee {TRADE_FEE_PCT}%.
              </div>
            </div>

            {/* Creator's first buy (minimum $1) */}
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[10px] font-bold uppercase text-emerald-200/75">Your first buy (min ${MIN_FIRST_BUY_USD})</label>
                <span className="text-[10px] text-emerald-200/60 font-mono">
                  {solUsd > 0 ? `≈ ${buySol.toFixed(4)} SOL · ~${estTokens.toLocaleString("en-US")} tokens` : "Loading live SOL price..."}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center bg-[#08130e] border border-emerald-900/70 rounded-lg px-2">
                  <span className="text-xs text-emerald-300">$</span>
                  <input
                    type="number"
                    min={MIN_FIRST_BUY_USD}
                    step="1"
                    value={firstBuyUsd}
                    onChange={(e) => setFirstBuyUsd(e.target.value)}
                    onBlur={() => setFirstBuyUsd(Math.max(MIN_FIRST_BUY_USD, Number(firstBuyUsd) || MIN_FIRST_BUY_USD))}
                    className="w-20 bg-transparent py-1 text-xs text-white font-mono outline-none"
                  />
                </div>
                {[1, 5, 10, 25, 50].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setFirstBuyUsd(v)}
                    className={`px-2 py-1 rounded font-bold text-[10px] border transition ${
                      Number(firstBuyUsd) === v
                        ? "bg-emerald-500 text-black border-emerald-400"
                        : "bg-[#08130e] text-emerald-300 border-emerald-900/70 hover:border-emerald-500/50"
                    }`}
                  >
                    ${v}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional boost: King of the Hill (+1 SOL) */}
            <div className="grid grid-cols-1 gap-2">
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

            {errorMsg && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs p-2.5 rounded-lg flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="flex-1">{errorMsg}</span>
                {/^Not enough SOL/.test(errorMsg) && <UpiButton compact />}
              </div>
            )}

            <div className="text-[10px] text-emerald-200/60 text-center">
              Launch fee {LAUNCH_FEE_SOL} SOL + ~{ACCOUNT_COSTS_SOL} SOL Solana account costs + your first buy
              {extrasSol > 0 ? ` + ${extrasSol} SOL extras` : ""}. One wallet approval.
            </div>
            <button
              type="submit"
              disabled={busy}
              className="relative overflow-hidden w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 hover:brightness-110 text-black font-black text-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50 shadow-lg shadow-emerald-500/25"
            >
              <span aria-hidden="true" className="lc-btn-shine pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
              <Sparkles className="w-4 h-4" />
              <span>{busy ? statusMsg || "Launching..." : solUsd > 0 ? `Launch Coin (~${totalSol.toFixed(3)} SOL total)` : "Launch Coin"}</span>
            </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
