"use client";

import CopyText from "../CopyText";
import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Percent, ArrowRightLeft, ShieldAlert, Layers3, Target, Sprout, SlidersHorizontal, PieChart, Waves, CalendarRange, Landmark, IndianRupee, Binary, Timer, FileCheck2, Boxes, ExternalLink, Hourglass } from "lucide-react";
import { ToolCard, Field, RunButton, Result, useRunner, useSolPrice, usd } from "./ui";
import { solInr, hexToBase58, base58ToHex, slotTime, sigStatus, accountInspect, epochInfo } from "./moreEngine";

const n = (v, d = 0) => (String(v ?? "").trim() !== "" && Number.isFinite(Number(String(v).replace(/,/g, ""))) ? Number(String(v).replace(/,/g, "")) : d);
const fmt = (x, d = 4) => (Number.isFinite(x) ? x.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");
const money = (x) => (!Number.isFinite(x) ? "—" : Math.abs(x) > 0 && Math.abs(x) < 0.01 ? "$" + x.toPrecision(4) : usd(x, 2));
const Box = ({ children }) => <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px]">{children}</div>;
const Row = ({ k, v, cls = "text-white" }) => (
  <div className="flex justify-between gap-2">
    <span className="text-emerald-200/60 shrink-0">{k}</span>
    <span className={`font-bold text-right break-all ${cls}`}>{v}</span>
  </div>
);
const Two = ({ children }) => <div className="grid grid-cols-2 gap-1.5">{children}</div>;
const dur = (sec) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
};

export default function UtilityTools() {
  const { connection } = useConnection();
  const { busy, results, run } = useRunner();
  const solPrice = useSolPrice();
  const [f, setF] = useState({});
  const v = (k, d = "") => f[k] ?? d;
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const F = (k, label, d = "") => <Field label={label} value={v(k, d)} onChange={set(k)} />;
  const [out, setOut] = useState({});
  const go = (k, fn) => run(k, async () => { const r = await fn(); setOut((p) => ({ ...p, [k]: r })); return { text: "Done." }; });

  // 84
  const pcA = n(v("pcA", "0.0001")), pcB = n(v("pcB", "0.0005"));
  const pcChange = pcA > 0 ? ((pcB - pcA) / pcA) * 100 : NaN;
  // 85
  const mcSupply = n(v("mcS", "1000000000")), mcPrice = n(v("mcP", "0.00001")), mcTarget = n(v("mcT", "1000000"));
  // 86
  const ps = { acct: n(v("psA", "1000")), risk: n(v("psR", "2")), entry: n(v("psE", "0.001")), stop: n(v("psS", "0.0008")) };
  const psRiskUsd = (ps.acct * ps.risk) / 100;
  const psPerToken = ps.entry - ps.stop;
  const psTokens = psPerToken > 0 ? psRiskUsd / psPerToken : NaN;
  // 87
  const dcaRows = String(v("dca", "100 @ 0.001\n100 @ 0.0008\n100 @ 0.0012"))
    .split("\n")
    .map((l) => l.split("@").map((s) => n(s.trim(), NaN)))
    .filter(([a, p]) => a > 0 && p > 0);
  const dcaSpent = dcaRows.reduce((s, [a]) => s + a, 0);
  const dcaTokens = dcaRows.reduce((s, [a, p]) => s + a / p, 0);
  // 88
  const be = { fee: n(v("beF", "1")), slip: n(v("beS", "1")), net: n(v("beN", "0.00001")) };
  const beCost = (be.fee + be.slip) / 100;
  const beNeeded = beCost < 1 ? (1 / ((1 - beCost) * (1 - beCost)) - 1) * 100 : NaN;
  // 89
  const cg = { start: n(v("cgS", "100")), rate: n(v("cgR", "5")), periods: Math.min(1000, Math.max(0, Math.floor(n(v("cgN", "12"))))) };
  const cgEnd = cg.start * Math.pow(1 + cg.rate / 100, cg.periods);
  // 90
  const sl = { out: n(v("slO", "1000000")), pct: n(v("slP", "1")) };
  // 91
  const lp = { mine: n(v("lpM", "10")), total: n(v("lpT", "1000")), tvl: n(v("lpV", "50000")) };
  // 92
  const ilR = n(v("ilR", "2"));
  const il = ilR > 0 ? ((2 * Math.sqrt(ilR)) / (1 + ilR) - 1) * 100 : NaN;
  // 93
  const vs = { total: n(v("vsT", "100000000")), cliff: Math.max(0, Math.floor(n(v("vsC", "3")))), months: Math.max(1, Math.floor(n(v("vsM", "12")))), tge: n(v("vsG", "10")) };
  const vsMonthly = (vs.total * (1 - vs.tge / 100)) / vs.months;
  // 94
  const tx = { buy: n(v("txB", "10000")), sell: n(v("txS", "25000")) };
  const txGain = tx.sell - tx.buy;
  const txTax = Math.max(0, txGain) * 0.3 * 1.04; // 30% + 4% cess
  const txTds = tx.sell * 0.01;

  const explorer = String(v("ex")).trim();
  const isTx = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(explorer);
  const isAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(explorer);

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <ToolCard n={84} icon={Percent} title="Percent Change" desc="The % move between two prices, and the multiple (2× = +100%).">
          <Two>{F("pcA", "From price", "0.0001")}{F("pcB", "To price", "0.0005")}</Two>
          <Box>
            <Row k="Change" v={Number.isFinite(pcChange) ? `${pcChange >= 0 ? "+" : ""}${fmt(pcChange, 2)}%` : "—"} cls={pcChange >= 0 ? "text-emerald-300" : "text-red-300"} />
            <Row k="Multiple" v={pcA > 0 ? `${fmt(pcB / pcA, 3)}×` : "—"} />
          </Box>
        </ToolCard>

        <ToolCard n={85} icon={ArrowRightLeft} title="Market Cap ↔ Price" desc="Price × supply = market cap, both ways: what price a target market cap means.">
          {F("mcS", "Total supply", "1000000000")}
          <Two>{F("mcP", "Price ($)", "0.00001")}{F("mcT", "Target market cap ($)", "1000000")}</Two>
          <Box>
            <Row k="Market cap at that price" v={money(mcPrice * mcSupply)} />
            <Row k="Price at target cap" v={mcSupply > 0 ? money(mcTarget / mcSupply) : "—"} cls="text-yellow-300" />
            <Row k="Needed move" v={mcPrice > 0 && mcSupply > 0 ? `${fmt(mcTarget / mcSupply / mcPrice, 2)}×` : "—"} />
          </Box>
        </ToolCard>

        <ToolCard n={86} icon={ShieldAlert} title="Position Size (Risk)" desc="How big a buy is if you only want to risk a set % of your money before your stop-loss.">
          <Two>{F("psA", "Account ($)", "1000")}{F("psR", "Risk (%)", "2")}</Two>
          <Two>{F("psE", "Entry price", "0.001")}{F("psS", "Stop-loss price", "0.0008")}</Two>
          <Box>
            <Row k="Max loss" v={money(psRiskUsd)} />
            <Row k="Buy size" v={Number.isFinite(psTokens) ? money(psTokens * ps.entry) : "Stop must be below entry"} cls="text-yellow-300" />
            <Row k="Tokens" v={Number.isFinite(psTokens) ? fmt(psTokens, 0) : "—"} />
          </Box>
        </ToolCard>

        <ToolCard n={87} icon={Layers3} title="Average Entry (DCA)" desc="Your average buy price across several buys. One per line: dollars spent @ price.">
          <Field rows={4} value={v("dca", "100 @ 0.001\n100 @ 0.0008\n100 @ 0.0012")} onChange={set("dca")} />
          <Box>
            <Row k="Total spent" v={money(dcaSpent)} />
            <Row k="Tokens bought" v={fmt(dcaTokens, 2)} />
            <Row k="Average entry" v={dcaTokens > 0 ? money(dcaSpent / dcaTokens) : "—"} cls="text-yellow-300" />
          </Box>
        </ToolCard>

        <ToolCard n={88} icon={Target} title="Break-Even Move" desc="How much a coin must rise just to cover fees and slippage on the buy and the sell.">
          <Two>{F("beF", "Fee per trade (%)", "1")}{F("beS", "Slippage per trade (%)", "1")}</Two>
          <Box>
            <Row k="Rise needed to break even" v={Number.isFinite(beNeeded) ? `+${fmt(beNeeded, 2)}%` : "—"} cls="text-yellow-300" />
          </Box>
        </ToolCard>

        <ToolCard n={89} icon={Sprout} title="Compound Growth" desc="What a starting amount becomes after repeated % gains (or losses).">
          {F("cgS", "Start ($)", "100")}
          <Two>{F("cgR", "Gain per period (%)", "5")}{F("cgN", "Periods", "12")}</Two>
          <Box>
            <Row k="End value" v={money(cgEnd)} cls="text-yellow-300" />
            <Row k="Total change" v={cg.start > 0 ? `${fmt((cgEnd / cg.start - 1) * 100, 2)}%` : "—"} />
          </Box>
        </ToolCard>

        <ToolCard n={90} icon={SlidersHorizontal} title="Slippage: Minimum Received" desc="The least you'll get for a quote at a slippage setting, as wallets calculate it.">
          <Two>{F("slO", "Quoted amount", "1000000")}{F("slP", "Slippage (%)", "1")}</Two>
          <Box>
            <Row k="Minimum received" v={fmt(sl.out * (1 - sl.pct / 100), 6)} cls="text-yellow-300" />
            <Row k="Could lose up to" v={fmt(sl.out * (sl.pct / 100), 6)} />
          </Box>
        </ToolCard>

        <ToolCard n={91} icon={PieChart} title="LP Share Value" desc="What your liquidity-pool tokens are worth: your share of the pool's total value.">
          <Two>{F("lpM", "Your LP tokens", "10")}{F("lpT", "Total LP supply", "1000")}</Two>
          {F("lpV", "Pool value ($)", "50000")}
          <Box>
            <Row k="Your share" v={lp.total > 0 ? `${fmt((lp.mine / lp.total) * 100, 4)}%` : "—"} />
            <Row k="Your value" v={lp.total > 0 ? money((lp.mine / lp.total) * lp.tvl) : "—"} cls="text-yellow-300" />
          </Box>
        </ToolCard>

        <ToolCard n={92} icon={Waves} title="Impermanent Loss" desc="Loss from providing liquidity vs just holding, when one token's price changes by a multiple.">
          {F("ilR", "Price multiple (2 = doubled, 0.5 = halved)", "2")}
          <Box>
            <Row k="Impermanent loss" v={Number.isFinite(il) ? `${fmt(il, 2)}%` : "—"} cls="text-red-300" />
            <p className="text-emerald-200/50">Before trading fees earned. Constant-product pools (like Meteora dynamic AMM).</p>
          </Box>
        </ToolCard>

        <ToolCard n={93} icon={CalendarRange} title="Vesting Planner" desc="A team/investor unlock plan: % at launch, a cliff, then equal monthly unlocks.">
          {F("vsT", "Tokens to vest", "100000000")}
          <Two>{F("vsG", "Unlocked at launch (%)", "10")}{F("vsC", "Cliff (months)", "3")}</Two>
          {F("vsM", "Monthly unlocks after cliff", "12")}
          <Box>
            <Row k="At launch" v={fmt((vs.total * vs.tge) / 100, 0)} />
            <Row k="Each month" v={fmt(vsMonthly, 0)} cls="text-yellow-300" />
            <Row k="Fully unlocked" v={`month ${vs.cliff + vs.months}`} />
          </Box>
        </ToolCard>

        <ToolCard n={94} icon={Landmark} title="India Crypto Tax" desc="Estimate under India's rules: 30% on gains + 4% cess, and 1% TDS on the sale value. Not tax advice.">
          <Two>{F("txB", "Bought for (₹)", "10000")}{F("txS", "Sold for (₹)", "25000")}</Two>
          <Box>
            <Row k="Gain" v={`₹${fmt(txGain, 0)}`} />
            <Row k="Tax (30% + cess)" v={`₹${fmt(txTax, 0)}`} cls="text-red-300" />
            <Row k="TDS deducted (1%)" v={`₹${fmt(txTds, 0)}`} />
            <Row k="Kept after tax" v={`₹${fmt(tx.sell - txTax, 0)}`} cls="text-yellow-300" />
            <p className="text-emerald-200/50">Losses can't be set off against other income. TDS counts toward your tax. Check with a CA.</p>
          </Box>
        </ToolCard>

        <ToolCard n={95} icon={IndianRupee} title="SOL ↔ INR" desc="Convert SOL and rupees at the live rate.">
          <RunButton busy={busy === "inr"} onClick={() => go("inr", () => solInr())}>Load Live Rate</RunButton>
          <Result state={results.inr} />
          {out.inr && (
            <>
              <Two>{F("inS", "SOL", "1")}{F("inR", "Rupees (₹)", "1000")}</Two>
              <Box>
                <Row k="1 SOL" v={`₹${fmt(out.inr.inr, 2)}`} cls="text-yellow-300" />
                <Row k={`${v("inS", "1")} SOL`} v={`₹${fmt(n(v("inS", "1")) * out.inr.inr, 2)}`} />
                <Row k={`₹${v("inR", "1000")}`} v={`${fmt(n(v("inR", "1000")) / out.inr.inr, 6)} SOL`} />
                <Row k="Source" v={out.inr.source} />
              </Box>
            </>
          )}
        </ToolCard>

        <ToolCard n={96} icon={Binary} title="Base58 ↔ Hex" desc="Convert keys, signatures and data between Solana's base58 and hex.">
          {F("b58", "Base58")}
          {F("hex", "Hex")}
          <Two>
            <RunButton busy={false} onClick={() => run("b2h", async () => ({ text: base58ToHex(v("b58")) }))}>Base58 → Hex</RunButton>
            <RunButton busy={false} onClick={() => run("h2b", async () => ({ text: hexToBase58(v("hex")) }))}>Hex → Base58</RunButton>
          </Two>
          <Result state={results.b2h} />
          <Result state={results.h2b} />
        </ToolCard>

        <ToolCard n={97} icon={Timer} title="Slot → Time" desc="When a Solana slot happened. Leave blank for the current slot.">
          {F("st", "Slot")}
          <RunButton busy={busy === "st"} onClick={() => go("st", () => slotTime(connection, v("st")))}>Look Up</RunButton>
          <Result state={results.st} />
          {out.st && (
            <Box>
              <Row k={out.st.current ? "Current slot" : "Slot"} v={out.st.slot.toLocaleString("en-US")} />
              <Row k="Time" v={out.st.time ? new Date(out.st.time).toLocaleString() : "—"} cls="text-yellow-300" />
            </Box>
          )}
        </ToolCard>

        <ToolCard n={98} icon={FileCheck2} title="Transaction Status" desc="Did a transaction go through? Paste its signature.">
          {F("ss", "Transaction signature")}
          <RunButton busy={busy === "ss"} onClick={() => go("ss", () => sigStatus(connection, v("ss")))}>Check</RunButton>
          <Result state={results.ss} />
          {out.ss && (
            <Box>
              {!out.ss.found && <p className="text-red-300 font-bold">Not found: never sent, expired, or not yet seen.</p>}
              {out.ss.found && (
                <>
                  <Row k="Status" v={out.ss.status} cls={out.ss.status === "Failed" ? "text-red-300" : "text-emerald-300"} />
                  <Row k="Slot" v={out.ss.slot?.toLocaleString("en-US")} />
                  {out.ss.err && <Row k="Error" v={out.ss.err} cls="text-red-300" />}
                </>
              )}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={99} icon={Boxes} title="Account Inspector" desc="Any account's owner program, SOL balance, size and whether it's rent-free.">
          {F("ai", "Account address")}
          <RunButton busy={busy === "ai"} onClick={() => go("ai", () => accountInspect(connection, v("ai")))}>Inspect</RunButton>
          <Result state={results.ai} />
          {out.ai && (
            <Box>
              {!out.ai.exists && <p className="text-emerald-200/60">This account doesn't exist (no SOL, never created).</p>}
              {out.ai.exists && (
                <>
                  <Row k="Owner program" v={out.ai.owner} />
                  <Row k="Balance" v={`${fmt(out.ai.sol, 9)} SOL${solPrice ? ` · ${usd(out.ai.sol * solPrice)}` : ""}`} cls="text-yellow-300" />
                  <Row k="Data size" v={`${out.ai.bytes} bytes`} />
                  <Row k="Program (executable)" v={out.ai.executable ? "Yes" : "No"} />
                  <Row k="Rent-free" v={out.ai.rentExempt ? "Yes" : `No (needs ${fmt(out.ai.rentSol, 9)} SOL)`} />
                </>
              )}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={100} icon={ExternalLink} title="Explorer Links" desc="Ready-to-copy links for any address, token or transaction on every major Solana explorer.">
          {F("ex", "Address, token CA or transaction signature")}
          {(isTx || isAddr) && (
            <Box>
              {(isTx
                ? [
                    ["Solscan", `https://solscan.io/tx/${explorer}`],
                    ["Solana Explorer", `https://explorer.solana.com/tx/${explorer}`],
                    ["SolanaFM", `https://solana.fm/tx/${explorer}`],
                  ]
                : [
                    ["Solscan", `https://solscan.io/account/${explorer}`],
                    ["Solana Explorer", `https://explorer.solana.com/address/${explorer}`],
                    ["SolanaFM", `https://solana.fm/address/${explorer}`],
                    ["DexScreener", `https://dexscreener.com/solana/${explorer}`],
                    ["GeckoTerminal", `https://www.geckoterminal.com/solana/tokens/${explorer}`],
                    ["Birdeye", `https://birdeye.so/token/${explorer}?chain=solana`],
                  ]
              ).map(([label, url]) => (
                <Row key={label} k={label} v={<CopyText value={url} className="text-emerald-400 hover:text-white">Copy link</CopyText>} />
              ))}
            </Box>
          )}
          {explorer && !isTx && !isAddr && <p className="text-red-300 font-bold">That isn't a Solana address or signature.</p>}
        </ToolCard>

        <ToolCard n={101} icon={Hourglass} title="Epoch Progress" desc="Solana's current epoch, how far through it is, and when the next one starts (staking rewards pay out then).">
          <RunButton busy={busy === "ep"} onClick={() => go("ep", () => epochInfo(connection))}>Load</RunButton>
          <Result state={results.ep} />
          {out.ep && (
            <Box>
              <Row k="Epoch" v={out.ep.epoch} cls="text-yellow-300" />
              <Row k="Progress" v={`${fmt(out.ep.pct, 2)}%`} />
              <div className="h-1.5 bg-emerald-950 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${out.ep.pct}%` }} />
              </div>
              <Row k="Next epoch in" v={`about ${dur(out.ep.etaSec)}`} />
              <Row k="Slot / block height" v={`${out.ep.slot.toLocaleString("en-US")} / ${out.ep.blockHeight.toLocaleString("en-US")}`} />
            </Box>
          )}
        </ToolCard>
      </div>
    </div>
  );
}
