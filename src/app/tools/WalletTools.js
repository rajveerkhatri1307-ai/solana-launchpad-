"use client";

import CopyText from "../CopyText";
import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ToolCard, ToolLink, CoinField, WalletField, useWalletAddr, Field, RunButton, Result, Box, Row, Two, Stats, Note, Acct, Pills, useTask, useRunner, useTools, useSolPrice, usd, short, fmt, num } from "./ui";
import { walletHoldings, downloadText } from "./solanaTools";
import { portfolio, sendToken, sendSol, txHistory, feeSpend, walletAge, tokenBalance, stakeAccounts, transferMintAuthority, freezeThaw, rentFor, validateAddresses, signMessage, verifyMessage, compareWallets, solFlow, tokenTransfers } from "./moreEngine";

const when = (ms) => (ms ? new Date(ms).toLocaleString() : "—");
const Tx = ({ sig }) => (
  <CopyText value={sig} title="Copy transaction ID" className="text-emerald-400 hover:text-white font-mono text-xs">
    {short(sig)}
  </CopyText>
);

export default function WalletTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { coin: ca, only } = useTools();
  const { busy, results, run } = useRunner();
  const solPrice = useSolPrice();
  const addr = useWalletAddr();
  const [f, setF] = useState({});
  const v = (k) => f[k] ?? "";
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const pf = useTask();
  const th = useTask();
  const fs = useTask();
  const wa = useTask();
  const tb = useTask();
  const sk = useTask();
  const rc = useTask();
  const av = useTask();
  const sm = useTask();
  const cw = useTask();
  const sf = useTask();
  const tt = useTask();

  useEffect(() => {
    if (only === 58 && !rc.data) rc.go(() => rentFor(connection, 165));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);

  // One button that reads a wallet (yours when the box is blank)
  const Read = ({ t, fn, children }) => (
    <>
      <WalletField />
      <RunButton busy={t.busy} disabled={!addr} onClick={() => t.go(fn)}>
        {children}
      </RunButton>
      <Result state={t.state} />
    </>
  );
  const p = pf.data;
  const total = p ? p.tokensValue + (p.solValue || 0) : 0;

  return (
    <>
      <ToolCard n={48}>
        {Read({ t: pf, fn: () => portfolio(connection, addr, solPrice), children: "Value this wallet" })}
        {p && (
          <>
            <Stats items={[["Total", usd(total), "text-yellow-300"], ["SOL", `${fmt(p.sol, 3)}${p.solValue != null ? ` (${usd(p.solValue, 0)})` : ""}`], ["Coins", usd(p.tokensValue)], p.unpriced > 0 && ["No live price", `${p.unpriced} coins`]]} />
            <Box>
              {p.rows.slice(0, 100).map((r) => (
                <Row
                  key={r.mint}
                  k={<><Acct a={r.mint} label={r.symbol || short(r.mint)} /> <span className="text-emerald-200/45">{fmt(r.amount, 2)}</span></>}
                  v={r.value != null ? <>{usd(r.value)}{r.thin && <span className="text-yellow-300 font-normal"> · pool too small to sell it all</span>}</> : "no price"}
                  cls={r.value != null ? "text-white" : "text-emerald-200/50 font-normal"}
                />
              ))}
            </Box>
            <Note>
              Coins without a live price are listed and left out of the total. Save the list with <ToolLink n={65}>Export Holdings</ToolLink>.
            </Note>
          </>
        )}
      </ToolCard>

      <ToolCard n={49}>
        <CoinField label="Coin to send" />
        <Field label="To wallet" value={v("stTo")} onChange={set("stTo")} placeholder="Recipient's address" spellCheck={false} />
        <Field label="Amount" value={v("stAmt")} onChange={set("stAmt")} placeholder="1000" inputMode="decimal" />
        <RunButton busy={busy === "st"} disabled={!ca || !v("stTo") || !v("stAmt")} onClick={() => run("st", (s) => sendToken(connection, wallet, ca, v("stTo"), v("stAmt"), s))}>
          Send
        </RunButton>
        <Result state={results.st} />
      </ToolCard>

      <ToolCard n={50}>
        <Field label="To wallet" value={v("ssTo")} onChange={set("ssTo")} placeholder="Recipient's address" spellCheck={false} />
        <Two>
          <Field label="SOL" value={v("ssAmt")} onChange={set("ssAmt")} placeholder="0.1" inputMode="decimal" />
          <Field label="Note (optional)" value={v("ssMemo")} onChange={set("ssMemo")} placeholder="Everyone can read it" />
        </Two>
        <RunButton busy={busy === "ss"} disabled={!v("ssTo") || !v("ssAmt")} onClick={() => run("ss", (s) => sendSol(connection, wallet, v("ssTo"), v("ssAmt"), v("ssMemo"), s))}>
          Send SOL
        </RunButton>
        <Result state={results.ss} />
      </ToolCard>

      <ToolCard n={51}>
        {Read({ t: th, fn: () => txHistory(connection, addr), children: "Load the last 25" })}
        {th.data && (
          <Box>
            {!th.data.length && <p className="text-emerald-200/60">No transactions.</p>}
            {th.data.map((t) => (
              <Row key={t.sig} k={<><Tx sig={t.sig} /> <span className={t.ok ? "text-emerald-400" : "text-red-400"}>{t.ok ? "ok" : "failed"}</span></>} v={when(t.time)} cls="text-emerald-200/80 font-normal" />
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={52}>
        {Read({ t: fs, fn: (s) => feeSpend(connection, addr, s), children: "Count the fees" })}
        {fs.data && (
          <Stats
            items={[
              ["Fees paid", `${fmt(fs.data.feesSol, 6)} SOL`, "text-yellow-300"],
              solPrice > 0 && ["In dollars", usd(fs.data.feesSol * solPrice, 4)],
              ["Transactions read", `${fs.data.checked} (${fs.data.paidByWallet} paid by it)`],
              ["Failed", fs.data.failed, fs.data.failed ? "text-red-400" : "text-white"],
            ]}
          />
        )}
      </ToolCard>

      <ToolCard n={53}>
        {Read({ t: wa, fn: (s) => walletAge(connection, addr, s), children: "Find its first transaction" })}
        {wa.data && (
          <Box tall>
            <Row k={wa.data.complete ? "First transaction" : "Oldest found (over 10,000 transactions)"} v={when(wa.data.first)} cls="text-yellow-300" />
            <Row k="Transactions counted" v={`${wa.data.count.toLocaleString("en-US")}${wa.data.complete ? "" : "+"}`} />
            {wa.data.firstSig && <Row k="Transaction" v={<Tx sig={wa.data.firstSig} />} />}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={54}>
        <CoinField />
        {Read({ t: tb, fn: () => tokenBalance(connection, addr, ca), children: "Check the balance" })}
        {tb.data && <Stats items={[["Balance", fmt(tb.data.amount), "text-yellow-300"], ["Share of supply", `${fmt(tb.data.pctOfSupply, 4)}%`], ["Token accounts", tb.data.accounts]]} />}
      </ToolCard>

      <ToolCard n={55}>
        {Read({ t: sk, fn: () => stakeAccounts(connection, addr), children: "Find stake accounts" })}
        {sk.data && (
          <Box>
            {!sk.data.length && <p className="text-emerald-200/60">This wallet has no stake accounts.</p>}
            {sk.data.map((s) => (
              <Row key={s.account} k={<Acct a={s.account} />} v={`${fmt(s.sol)} SOL · ${s.state}${s.voter ? ` · ${short(s.voter)}` : ""}`} />
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={56}>
        <CoinField label="Your coin" />
        <Field label="New authority wallet" value={v("taTo")} onChange={set("taTo")} placeholder="Its address" spellCheck={false} />
        <Pills items={[["mint", "Mint authority"], ["freeze", "Freeze authority"]]} value={v("taK") || "mint"} onChange={(k) => setF((q) => ({ ...q, taK: k }))} />
        <RunButton tone="yellow" busy={busy === "ta"} disabled={!ca || !v("taTo")} onClick={() => run("ta", (s) => transferMintAuthority(connection, wallet, ca, v("taTo"), v("taK") || "mint", s), "Move this authority to the new wallet? You will no longer control it.")}>
          Hand it over
        </RunButton>
        <Result state={results.ta} />
        <Note>
          Want nobody to hold it? <ToolLink n={1}>Revoke it</ToolLink> instead.
        </Note>
      </ToolCard>

      <ToolCard n={57}>
        <CoinField label="Your coin" />
        <Field label="Holder's wallet" value={v("fzH")} onChange={set("fzH")} spellCheck={false} />
        <Two>
          <RunButton tone="red" busy={busy === "fz"} disabled={!ca || !v("fzH")} onClick={() => run("fz", (s) => freezeThaw(connection, wallet, ca, v("fzH"), true, s), "Freeze this holder's coins?")}>
            Freeze
          </RunButton>
          <RunButton busy={busy === "fz"} disabled={!ca || !v("fzH")} onClick={() => run("fz", (s) => freezeThaw(connection, wallet, ca, v("fzH"), false, s))}>
            Unfreeze
          </RunButton>
        </Two>
        <Result state={results.fz} />
        <Note>
          Buyers avoid coins whose creator can freeze them. Most creators <ToolLink n={2}>give this power up</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={58}>
        <Field label="Account size in bytes" value={v("rc")} onChange={set("rc")} placeholder="165" inputMode="numeric" hint="165 = one coin in a wallet, 82 = a coin itself" />
        <RunButton busy={rc.busy} onClick={() => rc.go(() => rentFor(connection, num(v("rc"), 165)))}>
          Work out the rent
        </RunButton>
        <Result state={rc.state} />
        {rc.data && <Stats items={[["Size", `${rc.data.bytes} bytes`], ["Deposit", `${fmt(rc.data.sol, 9)} SOL`, "text-yellow-300"], solPrice > 0 && ["In dollars", usd(rc.data.sol * solPrice, 4)]]} />}
      </ToolCard>

      <ToolCard n={59}>
        <Field label="Addresses" rows={7} value={v("av")} onChange={set("av")} placeholder="One per line" spellCheck={false} />
        <RunButton busy={av.busy} disabled={!v("av").trim()} onClick={() => av.go(async () => validateAddresses(v("av")))}>
          Check the list
        </RunButton>
        <Result state={av.state} />
        {av.data &&
          (() => {
            const good = av.data.filter((r) => r.valid && r.kind === "wallet" && !r.dup);
            const bad = av.data.filter((r) => !r.valid || r.dup || r.kind.startsWith("program"));
            return (
              <>
                <Stats items={[["Good wallets", good.length, "text-emerald-400"], ["Invalid", av.data.filter((r) => !r.valid).length, "text-red-400"], ["Repeated", av.data.filter((r) => r.dup).length, "text-yellow-300"], ["Program-owned", av.data.filter((r) => r.kind.startsWith("program")).length]]} />
                {bad.length > 0 && (
                  <Box>
                    {bad.slice(0, 60).map((r, i) => (
                      <Row key={i} k={<span className="font-mono text-xs">{r.address.slice(0, 24)}</span>} v={r.dup ? "repeated" : r.kind} cls="text-red-300" />
                    ))}
                  </Box>
                )}
                {good.length > 0 && (
                  <RunButton tone="ghost" onClick={() => downloadText("clean-list.txt", good.map((r) => r.address).join("\n"), "text/plain")}>
                    Download the clean list
                  </RunButton>
                )}
              </>
            );
          })()}
      </ToolCard>

      <ToolCard n={60}>
        <Field label="Message" rows={3} value={v("sm")} onChange={set("sm")} placeholder="I am the creator of $TICKER" />
        <RunButton busy={sm.busy} disabled={!v("sm").trim()} onClick={() => sm.go(() => signMessage(wallet, v("sm")))}>
          Sign it (free)
        </RunButton>
        <Result state={sm.state} />
        {sm.data && (
          <Box tall>
            <Row k="Signed by" v={<span className="font-mono text-xs">{sm.data.signer}</span>} />
            <Row k="Signature" v={<span className="font-mono text-xs">{sm.data.signature}</span>} cls="text-yellow-300" />
            <CopyText value={`${sm.data.message}\nSigner: ${sm.data.signer}\nSignature: ${sm.data.signature}`} className="text-emerald-400 hover:text-white font-bold text-sm">
              Copy the proof
            </CopyText>
            <Note>
              Anyone can check it with <ToolLink n={61}>Verify a Signed Message</ToolLink>.
            </Note>
          </Box>
        )}
      </ToolCard>

      <ToolCard n={61}>
        <Field label="Signer's wallet" value={v("vmS")} onChange={set("vmS")} spellCheck={false} />
        <Field label="Exact message" rows={3} value={v("vmM")} onChange={set("vmM")} />
        <Field label="Signature" value={v("vmG")} onChange={set("vmG")} spellCheck={false} />
        <RunButton
          busy={busy === "vm"}
          disabled={!v("vmS") || !v("vmM") || !v("vmG")}
          onClick={() => run("vm", async () => ((await verifyMessage(v("vmS"), v("vmM"), v("vmG"))) ? { text: "Valid: this wallet signed this exact message." } : { error: "Not valid: the signature doesn't match this wallet and message." }))}
        >
          Check the signature
        </RunButton>
        <Result state={results.vm} />
      </ToolCard>

      <ToolCard n={62}>
        <Field label="First wallet" value={v("cwA")} onChange={set("cwA")} spellCheck={false} />
        <Field label="Second wallet" value={v("cwB")} onChange={set("cwB")} spellCheck={false} />
        <RunButton busy={cw.busy} disabled={!v("cwA") || !v("cwB")} onClick={() => cw.go(() => compareWallets(connection, v("cwA"), v("cwB")))}>
          Compare them
        </RunButton>
        <Result state={cw.state} />
        {cw.data && (
          <>
            <Stats items={[["Coins both hold", cw.data.both.length, "text-yellow-300"], ["First holds", `${cw.data.aTokens} coins`], ["Second holds", `${cw.data.bTokens} coins`], ["SOL", `${fmt(cw.data.aSol, 3)} / ${fmt(cw.data.bSol, 3)}`]]} />
            {cw.data.both.length > 0 && (
              <Box>
                {cw.data.both.slice(0, 60).map((t) => (
                  <Row key={t.mint} k={<Acct a={t.mint} />} v={`${fmt(Number(t.a), 2)} / ${fmt(Number(t.b), 2)}`} />
                ))}
              </Box>
            )}
          </>
        )}
      </ToolCard>

      <ToolCard n={63}>
        {Read({ t: sf, fn: (s) => solFlow(connection, addr, s), children: "Show the SOL flow" })}
        {sf.data && (
          <>
            <Stats items={[["Change over these transactions", `${sf.data.net >= 0 ? "+" : ""}${fmt(sf.data.net, 6)} SOL`, sf.data.net >= 0 ? "text-emerald-400" : "text-red-400"]]} />
            <Box>
              {sf.data.rows.map((r) => (
                <Row key={r.sig} k={<><Tx sig={r.sig} /> <span className="text-emerald-200/50">{when(r.time)}</span></>} v={`${r.change >= 0 ? "+" : ""}${fmt(r.change, 6)}`} cls={r.change >= 0 ? "text-emerald-400" : "text-red-400"} />
              ))}
            </Box>
          </>
        )}
      </ToolCard>

      <ToolCard n={64}>
        {Read({ t: tt, fn: (s) => tokenTransfers(connection, addr, s), children: "Show coins in and out" })}
        {tt.data && (
          <Box>
            {!tt.data.length && <p className="text-emerald-200/60">No coins moved in its last 25 transactions.</p>}
            {tt.data.map((r, i) => (
              <Row key={i} k={<><Acct a={r.mint} /> <Tx sig={r.sig} /></>} v={`${r.change >= 0 ? "+" : ""}${fmt(r.change)}`} cls={r.change >= 0 ? "text-emerald-400" : "text-red-400"} />
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={65}>
        <WalletField />
        <RunButton
          busy={busy === "ex"}
          disabled={!addr}
          onClick={() =>
            run("ex", async () => {
              const h = await walletHoldings(connection, addr);
              downloadText(`holdings-${addr.slice(0, 6)}.csv`, ["mint,amount", `SOL,${h.sol}`, ...h.tokens.map((t) => `${t.mint},${t.amount}`)].join("\n"));
              return { text: `Downloaded ${h.tokens.length} coins and SOL.` };
            })
          }
        >
          Download as CSV
        </RunButton>
        <Result state={results.ex} />
      </ToolCard>
    </>
  );
}
