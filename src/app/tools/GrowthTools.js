"use client";

import React, { useEffect, useRef, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { Copy, Check, Download } from "lucide-react";
import { generateTickerLogo } from "../logoMaker";
import { ToolCard, ToolLink, CoinField, Field, RunButton, Result, Box, Two, Note, useTask, useTools, fmt } from "./ui";
import { getMintMeta, readCoinMetadata, downloadText } from "./solanaTools";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]*$/;

/** A coin's name, ticker and the safety facts the blockchain confirms (the texts claim nothing else). */
export async function coinFacts(connection, ca) {
  const m = await getMintMeta(connection, ca);
  const meta = await readCoinMetadata(connection, m.mint).catch(() => null);
  return { ca, name: meta?.name || "", symbol: (meta?.symbol || "").toUpperCase(), supply: m.supply, mintRevoked: !m.mintAuthority, freezeRevoked: !m.freezeAuthority, immutable: meta ? !meta.isMutable : false };
}

export default function GrowthTools() {
  const { connection } = useConnection();
  const { coin: ca } = useTools();
  const chain = useTask();
  const [name, setName] = useState("");
  const [sym, setSym] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [copied, setCopied] = useState("");
  const facts = chain.data?.ca === ca ? chain.data : null;

  // The coin's real facts load as soon as a coin is picked
  useEffect(() => {
    if (!ca) return;
    chain.go(() => coinFacts(connection, ca));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ca]);

  const copy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(""), 1800);
  };

  const ticker = (sym || facts?.symbol || "TICKER").toUpperCase();
  const coin = name || facts?.name || "Your Coin";
  const addr = ca || "<contract address>";
  const link = `${typeof window !== "undefined" ? window.location.origin : ""}/?coin=${addr}`;
  const supply = facts ? facts.supply.toLocaleString("en-US", { maximumFractionDigits: 0 }) : null;
  const safety = facts ? [facts.mintRevoked && "Nobody can mint more (mint authority revoked)", facts.freezeRevoked && "Nobody can freeze your coins (freeze authority revoked)", facts.immutable && "Name and logo locked forever"].filter(Boolean) : [];

  const TEXT = {
    23: [`${coin} ($${ticker}) is live on Solana!`, "", ...(supply ? [`✅ ${supply} supply`] : []), ...safety.map((s) => `✅ ${s}`), "", `CA: ${addr}`, `Chart: ${link}`, "", `#Solana $${ticker}`].join("\n"),
    24: [`Welcome to ${coin} ($${ticker})`, "", "📜 Contract (CA):", addr, ...(safety.length || supply ? ["", "🛡️ Checked on-chain:", ...safety.map((s) => `• ${s}`), ...(supply ? [`• Supply: ${supply}`] : [])] : []), "", `📊 Chart: ${link}`, "", "Admins never message you first and never ask for your seed phrase."].join("\n"),
    25: [`PROJECT: ${coin} ($${ticker})`, "CHAIN: Solana mainnet", ...(supply ? [`SUPPLY: ${supply}`] : []), ...(facts ? [`MINT AUTHORITY: ${facts.mintRevoked ? "Revoked" : "Active"}`, `FREEZE AUTHORITY: ${facts.freezeRevoked ? "Revoked" : "Active"}`, `NAME AND LOGO: ${facts.immutable ? "Locked" : "Can be changed"}`] : []), `CONTRACT: ${addr}`].join("\n"),
    26: `${coin} ($${ticker}) on Solana.${safety.length ? ` ${facts.mintRevoked ? "Fixed supply." : ""}${facts.freezeRevoked ? " No freeze." : ""}${facts.immutable ? " Locked details." : ""}` : ""} CA: ${addr}`.replace(/\s+/g, " ").slice(0, 280),
  };

  return (
    <>
      <ToolCard n={22}>
        <Field label="Ticker" value={sym} maxLength={10} onChange={(e) => setSym(e.target.value.toUpperCase())} placeholder="TICKER" />
        <div className="flex flex-col sm:flex-row items-center gap-4">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={ticker} className="w-44 h-44 rounded-3xl border border-emerald-500/60 object-cover shrink-0" />
          ) : (
            <div className="w-44 h-44 rounded-3xl bg-emerald-500/10 border border-dashed border-emerald-500/40 flex items-center justify-center text-lg text-emerald-300 font-black shrink-0">${ticker}</div>
          )}
          <div className="space-y-2 w-full">
            <RunButton onClick={() => generateTickerLogo(ticker, (_, url) => setLogoUrl(url))}>{logoUrl ? "Try other colours" : "Make the badge"}</RunButton>
            {logoUrl && (
              <a href={logoUrl} download={`${ticker.toLowerCase()}-logo.png`} className="w-full inline-flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-700/70 text-emerald-300 hover:text-white font-black text-sm py-3 rounded-xl">
                <Download className="w-4 h-4" /> Download PNG
              </a>
            )}
          </div>
        </div>
      </ToolCard>

      {[23, 24, 25, 26].map((n) => (
        <ToolCard key={n} n={n}>
          <CoinField label="Your coin" hint="Its name, supply and safety facts are read from the blockchain, so the text only claims what is true." />
          <Result state={chain.state} />
          {!facts?.name && (
            <Two>
              <Field label="Coin name" value={name} onChange={(e) => setName(e.target.value)} />
              <Field label="Ticker" value={sym} onChange={(e) => setSym(e.target.value.toUpperCase())} />
            </Two>
          )}
          <pre className={`bg-[#040a07] border border-emerald-900/50 rounded-xl p-3 text-[13px] text-emerald-100/85 whitespace-pre-wrap break-words ${n === 25 ? "font-mono" : "font-sans"}`}>{TEXT[n]}</pre>
          <RunButton onClick={() => copy(n, TEXT[n])}>
            {copied === n ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied === n ? "Copied" : "Copy the text"}
          </RunButton>
          <Note>
            Want it in your own voice, or in Hindi? The <ToolLink n={117}>AI Launch Writer</ToolLink> writes it for you.
          </Note>
        </ToolCard>
      ))}

      <VanityGenerator />
    </>
  );
}

// 27. Finds a wallet address that starts or ends with your text. Runs only in this browser;
// the secret key never leaves the device.
function VanityGenerator() {
  const { only } = useTools();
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

  // it stops when the visitor opens another tool or leaves the page
  useEffect(() => {
    if (only !== 27) stopRef.current = true;
  }, [only]);
  useEffect(
    () => () => {
      stopRef.current = true;
    },
    []
  );

  const expected = text ? Math.round(Math.pow(anyCase ? 34 : 58, text.length)) : 0;
  const start = async () => {
    setError("");
    setFound(null);
    setShown(false);
    const t = text.trim();
    if (!t) return setError("Type 1 to 5 characters to look for.");
    if (t.length > 5) return setError("Up to 5 characters: each extra one is about 58 times slower.");
    if (!BASE58.test(t)) return setError("Solana addresses can't contain 0, O, I or l.");
    stopRef.current = false;
    setRunning(true);
    const needle = anyCase ? t.toLowerCase() : t;
    let n = 0;
    const t0 = performance.now();
    while (!stopRef.current) {
      const turn = performance.now();
      while (performance.now() - turn < 30) {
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
    <ToolCard n={27}>
      <Two>
        <Field label="Text to look for" value={text} onChange={(e) => setText(e.target.value.trim())} maxLength={5} placeholder="MOON" spellCheck={false} />
        <label className="block space-y-1">
          <span className="text-xs font-bold text-emerald-200/70">Where</span>
          <select value={where} onChange={(e) => setWhere(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2.5 text-sm text-white">
            <option value="start">At the start</option>
            <option value="end">At the end</option>
          </select>
        </label>
      </Two>
      <label className="inline-flex items-center gap-2 text-xs text-emerald-200/75">
        <input type="checkbox" checked={anyCase} onChange={(e) => setAnyCase(e.target.checked)} className="w-4 h-4 accent-emerald-500" /> Capital or small letters both count (much faster)
      </label>
      {running ? (
        <RunButton tone="ghost" onClick={() => (stopRef.current = true)}>
          Stop ({fmt(tries, 0)} tries, {fmt(rate, 0)} a second)
        </RunButton>
      ) : (
        <RunButton tone="yellow" onClick={start}>
          Find the address
        </RunButton>
      )}
      {text && !found && <Note>About {fmt(expected, 0)} tries on average{rate > 0 && running ? `, roughly ${fmt(expected / rate / 60, 1)} minutes at this speed` : ""}.</Note>}
      {error && <Result state={{ error }} />}
      {found && (
        <Box tall>
          <p className="font-mono text-emerald-300 break-all text-sm">{found.address}</p>
          <p className="text-yellow-300 font-bold">Save the secret key now. Anyone who has it controls this wallet, and it can't be recovered.</p>
          {shown ? (
            <p className="font-mono text-xs text-white break-all select-all">{found.secret}</p>
          ) : (
            <button type="button" onClick={() => setShown(true)} className="text-emerald-400 font-bold underline">
              Show the secret key (to import into a wallet)
            </button>
          )}
          <RunButton tone="ghost" onClick={() => downloadText(`vanity-${found.address.slice(0, 6)}.json`, JSON.stringify(found.bytes), "application/json")}>
            <Download className="w-4 h-4" /> Download the key file
          </RunButton>
        </Box>
      )}
      <Note>Made in this browser only: the key is never sent anywhere, not even to CreateCrypto.</Note>
    </ToolCard>
  );
}
