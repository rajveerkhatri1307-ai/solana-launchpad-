"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PieChart, Radar, Wallet, Activity, FileSearch, MessageSquare, QrCode, Fingerprint, ExternalLink, Download } from "lucide-react";
import QRCode from "qrcode";
import { ToolCard, Field, RunButton, Result, useRunner, useSolPrice, usd, short } from "./ui";
import { downloadText } from "./solanaTools";
import { holderDistribution, earlyBuyers, multiBalance, networkStatus, metadataView, sendMemo, identifyAddress } from "./proEngine";

const fmt = (n, d = 2) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");
const Box = ({ children }) => <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px]">{children}</div>;
const Row = ({ k, v, cls = "text-white" }) => (
  <div className="flex justify-between gap-2">
    <span className="text-emerald-200/60 shrink-0">{k}</span>
    <span className={`font-bold text-right break-all ${cls}`}>{v}</span>
  </div>
);
const Bar = ({ pct, cls = "bg-emerald-500" }) => (
  <div className="h-1.5 bg-emerald-950 rounded-full overflow-hidden">
    <div className={`h-full ${cls}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
  </div>
);
const acct = (a) => (
  <a href={`https://solscan.io/account/${a}`} target="_blank" rel="noreferrer" className="text-emerald-400 hover:text-white">
    {short(a)}
  </a>
);

export default function ProUtilityTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { busy, results, run } = useRunner();
  const solPrice = useSolPrice();
  const me = wallet.publicKey?.toBase58() || "";

  const [distCa, setDistCa] = useState("");
  const [dist, setDist] = useState(null);
  const [ebCa, setEbCa] = useState("");
  const [eb, setEb] = useState(null);
  const [mbList, setMbList] = useState("");
  const [mbMint, setMbMint] = useState("");
  const [mb, setMb] = useState(null);
  const [net, setNet] = useState(null);
  const [mvCa, setMvCa] = useState("");
  const [mv, setMv] = useState(null);
  const [memo, setMemo] = useState("");
  const [qr, setQr] = useState({ mode: "address", to: "", amount: "", mint: "", label: "" });
  const [qrUrl, setQrUrl] = useState("");
  const [idAddr, setIdAddr] = useState("");
  const [idOut, setIdOut] = useState(null);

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
    QRCode.toDataURL(qrText, { width: 512, margin: 2, color: { dark: "#04120cff", light: "#ffffffff" } })
      .then(setQrUrl)
      .catch(() => setQrUrl(""));
  }, [qrText]);

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* 40 */}
        <ToolCard n={40} icon={PieChart} title="Holder Distribution" desc="How a token's supply is spread: whales, dolphins, fish and shrimp, plus how much pools and programs hold.">
          <Field value={distCa} onChange={(e) => setDistCa(e.target.value)} placeholder="Token CA" />
          <RunButton busy={busy === "dist"} onClick={() => run("dist", async () => { setDist(await holderDistribution(connection, distCa)); return { text: "Done." }; })}>
            Analyze Holders
          </RunButton>
          {results.dist?.error && <Result state={results.dist} />}
          {dist && (
            <Box>
              <Row k="Wallet holders" v={fmt(dist.holders, 0)} />
              <Row k="Top 10 wallets" v={`${fmt(dist.top10, 1)}%`} cls={dist.top10 > 30 ? "text-yellow-300" : "text-emerald-400"} />
              <Row k="Top 50 wallets" v={`${fmt(dist.top50, 1)}%`} />
              <Row k={`Pools & programs (${dist.programCount})`} v={`${fmt(dist.programHeld, 1)}%`} />
              <div className="pt-1 space-y-1.5">
                {dist.buckets.map((b) => (
                  <div key={b.label}>
                    <div className="flex justify-between text-emerald-200/70">
                      <span>{b.label} · {fmt(b.count, 0)}</span>
                      <span className="text-white font-bold">{fmt(b.pct, 1)}%</span>
                    </div>
                    <Bar pct={b.pct} />
                  </div>
                ))}
              </div>
            </Box>
          )}
        </ToolCard>

        {/* 41 */}
        <ToolCard n={41} icon={Radar} iconCls="text-red-400" title="Early Buyers & Bundle Scanner" desc="The first wallets to buy after launch, how much they took, whether they bought in the launch block (a bundle sign) and what they still hold.">
          <Field value={ebCa} onChange={(e) => setEbCa(e.target.value)} placeholder="Token CA (coins under ~8,000 transactions)" />
          <RunButton busy={busy === "eb"} onClick={() => run("eb", async (s) => { setEb(await earlyBuyers(connection, ebCa, s)); return { text: "Scan complete." }; })}>
            Scan Launch
          </RunButton>
          {(results.eb?.error || results.eb?.status) && <Result state={results.eb} />}
          {eb && (
            <Box>
              <Row k="Creator" v={acct(eb.creator)} />
              <Row k="Bought in launch block" v={`${eb.bundledCount} wallets · ${fmt(eb.bundledPct, 1)}%`} cls={eb.bundledPct > 10 ? "text-red-400" : eb.bundledCount ? "text-yellow-300" : "text-emerald-400"} />
              <Row k="Early buyers still hold" v={`${fmt(eb.stillHeldPct, 1)}%`} />
              {eb.buyers.length === 0 && <p className="text-emerald-200/60">No buys found in the first transactions.</p>}
              <div className="max-h-48 overflow-y-auto space-y-0.5 pt-1">
                {eb.buyers.map((b) => (
                  <div key={b.wallet} className="flex justify-between gap-2">
                    <span>
                      {acct(b.wallet)} <span className="text-emerald-200/50">+{b.seconds}s</span> {b.sameBlock && <span className="text-red-300 font-bold">bundle</span>}
                    </span>
                    <span className="text-white">
                      {fmt(b.boughtPct, 2)}% → <span className={b.holdsPct > 0 ? "text-yellow-300" : "text-emerald-200/60"}>{fmt(b.holdsPct, 2)}%</span>
                    </span>
                  </div>
                ))}
              </div>
            </Box>
          )}
        </ToolCard>

        {/* 42 */}
        <ToolCard n={42} icon={Wallet} title="Multi-Wallet Balance Checker" desc="SOL and (optionally) one token's balance for up to 200 wallets at once. Download as CSV.">
          <Field rows={4} value={mbList} onChange={(e) => setMbList(e.target.value)} placeholder="One wallet per line" />
          <Field value={mbMint} onChange={(e) => setMbMint(e.target.value)} placeholder="Token CA (optional)" />
          <RunButton busy={busy === "mb"} onClick={() => run("mb", async () => { setMb(await multiBalance(connection, mbList, mbMint)); return { text: "Checked." }; })}>
            Check Balances
          </RunButton>
          {results.mb?.error && <Result state={results.mb} />}
          {mb && (
            <Box>
              <Row k="Total SOL" v={`${fmt(mb.totalSol, 4)}${solPrice ? ` (${usd(mb.totalSol * solPrice)})` : ""}`} />
              {mb.totalTokens !== null && <Row k="Total tokens" v={fmt(mb.totalTokens, 2)} />}
              <div className="max-h-40 overflow-y-auto pt-1 space-y-0.5">
                {mb.rows.map((r) => (
                  <div key={r.wallet} className="flex justify-between">
                    {acct(r.wallet)}
                    <span className="text-white">
                      {fmt(r.sol, 4)} SOL{r.tokens !== null ? ` · ${fmt(r.tokens, 2)}` : ""}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => downloadText("balances.csv", ["wallet,sol" + (mb.totalTokens !== null ? ",tokens" : ""), ...mb.rows.map((r) => `${r.wallet},${r.sol}${r.tokens !== null ? `,${r.tokens}` : ""}`)].join("\n"))}
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-white font-bold pt-1"
              >
                <Download className="w-3 h-3" /> Download CSV
              </button>
            </Box>
          )}
        </ToolCard>

        {/* 43 */}
        <ToolCard n={43} icon={Activity} iconCls="text-yellow-400" title="Network & Priority Fee Monitor" desc="Live Solana speed, epoch progress and what priority fee gets a transaction through right now.">
          <RunButton busy={busy === "net"} onClick={() => run("net", async () => { setNet(await networkStatus(connection)); return { text: `Updated ${new Date().toLocaleTimeString()}.` }; })}>
            Check Network Now
          </RunButton>
          {results.net?.error && <Result state={results.net} />}
          {net && (
            <Box>
              <Row k="Transactions / second" v={fmt(net.tps, 0)} />
              <Row k="Block time" v={net.slotTime ? `${fmt(net.slotTime * 1000, 0)} ms` : "—"} />
              <Row k="Slot" v={fmt(net.slot, 0)} />
              <Row k={`Epoch ${net.epoch ?? ""}`} v={net.epochPct !== null ? `${fmt(net.epochPct, 1)}% · ${fmt(net.epochHoursLeft, 1)}h left` : "—"} />
              {net.epochPct !== null && <Bar pct={net.epochPct} cls="bg-yellow-400" />}
              <p className="text-emerald-200/50 pt-1">Priority fee (micro-lamports per compute unit) · cost of a typical swap:</p>
              <Row k="Low" v={`${fmt(net.fees.low, 0)} · ${net.fees.lowSol.toFixed(6)} SOL`} />
              <Row k="Medium" v={`${fmt(net.fees.med, 0)} · ${net.fees.medSol.toFixed(6)} SOL`} cls="text-emerald-400" />
              <Row k="High" v={`${fmt(net.fees.high, 0)} · ${net.fees.highSol.toFixed(6)} SOL`} cls="text-yellow-300" />
              <p className="text-emerald-200/40 text-[10px]">{net.fees.source}. Typical swap = 200k compute units.</p>
            </Box>
          )}
        </ToolCard>

        {/* 44 */}
        <ToolCard n={44} icon={FileSearch} title="Token Metadata Viewer" desc="Everything stored about a token: name, logo, description, links, authorities, royalties and creators.">
          <Field value={mvCa} onChange={(e) => setMvCa(e.target.value)} placeholder="Token CA" />
          <RunButton busy={busy === "mv"} onClick={() => run("mv", async () => { setMv(await metadataView(connection, mvCa)); return { text: "Loaded." }; })}>
            View Metadata
          </RunButton>
          {results.mv?.error && <Result state={results.mv} />}
          {mv && (
            <Box>
              <div className="flex items-center gap-2 pb-1">
                {mv.json?.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mv.json.image} alt="" className="w-10 h-10 rounded-lg object-cover bg-black" onError={(e) => (e.currentTarget.style.display = "none")} />
                )}
                <div>
                  <p className="text-white font-black">{mv.meta?.name || "No name"}</p>
                  <p className="text-emerald-400 font-bold">${mv.meta?.symbol || "?"}</p>
                </div>
              </div>
              {mv.json?.description && <p className="text-emerald-100/70">{String(mv.json.description).slice(0, 220)}</p>}
              <Row k="Program" v={mv.program} />
              <Row k="Supply" v={fmt(mv.supply, 2)} />
              <Row k="Decimals" v={mv.decimals} />
              <Row k="Mint authority" v={mv.mintAuthority ? short(mv.mintAuthority) : "Revoked"} cls={mv.mintAuthority ? "text-red-300" : "text-emerald-400"} />
              <Row k="Freeze authority" v={mv.freezeAuthority ? short(mv.freezeAuthority) : "Revoked"} cls={mv.freezeAuthority ? "text-red-300" : "text-emerald-400"} />
              {mv.meta && (
                <>
                  <Row k="Metadata" v={mv.meta.isMutable ? "Changeable" : "Locked"} cls={mv.meta.isMutable ? "text-yellow-300" : "text-emerald-400"} />
                  <Row k="Update authority" v={acct(mv.meta.updateAuthority)} />
                  <Row k="Royalty" v={`${mv.meta.royaltyPct}%`} />
                  {mv.meta.creators.map((c) => (
                    <Row key={c.address} k={`Creator ${c.verified ? "(verified)" : ""}`} v={<>{acct(c.address)} · {c.share}%</>} />
                  ))}
                </>
              )}
              {[mv.json?.external_url || mv.json?.extensions?.website, mv.json?.extensions?.twitter, mv.json?.extensions?.telegram, mv.meta?.uri].filter(Boolean).map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-emerald-400 hover:text-white truncate">
                  <ExternalLink className="w-3 h-3 shrink-0" /> <span className="truncate">{u}</span>
                </a>
              ))}
            </Box>
          )}
        </ToolCard>

        {/* 45 */}
        <ToolCard n={45} icon={MessageSquare} title="On-Chain Message" desc="Write a permanent, public message on Solana signed by your wallet: launch announcements, proof of ownership, or a note to your holders. Costs about 0.00002 SOL.">
          <Field rows={3} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Your message (up to 500 characters)" maxLength={500} />
          <p className="text-[10px] text-emerald-200/50 text-right">{new TextEncoder().encode(memo).length}/500 bytes</p>
          <RunButton busy={busy === "memo"} onClick={() => run("memo", (s) => sendMemo(connection, wallet, memo, s), "This message will be public on Solana forever. Send it?")}>
            Write On-Chain
          </RunButton>
          <Result state={results.memo} />
        </ToolCard>

        {/* 46 */}
        <ToolCard n={46} icon={QrCode} title="QR Code Maker" desc="A QR code for your wallet or coin, or a Solana Pay request that opens a ready-to-approve payment in Phantom and Solflare.">
          <div className="grid grid-cols-2 gap-1">
            {[
              ["address", "Address"],
              ["pay", "Payment request"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setQr({ ...qr, mode: id })}
                className={`py-1 rounded-lg font-black text-[11px] ${qr.mode === id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <Field value={qr.to} onChange={(e) => setQr({ ...qr, to: e.target.value })} placeholder={me ? `Address (blank = your wallet ${short(me)})` : "Wallet or token address"} />
          {qr.mode === "pay" && (
            <div className="grid grid-cols-2 gap-2">
              <Field value={qr.amount} onChange={(e) => setQr({ ...qr, amount: e.target.value })} placeholder="Amount" inputMode="decimal" />
              <Field value={qr.label} onChange={(e) => setQr({ ...qr, label: e.target.value })} placeholder="Label" />
              <div className="col-span-2">
                <Field value={qr.mint} onChange={(e) => setQr({ ...qr, mint: e.target.value })} placeholder="Token CA to pay in (blank = SOL)" />
              </div>
            </div>
          )}
          {qrUrl && (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt="QR code" className="w-28 h-28 rounded-lg bg-white" />
              <div className="space-y-1.5 min-w-0">
                <p className="text-[10px] text-emerald-200/60 break-all">{qrText.slice(0, 120)}</p>
                <a href={qrUrl} download="pumproyal-qr.png" className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-2.5 py-1 rounded-lg">
                  <Download className="w-3 h-3" /> Download PNG
                </a>
              </div>
            </div>
          )}
        </ToolCard>

        {/* 47 */}
        <ToolCard n={47} icon={Fingerprint} title="Address Identifier" desc="Paste any Solana address to learn what it is: a wallet, token, token account, pool, program or unused address.">
          <Field value={idAddr} onChange={(e) => setIdAddr(e.target.value)} placeholder="Any Solana address" />
          <RunButton busy={busy === "id"} onClick={() => run("id", async () => { setIdOut(await identifyAddress(connection, idAddr)); return { text: "Identified." }; })}>
            Identify
          </RunButton>
          {results.id?.error && <Result state={results.id} />}
          {idOut && (
            <Box>
              <p className="text-white font-black text-[12px]">{idOut.kind}</p>
              <p className="text-emerald-200/70">{idOut.label}</p>
              {idOut.lines.map(([k, v]) => (
                <Row key={k} k={k} v={/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) ? acct(v) : v} />
              ))}
              <a href={`https://solscan.io/account/${idAddr.trim()}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-400 hover:text-white pt-1">
                Open on Solscan <ExternalLink className="w-3 h-3" />
              </a>
            </Box>
          )}
        </ToolCard>
      </div>
    </div>
  );
}
