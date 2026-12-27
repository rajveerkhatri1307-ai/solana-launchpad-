"use client";

import CopyText from "../CopyText";
import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Download } from "lucide-react";
import QRCode from "qrcode";
import { ToolCard, CoinField, Field, RunButton, Result, Box, Row, Two, Bar, Stats, Note, Acct, Pills, useTask, useRunner, useTools, useSolPrice, usd, short, fmt, useGiven } from "./ui";
import { downloadText } from "./solanaTools";
import { holderDistribution, earlyBuyers, multiBalance, networkStatus, metadataView, sendMemo, identifyAddress } from "./proEngine";

export default function ProUtilityTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { coin: ca, only } = useTools();
  const { busy, results, run } = useRunner();
  const solPrice = useSolPrice();
  const me = wallet.publicKey?.toBase58() || "";

  const dist = useTask();
  const eb = useTask();
  const mb = useTask();
  const net = useTask();
  const mv = useTask();
  const id = useTask();
  const [mbList, setMbList] = useState("");
  const [mbMint, setMbMint] = useState("");
  const [memo, setMemo] = useState("");
  const [qr, setQr] = useState({ mode: "address", to: "", amount: "", mint: "", label: "" });
  const [qrUrl, setQrUrl] = useState("");
  const [idAddr, setIdAddr] = useState("");
  useGiven(47, setIdAddr);

  useEffect(() => {
    if (only === 43 && !net.data) net.go(() => networkStatus(connection));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);

  // QR: a plain address, or a Solana Pay link wallets open as a ready-to-approve payment
  const qrText = (() => {
    const to = (qr.to || me).trim();
    if (!to) return "";
    if (qr.mode === "address") return to;
    const params = new URLSearchParams();
    if (qr.amount.trim()) params.set("amount", qr.amount.trim());
    if (qr.mint.trim()) params.set("spl-token", qr.mint.trim());
    if (qr.label.trim()) params.set("label", qr.label.trim());
    const q = params.toString();
    return `solana:${to}${q ? `?${q}` : ""}`;
  })();
  useEffect(() => {
    if (!qrText) return setQrUrl("");
    QRCode.toDataURL(qrText, { width: 640, margin: 2, color: { dark: "#04120cff", light: "#ffffffff" } })
      .then(setQrUrl)
      .catch(() => setQrUrl(""));
  }, [qrText]);

  const h = dist.data;
  const e = eb.data;
  const n = net.data;
  const v = mv.data;
  const bytes = new TextEncoder().encode(memo).length;

  return (
    <>
      <ToolCard n={40}>
        <CoinField />
        <RunButton busy={dist.busy} disabled={!ca} onClick={() => dist.go(() => holderDistribution(connection, ca))}>
          Analyze the holders
        </RunButton>
        <Result state={dist.state} />
        {h && (
          <>
            <Stats items={[["Wallets holding", fmt(h.holders, 0)], ["Top 10 own", `${fmt(h.top10, 1)}%`, h.top10 > 30 ? "text-yellow-300" : "text-emerald-400"], ["Top 50 own", `${fmt(h.top50, 1)}%`], ["Pools & programs", `${fmt(h.programHeld, 1)}%`]]} />
            <Box tall>
              {h.buckets.map((b) => (
                <div key={b.label} className="space-y-1">
                  <Row k={`${b.label} (${fmt(b.count, 0)})`} v={`${fmt(b.pct, 1)}%`} />
                  <Bar pct={b.pct} />
                </div>
              ))}
            </Box>
          </>
        )}
      </ToolCard>

      <ToolCard n={41}>
        <CoinField hint="Works for coins with fewer than about 8,000 transactions." />
        <RunButton busy={eb.busy} disabled={!ca} onClick={() => eb.go((s) => earlyBuyers(connection, ca, s))}>
          Scan the launch
        </RunButton>
        <Result state={eb.state} />
        {e && (
          <>
            <Stats items={[["Bought in the launch block", `${e.bundledCount} wallets`, e.bundledCount ? "text-yellow-300" : "text-emerald-400"], ["They took", `${fmt(e.bundledPct, 1)}%`, e.bundledPct > 10 ? "text-red-400" : "text-white"], ["Early buyers still hold", `${fmt(e.stillHeldPct, 1)}%`]]} />
            <Box>
              <Row k="Creator" v={<Acct a={e.creator} />} />
              {e.buyers.length === 0 && <p className="text-emerald-200/60">No buys found in the first transactions.</p>}
              {e.buyers.map((b) => (
                <Row
                  key={b.wallet}
                  k={<><Acct a={b.wallet} /> <span className="text-emerald-200/45">+{b.seconds}s</span> {b.sameBlock && <span className="text-red-300 font-bold">same block</span>}</>}
                  v={<>{fmt(b.boughtPct, 2)}% → <span className={b.holdsPct > 0 ? "text-yellow-300" : "text-emerald-200/60"}>{fmt(b.holdsPct, 2)}%</span></>}
                />
              ))}
              <Note>Bought → still held, as a share of the supply. Many buys in the very first block often mean one person used several wallets.</Note>
            </Box>
          </>
        )}
      </ToolCard>

      <ToolCard n={42}>
        <Field label="Wallets" rows={5} value={mbList} onChange={(x) => setMbList(x.target.value)} placeholder="One per line (up to 200)" spellCheck={false} />
        <CoinField label="Also count this coin" value={mbMint} onChange={setMbMint} optional />
        <RunButton busy={mb.busy} disabled={!mbList.trim()} onClick={() => mb.go(() => multiBalance(connection, mbList, mbMint))}>
          Check the balances
        </RunButton>
        <Result state={mb.state} />
        {mb.data && (
          <>
            <Stats items={[["SOL in total", fmt(mb.data.totalSol, 4), "text-yellow-300"], solPrice > 0 && ["In dollars", usd(mb.data.totalSol * solPrice)], mb.data.totalTokens !== null && ["Coins in total", fmt(mb.data.totalTokens, 2)]]} />
            <Box>
              {mb.data.rows.map((r) => (
                <Row key={r.wallet} k={<Acct a={r.wallet} />} v={`${fmt(r.sol, 4)} SOL${r.tokens !== null ? ` · ${fmt(r.tokens, 2)}` : ""}`} />
              ))}
            </Box>
            <RunButton
              tone="ghost"
              onClick={() => downloadText("balances.csv", ["wallet,sol" + (mb.data.totalTokens !== null ? ",tokens" : ""), ...mb.data.rows.map((r) => `${r.wallet},${r.sol}${r.tokens !== null ? `,${r.tokens}` : ""}`)].join("\n"))}
            >
              <Download className="w-4 h-4" /> Download as CSV
            </RunButton>
          </>
        )}
      </ToolCard>

      <ToolCard n={43}>
        <Result state={net.state} />
        {n && (
          <>
            <Stats items={[["Transactions a second", fmt(n.tps, 0), "text-yellow-300"], ["Block time", n.slotTime ? `${fmt(n.slotTime * 1000, 0)} ms` : "—"], [`Epoch ${n.epoch ?? ""}`, n.epochPct !== null ? `${fmt(n.epochPct, 1)}%` : "—"], ["Epoch ends in", n.epochPct !== null ? `${fmt(n.epochHoursLeft, 1)}h` : "—"]]} />
            <Box tall>
              <p className="text-emerald-200/60">{n.fees ? "Priority fee that gets through now, and what it adds to a normal swap:" : "The priority fee couldn't be read just now. Refresh in a moment."}</p>
              {n.fees && <>
              <Row k="Low" v={`${n.fees.lowSol.toFixed(6)} SOL`} />
              <Row k="Medium" v={`${n.fees.medSol.toFixed(6)} SOL`} cls="text-emerald-400" />
              <Row k="High" v={`${n.fees.highSol.toFixed(6)} SOL`} cls="text-yellow-300" />
              <Note>{n.fees.source}. {fmt(n.fees.low, 0)} / {fmt(n.fees.med, 0)} / {fmt(n.fees.high, 0)} micro-lamports per compute unit; a normal swap uses about 200,000 units.</Note>
              </>}
            </Box>
          </>
        )}
        <RunButton tone="ghost" busy={net.busy} onClick={() => net.go(() => networkStatus(connection))}>
          Refresh
        </RunButton>
      </ToolCard>

      <ToolCard n={44}>
        <CoinField />
        <RunButton busy={mv.busy} disabled={!ca} onClick={() => mv.go(() => metadataView(connection, ca))}>
          Show everything stored about it
        </RunButton>
        <Result state={mv.state} />
        {v && (
          <Box tall>
            <div className="flex items-center gap-3 pb-1">
              {v.json?.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={v.json.image} alt="" className="w-14 h-14 rounded-xl object-cover bg-black" onError={(x) => (x.currentTarget.style.display = "none")} />
              )}
              <div className="min-w-0">
                <p className="text-white font-black text-base truncate">{v.meta?.name || "No name"}</p>
                <p className="text-emerald-400 font-bold">{v.meta?.symbol || ""}</p>
              </div>
            </div>
            {v.json?.description && <p className="text-emerald-100/75">{String(v.json.description).slice(0, 400)}</p>}
            <Row k="Program" v={v.program} />
            <Row k="Supply" v={fmt(v.supply, 2)} />
            <Row k="Decimals" v={v.decimals} />
            <Row k="Mint authority" v={v.mintAuthority ? <Acct a={v.mintAuthority} /> : "Revoked"} cls={v.mintAuthority ? "text-red-300" : "text-emerald-400"} />
            <Row k="Freeze authority" v={v.freezeAuthority ? <Acct a={v.freezeAuthority} /> : "Revoked"} cls={v.freezeAuthority ? "text-red-300" : "text-emerald-400"} />
            {v.meta && (
              <>
                <Row k="Name and logo" v={v.meta.isMutable ? "Can still be changed" : "Locked"} cls={v.meta.isMutable ? "text-yellow-300" : "text-emerald-400"} />
                <Row k="Who can change them" v={v.meta.updateAuthority ? <Acct a={v.meta.updateAuthority} /> : "Nobody"} />
                {v.meta.inToken ? <Row k="Stored" v="Inside the token (Token-2022)" /> : <Row k="Royalty" v={`${v.meta.royaltyPct}%`} />}
                {(v.meta.creators || []).map((c) => (
                  <Row key={c.address} k={`Creator${c.verified ? " (verified)" : ""}`} v={<><Acct a={c.address} /> · {c.share}%</>} />
                ))}
              </>
            )}
            {[v.json?.external_url || v.json?.extensions?.website || v.json?.website, v.json?.extensions?.twitter || v.json?.twitter, v.json?.extensions?.telegram || v.json?.telegram, v.meta?.uri].filter(Boolean).map((u) => (
              <CopyText key={u} value={u} className="block text-xs text-emerald-400 hover:text-white truncate">
                {u}
              </CopyText>
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={45}>
        <Field label="Your message" rows={4} value={memo} onChange={(x) => setMemo(x.target.value)} placeholder="Up to 500 characters" maxLength={500} />
        <p className="text-[11px] text-emerald-200/50 text-right">{bytes}/500 bytes</p>
        <RunButton busy={busy === "memo"} disabled={!memo.trim()} onClick={() => run("memo", (s) => sendMemo(connection, wallet, memo, s), "This message will be public on Solana forever. Send it?")}>
          Write it on-chain
        </RunButton>
        <Result state={results.memo} />
        <Note>Costs about 0.00002 SOL. It can never be edited or deleted.</Note>
      </ToolCard>

      <ToolCard n={46}>
        <Pills items={[["address", "An address"], ["pay", "A payment request"]]} value={qr.mode} onChange={(mode) => setQr({ ...qr, mode })} />
        <Field label="Address" value={qr.to} onChange={(x) => setQr({ ...qr, to: x.target.value })} spellCheck={false} placeholder={me ? `Your wallet (${short(me)}), or paste another` : "Wallet or coin address"} />
        {qr.mode === "pay" && (
          <Two>
            <Field label="Amount" value={qr.amount} onChange={(x) => setQr({ ...qr, amount: x.target.value })} placeholder="0.5" inputMode="decimal" />
            <Field label="What for" value={qr.label} onChange={(x) => setQr({ ...qr, label: x.target.value })} placeholder="Shown in the wallet" />
            <Field label="Coin address (blank = SOL)" value={qr.mint} onChange={(x) => setQr({ ...qr, mint: x.target.value })} spellCheck={false} />
          </Two>
        )}
        {qrUrl && (
          <div className="flex flex-col sm:flex-row items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrUrl} alt="QR code" className="w-56 h-56 rounded-2xl bg-white" />
            <div className="space-y-2 min-w-0 text-center sm:text-left">
              <p className="text-xs text-emerald-200/60 break-all">{qrText.slice(0, 160)}</p>
              <a href={qrUrl} download="createcrypto-qr.png" className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-sm px-4 py-2.5 rounded-xl">
                <Download className="w-4 h-4" /> Download PNG
              </a>
            </div>
          </div>
        )}
      </ToolCard>

      <ToolCard n={47}>
        <Field label="Address" value={idAddr} onChange={(x) => setIdAddr(x.target.value)} placeholder="Any Solana address" spellCheck={false} />
        <RunButton busy={id.busy} disabled={!idAddr.trim()} onClick={() => id.go(() => identifyAddress(connection, idAddr))}>
          What is it?
        </RunButton>
        <Result state={id.state} />
        {id.data && (
          <Box tall>
            <p className="text-white font-black text-lg">{id.data.kind}</p>
            <p className="text-emerald-200/70">{id.data.label}</p>
            {id.data.lines.map(([k, val]) => (
              <Row key={k} k={k} v={/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(val) ? <Acct a={val} /> : val} />
            ))}
          </Box>
        )}
      </ToolCard>
    </>
  );
}
