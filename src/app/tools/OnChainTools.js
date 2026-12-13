"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ShieldOff, Snowflake, FileLock2, Flame, PlusCircle, Send, Coins, Wallet } from "lucide-react";
import { ToolCard, Field, RunButton, Result, useRunner } from "./ui";
import { revokeAuthority, lockMetadata, burnTokens, mintMore, airdropTokens, multiSendSol, reclaimRent, previewReclaim } from "./solanaTools";

export default function OnChainTools() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { busy, results, run } = useRunner();

  const [ca, setCa] = useState(""); // shared coin CA for tools 1-5
  const [burnAmt, setBurnAmt] = useState("");
  const [mintAmt, setMintAmt] = useState("");
  const [dropMint, setDropMint] = useState("");
  const [dropList, setDropList] = useState("");
  const [solList, setSolList] = useState("");
  const [reclaimInfo, setReclaimInfo] = useState(null);

  useEffect(() => {
    setReclaimInfo(null);
    if (!wallet.publicKey) return;
    previewReclaim(connection, wallet.publicKey).then(setReclaimInfo).catch(() => {});
  }, [connection, wallet.publicKey]);

  const lines = (t) => String(t || "").split(/\r?\n/).filter((l) => l.trim()).length;

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2">
        <Wallet className="w-4 h-4 text-emerald-400 shrink-0 hidden sm:block" />
        <input
          value={ca}
          onChange={(e) => setCa(e.target.value)}
          placeholder="Your coin's contract address (CA), used by tools 1–5..."
          className="flex-1 bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-3 py-2 text-white font-mono outline-none"
        />
        {!wallet.publicKey && <span className="text-[11px] text-yellow-300 font-bold">Connect the wallet that created the coin.</span>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <ToolCard n={1} icon={ShieldOff} title="Revoke Mint Authority" desc="Fixes the supply forever, so no more tokens can be minted. Traders and DexScreener check this first. Irreversible.">
          <RunButton
            busy={busy === "rm"}
            onClick={() => run("rm", (s) => revokeAuthority(connection, wallet, ca, "mint", s), "Revoke mint authority permanently? No more tokens can ever be minted.")}
          >
            Revoke Mint Authority
          </RunButton>
          <Result state={results.rm} />
        </ToolCard>

        <ToolCard n={2} icon={Snowflake} iconCls="text-sky-400" title="Revoke Freeze Authority" desc="Removes your power to freeze holders' tokens. Required by Meteora and Raydium pools, and by most buyers. Irreversible.">
          <RunButton
            busy={busy === "rf"}
            onClick={() => run("rf", (s) => revokeAuthority(connection, wallet, ca, "freeze", s), "Revoke freeze authority permanently?")}
          >
            Revoke Freeze Authority
          </RunButton>
          <Result state={results.rf} />
        </ToolCard>

        <ToolCard n={3} icon={FileLock2} title="Make Metadata Immutable" desc="Locks the coin's name, ticker and logo forever, so they can't be swapped later. Irreversible.">
          <RunButton
            busy={busy === "lm"}
            onClick={() => run("lm", (s) => lockMetadata(connection, wallet, ca, s), "Lock name, ticker and logo forever?")}
          >
            Lock Metadata Forever
          </RunButton>
          <Result state={results.lm} />
        </ToolCard>

        <ToolCard n={4} icon={Flame} iconCls="text-red-400" title="Token Burner" desc="Permanently destroys tokens from your wallet, reducing total supply.">
          <Field type="text" inputMode="decimal" value={burnAmt} onChange={(e) => setBurnAmt(e.target.value)} placeholder="Amount to burn" />
          <RunButton
            tone="red"
            busy={busy === "burn"}
            onClick={() => run("burn", (s) => burnTokens(connection, wallet, ca, burnAmt, s), `Burn ${burnAmt || "these"} tokens permanently?`)}
          >
            Burn From My Wallet
          </RunButton>
          <Result state={results.burn} />
        </ToolCard>

        <ToolCard n={5} icon={PlusCircle} title="Mint More Supply" desc="Mints new tokens to your wallet. Only works while you still hold the mint authority.">
          <Field type="text" inputMode="decimal" value={mintAmt} onChange={(e) => setMintAmt(e.target.value)} placeholder="Amount to mint" />
          <RunButton busy={busy === "mint"} onClick={() => run("mint", (s) => mintMore(connection, wallet, ca, mintAmt, s))}>
            Mint Tokens
          </RunButton>
          <Result state={results.mint} />
        </ToolCard>

        <ToolCard n={6} icon={Send} title="Token Airdropper" desc="Send any SPL token to up to 500 wallets. Missing token accounts are created automatically (~0.002 SOL each). One wallet approval.">
          <Field value={dropMint} onChange={(e) => setDropMint(e.target.value)} placeholder="Token CA (blank = coin above)" />
          <Field rows={4} value={dropList} onChange={(e) => setDropList(e.target.value)} placeholder={"wallet, amount (one per line)\n7xKX...AsU, 1000"} />
          <RunButton busy={busy === "drop"} onClick={() => run("drop", (s) => airdropTokens(connection, wallet, dropMint.trim() || ca, dropList, s))}>
            Send Airdrop{lines(dropList) ? ` (${lines(dropList)} wallets)` : ""}
          </RunButton>
          <Result state={results.drop} />
        </ToolCard>

        <ToolCard n={7} icon={Coins} iconCls="text-yellow-400" title="SOL Multi-Sender" desc="Pay team, KOLs or winners in SOL: up to 500 wallets, 18 per transaction, one wallet approval.">
          <Field rows={4} value={solList} onChange={(e) => setSolList(e.target.value)} placeholder={"wallet, SOL amount (one per line)\n7xKX...AsU, 0.05"} />
          <RunButton tone="yellow" busy={busy === "sol"} onClick={() => run("sol", (s) => multiSendSol(connection, wallet, solList, s))}>
            Send SOL{lines(solList) ? ` (${lines(solList)} wallets)` : ""}
          </RunButton>
          <Result state={results.sol} />
        </ToolCard>

        <ToolCard n={8} icon={Coins} iconCls="text-yellow-400" title="SOL Rent Reclaimer" desc="Closes your empty token accounts (both SPL and Token-2022) and returns their rent SOL to you.">
          {reclaimInfo && (
            <p className="text-[11px] text-emerald-200/80 bg-[#040a07] rounded-lg p-2">
              {reclaimInfo.count
                ? <>Found <b className="text-white">{reclaimInfo.count}</b> empty accounts holding <b className="text-yellow-300">{reclaimInfo.sol.toFixed(5)} SOL</b>.</>
                : "No empty token accounts in your wallet."}
            </p>
          )}
          <RunButton
            tone="yellow"
            busy={busy === "rent"}
            onClick={() =>
              run("rent", async (s) => {
                const out = await reclaimRent(connection, wallet, s);
                previewReclaim(connection, wallet.publicKey).then(setReclaimInfo).catch(() => {});
                return out;
              })
            }
          >
            Reclaim My SOL
          </RunButton>
          <Result state={results.rent} />
        </ToolCard>
      </div>
    </div>
  );
}
