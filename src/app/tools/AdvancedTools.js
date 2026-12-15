"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  PenLine,
  Brush,
  Repeat,
  ShieldX,
  ScanSearch,
  Layers,
  UserSearch,
  ListChecks,
  TrendingUp,
  Flame,
  ArrowLeftRight,
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  MinusCircle,
  ExternalLink,
} from "lucide-react";
import { ToolCard, Field, RunButton, Result, useRunner, useSolPrice, usd, short } from "./ui";
import { getMintMeta, readMetadata, marketInfo } from "./solanaTools";
import {
  updateMetadata,
  currentMetadataJson,
  listDust,
  sweepDust,
  wsolBalance,
  wrapSol,
  unwrapSol,
  listApprovals,
  revokeApprovals,
  inspectTx,
  allPools,
  devWallet,
  bulkCheck,
  launchChecklist,
} from "./advancedEngine";

const num = (v, d = 0) => (Number.isFinite(Number(String(v).replace(/,/g, ""))) && String(v).trim() !== "" ? Number(String(v).replace(/,/g, "")) : d);
const tiny = (n) => (n > 0 && n < 0.01 ? "$" + n.toPrecision(4) : usd(n, 4));
const fmt = (n, d = 4) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");
const Mark = ({ ok }) =>
  ok === null ? <MinusCircle className="w-3.5 h-3.5 text-emerald-200/40 shrink-0" /> : ok ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />;
const Box = ({ children }) => <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px]">{children}</div>;
const Row = ({ k, v, cls = "text-white" }) => (
  <div className="flex justify-between gap-2">
    <span className="text-emerald-200/60">{k}</span>
    <span className={`font-bold text-right break-all ${cls}`}>{v}</span>
  </div>
);
const solscan = (kind, id) => `https://solscan.io/${kind}/${id}`;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error("Couldn't read the image file."));
    r.readAsDataURL(file);
  });
}

export default function AdvancedTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { busy, results, run } = useRunner();
  const solPrice = useSolPrice();
  const me = wallet.publicKey?.toBase58() || "";

  // 28. update metadata
  const [mdCa, setMdCa] = useState("");
  const [md, setMd] = useState({ name: "", symbol: "", description: "", website: "", twitter: "", telegram: "" });
  const [mdLogo, setMdLogo] = useState(null);
  const [mdCurrent, setMdCurrent] = useState(null);
  // 29-31
  const [dust, setDust] = useState(null);
  const [dustSel, setDustSel] = useState({});
  const [wrapAmt, setWrapAmt] = useState("");
  const [wsol, setWsol] = useState(null);
  const [approvals, setApprovals] = useState(null);
  // 32-35
  const [txSig, setTxSig] = useState("");
  const [txInfo, setTxInfo] = useState(null);
  const [poolCa, setPoolCa] = useState("");
  const [pools, setPools] = useState(null);
  const [devCa, setDevCa] = useState("");
  const [dev, setDev] = useState(null);
  const [bulkText, setBulkText] = useState("");
  const [bulk, setBulk] = useState(null);
  // 36-38
  const [pnl, setPnl] = useState({ buySol: "1", entryMcap: "50000", exitMcap: "250000", fee: "1" });
  const [burn, setBurn] = useState({ supply: "1000000000", burn: "100000000", price: "" });
  const [burnCa, setBurnCa] = useState("");
  const [conv, setConv] = useState({ sol: "1", decimals: "6", ui: "1000", supply: "1000000000", mcap: "100000" });
  // 39
  const [clCa, setClCa] = useState("");
  const [checklist, setChecklist] = useState(null);

  // ---- calculators (pure maths on the inputs + live SOL price) ----
  const fee = Math.min(Math.max(num(pnl.fee, 1), 0), 50) / 100;
  const buySol = num(pnl.buySol);
  const entry = num(pnl.entryMcap);
  const exit = num(pnl.exitMcap);
  const multiple = entry > 0 ? exit / entry : 0;
  const outSol = buySol * (1 - fee) * multiple * (1 - fee);
  const profitSol = outSol - buySol;

  const bSupply = num(burn.supply);
  const bBurn = Math.min(num(burn.burn), bSupply);
  const bPrice = num(burn.price);
  const newSupply = bSupply - bBurn;

  const cDec = Math.min(Math.max(Math.round(num(conv.decimals, 6)), 0), 18);
  const cSupply = num(conv.supply);
  const cMcap = num(conv.mcap);

  const selectedDust = (dust || []).filter((d) => dustSel[d.pubkey.toBase58()]);

  return (
    <div className="space-y-3 text-xs">
      {!wallet.publicKey && (
        <p className="bg-[#08130e] border border-yellow-500/30 rounded-xl p-2.5 text-[11px] text-yellow-300 font-bold">
          Connect your wallet to use tools 28–31. The scanners and calculators work without one.
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* 28 */}
        <ToolCard n={28} icon={PenLine} title="Update Name, Ticker & Logo" desc="Change your coin's name, ticker, logo, description or links while its metadata is still unlocked. Leave a field blank to keep it." wide>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Field label="Coin CA" value={mdCa} onChange={(e) => setMdCa(e.target.value)} placeholder="Token mint address" />
            <div className="flex items-end">
              <RunButton
                tone="ghost"
                busy={busy === "mdload"}
                onClick={() =>
                  run("mdload", async () => {
                    const m = await getMintMeta(connection, mdCa);
                    const meta = await readMetadata(connection, m.mint);
                    if (!meta) throw new Error("This token has no metadata account.");
                    const json = await currentMetadataJson(meta.uri);
                    setMdCurrent({ ...meta, image: json?.image || "" });
                    return { text: meta.isMutable ? `Loaded ${meta.name} ($${meta.symbol}). Metadata is unlocked, so it can be updated.` : "This token's metadata is locked forever." };
                  })
                }
              >
                Load Current Details
              </RunButton>
            </div>
            <Field label={`Name${mdCurrent ? ` (now: ${mdCurrent.name})` : ""}`} value={md.name} maxLength={32} onChange={(e) => setMd({ ...md, name: e.target.value })} />
            <Field label={`Ticker${mdCurrent ? ` (now: ${mdCurrent.symbol})` : ""}`} value={md.symbol} maxLength={10} onChange={(e) => setMd({ ...md, symbol: e.target.value.toUpperCase() })} />
            <Field label="Description" value={md.description} onChange={(e) => setMd({ ...md, description: e.target.value })} />
            <label className="block space-y-0.5">
              <span className="text-[10px] text-emerald-200/60">New logo (PNG/JPG, under 3MB)</span>
              <input type="file" accept="image/*" onChange={(e) => setMdLogo(e.target.files?.[0] || null)} className="w-full text-[11px] text-emerald-200/70 file:mr-2 file:rounded-md file:border-0 file:bg-emerald-500 file:px-2 file:py-1 file:font-bold file:text-black" />
            </label>
            <Field label="Website" value={md.website} onChange={(e) => setMd({ ...md, website: e.target.value })} placeholder="https://" />
            <Field label="X / Twitter" value={md.twitter} onChange={(e) => setMd({ ...md, twitter: e.target.value })} placeholder="https://x.com/..." />
            <Field label="Telegram" value={md.telegram} onChange={(e) => setMd({ ...md, telegram: e.target.value })} placeholder="https://t.me/..." />
          </div>
          <RunButton
            busy={busy === "md"}
            onClick={() =>
              run("md", async (status) => {
                if (mdLogo && mdLogo.size > 3 * 1024 * 1024) throw new Error("Logo must be under 3MB.");
                const image = mdLogo ? await readFileAsDataUrl(mdLogo) : "";
                return updateMetadata(connection, wallet, mdCa, { ...md, image }, status);
              })
            }
          >
            Update Metadata
          </RunButton>
          <Result state={results.mdload?.error ? results.mdload : results.md || results.mdload} />
        </ToolCard>

        {/* 29 */}
        <ToolCard n={29} icon={Brush} iconCls="text-yellow-400" title="Dust Sweeper" desc="Burns leftover tiny or dead token balances and closes their accounts, so you get the rent SOL back. You choose what goes.">
          <RunButton
            tone="ghost"
            busy={busy === "dustscan"}
            onClick={() =>
              run("dustscan", async () => {
                if (!me) throw new Error("Connect your wallet first.");
                const list = await listDust(connection, me);
                setDust(list);
                setDustSel(Object.fromEntries(list.filter((d) => d.valueUsd !== null && d.valueUsd < 1).map((d) => [d.pubkey.toBase58(), true])));
                return { text: list.length ? `Found ${list.length} tokens. Worth-under-$1 ones are pre-selected; check the list.` : "No token balances found." };
              })
            }
          >
            Scan My Wallet
          </RunButton>
          {dust?.length > 0 && (
            <div className="max-h-44 overflow-y-auto bg-[#040a07] rounded-lg p-2 space-y-1">
              {dust.map((d) => {
                const id = d.pubkey.toBase58();
                return (
                  <label key={id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                    <input type="checkbox" checked={Boolean(dustSel[id])} onChange={(e) => setDustSel({ ...dustSel, [id]: e.target.checked })} />
                    <span className="text-white font-bold truncate flex-1">{d.symbol}</span>
                    <span className="text-emerald-200/60">{fmt(d.ui, 2)}</span>
                    <span className="text-emerald-300 w-16 text-right">{d.valueUsd === null ? "no price" : usd(d.valueUsd)}</span>
                  </label>
                );
              })}
            </div>
          )}
          {dust?.length > 0 && (
            <RunButton
              tone="red"
              busy={busy === "dust"}
              disabled={!selectedDust.length}
              onClick={() =>
                run(
                  "dust",
                  async (status) => {
                    const out = await sweepDust(connection, wallet, selectedDust, status);
                    setDust(null);
                    return out;
                  },
                  `Burn ${selectedDust.length} token balances forever and close their accounts? This can't be undone.`
                )
              }
            >
              Burn & Close {selectedDust.length} Selected
            </RunButton>
          )}
          <Result state={results.dust || results.dustscan} />
        </ToolCard>

        {/* 30 */}
        <ToolCard n={30} icon={Repeat} title="Wrap / Unwrap SOL" desc="Convert SOL to wSOL (needed by some DEX tools), or turn stuck wSOL back into normal SOL.">
          <Field label="SOL to wrap" value={wrapAmt} onChange={(e) => setWrapAmt(e.target.value)} placeholder="0.1" inputMode="decimal" />
          <div className="grid grid-cols-2 gap-2">
            <RunButton busy={busy === "wrap"} onClick={() => run("wrap", (s) => wrapSol(connection, wallet, wrapAmt, s))}>
              Wrap SOL
            </RunButton>
            <RunButton tone="ghost" busy={busy === "unwrap"} onClick={() => run("unwrap", (s) => unwrapSol(connection, wallet, s))}>
              Unwrap All wSOL
            </RunButton>
          </div>
          <button
            type="button"
            className="text-[10px] text-emerald-400 hover:text-white font-bold"
            onClick={async () => (wallet.publicKey ? setWsol(await wsolBalance(connection, wallet.publicKey).catch(() => null)) : setWsol({ none: true }))}
          >
            Check my wSOL balance{wsol?.none ? ": connect your wallet first" : wsol ? `: ${wsol.sol} wSOL` : ""}
          </button>
          <Result state={results.wrap || results.unwrap} />
        </ToolCard>

        {/* 31 */}
        <ToolCard n={31} icon={ShieldX} iconCls="text-red-400" title="Token Approval Revoker" desc="Finds apps you've allowed to move your tokens (delegate approvals) and cancels them. A key safety step after using unknown sites.">
          <RunButton
            tone="ghost"
            busy={busy === "apscan"}
            onClick={() =>
              run("apscan", async () => {
                if (!me) throw new Error("Connect your wallet first.");
                const list = await listApprovals(connection, me);
                setApprovals(list);
                return { text: list.length ? `${list.length} active approvals found.` : "No approvals found. No app can move your tokens." };
              })
            }
          >
            Scan Approvals
          </RunButton>
          {approvals?.length > 0 && (
            <Box>
              {approvals.map((a) => (
                <Row key={a.pubkey.toBase58()} k={a.symbol} v={`${fmt(a.delegatedUi, 2)} → ${short(a.delegate)}`} cls="text-red-300" />
              ))}
            </Box>
          )}
          {approvals?.length > 0 && (
            <RunButton tone="red" busy={busy === "revoke"} onClick={() => run("revoke", async (s) => { const out = await revokeApprovals(connection, wallet, s); setApprovals(null); return out; })}>
              Revoke All Approvals
            </RunButton>
          )}
          <Result state={results.revoke || results.apscan} />
        </ToolCard>

        {/* 32 */}
        <ToolCard n={32} icon={ScanSearch} title="Transaction Inspector" desc="Paste any transaction signature or Solscan link to see exactly what it did: SOL and token moves, fee and programs used.">
          <Field value={txSig} onChange={(e) => setTxSig(e.target.value)} placeholder="Signature or solscan.io/tx/... link" />
          <RunButton busy={busy === "tx"} onClick={() => run("tx", async () => { setTxInfo(await inspectTx(connection, txSig)); return { text: "Decoded." }; })}>
            Inspect Transaction
          </RunButton>
          {results.tx?.error && <Result state={results.tx} />}
          {txInfo && (
            <Box>
              <Row k="Status" v={txInfo.ok ? "Success" : `Failed ${txInfo.err}`} cls={txInfo.ok ? "text-emerald-400" : "text-red-400"} />
              <Row k="Time" v={txInfo.time ? txInfo.time.toLocaleString() : "—"} />
              <Row k="Signer" v={short(txInfo.signer)} />
              <Row k="Network fee" v={`${txInfo.feeSol} SOL`} />
              {txInfo.solChanges.slice(0, 6).map((c) => (
                <Row key={c.account} k={`SOL ${short(c.account)}`} v={`${c.sol > 0 ? "+" : ""}${fmt(c.sol, 6)}`} cls={c.sol > 0 ? "text-emerald-400" : "text-red-300"} />
              ))}
              {txInfo.tokenChanges.slice(0, 8).map((t) => (
                <Row key={t.owner + t.mint} k={`${t.symbol} ${short(t.owner)}`} v={`${t.delta > 0 ? "+" : ""}${fmt(t.delta, 4)}`} cls={t.delta > 0 ? "text-emerald-400" : "text-red-300"} />
              ))}
              <p className="text-emerald-200/50">Programs: {txInfo.programs.map((p) => (p.length > 20 ? short(p) : p)).join(", ")}</p>
              <a href={solscan("tx", txInfo.sig)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-400 hover:text-white">
                Open on Solscan <ExternalLink className="w-3 h-3" />
              </a>
            </Box>
          )}
        </ToolCard>

        {/* 33 */}
        <ToolCard n={33} icon={Layers} title="All Pools Finder" desc="Every trading pool for a token across Solana DEXes, with liquidity and 24h volume. Spots split or fake pools.">
          <Field value={poolCa} onChange={(e) => setPoolCa(e.target.value)} placeholder="Token CA" />
          <RunButton busy={busy === "pools"} onClick={() => run("pools", async () => { const p = await allPools(poolCa); setPools(p); return { text: p.length ? `${p.length} pools found.` : "No pools found for this token yet." }; })}>
            Find Pools
          </RunButton>
          {results.pools?.error && <Result state={results.pools} />}
          {pools?.length > 0 && (
            <div className="bg-[#040a07] rounded-lg p-2 space-y-1.5 max-h-52 overflow-y-auto text-[11px]">
              {pools.map((p) => (
                <a key={p.pair} href={p.url} target="_blank" rel="noreferrer" className="block hover:bg-emerald-950/50 rounded p-1">
                  <div className="flex justify-between">
                    <span className="text-white font-bold capitalize">{p.dex} <span className="text-emerald-200/50">/{p.quote}</span></span>
                    <span className="text-emerald-300 font-bold">{usd(p.liquidityUsd, 0)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-200/50">
                    <span>{short(p.pair)}</span>
                    <span>Vol 24h {usd(p.volume24, 0)}</span>
                  </div>
                </a>
              ))}
            </div>
          )}
        </ToolCard>

        {/* 34 */}
        <ToolCard n={34} icon={UserSearch} title="Dev Wallet Finder" desc="Finds the wallet that created a token, when, and how much of the supply it still holds. Works for coins with under ~8,000 transactions.">
          <Field value={devCa} onChange={(e) => setDevCa(e.target.value)} placeholder="Token CA" />
          <RunButton busy={busy === "dev"} onClick={() => run("dev", async (s) => { setDev(await devWallet(connection, devCa, s)); return { text: "Creator found." }; })}>
            Find Creator
          </RunButton>
          {(results.dev?.error || results.dev?.status) && <Result state={results.dev} />}
          {dev && (
            <Box>
              <Row k="Creator" v={<a className="text-emerald-400 hover:text-white" href={solscan("account", dev.creator)} target="_blank" rel="noreferrer">{short(dev.creator)}</a>} />
              <Row k="Created" v={dev.createdAt ? dev.createdAt.toLocaleString() : "—"} />
              <Row k="Dev still holds" v={`${dev.held} (${dev.heldPct.toFixed(2)}%)`} cls={dev.heldPct > 10 ? "text-yellow-300" : "text-emerald-400"} />
              <Row k="Dev SOL balance" v={`${fmt(dev.sol, 3)} SOL`} />
              <Row k="Mint authority" v={dev.mintAuthority ? short(dev.mintAuthority) : "Revoked"} cls={dev.mintAuthority ? "text-red-300" : "text-emerald-400"} />
            </Box>
          )}
        </ToolCard>

        {/* 35 */}
        <ToolCard n={35} icon={ListChecks} title="Bulk Token Checker" desc="Check up to 25 tokens at once: authorities, liquidity and market cap side by side.">
          <Field rows={4} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder="One CA per line (or separated by spaces)" />
          <RunButton busy={busy === "bulk"} onClick={() => run("bulk", async () => { setBulk(await bulkCheck(connection, bulkText)); return { text: "Checked." }; })}>
            Check All
          </RunButton>
          {results.bulk?.error && <Result state={results.bulk} />}
          {bulk && (
            <div className="bg-[#040a07] rounded-lg p-2 max-h-56 overflow-auto">
              <table className="w-full text-[10.5px]">
                <thead className="text-emerald-200/50">
                  <tr>
                    <th className="text-left">Token</th>
                    <th>Mint</th>
                    <th>Freeze</th>
                    <th className="text-right">Liq.</th>
                    <th className="text-right">MCap</th>
                  </tr>
                </thead>
                <tbody>
                  {bulk.map((b) => (
                    <tr key={b.mint} className="border-t border-emerald-900/40">
                      <td className="text-white font-bold py-1">{b.symbol || short(b.mint)}</td>
                      {b.error ? (
                        <td colSpan={4} className="text-red-300 text-center">{b.error}</td>
                      ) : (
                        <>
                          <td className="text-center"><span className="inline-flex"><Mark ok={b.mintRevoked} /></span></td>
                          <td className="text-center"><span className="inline-flex"><Mark ok={b.freezeRevoked} /></span></td>
                          <td className="text-right text-emerald-200">{b.liquidityUsd === null ? "—" : usd(b.liquidityUsd, 0)}</td>
                          <td className="text-right text-emerald-200">{b.marketCap === null ? "—" : usd(b.marketCap, 0)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ToolCard>

        {/* 36 */}
        <ToolCard n={36} icon={TrendingUp} title="Trade Profit Calculator" desc="What a buy is worth if the market cap moves from your entry to a target, after DEX fees on the buy and the sell.">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Buy (SOL)" value={pnl.buySol} onChange={(e) => setPnl({ ...pnl, buySol: e.target.value })} inputMode="decimal" />
            <Field label="Fee per trade %" value={pnl.fee} onChange={(e) => setPnl({ ...pnl, fee: e.target.value })} inputMode="decimal" />
            <Field label="Entry market cap $" value={pnl.entryMcap} onChange={(e) => setPnl({ ...pnl, entryMcap: e.target.value })} inputMode="decimal" />
            <Field label="Exit market cap $" value={pnl.exitMcap} onChange={(e) => setPnl({ ...pnl, exitMcap: e.target.value })} inputMode="decimal" />
          </div>
          <Box>
            <Row k="Price multiple" v={`${fmt(multiple, 2)}x`} />
            <Row k="You'd get back" v={`${fmt(outSol, 4)} SOL${solPrice ? ` (${usd(outSol * solPrice)})` : ""}`} />
            <Row k="Profit / loss" v={`${profitSol >= 0 ? "+" : ""}${fmt(profitSol, 4)} SOL${solPrice ? ` (${usd(profitSol * solPrice)})` : ""}`} cls={profitSol >= 0 ? "text-emerald-400" : "text-red-400"} />
            <Row k="Return" v={buySol > 0 ? `${profitSol >= 0 ? "+" : ""}${fmt((profitSol / buySol) * 100, 1)}%` : "—"} cls={profitSol >= 0 ? "text-emerald-400" : "text-red-400"} />
            <p className="text-emerald-200/40 text-[10px]">Ignores price impact: big buys in small pools get less. Use tool 18 for that.</p>
          </Box>
        </ToolCard>

        {/* 37 */}
        <ToolCard n={37} icon={Flame} iconCls="text-red-400" title="Burn Impact Calculator" desc="What burning tokens does to supply and market cap. Load a live coin or type your own numbers.">
          <div className="flex gap-2">
            <input value={burnCa} onChange={(e) => setBurnCa(e.target.value)} placeholder="Token CA (optional)" className="flex-1 min-w-0 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-white outline-none" />
            <button
              type="button"
              disabled={busy === "burnload"}
              onClick={() =>
                run("burnload", async () => {
                  const [m, mk] = await Promise.all([getMintMeta(connection, burnCa), marketInfo(burnCa).catch(() => null)]);
                  setBurn((b) => ({ ...b, supply: String(m.supply), price: mk?.priceUsd ? String(mk.priceUsd) : b.price }));
                  return { text: `Loaded live supply${mk ? " and price" : ""}.` };
                })
              }
              className="px-2.5 rounded-lg bg-emerald-500 text-black font-black text-[11px] disabled:opacity-60"
            >
              Load
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Supply" value={burn.supply} onChange={(e) => setBurn({ ...burn, supply: e.target.value })} />
            <Field label="Burn" value={burn.burn} onChange={(e) => setBurn({ ...burn, burn: e.target.value })} />
            <Field label="Price $" value={burn.price} onChange={(e) => setBurn({ ...burn, price: e.target.value })} placeholder="optional" />
          </div>
          <Box>
            <Row k="Share of supply burned" v={bSupply > 0 ? `${fmt((bBurn / bSupply) * 100, 2)}%` : "—"} />
            <Row k="New supply" v={fmt(newSupply, 0)} />
            {bPrice > 0 && <Row k="Market cap before → after" v={`${usd(bSupply * bPrice, 0)} → ${usd(newSupply * bPrice, 0)}`} />}
            <p className="text-emerald-200/40 text-[10px]">Burning doesn't move the pool price by itself; buyers decide that. It does lower market cap at the same price, and shows commitment.</p>
          </Box>
          {(results.burnload?.error || results.burnload?.text) && <Result state={results.burnload} />}
        </ToolCard>

        {/* 38 */}
        <ToolCard n={38} icon={ArrowLeftRight} title="Unit Converter" desc="SOL ↔ lamports ↔ USD at the live price, token amounts ↔ raw on-chain units, and market cap ↔ price.">
          <div className="grid grid-cols-2 gap-2">
            <Field label="SOL" value={conv.sol} onChange={(e) => setConv({ ...conv, sol: e.target.value })} inputMode="decimal" />
            <Box>
              <Row k="Lamports" v={fmt(num(conv.sol) * 1e9, 0)} />
              <Row k="USD" v={solPrice ? usd(num(conv.sol) * solPrice) : "loading..."} />
            </Box>
            <Field label="Token amount" value={conv.ui} onChange={(e) => setConv({ ...conv, ui: e.target.value })} />
            <Field label="Decimals" value={conv.decimals} onChange={(e) => setConv({ ...conv, decimals: e.target.value })} />
          </div>
          <Box>
            <Row k="Raw on-chain units" v={(() => { try { const s = String(conv.ui).replace(/,/g, "").trim(); const [w, f = ""] = s.split("."); return (BigInt(w || "0") * 10n ** BigInt(cDec) + BigInt((f + "0".repeat(cDec)).slice(0, cDec) || "0")).toLocaleString("en-US"); } catch { return "—"; } })()} />
          </Box>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Supply" value={conv.supply} onChange={(e) => setConv({ ...conv, supply: e.target.value })} />
            <Field label="Market cap $" value={conv.mcap} onChange={(e) => setConv({ ...conv, mcap: e.target.value })} />
          </div>
          <Box>
            <Row k="Price per token" v={cSupply > 0 ? tiny(cMcap / cSupply) : "—"} />
            {solPrice > 0 && cSupply > 0 && <Row k="In SOL" v={`${(cMcap / cSupply / solPrice).toPrecision(4)} SOL`} />}
          </Box>
        </ToolCard>

        {/* 39 */}
        <ToolCard n={39} icon={ClipboardCheck} title="Live Launch Checklist" desc="Checks your live coin against everything buyers look for, and tells you which tool fixes each gap.">
          <Field value={clCa} onChange={(e) => setClCa(e.target.value)} placeholder="Your coin's CA" />
          <RunButton busy={busy === "cl"} onClick={() => run("cl", async () => { const c = await launchChecklist(connection, clCa); setChecklist(c); const done = c.filter((x) => x.ok).length; return { text: `${done} of ${c.length} done.` }; })}>
            Run Checklist
          </RunButton>
          {results.cl?.error && <Result state={results.cl} />}
          {checklist && (
            <ul className="bg-[#040a07] rounded-lg p-2.5 space-y-1">
              {checklist.map((c) => (
                <li key={c.label} className="flex items-start gap-1.5 text-[11px]">
                  <Mark ok={c.ok} />
                  <span>
                    <b className="text-white">{c.label}</b> <span className="text-emerald-200/60">— {c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ToolCard>
      </div>
    </div>
  );
}
