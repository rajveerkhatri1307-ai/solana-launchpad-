"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ToolCard, ToolLink, CoinField, Field, RunButton, Result, Note, Box, Row, useRunner, useTools, useAccountRent, solText } from "./ui";
import { revokeAuthority, lockMetadata, burnTokens, mintMore, airdropTokens, multiSendSol, reclaimRent, previewReclaim } from "./solanaTools";

const lines = (t) => String(t || "").split(/\r?\n/).filter((l) => l.trim()).length;

export default function OnChainTools() {
  const rent = useAccountRent();
  const { connection } = useConnection();
  const wallet = useWallet();
  const { coin: ca, only } = useTools();
  const { busy, results, run } = useRunner();

  const [burnAmt, setBurnAmt] = useState("");
  const [mintAmt, setMintAmt] = useState("");
  const [dropList, setDropList] = useState("");
  const [solList, setSolList] = useState("");
  const [reclaimInfo, setReclaimInfo] = useState(null);

  useEffect(() => {
    setReclaimInfo(null);
    if (!wallet.publicKey || only !== 8) return;
    previewReclaim(connection, wallet.publicKey).then(setReclaimInfo).catch(() => {});
  }, [connection, wallet.publicKey, only]);

  return (
    <>
      <ToolCard n={1}>
        <CoinField label="Your coin" />
        <RunButton busy={busy === "rm"} disabled={!ca} onClick={() => run("rm", (s) => revokeAuthority(connection, wallet, ca, "mint", s), "Revoke mint authority permanently? No more tokens can ever be minted.")}>
          Revoke mint authority
        </RunButton>
        <Result state={results.rm} />
        <Note>Coins launched on CreateCrypto are made without a mint authority, so they need nothing here.</Note>
      </ToolCard>

      <ToolCard n={2}>
        <CoinField label="Your coin" />
        <RunButton busy={busy === "rf"} disabled={!ca} onClick={() => run("rf", (s) => revokeAuthority(connection, wallet, ca, "freeze", s), "Revoke freeze authority permanently?")}>
          Revoke freeze authority
        </RunButton>
        <Result state={results.rf} />
      </ToolCard>

      <ToolCard n={3}>
        <CoinField label="Your coin" />
        <RunButton busy={busy === "lm"} disabled={!ca} onClick={() => run("lm", (s) => lockMetadata(connection, wallet, ca, s), "Lock name, ticker and logo forever?")}>
          Lock name, ticker and logo
        </RunButton>
        <Result state={results.lm} />
        <Note>
          Something to fix first? <ToolLink n={28}>Update the name, ticker or logo</ToolLink> before locking: afterwards nobody can.
        </Note>
      </ToolCard>

      <ToolCard n={4}>
        <CoinField />
        <Field label="Amount to burn" type="text" inputMode="decimal" value={burnAmt} onChange={(e) => setBurnAmt(e.target.value)} placeholder="1000000" />
        <RunButton tone="red" busy={busy === "burn"} disabled={!ca || !burnAmt} onClick={() => run("burn", (s) => burnTokens(connection, wallet, ca, burnAmt, s), `Burn ${burnAmt || "these"} tokens permanently?`)}>
          Burn from my wallet
        </RunButton>
        <Result state={results.burn} />
      </ToolCard>

      <ToolCard n={5}>
        <CoinField label="Your coin" />
        <Field label="Amount to mint" type="text" inputMode="decimal" value={mintAmt} onChange={(e) => setMintAmt(e.target.value)} placeholder="1000000" />
        <RunButton busy={busy === "mint"} disabled={!ca || !mintAmt} onClick={() => run("mint", (s) => mintMore(connection, wallet, ca, mintAmt, s))}>
          Mint to my wallet
        </RunButton>
        <Result state={results.mint} />
      </ToolCard>

      <ToolCard n={6}>
        <CoinField label="Coin to send" />
        <Field label={`Wallets and amounts, one per line${lines(dropList) ? ` (${lines(dropList)})` : ""}`} rows={7} value={dropList} onChange={(e) => setDropList(e.target.value)} placeholder={"wallet, amount\n7xKX...AsU, 1000"} />
        <RunButton busy={busy === "drop"} disabled={!ca || !lines(dropList)} onClick={() => run("drop", (s) => airdropTokens(connection, wallet, ca, dropList, s))}>
          Send airdrop{lines(dropList) ? ` to ${lines(dropList)} wallets` : ""}
        </RunButton>
        <Result state={results.drop} />
        <Note>
          A wallet that never held the coin needs a new account ({solText(rent)} each). See the cost first with the <ToolLink n={19}>Airdrop Cost Planner</ToolLink>, and clean the list with the{" "}
          <ToolLink n={59}>Address List Validator</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={7}>
        <Field label={`Wallets and SOL amounts, one per line${lines(solList) ? ` (${lines(solList)})` : ""}`} rows={7} value={solList} onChange={(e) => setSolList(e.target.value)} placeholder={"wallet, SOL amount\n7xKX...AsU, 0.05"} />
        <RunButton tone="yellow" busy={busy === "sol"} disabled={!lines(solList)} onClick={() => run("sol", (s) => multiSendSol(connection, wallet, solList, s))}>
          Send SOL{lines(solList) ? ` to ${lines(solList)} wallets` : ""}
        </RunButton>
        <Result state={results.sol} />
        <Note>18 wallets fit in one transaction; your wallet asks for one approval for all of them.</Note>
      </ToolCard>

      <ToolCard n={8}>
        {reclaimInfo && (
          <Box>
            {reclaimInfo.count ? (
              <>
                <Row k="Empty accounts found" v={reclaimInfo.count} />
                <Row k="SOL you get back" v={`${reclaimInfo.sol.toFixed(5)} SOL`} cls="text-yellow-300" />
              </>
            ) : (
              <p className="text-emerald-200/70">No empty token accounts in your wallet.</p>
            )}
          </Box>
        )}
        <RunButton
          tone="yellow"
          busy={busy === "rent"}
          disabled={reclaimInfo?.count === 0}
          onClick={() =>
            run("rent", async (s) => {
              const out = await reclaimRent(connection, wallet, s);
              previewReclaim(connection, wallet.publicKey).then(setReclaimInfo).catch(() => {});
              return out;
            })
          }
        >
          Get my SOL back
        </RunButton>
        <Result state={results.rent} />
        <Note>Every coin you ever held leaves an account with a little SOL in it: about 0.002 in the ones opened before Solana cut its deposit in 2026, {solText(rent)} in newer ones. Closing the empty ones is safe: they open again by themselves when needed.</Note>
      </ToolCard>
    </>
  );
}
