"use client";

import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Copy, Check } from "lucide-react";
import { ToolCard, ToolLink, CoinField, WalletField, useWalletAddr, RunButton, Result, Box, Row, Stats, Checks, Note, Acct, useTools, useTask, useRunner, usd, price, pct, pctCls, fmt, capText } from "./ui";
import { rugReport, getMintMeta, topHolders, holderSnapshot, marketInfo, walletHoldings, toCsv, downloadText } from "./solanaTools";

export default function ScannerTools() {
  const { connection } = useConnection();
  const { coin: ca } = useTools();
  const addr = useWalletAddr();
  const rug = useTask();
  const top = useTask();
  const mkt = useTask();
  const wal = useTask();
  const { busy, results, run } = useRunner();
  const [copied, setCopied] = useState("");
  const copy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(""), 1600);
  };
  const report = rug.data;
  const m = mkt.data;
  const h = wal.data;

  return (
    <>
      <ToolCard n={9}>
        <CoinField />
        <RunButton busy={rug.busy} disabled={!ca} onClick={() => rug.go(() => rugReport(connection, ca))}>
          Run the rug-check
        </RunButton>
        <Result state={rug.state} />
        {report && (
          <Box tall>
            <div className="flex items-center justify-between gap-3 pb-1">
              <span className="text-white font-black text-base truncate">
                {report.metadata?.name || report.market?.name || "Coin"} <span className="text-emerald-400">{report.metadata?.symbol || report.market?.symbol || ""}</span>
              </span>
              <span className={`font-black text-2xl shrink-0 ${report.score >= 80 ? "text-emerald-400" : report.score >= 50 ? "text-yellow-300" : "text-red-400"}`}>{report.score}/100</span>
            </div>
            <Checks rows={report.checks} />
            <Note>
              Supply {report.meta.supply.toLocaleString("en-US")} · {report.meta.decimals} decimals · {report.meta.is2022 ? "Token-2022" : "SPL token"}. A line with a grey dash couldn't be checked and counts neither way. For everything in one report, use the <ToolLink n={102}>Coin X-ray</ToolLink>.
            </Note>
          </Box>
        )}
      </ToolCard>

      <ToolCard n={10}>
        <CoinField />
        <RunButton busy={top.busy} disabled={!ca} onClick={() => top.go(async () => topHolders(connection, await getMintMeta(connection, ca)))}>
          Show the top holders
        </RunButton>
        <Result state={top.state} />
        {top.data && (
          <Box>
            {top.data.map((x, i) => (
              <Row key={x.account} k={<>#{i + 1} <Acct a={x.owner || x.account} />{x.program ? <span className="text-emerald-200/45"> pool or program</span> : ""}</>} v={`${x.pct.toFixed(2)}%`} cls={x.pct > 10 && !x.program ? "text-yellow-300" : "text-white"} />
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={11}>
        <CoinField />
        <RunButton
          busy={busy === "snap"}
          disabled={!ca}
          onClick={() =>
            run("snap", async (s) => {
              s("Reading every holder on-chain (big coins can take a minute)...");
              const { meta, rows } = await holderSnapshot(connection, ca);
              downloadText(`holders-${meta.mint.toBase58().slice(0, 6)}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows));
              return { text: `Downloaded ${rows.length.toLocaleString("en-US")} holders.` };
            })
          }
        >
          Download every holder (CSV)
        </RunButton>
        <Result state={results.snap} />
      </ToolCard>

      <ToolCard n={12}>
        <CoinField />
        <RunButton
          busy={mkt.busy}
          disabled={!ca}
          onClick={() =>
            mkt.go(async () => {
              const x = await marketInfo(ca);
              if (!x) throw new Error("This coin has no trading pool yet.");
              return x;
            })
          }
        >
          Analyze the market
        </RunButton>
        <Result state={mkt.state} />
        {m && (
          <>
            <Stats
              items={[
                ["Price", price(m.priceUsd), "text-yellow-300"],
                ["24h change", pct(m.change24), pctCls(m.change24)],
                ["Market cap", capText(m.marketCap) || "—"],
                [m.liquidityPools > 1 ? "Liquidity, all pools" : "Liquidity", m.liquidityUsd > 0 ? capText(m.liquidityUsd) : m.onCurve ? "On its curve" : "—"],
              ]}
            />
            <Box tall>
              <Row k="Volume 24h" v={usd(m.volume24, 0)} />
              <Row k="Last hour" v={pct(m.change1)} cls={pctCls(m.change1)} />
              <Row k="Buys / sells 24h" v={m.buys24 == null ? "—" : `${fmt(m.buys24, 0)} / ${fmt(m.sells24, 0)}`} />
              <Row k="Trades on" v={<span className="capitalize">{m.dex || "—"}{m.pools > 1 ? ` (${m.pools} pools)` : ""}</span>} />
              {m.checked && <p className="text-emerald-300/80 text-xs">Price checked by the site's price robot{m.onCurve ? ", read from the coin's curve on-chain" : " against a second source"}.</p>}
            </Box>
          </>
        )}
      </ToolCard>

      <ToolCard n={13}>
        <WalletField />
        <RunButton busy={wal.busy} disabled={!addr} onClick={() => wal.go(() => walletHoldings(connection, addr))}>
          Scan the wallet
        </RunButton>
        <Result state={wal.state} />
        {h && (
          <>
            <Stats items={[["SOL", fmt(h.sol, 4), "text-yellow-300"], ["Coins held", fmt(h.tokens.length, 0)], ["Empty accounts", fmt(h.emptyCount, 0)]]} />
            <Box>
              {h.tokens.slice(0, 200).map((t) => (
                <Row key={t.mint} k={<Acct a={t.mint} />} v={fmt(Number(t.amount), 4)} />
              ))}
              {!h.tokens.length && <p className="text-emerald-200/60">This wallet holds no coins.</p>}
            </Box>
            <Note>
              Want them in dollars? Open <ToolLink n={48}>Portfolio Value</ToolLink>.
            </Note>
          </>
        )}
      </ToolCard>

      <ToolCard n={14}>
        <CoinField label="Your coin" />
        {[
          ["CreateCrypto chart", `${typeof window !== "undefined" ? window.location.origin : ""}/?coin=${ca}`],
          ["Solscan", `https://solscan.io/token/${ca}`],
          ["DexScreener", `https://dexscreener.com/solana/${ca}`],
          ["Birdeye", `https://birdeye.so/token/${ca}?chain=solana`],
          ["Jupiter (buy)", `https://jup.ag/swap/SOL-${ca}`],
        ].map(([label, url]) => (
          <button key={label} type="button" disabled={!ca} onClick={() => copy(label, url)} className="w-full inline-flex items-center justify-between gap-2 bg-[#040a07] border border-emerald-900/70 hover:border-emerald-500/60 text-emerald-300 font-bold text-sm px-3 py-2.5 rounded-xl disabled:opacity-50">
            <span>{label}</span>
            <span className="inline-flex items-center gap-1.5 text-xs">{copied === label ? "Copied" : "Copy link"} {copied === label ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}</span>
          </button>
        ))}
      </ToolCard>
    </>
  );
}
