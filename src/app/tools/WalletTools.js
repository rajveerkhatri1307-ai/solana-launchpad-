"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Briefcase, Send, Coins, History, Receipt, CalendarClock, Search, Layers, KeyRound, Snowflake, Database, ListChecks, PenLine, BadgeCheck, GitCompare, ArrowLeftRight, Repeat, FileDown } from "lucide-react";
import { ToolCard, Field, RunButton, Result, useRunner, useSolPrice, usd, short } from "./ui";
import { walletHoldings, downloadText } from "./solanaTools";
import {
  portfolio, sendToken, sendSol, txHistory, feeSpend, walletAge, tokenBalance, stakeAccounts, transferMintAuthority, freezeThaw,
  rentFor, validateAddresses, signMessage, verifyMessage, compareWallets, solFlow, tokenTransfers,
} from "./moreEngine";

const fmt = (n, d = 4) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");
const when = (ms) => (ms ? new Date(ms).toLocaleString() : "—");
const Box = ({ children }) => <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px] max-h-64 overflow-y-auto">{children}</div>;
const Row = ({ k, v, cls = "text-white" }) => (
  <div className="flex justify-between gap-2">
    <span className="text-emerald-200/60 shrink-0">{k}</span>
    <span className={`font-bold text-right break-all ${cls}`}>{v}</span>
  </div>
);
const Tx = ({ sig }) => (
  <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer" className="text-emerald-400 hover:text-white font-mono">
    {short(sig)}
  </a>
);
const Acct = ({ a }) => (
  <a href={`https://solscan.io/account/${a}`} target="_blank" rel="noreferrer" className="text-emerald-400 hover:text-white font-mono">
    {short(a)}
  </a>
);

export default function WalletTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { busy, results, run } = useRunner();
  const solPrice = useSolPrice();
  const me = wallet.publicKey?.toBase58() || "";
  const [f, setF] = useState({});
  const v = (k) => f[k] ?? "";
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const w = (k) => (v(k) || me).trim();
  const [out, setOut] = useState({});
  const put = (k, val) => setOut((p) => ({ ...p, [k]: val }));
  const go = (k, fn, confirmText) => run(k, async (st) => { const r = await fn(st); return r?.text ? r : { text: "Done." }; }, confirmText);
  const WalletField = ({ k }) => <Field value={v(k)} onChange={set(k)} placeholder={me ? `Wallet (blank = yours: ${short(me)})` : "Wallet address"} />;

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <ToolCard n={48} icon={Briefcase} title="Portfolio Value" desc="Every token in a wallet, priced live from DexScreener, plus SOL. Unpriced tokens are listed, never guessed.">
          {WalletField({ k: "pf" })}
          <RunButton busy={busy === "pf"} onClick={() => go("pf", async () => put("pf", await portfolio(connection, w("pf"), solPrice)))}>Value Portfolio</RunButton>
          <Result state={results.pf} />
          {out.pf && (
            <Box>
              <Row k="SOL" v={`${fmt(out.pf.sol)} SOL${out.pf.solValue != null ? ` · ${usd(out.pf.solValue)}` : ""}`} />
              <Row k="Tokens (priced)" v={usd(out.pf.tokensValue)} cls="text-emerald-300" />
              <Row k="Total" v={usd(out.pf.tokensValue + (out.pf.solValue || 0))} cls="text-yellow-300" />
              {out.pf.unpriced > 0 && <Row k="No live price" v={`${out.pf.unpriced} tokens`} cls="text-emerald-200/60" />}
              {out.pf.rows.slice(0, 25).map((r) => (
                <Row key={r.mint} k={r.symbol || short(r.mint)} v={r.value != null ? usd(r.value) : `${fmt(r.amount)} (no price)`} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={49} icon={Send} title="Send Tokens" desc="Send any SPL token to one wallet. Creates their token account if needed; test-run before you sign.">
          <Field value={v("stMint")} onChange={set("stMint")} placeholder="Token CA" />
          <Field value={v("stTo")} onChange={set("stTo")} placeholder="Recipient wallet" />
          <Field value={v("stAmt")} onChange={set("stAmt")} placeholder="Amount" />
          <RunButton busy={busy === "st"} onClick={() => run("st", (s) => sendToken(connection, wallet, v("stMint"), v("stTo"), v("stAmt"), s))}>Send Tokens</RunButton>
          <Result state={results.st} />
        </ToolCard>

        <ToolCard n={50} icon={Coins} title="Send SOL (with note)" desc="Send SOL to one wallet with an optional on-chain note (memo) the recipient can see.">
          <Field value={v("ssTo")} onChange={set("ssTo")} placeholder="Recipient wallet" />
          <Field value={v("ssAmt")} onChange={set("ssAmt")} placeholder="Amount in SOL" />
          <Field value={v("ssMemo")} onChange={set("ssMemo")} placeholder="Note (optional)" />
          <RunButton busy={busy === "ss"} onClick={() => run("ss", (s) => sendSol(connection, wallet, v("ssTo"), v("ssAmt"), v("ssMemo"), s))}>Send SOL</RunButton>
          <Result state={results.ss} />
        </ToolCard>

        <ToolCard n={51} icon={History} title="Transaction History" desc="A wallet's last 25 transactions with time, result and note.">
          {WalletField({ k: "th" })}
          <RunButton busy={busy === "th"} onClick={() => go("th", async () => put("th", await txHistory(connection, w("th"))))}>Load History</RunButton>
          <Result state={results.th} />
          {out.th && (
            <Box>
              {out.th.length === 0 && <p className="text-emerald-200/60">No transactions.</p>}
              {out.th.map((t) => (
                <div key={t.sig} className="flex justify-between gap-2">
                  <Tx sig={t.sig} />
                  <span className={t.ok ? "text-emerald-300" : "text-red-300"}>{t.ok ? "OK" : "Failed"}</span>
                  <span className="text-emerald-200/60">{when(t.time)}</span>
                </div>
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={52} icon={Receipt} title="Network Fee Spend" desc="How much a wallet paid in Solana fees over its last 50 transactions, and how many failed.">
          {WalletField({ k: "fs" })}
          <RunButton busy={busy === "fs"} onClick={() => go("fs", async (s) => put("fs", await feeSpend(connection, w("fs"), s)))}>Count Fees</RunButton>
          <Result state={results.fs} />
          {out.fs && (
            <Box>
              <Row k="Transactions read" v={out.fs.checked} />
              <Row k="Paid by this wallet" v={out.fs.paidByWallet} />
              <Row k="Fees paid" v={`${fmt(out.fs.feesSol, 6)} SOL${solPrice ? ` · ${usd(out.fs.feesSol * solPrice, 4)}` : ""}`} cls="text-yellow-300" />
              <Row k="Failed" v={out.fs.failed} cls={out.fs.failed ? "text-red-300" : "text-white"} />
            </Box>
          )}
        </ToolCard>

        <ToolCard n={53} icon={CalendarClock} title="Wallet Age" desc="When a wallet made its first transaction (reads up to 10,000 transactions back).">
          {WalletField({ k: "wa" })}
          <RunButton busy={busy === "wa"} onClick={() => go("wa", async (s) => put("wa", await walletAge(connection, w("wa"), s)))}>Find First Transaction</RunButton>
          <Result state={results.wa} />
          {out.wa && (
            <Box>
              <Row k={out.wa.complete ? "First transaction" : "Oldest found (10,000+ txs)"} v={when(out.wa.first)} cls="text-yellow-300" />
              <Row k="Transactions counted" v={`${out.wa.count.toLocaleString("en-US")}${out.wa.complete ? "" : "+"}`} />
              {out.wa.firstSig && <Row k="Transaction" v={<Tx sig={out.wa.firstSig} />} />}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={54} icon={Search} title="Token Balance Lookup" desc="How much of a token any wallet holds, and its share of the supply.">
          {WalletField({ k: "tbW" })}
          <Field value={v("tbM")} onChange={set("tbM")} placeholder="Token CA" />
          <RunButton busy={busy === "tb"} onClick={() => go("tb", async () => put("tb", await tokenBalance(connection, w("tbW"), v("tbM"))))}>Check Balance</RunButton>
          <Result state={results.tb} />
          {out.tb && (
            <Box>
              <Row k="Balance" v={fmt(out.tb.amount)} cls="text-yellow-300" />
              <Row k="Share of supply" v={`${fmt(out.tb.pctOfSupply, 4)}%`} />
              <Row k="Token accounts" v={out.tb.accounts} />
            </Box>
          )}
        </ToolCard>

        <ToolCard n={55} icon={Layers} title="Stake Accounts" desc="Every stake account a wallet controls: SOL staked, state and validator.">
          {WalletField({ k: "sk" })}
          <RunButton busy={busy === "sk"} onClick={() => go("sk", async () => put("sk", await stakeAccounts(connection, w("sk"))))}>Find Stake Accounts</RunButton>
          <Result state={results.sk} />
          {out.sk && (
            <Box>
              {out.sk.length === 0 && <p className="text-emerald-200/60">No stake accounts.</p>}
              {out.sk.map((s) => (
                <Row key={s.account} k={<Acct a={s.account} />} v={`${fmt(s.sol)} SOL · ${s.state}${s.voter ? ` · ${short(s.voter)}` : ""}`} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={56} icon={KeyRound} title="Transfer Token Authority" desc="Hand your token's mint or freeze authority to another wallet (e.g. a multisig). Only the current authority can do this.">
          <Field value={v("taM")} onChange={set("taM")} placeholder="Token CA" />
          <Field value={v("taTo")} onChange={set("taTo")} placeholder="New authority wallet" />
          <div className="flex gap-1.5">
            {["mint", "freeze"].map((k) => (
              <button key={k} type="button" onClick={() => setF((p) => ({ ...p, taK: k }))} className={`flex-1 py-1 rounded-lg font-bold ${(v("taK") || "mint") === k ? "bg-emerald-500 text-black" : "bg-[#040a07] text-emerald-300 border border-emerald-900"}`}>
                {k === "mint" ? "Mint authority" : "Freeze authority"}
              </button>
            ))}
          </div>
          <RunButton tone="yellow" busy={busy === "ta"} onClick={() => run("ta", (s) => transferMintAuthority(connection, wallet, v("taM"), v("taTo"), v("taK") || "mint", s), "Move this authority to the new wallet? You will no longer control it.")}>
            Transfer Authority
          </RunButton>
          <Result state={results.ta} />
        </ToolCard>

        <ToolCard n={57} icon={Snowflake} title="Freeze / Thaw Holder" desc="If you still hold your token's freeze authority, freeze or unfreeze one holder's tokens.">
          <Field value={v("fzM")} onChange={set("fzM")} placeholder="Token CA" />
          <Field value={v("fzH")} onChange={set("fzH")} placeholder="Holder wallet" />
          <div className="grid grid-cols-2 gap-1.5">
            <RunButton tone="red" busy={busy === "fz"} onClick={() => run("fz", (s) => freezeThaw(connection, wallet, v("fzM"), v("fzH"), true, s), "Freeze this holder's tokens?")}>Freeze</RunButton>
            <RunButton busy={busy === "fz"} onClick={() => run("fz", (s) => freezeThaw(connection, wallet, v("fzM"), v("fzH"), false, s))}>Thaw</RunButton>
          </div>
          <Result state={results.fz} />
        </ToolCard>

        <ToolCard n={58} icon={Database} title="Rent Calculator" desc="Exact SOL an account of any size needs to stay rent-free, from the network itself.">
          <Field value={v("rc")} onChange={set("rc")} placeholder="Bytes (165 = token account, 82 = mint)" />
          <RunButton busy={busy === "rc"} onClick={() => go("rc", async () => put("rc", await rentFor(connection, v("rc") || 165)))}>Calculate Rent</RunButton>
          <Result state={results.rc} />
          {out.rc && (
            <Box>
              <Row k="Size" v={`${out.rc.bytes} bytes`} />
              <Row k="Rent-free deposit" v={`${fmt(out.rc.sol, 9)} SOL`} cls="text-yellow-300" />
              {solPrice > 0 && <Row k="In USD" v={usd(out.rc.sol * solPrice, 4)} />}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={59} icon={ListChecks} title="Address List Validator" desc="Check a list of addresses before an airdrop: invalid ones, duplicates, and program-owned addresses that can't sign.">
          <Field rows={4} value={v("av")} onChange={set("av")} placeholder="One address per line" />
          <RunButton busy={busy === "av"} onClick={() => go("av", async () => put("av", validateAddresses(v("av"))))}>Validate</RunButton>
          <Result state={results.av} />
          {out.av && (
            <Box>
              <Row k="Valid wallets" v={out.av.filter((r) => r.valid && r.kind === "wallet" && !r.dup).length} cls="text-emerald-300" />
              <Row k="Invalid" v={out.av.filter((r) => !r.valid).length} cls="text-red-300" />
              <Row k="Duplicates" v={out.av.filter((r) => r.dup).length} cls="text-yellow-300" />
              <Row k="Program-owned" v={out.av.filter((r) => r.kind.startsWith("program")).length} />
              {out.av.filter((r) => !r.valid || r.dup || r.kind.startsWith("program")).slice(0, 30).map((r, i) => (
                <Row key={i} k={r.address.slice(0, 20)} v={r.dup ? "duplicate" : r.kind} cls="text-red-300" />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={60} icon={PenLine} title="Sign a Message" desc="Prove you own your wallet: sign any text (free, no transaction). Share the signature for others to verify.">
          <Field rows={2} value={v("sm")} onChange={set("sm")} placeholder="Message, e.g. I am the dev of $TICKER" />
          <RunButton busy={busy === "sm"} onClick={() => go("sm", async () => put("sm", await signMessage(wallet, v("sm"))))}>Sign Message</RunButton>
          <Result state={results.sm} />
          {out.sm && (
            <Box>
              <Row k="Signer" v={out.sm.signer} />
              <Row k="Signature" v={out.sm.signature} cls="text-yellow-300 font-mono" />
              <button type="button" onClick={() => navigator.clipboard?.writeText(`${out.sm.message}\nSigner: ${out.sm.signer}\nSignature: ${out.sm.signature}`)} className="text-emerald-400 hover:text-white font-bold">
                Copy proof
              </button>
            </Box>
          )}
        </ToolCard>

        <ToolCard n={61} icon={BadgeCheck} title="Verify a Signed Message" desc="Check a signed message really came from a wallet (e.g. a dev's ownership proof).">
          <Field value={v("vmS")} onChange={set("vmS")} placeholder="Signer wallet" />
          <Field rows={2} value={v("vmM")} onChange={set("vmM")} placeholder="Exact message" />
          <Field value={v("vmG")} onChange={set("vmG")} placeholder="Signature (base58)" />
          <RunButton busy={busy === "vm"} onClick={() => run("vm", async () => ((await verifyMessage(v("vmS"), v("vmM"), v("vmG"))) ? { text: "Valid: this wallet signed this exact message." } : { error: "Not valid: the signature doesn't match this wallet and message." }))}>
            Verify
          </RunButton>
          <Result state={results.vm} />
        </ToolCard>

        <ToolCard n={62} icon={GitCompare} title="Compare Two Wallets" desc="Tokens two wallets both hold, e.g. to spot linked dev or bundle wallets.">
          <Field value={v("cwA")} onChange={set("cwA")} placeholder="Wallet A" />
          <Field value={v("cwB")} onChange={set("cwB")} placeholder="Wallet B" />
          <RunButton busy={busy === "cw"} onClick={() => go("cw", async () => put("cw", await compareWallets(connection, v("cwA"), v("cwB"))))}>Compare</RunButton>
          <Result state={results.cw} />
          {out.cw && (
            <Box>
              <Row k="SOL (A / B)" v={`${fmt(out.cw.aSol)} / ${fmt(out.cw.bSol)}`} />
              <Row k="Tokens (A / B)" v={`${out.cw.aTokens} / ${out.cw.bTokens}`} />
              <Row k="Held by both" v={out.cw.both.length} cls="text-yellow-300" />
              {out.cw.both.slice(0, 25).map((t) => (
                <Row key={t.mint} k={<Acct a={t.mint} />} v={`${fmt(Number(t.a))} / ${fmt(Number(t.b))}`} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={63} icon={ArrowLeftRight} title="SOL In / Out" desc="How a wallet's SOL balance changed in each of its last 30 transactions.">
          {WalletField({ k: "sf" })}
          <RunButton busy={busy === "sf"} onClick={() => go("sf", async (s) => put("sf", await solFlow(connection, w("sf"), s)))}>Show SOL Flow</RunButton>
          <Result state={results.sf} />
          {out.sf && (
            <Box>
              <Row k="Net change" v={`${out.sf.net >= 0 ? "+" : ""}${fmt(out.sf.net, 6)} SOL`} cls={out.sf.net >= 0 ? "text-emerald-300" : "text-red-300"} />
              {out.sf.rows.map((r) => (
                <div key={r.sig} className="flex justify-between gap-2">
                  <Tx sig={r.sig} />
                  <span className={r.change >= 0 ? "text-emerald-300" : "text-red-300"}>{`${r.change >= 0 ? "+" : ""}${fmt(r.change, 6)}`}</span>
                  <span className="text-emerald-200/60">{when(r.time)}</span>
                </div>
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={64} icon={Repeat} title="Token Transfers" desc="Which tokens came in or went out of a wallet in its last 25 transactions.">
          {WalletField({ k: "tt" })}
          <RunButton busy={busy === "tt"} onClick={() => go("tt", async (s) => put("tt", await tokenTransfers(connection, w("tt"), s)))}>Show Transfers</RunButton>
          <Result state={results.tt} />
          {out.tt && (
            <Box>
              {out.tt.length === 0 && <p className="text-emerald-200/60">No token movements in the last 25 transactions.</p>}
              {out.tt.map((r, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <Acct a={r.mint} />
                  <span className={r.change >= 0 ? "text-emerald-300" : "text-red-300"}>{`${r.change >= 0 ? "+" : ""}${fmt(r.change)}`}</span>
                  <Tx sig={r.sig} />
                </div>
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={65} icon={FileDown} title="Export Holdings (CSV)" desc="Download every token a wallet holds as a spreadsheet file.">
          {WalletField({ k: "ex" })}
          <RunButton
            busy={busy === "ex"}
            onClick={() =>
              run("ex", async () => {
                const h = await walletHoldings(connection, w("ex"));
                const csv = ["mint,amount", `SOL,${h.sol}`, ...h.tokens.map((t) => `${t.mint},${t.amount}`)].join("\n");
                downloadText(`holdings-${w("ex").slice(0, 6)}.csv`, csv);
                return { text: `Downloaded ${h.tokens.length} tokens + SOL.` };
              })
            }
          >
            Download CSV
          </RunButton>
          <Result state={results.ex} />
        </ToolCard>
      </div>
    </div>
  );
}
