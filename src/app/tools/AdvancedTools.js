"use client";

import CopyText from "../CopyText";
import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ToolCard, ToolLink, CoinField, Field, RunButton, Result, Box, Row, Two, Stats, Checks, Mark, Note, Acct, useRunner, useTask, useTools, useGiven, useSolPrice, usd, short, fmt, price, num, capText } from "./ui";
import { getMintMeta, readCoinMetadata, token2022Note, marketInfo } from "./solanaTools";
import { updateMetadata, currentMetadataJson, listDust, sweepDust, wsolBalance, wrapSol, unwrapSol, listApprovals, revokeApprovals, inspectTx, allPools, devWallet, bulkCheck, launchChecklist } from "./advancedEngine";
import { tradeProfit, burnImpact, rawUnits } from "./calc";

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error("Couldn't read the image file."));
    r.readAsDataURL(file);
  });
}
const date = (d) => (d ? new Date(d).toLocaleString() : "—");

export default function AdvancedTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { coin: ca } = useTools();
  const { busy, results, run } = useRunner();
  const solPrice = useSolPrice();
  const me = wallet.publicKey?.toBase58() || "";

  // 28
  const [md, setMd] = useState({ name: "", symbol: "", description: "", website: "", twitter: "", telegram: "" });
  const [mdLogo, setMdLogo] = useState(null);
  const [mdNow, setMdNow] = useState(null);
  const put = (k, f = (x) => x) => (e) => setMd({ ...md, [k]: f(e.target.value) });
  // 29-31
  const [dust, setDust] = useState(null);
  const [dustSel, setDustSel] = useState({});
  const [wrapAmt, setWrapAmt] = useState("");
  const [wsol, setWsol] = useState(null);
  const [approvals, setApprovals] = useState(null);
  // 32-35, 39
  const [txSig, setTxSig] = useState("");
  useGiven(32, setTxSig);
  const tx = useTask();
  const pools = useTask();
  const dev = useTask();
  const [bulkText, setBulkText] = useState("");
  const bulk = useTask();
  const list = useTask();
  // 36-38
  const [pnl, setPnl] = useState({ buySol: "1", entry: "50000", exit: "250000", fee: "1" });
  const [burn, setBurn] = useState({ supply: "1000000000", burn: "100000000", price: "" });
  const [conv, setConv] = useState({ sol: "1", decimals: "6", ui: "1000", supply: "1000000000", mcap: "100000" });

  const p = tradeProfit({ buySol: num(pnl.buySol), entry: num(pnl.entry), exit: num(pnl.exit), fee: num(pnl.fee, 1) });
  const b = burnImpact({ supply: num(burn.supply), burn: num(burn.burn), price: num(burn.price) });
  const cDec = Math.min(Math.max(Math.round(num(conv.decimals, 6)), 0), 18);
  const units = rawUnits(conv.ui, cDec);
  const each = num(conv.supply) > 0 ? num(conv.mcap) / num(conv.supply) : 0;
  const chosen = (dust || []).filter((d) => dustSel[d.pubkey.toBase58()]);
  const t = tx.data;
  const d = dev.data;

  return (
    <>
      <ToolCard n={28}>
        <CoinField label="Your coin" />
        <RunButton
          tone="ghost"
          busy={busy === "mdload"}
          disabled={!ca}
          onClick={() =>
            run("mdload", async () => {
              const m = await getMintMeta(connection, ca);
              const meta = await readCoinMetadata(connection, m.mint);
              if (!meta) throw new Error("This coin has no name and logo record on Solana.");
              const json = await currentMetadataJson(meta.uri, ca);
              if (meta.kind === "token2022") {
                setMdNow({ ...meta, image: json?.image || "" });
                return { text: token2022Note(meta) };
              }
              setMdNow({ ...meta, image: json?.image || "" });
              return { text: meta.isMutable ? `${meta.name} (${meta.symbol}) can still be changed.` : "This coin's details are locked forever: nobody can change them." };
            })
          }
        >
          Load what it says now
        </RunButton>
        <Result state={results.mdload} />
        <p className="text-xs text-emerald-200/60">Fill in only what should change. Blank boxes stay as they are.</p>
        <Two>
          <Field label={`Name${mdNow ? ` (now: ${mdNow.name})` : ""}`} value={md.name} maxLength={32} onChange={put("name")} />
          <Field label={`Ticker${mdNow ? ` (now: ${mdNow.symbol})` : ""}`} value={md.symbol} maxLength={10} onChange={put("symbol", (x) => x.toUpperCase())} />
          <Field label="Website" value={md.website} onChange={put("website")} placeholder="https://" />
          <Field label="X / Twitter" value={md.twitter} onChange={put("twitter")} placeholder="https://x.com/..." />
          <Field label="Telegram" value={md.telegram} onChange={put("telegram")} placeholder="https://t.me/..." />
          <label className="block space-y-1">
            <span className="text-xs font-bold text-emerald-200/70">New logo (PNG or JPG, under 3 MB)</span>
            <input type="file" accept="image/*" onChange={(e) => setMdLogo(e.target.files?.[0] || null)} className="w-full text-xs text-emerald-200/70 file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-500 file:px-3 file:py-2 file:font-bold file:text-black" />
          </label>
        </Two>
        <Field label="Description" rows={3} value={md.description} onChange={put("description")} />
        <RunButton
          busy={busy === "md"}
          disabled={!ca}
          onClick={() =>
            run("md", async (status) => {
              if (mdLogo && mdLogo.size > 3 * 1024 * 1024) throw new Error("The logo must be under 3 MB.");
              const image = mdLogo ? await readFileAsDataUrl(mdLogo) : "";
              return updateMetadata(connection, wallet, ca, { ...md, image }, status);
            })
          }
        >
          Save the new details
        </RunButton>
        <Result state={results.md} />
        <Note>
          Need a picture that fits? Use the <ToolLink n={116}>Logo & Banner Fitter</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={29}>
        <RunButton
          tone="ghost"
          busy={busy === "dustscan"}
          onClick={() =>
            run("dustscan", async () => {
              if (!me) throw new Error("Connect your wallet first.");
              const l = await listDust(connection, me);
              setDust(l);
              setDustSel(Object.fromEntries(l.filter((x) => x.valueUsd !== null && x.valueUsd < 1).map((x) => [x.pubkey.toBase58(), true])));
              return { text: l.length ? `Found ${l.length} coins. The ones worth under $1 are ticked: check the list before burning.` : "No coin balances found." };
            })
          }
        >
          Scan my wallet
        </RunButton>
        <Result state={results.dustscan} />
        {dust?.length > 0 && (
          <Box>
            {dust.map((x) => {
              const id = x.pubkey.toBase58();
              return (
                <label key={id} className="flex items-center gap-2.5 cursor-pointer py-0.5">
                  <input type="checkbox" checked={Boolean(dustSel[id])} onChange={(e) => setDustSel({ ...dustSel, [id]: e.target.checked })} className="w-4 h-4 accent-emerald-500" />
                  <span className="text-white font-bold truncate flex-1">{x.symbol}</span>
                  <span className="text-emerald-200/60">{fmt(x.ui, 2)}</span>
                  <span className="text-emerald-300 w-20 text-right">{x.valueUsd === null ? "no price" : usd(x.valueUsd)}</span>
                </label>
              );
            })}
          </Box>
        )}
        {dust?.length > 0 && (
          <RunButton
            tone="red"
            busy={busy === "dust"}
            disabled={!chosen.length}
            onClick={() =>
              run(
                "dust",
                async (status) => {
                  const out = await sweepDust(connection, wallet, chosen, status);
                  setDust(null);
                  return out;
                },
                `Burn ${chosen.length} coin balances forever and close their accounts? This can't be undone.`
              )
            }
          >
            Burn and close {chosen.length} ticked
          </RunButton>
        )}
        <Result state={results.dust} />
      </ToolCard>

      <ToolCard n={30}>
        <Field label="SOL to wrap" value={wrapAmt} onChange={(e) => setWrapAmt(e.target.value)} placeholder="0.1" inputMode="decimal" />
        <Two>
          <RunButton busy={busy === "wrap"} onClick={() => run("wrap", (s) => wrapSol(connection, wallet, wrapAmt, s))}>
            Wrap SOL
          </RunButton>
          <RunButton tone="ghost" busy={busy === "unwrap"} onClick={() => run("unwrap", (s) => unwrapSol(connection, wallet, s))}>
            Unwrap all my wSOL
          </RunButton>
        </Two>
        <button type="button" className="text-xs text-emerald-400 hover:text-white font-bold" onClick={async () => (wallet.publicKey ? setWsol(await wsolBalance(connection, wallet.publicKey).catch(() => null)) : setWsol({ none: true }))}>
          Check my wSOL balance{wsol?.none ? ": connect your wallet first" : wsol ? `: ${wsol.sol} wSOL` : ""}
        </button>
        <Result state={results.wrap || results.unwrap} />
      </ToolCard>

      <ToolCard n={31}>
        <RunButton
          tone="ghost"
          busy={busy === "apscan"}
          onClick={() =>
            run("apscan", async () => {
              if (!me) throw new Error("Connect your wallet first.");
              const l = await listApprovals(connection, me);
              setApprovals(l);
              return { text: l.length ? `${l.length} active approvals found.` : "No approvals found. No site can move your coins." };
            })
          }
        >
          Scan my approvals
        </RunButton>
        <Result state={results.apscan} />
        {approvals?.length > 0 && (
          <>
            <Box>
              {approvals.map((a) => (
                <Row key={a.pubkey.toBase58()} k={a.symbol} v={`${fmt(a.delegatedUi, 2)} can be moved by ${short(a.delegate)}`} cls="text-red-300" />
              ))}
            </Box>
            <RunButton tone="red" busy={busy === "revoke"} onClick={() => run("revoke", async (s) => { const out = await revokeApprovals(connection, wallet, s); setApprovals(null); return out; })}>
              Take back every approval
            </RunButton>
          </>
        )}
        <Result state={results.revoke} />
      </ToolCard>

      <ToolCard n={32}>
        <Field label="Transaction" value={txSig} onChange={(e) => setTxSig(e.target.value)} placeholder="Signature or explorer link" spellCheck={false} />
        <RunButton busy={tx.busy} disabled={!txSig.trim()} onClick={() => tx.go(() => inspectTx(connection, txSig))}>
          Inspect it
        </RunButton>
        <Result state={tx.state} />
        {t && (
          <Box>
            <Row k="Result" v={t.ok ? "Went through" : `Failed ${t.err || ""}`} cls={t.ok ? "text-emerald-400" : "text-red-400"} />
            <Row k="Time" v={date(t.time)} />
            <Row k="Signed by" v={<Acct a={t.signer} />} />
            <Row k="Network fee" v={`${t.feeSol} SOL`} />
            {t.solChanges.slice(0, 8).map((c) => (
              <Row key={c.account} k={<>SOL <Acct a={c.account} /></>} v={`${c.sol > 0 ? "+" : ""}${fmt(c.sol, 6)}`} cls={c.sol > 0 ? "text-emerald-400" : "text-red-300"} />
            ))}
            {t.tokenChanges.slice(0, 12).map((c) => (
              <Row key={c.owner + c.mint} k={<>{c.symbol} <Acct a={c.owner} /></>} v={`${c.delta > 0 ? "+" : ""}${fmt(c.delta, 4)}`} cls={c.delta > 0 ? "text-emerald-400" : "text-red-300"} />
            ))}
            <Note>Programs used: {t.programs.map((x) => (x.length > 20 ? short(x) : x)).join(", ")}</Note>
            <CopyText value={t.sig} className="text-emerald-400 hover:text-white font-bold text-xs">Copy transaction ID</CopyText>
          </Box>
        )}
      </ToolCard>

      <ToolCard n={33}>
        <CoinField />
        <RunButton busy={pools.busy} disabled={!ca} onClick={() => pools.go(() => allPools(ca))}>
          Find every pool
        </RunButton>
        <Result state={pools.state} />
        {pools.data && !pools.data.length && <p className="text-sm text-emerald-200/70">This coin has no pool yet.</p>}
        {pools.data?.length > 0 && (
          <Box>
            {pools.data.map((x) => (
              <CopyText key={x.pair} value={x.pair} title="Copy pool address" className="block rounded-lg px-2 py-1.5 hover:bg-emerald-950/50">
                <span className="flex justify-between gap-2">
                  <span className="text-white font-bold capitalize">{x.dex} <span className="text-emerald-200/50">/ {x.quote}</span></span>
                  <span className="text-emerald-300 font-bold">{x.liquidityUsd == null ? "On its curve" : usd(x.liquidityUsd, 0)}</span>
                </span>
                <span className="flex justify-between gap-2 text-xs text-emerald-200/50">
                  <span className="font-mono">{short(x.pair)}</span>
                  <span>24h volume {usd(x.volume24, 0)}</span>
                </span>
              </CopyText>
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={34}>
        <CoinField hint="Read from the coin's first transaction; for busy coins, from its pump.fun curve or Jupiter's record." />
        <RunButton busy={dev.busy} disabled={!ca} onClick={() => dev.go((s) => devWallet(connection, ca, s))}>
          Find the creator
        </RunButton>
        <Result state={dev.state} />
        {d && (
          <Box>
            <Row k="Creator" v={<Acct a={d.creator} />} />
            {d.source && <Row k="Found in" v={d.source} />}
            <Row k="Made the coin on" v={date(d.createdAt)} />
            <Row k="Still holds" v={`${d.held} (${d.heldPct.toFixed(2)}%)`} cls={d.heldPct > 10 ? "text-yellow-300" : "text-emerald-400"} />
            <Row k="SOL in that wallet" v={`${fmt(d.sol, 3)} SOL`} />
            <Row k="Mint authority" v={d.mintAuthority ? <Acct a={d.mintAuthority} /> : "Revoked"} cls={d.mintAuthority ? "text-red-300" : "text-emerald-400"} />
          </Box>
        )}
      </ToolCard>

      <ToolCard n={35}>
        <Field label="Coin addresses" rows={5} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder="One per line (up to 25)" spellCheck={false} />
        <RunButton busy={bulk.busy} disabled={!bulkText.trim()} onClick={() => bulk.go(() => bulkCheck(connection, bulkText))}>
          Check them all
        </RunButton>
        <Result state={bulk.state} />
        {bulk.data && (
          <Box className="overflow-x-auto">
            <table className="w-full text-xs min-w-[420px]">
              <thead className="text-emerald-200/50">
                <tr>
                  <th className="text-left py-1">Coin</th>
                  <th title="Mint authority revoked">Mint</th>
                  <th title="Freeze authority revoked">Freeze</th>
                  <th className="text-right">Liquidity</th>
                  <th className="text-right">Market cap</th>
                </tr>
              </thead>
              <tbody>
                {bulk.data.map((x) => (
                  <tr key={x.mint} className="border-t border-emerald-900/40">
                    <td className="text-white font-bold py-1.5">{x.symbol || short(x.mint)}</td>
                    {x.error ? (
                      <td colSpan={4} className="text-red-300 text-center">{x.error}</td>
                    ) : (
                      <>
                        <td className="text-center"><span className="inline-flex"><Mark ok={x.mintRevoked} /></span></td>
                        <td className="text-center"><span className="inline-flex"><Mark ok={x.freezeRevoked} /></span></td>
                        <td className="text-right text-emerald-200">{x.liquidityUsd == null ? "—" : capText(x.liquidityUsd) || "$0"}</td>
                        <td className="text-right text-emerald-200">{x.marketCap == null ? "—" : capText(x.marketCap)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
        )}
      </ToolCard>

      <ToolCard n={36}>
        <Two>
          <Field label="You buy with (SOL)" value={pnl.buySol} onChange={(e) => setPnl({ ...pnl, buySol: e.target.value })} inputMode="decimal" />
          <Field label="Fee per trade (%)" value={pnl.fee} onChange={(e) => setPnl({ ...pnl, fee: e.target.value })} inputMode="decimal" />
          <Field label="Market cap when you buy ($)" value={pnl.entry} onChange={(e) => setPnl({ ...pnl, entry: e.target.value })} inputMode="decimal" />
          <Field label="Market cap when you sell ($)" value={pnl.exit} onChange={(e) => setPnl({ ...pnl, exit: e.target.value })} inputMode="decimal" />
        </Two>
        <Stats
          items={[
            ["Price multiple", `${fmt(p.x, 2)}x`],
            ["You get back", `${fmt(p.out, 4)} SOL`],
            ["Profit or loss", `${p.profit >= 0 ? "+" : ""}${fmt(p.profit, 4)} SOL`, p.profit >= 0 ? "text-emerald-400" : "text-red-400"],
            ["Return", Number.isFinite(p.pct) ? `${p.pct >= 0 ? "+" : ""}${fmt(p.pct, 1)}%` : "—", p.pct >= 0 ? "text-emerald-400" : "text-red-400"],
          ]}
        />
        {solPrice > 0 && <p className="text-xs text-emerald-200/70">In dollars at today's SOL price: {usd(p.out * solPrice)} back, {usd(p.profit * solPrice)} profit or loss.</p>}
        <Note>
          Big buys in small pools get a worse price than this. See how much with <ToolLink n={18}>Price Impact</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={37}>
        <CoinField optional hint="Fills in the coin's live supply and price." />
        <RunButton
          tone="ghost"
          busy={busy === "burnload"}
          disabled={!ca}
          onClick={() =>
            run("burnload", async () => {
              const [m, mk] = await Promise.all([getMintMeta(connection, ca), marketInfo(ca).catch(() => null)]);
              setBurn((x) => ({ ...x, supply: String(m.supply), price: mk?.priceUsd ? String(mk.priceUsd) : x.price }));
              return { text: `Loaded the live supply${mk?.priceUsd ? " and price" : ""}.` };
            })
          }
        >
          Fill in from this coin
        </RunButton>
        <Result state={results.burnload} />
        <Two>
          <Field label="Supply" value={burn.supply} onChange={(e) => setBurn({ ...burn, supply: e.target.value })} inputMode="decimal" />
          <Field label="Coins to burn" value={burn.burn} onChange={(e) => setBurn({ ...burn, burn: e.target.value })} inputMode="decimal" />
          <Field label="Price ($, optional)" value={burn.price} onChange={(e) => setBurn({ ...burn, price: e.target.value })} inputMode="decimal" />
        </Two>
        <Box tall>
          <Row k="Share burned" v={Number.isFinite(b.pct) ? `${fmt(b.pct, 2)}%` : "—"} cls="text-yellow-300" />
          <Row k="Supply left" v={fmt(b.left, 0)} />
          {num(burn.price) > 0 && <Row k="Whole supply at the same price" v={`${usd(b.before, 0)} → ${usd(b.after, 0)}`} />}
        </Box>
        <Note>A burn doesn't move the price by itself, buyers do. It lowers the market cap at the same price and shows commitment.</Note>
      </ToolCard>

      <ToolCard n={38}>
        <Two>
          <Field label="SOL" value={conv.sol} onChange={(e) => setConv({ ...conv, sol: e.target.value })} inputMode="decimal" />
          <Box tall>
            <Row k="Lamports" v={fmt(num(conv.sol) * 1e9, 0)} />
            <Row k="Dollars now" v={solPrice ? usd(num(conv.sol) * solPrice) : "loading..."} />
          </Box>
          <Field label="Coins" value={conv.ui} onChange={(e) => setConv({ ...conv, ui: e.target.value })} inputMode="decimal" />
          <Field label="Decimals" value={conv.decimals} onChange={(e) => setConv({ ...conv, decimals: e.target.value })} inputMode="numeric" />
        </Two>
        <Box tall>
          <Row k="Raw units on-chain" v={units == null ? "—" : units.toLocaleString("en-US")} cls="text-yellow-300" />
        </Box>
        <Two>
          <Field label="Supply" value={conv.supply} onChange={(e) => setConv({ ...conv, supply: e.target.value })} inputMode="decimal" />
          <Field label="Market cap ($)" value={conv.mcap} onChange={(e) => setConv({ ...conv, mcap: e.target.value })} inputMode="decimal" />
        </Two>
        <Box tall>
          <Row k="Price of one coin" v={price(each)} cls="text-yellow-300" />
          {solPrice > 0 && each > 0 && <Row k="In SOL" v={`${(each / solPrice).toPrecision(4)} SOL`} />}
        </Box>
      </ToolCard>

      <ToolCard n={39}>
        <CoinField label="Your coin" />
        <RunButton busy={list.busy} disabled={!ca} onClick={() => list.go(() => launchChecklist(connection, ca))}>
          Check my coin
        </RunButton>
        <Result state={list.state} />
        {list.data && (
          <Box tall>
            <div className="flex items-center gap-3 pb-1">
              <b className="text-white text-base shrink-0">{list.data.filter((c) => c.ok).length} of {list.data.length}</b>
              <div className="flex-1 h-2 bg-emerald-950 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${(list.data.filter((c) => c.ok).length / list.data.length) * 100}%` }} />
              </div>
            </div>
            <Checks rows={list.data} />
            <Note>
              Fixes: <ToolLink n={1}>mint authority</ToolLink>, <ToolLink n={2}>freeze authority</ToolLink>, <ToolLink n={3}>lock the details</ToolLink>, <ToolLink n={28}>logo and links</ToolLink>.
            </Note>
          </Box>
        )}
      </ToolCard>
    </>
  );
}
