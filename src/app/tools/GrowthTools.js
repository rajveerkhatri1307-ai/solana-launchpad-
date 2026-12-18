"use client";

import React, { useEffect, useRef, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { Sparkles, Copy, Check, MessageSquare, FileText, Share2, Download, KeyRound, RefreshCw } from "lucide-react";
import { generateTickerLogo } from "../logoMaker";
import { ToolCard, RunButton, Result, useRunner } from "./ui";
import { getMintMeta, readMetadata, downloadText } from "./solanaTools";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]*$/;

export default function GrowthTools() {
  const { connection } = useConnection();
  const { busy, results, run } = useRunner();

  const [name, setName] = useState("");
  const [sym, setSym] = useState("");
  const [ca, setCa] = useState("");
  const [facts, setFacts] = useState(null); // real on-chain facts for the CA
  const [logoUrl, setLogoUrl] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  const copyText = (key, txt) => {
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  };

  const loadFromChain = () =>
    run("load", async () => {
      const m = await getMintMeta(connection, ca);
      const meta = await readMetadata(connection, m.mint).catch(() => null);
      if (meta?.name) setName(meta.name);
      if (meta?.symbol) setSym(meta.symbol.toUpperCase());
      setFacts({ supply: m.supply, mintRevoked: !m.mintAuthority, freezeRevoked: !m.freezeAuthority, immutable: meta ? !meta.isMutable : false });
      return { text: "Filled in from the blockchain." };
    });

  const cleanSym = (sym || "TICKER").toUpperCase();
  const coin = name || "Your Coin";
  const cleanCa = ca.trim() || "<contract address>";
  const supplyTxt = facts ? facts.supply.toLocaleString("en-US", { maximumFractionDigits: 0 }) : null;
  // Only claim what the chain confirms
  const safety = facts
    ? [
        facts.mintRevoked && "Mint authority REVOKED",
        facts.freezeRevoked && "Freeze authority REVOKED",
        facts.immutable && "Metadata locked forever",
      ].filter(Boolean)
    : [];

  const xPost = [
    `🚀 ${coin} ($${cleanSym}) is LIVE on Solana!`,
    "",
    ...(supplyTxt ? [`✅ ${supplyTxt} supply`] : []),
    ...safety.map((s) => `✅ ${s}`),
    "",
    `CA: ${cleanCa}`,
    `Chart: ${typeof window !== "undefined" ? window.location.origin : ""}/?coin=${cleanCa}`,
    "",
    `#Solana #Memecoin $${cleanSym}`,
  ].join("\n");
  const tgPin = [
    `👑 WELCOME TO ${coin.toUpperCase()} ($${cleanSym}) 👑`,
    "",
    "📜 Contract (CA):",
    cleanCa,
    ...(safety.length || supplyTxt ? ["", "🛡️ Verified on-chain:", ...safety.map((s) => `• ${s}`), ...(supplyTxt ? [`• Supply: ${supplyTxt}`] : [])] : []),
    "",
    `📊 Chart: ${typeof window !== "undefined" ? window.location.origin : ""}/?coin=${cleanCa}`,
  ].join("\n");
  const litepaper = [
    `PROJECT: ${coin} ($${cleanSym})`,
    "CHAIN: Solana mainnet (SPL token)",
    ...(supplyTxt ? [`SUPPLY: ${supplyTxt}`] : []),
    ...(facts ? [`MINT AUTHORITY: ${facts.mintRevoked ? "Revoked" : "Active"}`, `FREEZE AUTHORITY: ${facts.freezeRevoked ? "Revoked" : "Active"}`, `METADATA: ${facts.immutable ? "Immutable" : "Mutable"}`] : []),
    `CONTRACT: ${cleanCa}`,
  ].join("\n");
  const bio = `${coin} ($${cleanSym}) on Solana.${safety.length ? " " + safety.join(", ") + "." : ""} CA: ${cleanCa}`.slice(0, 280);

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-[1fr_1fr_2fr_auto] gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin name" className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-white font-bold outline-none" />
        <input value={sym} onChange={(e) => setSym(e.target.value.toUpperCase())} placeholder="Ticker" className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-emerald-400 font-black outline-none" />
        <input
          value={ca}
          onChange={(e) => {
            setCa(e.target.value);
            setFacts(null);
          }}
          placeholder="Contract address (CA)"
          className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-white font-mono outline-none"
        />
        <button type="button" onClick={loadFromChain} disabled={busy === "load" || !ca.trim()} className="bg-emerald-500 text-black font-black px-3 py-2 rounded-lg disabled:opacity-50 inline-flex items-center gap-1 justify-center">
          <RefreshCw className={`w-3.5 h-3.5 ${busy === "load" ? "animate-spin" : ""}`} /> Fill from chain
        </button>
      </div>
      {(results.load?.error || results.load?.text) && <Result state={results.load} />}
      {!facts && <p className="text-[10.5px] text-emerald-200/50">Tip: press “Fill from chain” so the posts only claim what's really true about your coin.</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <ToolCard n={22} icon={Sparkles} iconCls="text-yellow-400" title="3D Logo Studio (512px)" desc="Generates a coin badge for your ticker. Press again for a new colour theme.">
          <div className="flex items-center gap-3">
            {logoUrl ? (
              <img src={logoUrl} alt={cleanSym} className="w-14 h-14 rounded-xl border border-emerald-400 object-cover shrink-0" />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-emerald-500/15 border border-dashed border-emerald-500/40 flex items-center justify-center text-[10px] text-emerald-300 font-bold shrink-0">${cleanSym}</div>
            )}
            <div className="space-y-1.5 flex-1">
              <button type="button" onClick={() => generateTickerLogo(cleanSym, (_, url) => setLogoUrl(url))} className="w-full bg-emerald-500 text-black font-black py-1.5 rounded-lg">
                Generate Logo
              </button>
              {logoUrl && (
                <a href={logoUrl} download={`${cleanSym.toLowerCase()}-logo.png`} className="w-full inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-bold py-1.5 rounded-lg">
                  <Download className="w-3 h-3" /> Download PNG
                </a>
              )}
            </div>
          </div>
        </ToolCard>

        {[
          [23, Share2, "X / Twitter Launch Post", "x", xPost, "sans"],
          [24, MessageSquare, "Telegram Pinned Post", "tg", tgPin, "sans"],
          [25, FileText, "Token Fact Sheet", "lp", litepaper, "mono"],
          [26, Sparkles, "DexScreener & Social Bio", "bio", bio, "sans"],
        ].map(([n, Icon, title, key, text, font]) => (
          <ToolCard key={key} n={n} icon={Icon} title={title}>
            <pre className={`bg-[#040a07] rounded-lg p-2 text-[10px] text-emerald-100/80 whitespace-pre-wrap max-h-28 overflow-y-auto ${font === "mono" ? "font-mono" : "font-sans"}`}>{text}</pre>
            <button type="button" onClick={() => copyText(key, text)} className="w-full inline-flex items-center justify-center gap-1 bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-black py-2 rounded-lg">
              {copiedKey === key ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copiedKey === key ? "Copied!" : "Copy"}
            </button>
          </ToolCard>
        ))}

        <VanityGenerator />
      </div>
    </div>
  );
}

// 27. Finds a wallet address that starts or ends with your text. Runs only in this browser;
// the secret key never leaves the device.
function VanityGenerator() {
  const [text, setText] = useState("");
  const [where, setWhere] = useState("start");
  const [anyCase, setAnyCase] = useState(true);
  const [running, setRunning] = useState(false);
  const [tries, setTries] = useState(0);
  const [rate, setRate] = useState(0);
  const [found, setFound] = useState(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(false);
  const stopRef = useRef(false);

  useEffect(() => () => {
    stopRef.current = true;
  }, []);

  const expected = text ? Math.round(Math.pow(anyCase ? 34 : 58, text.length)) : 0;

  const start = async () => {
    setError("");
    setFound(null);
    setShown(false);
    const t = text.trim();
    if (!t) return setError("Type 1–5 characters to look for.");
    if (t.length > 5) return setError("Up to 5 characters (each extra one is ~58x slower).");
    if (!BASE58.test(t)) return setError("Solana addresses can't contain 0, O, I or l.");
    stopRef.current = false;
    setRunning(true);
    const needle = anyCase ? t.toLowerCase() : t;
    let n = 0;
    const t0 = performance.now();
    while (!stopRef.current) {
      for (let i = 0; i < 400; i++) {
        const kp = Keypair.generate();
        let addr = kp.publicKey.toBase58();
        n++;
        if (anyCase) addr = addr.toLowerCase();
        if (where === "start" ? addr.startsWith(needle) : addr.endsWith(needle)) {
          setFound({ address: kp.publicKey.toBase58(), secret: bs58.encode(kp.secretKey), bytes: Array.from(kp.secretKey) });
          stopRef.current = true;
          break;
        }
      }
      setTries(n);
      setRate(Math.round(n / ((performance.now() - t0) / 1000)));
      await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
    }
    setRunning(false);
  };

  return (
    <ToolCard n={27} icon={KeyRound} iconCls="text-yellow-400" title="Vanity Wallet Generator" desc="Creates a wallet whose address starts or ends with your text. Generated in your browser only; the key is never sent anywhere.">
      <div className="grid grid-cols-[1fr_auto] gap-1.5">
        <input value={text} onChange={(e) => setText(e.target.value.trim())} maxLength={5} placeholder="e.g. ROYAL" className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white font-mono outline-none" />
        <select value={where} onChange={(e) => setWhere(e.target.value)} className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2 text-white">
          <option value="start">Starts with</option>
          <option value="end">Ends with</option>
        </select>
      </div>
      <label className="inline-flex items-center gap-1 text-[11px] text-emerald-200/70">
        <input type="checkbox" checked={anyCase} onChange={(e) => setAnyCase(e.target.checked)} /> Ignore upper/lower case (much faster)
      </label>
      {text && !running && !found && <p className="text-[10.5px] text-emerald-200/50">About {expected.toLocaleString("en-US")} tries on average.</p>}
      {running ? (
        <RunButton tone="ghost" onClick={() => (stopRef.current = true)}>Stop ({tries.toLocaleString("en-US")} tries, {rate.toLocaleString("en-US")}/s)</RunButton>
      ) : (
        <RunButton tone="yellow" onClick={start}>Find Vanity Address</RunButton>
      )}
      {error && <p className="text-[11px] text-red-300 font-bold">{error}</p>}
      {found && (
        <div className="bg-[#040a07] rounded-lg p-2 space-y-1.5 text-[11px]">
          <p className="font-mono text-emerald-300 break-all">{found.address}</p>
          <p className="text-yellow-300 font-bold">Save the secret key now: anyone with it controls this wallet, and it can't be recovered.</p>
          {shown ? <p className="font-mono text-[10px] text-white break-all select-all">{found.secret}</p> : (
            <button type="button" onClick={() => setShown(true)} className="text-emerald-400 underline">Show secret key (import into Phantom)</button>
          )}
          <button
            type="button"
            onClick={() => downloadText(`vanity-${found.address.slice(0, 6)}.json`, JSON.stringify(found.bytes), "application/json")}
            className="w-full inline-flex items-center justify-center gap-1 bg-[#08130e] border border-emerald-700/70 text-emerald-300 font-bold py-1.5 rounded-lg"
          >
            <Download className="w-3 h-3" /> Download keypair file
          </button>
        </div>
      )}
    </ToolCard>
  );
}
