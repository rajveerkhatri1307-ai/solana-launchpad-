"use client";

import CopyText from "../CopyText";
import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ShieldCheck, Users, Download, LineChart, Wallet, Link2, Copy, Check, CheckCircle2, XCircle, MinusCircle } from "lucide-react";
import { ToolCard, Field, RunButton, Result, useRunner, usd, short } from "./ui";
import { rugReport, getMintMeta, topHolders, holderSnapshot, marketInfo, walletHoldings, toCsv, downloadText } from "./solanaTools";

const Mark = ({ ok }) =>
  ok === null ? <MinusCircle className="w-3.5 h-3.5 text-emerald-200/40 shrink-0" /> : ok ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />;

export default function ScannerTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { busy, results, run } = useRunner();

  const [ca, setCa] = useState("");
  const [report, setReport] = useState(null);
  const [holders, setHolders] = useState(null);
  const [market, setMarket] = useState(null);
  const [walletAddr, setWalletAddr] = useState("");
  const [holdings, setHoldings] = useState(null);
  const [copied, setCopied] = useState("");

  const cleanCa = ca.trim();
  const copy = (key, text) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(""), 1600);
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3">
        <input
          value={ca}
          onChange={(e) => setCa(e.target.value)}
          placeholder="Paste any Solana token contract address (CA) for tools 9–12 and 14..."
          className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-white font-mono outline-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <ToolCard n={9} icon={ShieldCheck} title="Full Rug-Check Report" desc="Authorities, metadata lock, whale concentration (pools excluded) and liquidity, scored out of 100." wide>
          <RunButton busy={busy === "rug"} onClick={() => run("rug", async () => { setReport(await rugReport(connection, cleanCa)); return { text: "Report ready." }; })}>
            Run Rug-Check
          </RunButton>
          {results.rug?.error && <Result state={results.rug} />}
          {report && (
            <div className="bg-[#040a07] rounded-lg p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-white font-black truncate">
                  {report.metadata?.name || report.market?.name || "Token"} <span className="text-emerald-400">${report.metadata?.symbol || report.market?.symbol || ""}</span>
                </span>
                <span className={`font-black text-sm ${report.score >= 80 ? "text-emerald-400" : report.score >= 50 ? "text-yellow-300" : "text-red-400"}`}>{report.score}/100</span>
              </div>
              <ul className="space-y-1">
                {report.checks.map((c) => (
                  <li key={c.label} className="flex items-start gap-1.5 text-[11px]">
                    <Mark ok={c.ok} />
                    <span><b className="text-white">{c.label}</b> <span className="text-emerald-200/60">— {c.detail}</span></span>
                  </li>
                ))}
              </ul>
              <p className="text-[10px] text-emerald-200/50">
                Supply {report.meta.supply.toLocaleString("en-US")} • {report.meta.decimals} decimals • {report.meta.is2022 ? "Token-2022" : "SPL"}
              </p>
            </div>
          )}
        </ToolCard>

        <ToolCard n={10} icon={Users} title="Top Holders & Whales" desc="The 20 largest accounts and who owns them. Pool and program accounts are marked.">
          <RunButton
            busy={busy === "top"}
            onClick={() => run("top", async () => { const m = await getMintMeta(connection, cleanCa); setHolders(await topHolders(connection, m)); return { text: "Loaded." }; })}
          >
            Load Top Holders
          </RunButton>
          {results.top?.error && <Result state={results.top} />}
          {holders && (
            <div className="bg-[#040a07] rounded-lg p-2 max-h-56 overflow-y-auto space-y-0.5 font-mono text-[10.5px]">
              {holders.map((h, i) => (
                <div key={h.account} className="flex justify-between gap-2">
                  <CopyText value={h.owner || h.account} className="text-emerald-200/80 hover:text-white">
                    #{i + 1} {short(h.owner || h.account)}
                  </CopyText>
                  <b className={h.pct > 10 ? "text-yellow-300" : "text-white"}>{h.pct.toFixed(2)}%</b>
                </div>
              ))}
            </div>
          )}
        </ToolCard>

        <ToolCard n={11} icon={Download} title="Holder Snapshot (CSV)" desc="Every wallet holding the token, with exact balances: ready for airdrops, rewards and whitelists.">
          <RunButton
            busy={busy === "snap"}
            onClick={() =>
              run("snap", async (s) => {
                s("Reading every holder on-chain (big tokens can take a minute)...");
                const { meta, rows } = await holderSnapshot(connection, cleanCa);
                downloadText(`holders-${meta.mint.toBase58().slice(0, 6)}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows));
                return { text: `Downloaded ${rows.length.toLocaleString("en-US")} holders.` };
              })
            }
          >
            Download Holder CSV
          </RunButton>
          <Result state={results.snap} />
        </ToolCard>

        <ToolCard n={12} icon={LineChart} title="Live Market Analyzer" desc="Price, liquidity, market cap, volume and 24h buys vs sells from the token's main pool.">
          <RunButton busy={busy === "mkt"} onClick={() => run("mkt", async () => { const m = await marketInfo(cleanCa); if (!m) throw new Error("No trading pool found for this token yet."); setMarket(m); return { text: "Loaded." }; })}>
            Analyze Market
          </RunButton>
          {results.mkt?.error && <Result state={results.mkt} />}
          {market && (
            <div className="bg-[#040a07] rounded-lg p-2 grid grid-cols-2 gap-1 text-[11px]">
              <span>Price</span><b className="text-white text-right">{market.priceUsd < 0.01 ? `$${market.priceUsd.toPrecision(4)}` : usd(market.priceUsd, 4)}</b>
              <span>Market cap</span><b className="text-white text-right">{usd(market.marketCap, 0)}</b>
              <span>Liquidity</span><b className="text-white text-right">{usd(market.liquidityUsd, 0)}</b>
              <span>Volume 24h</span><b className="text-white text-right">{usd(market.volume24, 0)}</b>
              <span>24h change</span><b className={`text-right ${Number(market.change24) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{market.change24 == null ? "—" : `${market.change24}%`}</b>
              <span>Buys / sells 24h</span><b className="text-white text-right">{market.buys24 ?? "—"} / {market.sells24 ?? "—"}</b>
              <span>Main pool</span><b className="text-white text-right capitalize">{market.dex} ({market.pools} pools)</b>
            </div>
          )}
        </ToolCard>

        <ToolCard n={13} icon={Wallet} title="Wallet Scanner" desc="SOL balance, every token held and empty accounts for any wallet (blank = yours).">
          <Field value={walletAddr} onChange={(e) => setWalletAddr(e.target.value)} placeholder="Any wallet address" />
          <RunButton
            tone="ghost"
            busy={busy === "wal"}
            onClick={() => run("wal", async () => { setHoldings(await walletHoldings(connection, walletAddr.trim() || wallet.publicKey?.toBase58())); return { text: "Loaded." }; })}
          >
            Scan Wallet
          </RunButton>
          {results.wal?.error && <Result state={results.wal} />}
          {holdings && (
            <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-1">
              <p>SOL <b className="text-emerald-400">{holdings.sol.toFixed(4)}</b> • {holdings.tokens.length} tokens • {holdings.emptyCount} empty accounts</p>
              <div className="max-h-36 overflow-y-auto font-mono text-[10.5px] space-y-0.5">
                {holdings.tokens.slice(0, 50).map((t) => (
                  <div key={t.mint} className="flex justify-between gap-2">
                    <CopyText value={t.mint} className="text-emerald-200/80 hover:text-white">{short(t.mint)}</CopyText>
                    <span className="text-white">{Number(t.amount).toLocaleString("en-US", { maximumFractionDigits: 4 })}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ToolCard>

        <ToolCard n={14} icon={Link2} title="Share Links Kit" desc="Ready-to-post links for the token on Solscan, DexScreener, Birdeye and Jupiter.">
          {[
            ["CreateCrypto chart", `${typeof window !== "undefined" ? window.location.origin : ""}/?coin=${cleanCa}`],
            ["Solscan", `https://solscan.io/token/${cleanCa}`],
            ["DexScreener", `https://dexscreener.com/solana/${cleanCa}`],
            ["Birdeye", `https://birdeye.so/token/${cleanCa}?chain=solana`],
            ["Jupiter (buy)", `https://jup.ag/swap/SOL-${cleanCa}`],
          ].map(([label, url]) => (
            <button
              key={label}
              type="button"
              disabled={!cleanCa}
              onClick={() => copy(label, url)}
              className="w-full inline-flex items-center justify-between gap-1 bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-bold px-2.5 py-1.5 rounded-lg disabled:opacity-50"
            >
              <span>{label}</span>
              {copied === label ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          ))}
        </ToolCard>
      </div>
    </div>
  );
}
