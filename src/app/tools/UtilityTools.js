"use client";

import CopyText from "../CopyText";
import React, { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { ToolCard, ToolLink, Field, RunButton, Result, Box, Row, Two, Bar, Stats, Note, useTask, useRunner, useTools, useGiven, useSolPrice, usd, fmt, price, num as n } from "./ui";
import { solInr, hexToBase58, base58ToHex, slotTime, sigStatus, accountInspect, epochInfo } from "./moreEngine";
import { percentChange, capPrice, positionSize, parseBuys, averageEntry, breakEven, compound, minReceived, lpShare, impermanentLoss, vesting, indiaTax } from "./calc";
import { cv, cs } from "../currency";

const money = (x) => (!Number.isFinite(x) ? "—" : Math.abs(cv(x)) > 0 && Math.abs(cv(x)) < 0.01 ? cs() + cv(x).toPrecision(4) : usd(x, 2));
const rs = (x) => (Number.isFinite(x) ? `₹${Math.round(x).toLocaleString("en-IN")}` : "—");
const dur = (sec) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
};

export default function UtilityTools() {
  const { connection } = useConnection();
  const { only } = useTools();
  const { results, run } = useRunner();
  const solPrice = useSolPrice();
  const [f, setF] = useState({});
  const v = (k, d = "") => f[k] ?? d;
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const fill = (k) => (text) => setF((p) => ({ ...p, [k]: text }));
  useGiven(98, fill("ss"));
  useGiven(99, fill("ai"));
  useGiven(100, fill("ex"));
  const F = (k, label, d = "", more = {}) => <Field label={label} value={v(k, d)} onChange={set(k)} inputMode="decimal" {...more} />;

  const inr = useTask();
  const st = useTask();
  const ss = useTask();
  const ai = useTask();
  const ep = useTask();
  useEffect(() => {
    if (only === 95 && !inr.data) inr.go(() => solInr());
    if (only === 101 && !ep.data) ep.go(() => epochInfo(connection));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);

  const pc = percentChange(n(v("pcA", "0.0001")), n(v("pcB", "0.0005")));
  const mc = capPrice({ supply: n(v("mcS", "1000000000")), price: n(v("mcP", "0.00001")), target: n(v("mcT", "1000000")) });
  const ps = positionSize({ account: n(v("psA", "1000")), risk: n(v("psR", "2")), entry: n(v("psE", "0.001")), stop: n(v("psS", "0.0008")) });
  const DCA = "100 @ 0.001\n100 @ 0.0008\n100 @ 0.0012";
  const dca = averageEntry(parseBuys(v("dca", DCA)));
  const be = breakEven({ fee: n(v("beF", "0.3")), slip: n(v("beS", "1")) });
  const cg = compound({ start: n(v("cgS", "100")), rate: n(v("cgR", "5")), periods: Math.min(1000, Math.max(0, Math.floor(n(v("cgN", "12"))))) });
  const sl = minReceived({ out: n(v("slO", "1000000")), pct: n(v("slP", "1")) });
  const lp = lpShare({ mine: n(v("lpM", "10")), total: n(v("lpT", "1000")), tvl: n(v("lpV", "50000")) });
  const il = impermanentLoss(n(v("ilR", "2")));
  const vs = vesting({ total: n(v("vsT", "100000000")), tge: n(v("vsG", "10")), cliff: Math.max(0, Math.floor(n(v("vsC", "3")))), months: Math.max(1, Math.floor(n(v("vsM", "12")))) });
  const tx = indiaTax({ buy: n(v("txB", "10000")), sell: n(v("txS", "25000")) });

  const ex = String(v("ex")).trim();
  const isTx = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(ex);
  const isAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(ex);

  return (
    <>
      <ToolCard n={84}>
        <Two>{F("pcA", "From price", "0.0001")}{F("pcB", "To price", "0.0005")}</Two>
        <Stats items={[["Change", Number.isFinite(pc.pct) ? `${pc.pct >= 0 ? "+" : ""}${fmt(pc.pct, 2)}%` : "—", pc.pct >= 0 ? "text-emerald-400" : "text-red-400"], ["Multiple", Number.isFinite(pc.x) ? `${fmt(pc.x, 3)}x` : "—"]]} />
      </ToolCard>

      <ToolCard n={85}>
        {F("mcS", "Total supply", "1000000000")}
        <Two>{F("mcP", "Price now ($)", "0.00001")}{F("mcT", "Target market cap ($)", "1000000")}</Two>
        <Stats items={[["Market cap now", money(mc.cap)], ["Price at the target", price(mc.priceAt), "text-yellow-300"], ["Needed move", Number.isFinite(mc.x) ? `${fmt(mc.x, 2)}x` : "—"]]} />
      </ToolCard>

      <ToolCard n={86}>
        <Two>{F("psA", "Your account ($)", "1000")}{F("psR", "Most you risk (%)", "2")}{F("psE", "Entry price", "0.001")}{F("psS", "Stop-loss price", "0.0008")}</Two>
        <Stats items={[["Buy size", Number.isFinite(ps.size) ? money(ps.size) : "Set a stop", "text-yellow-300"], ["Coins", fmt(ps.coins, ps.coins < 100 ? 6 : 0)], ["Loss at the stop", money(ps.loss), "text-red-400"], ps.short && ["Direction", "Short"]]} />
        <Note>Fees and slippage come on top: a stop in a thin pool can fill lower. A buy bigger than your account means the stop is too close for spot.</Note>
      </ToolCard>

      <ToolCard n={87}>
        <Field label="Your buys: dollars spent @ price" rows={5} value={v("dca", DCA)} onChange={set("dca")} />
        <Stats items={[["Average entry", price(dca.avg), "text-yellow-300"], ["Spent", money(dca.spent)], ["Coins bought", fmt(dca.coins, 2)]]} />
      </ToolCard>

      <ToolCard n={88}>
        <Two>{F("beF", "Fee per trade (%)", "0.3")}{F("beS", "Slippage per trade (%)", "1")}</Two>
        <Stats items={[["Rise needed", Number.isFinite(be) ? `+${fmt(be, 2)}%` : "—", "text-yellow-300"]]} />
        <Note>CreateCrypto adds no fee of its own to spot trades. DEX pools usually take 0.25% to 1%.</Note>
      </ToolCard>

      <ToolCard n={89}>
        {F("cgS", "Start ($)", "100")}
        <Two>{F("cgR", "Change per period (%)", "5")}{F("cgN", "Periods", "12")}</Two>
        <Stats items={[["End value", money(cg.end), "text-yellow-300"], ["Total change", Number.isFinite(cg.pct) ? `${fmt(cg.pct, 2)}%` : "—"]]} />
        <Note>
          Nobody earns the same every month. To see what steady buying really did, use the <ToolLink n={108}>Crypto SIP Back-test</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={90}>
        <Two>{F("slO", "Quoted amount", "1000000")}{F("slP", "Slippage setting (%)", "1")}</Two>
        <Stats items={[["You get at least", fmt(sl.min, 6), "text-yellow-300"], ["You could lose", fmt(sl.risk, 6)]]} />
      </ToolCard>

      <ToolCard n={91}>
        <Two>{F("lpM", "Your LP tokens", "10")}{F("lpT", "All LP tokens", "1000")}{F("lpV", "Pool value ($)", "50000")}</Two>
        <Stats items={[["Your value", money(lp.value), "text-yellow-300"], ["Your share", Number.isFinite(lp.pct) ? `${fmt(lp.pct, 4)}%` : "—"]]} />
      </ToolCard>

      <ToolCard n={92}>
        {F("ilR", "Price multiple (2 = doubled, 0.5 = halved)", "2")}
        <Stats items={[["Loss against holding", Number.isFinite(il) ? `${fmt(il, 2)}%` : "—", "text-red-400"]]} />
        <Note>Before the trading fees you earn. For pools that hold both sides evenly (Raydium, PumpSwap, Meteora dynamic pools).</Note>
      </ToolCard>

      <ToolCard n={93}>
        <Two>{F("vsT", "Coins to unlock", "100000000")}{F("vsG", "Free at launch (%)", "10")}{F("vsC", "Wait before unlocks start (months)", "3")}{F("vsM", "Then monthly unlocks", "12")}</Two>
        <Stats items={[["At launch", fmt(vs.first, 0)], ["Each month", fmt(vs.each, 0), "text-yellow-300"], ["All free in", `month ${vs.done}`]]} />
      </ToolCard>

      <ToolCard n={94}>
        <Two>{F("txB", "Bought for (₹)", "10000")}{F("txS", "Sold for (₹)", "25000")}</Two>
        <Stats items={[["Gain", rs(tx.gain)], ["Tax: 30% + 4% cess", rs(tx.tax), "text-red-400"], ["TDS on the sale (1%)", rs(tx.tds)], ["You keep", rs(tx.kept), "text-yellow-300"]]} />
        <Note>
          An estimate, not tax advice. A loss can't be set off against anything, and TDS counts toward your tax. For all your sales on this site at once, use the <ToolLink n={118}>India Tax Report</ToolLink> and check it with a CA.
        </Note>
      </ToolCard>

      <ToolCard n={95}>
        <Result state={inr.state} />
        {inr.data && (
          <>
            <Stats items={[["1 SOL", `₹${fmt(inr.data.inr, 2)}`, "text-yellow-300"], ["1 US dollar", `₹${fmt(inr.data.rate, 2)}`]]} />
            <Two>
              {F("inS", "SOL", "1")}
              <Box tall><Row k="In rupees" v={`₹${(n(v("inS", "1")) * inr.data.inr).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`} cls="text-yellow-300" /></Box>
              {F("inR", "Rupees (₹)", "1000")}
              <Box tall><Row k="In SOL" v={`${fmt(n(v("inR", "1000")) / inr.data.inr, 6)} SOL`} cls="text-yellow-300" /></Box>
            </Two>
            <Note>
              {inr.data.source}. Indian exchanges charge their own rupee price: see the difference in <ToolLink n={107}>India Premium</ToolLink>.
            </Note>
          </>
        )}
        <RunButton tone="ghost" busy={inr.busy} onClick={() => inr.go(() => solInr())}>
          Refresh the rate
        </RunButton>
      </ToolCard>

      <ToolCard n={96}>
        <Field label="Base58" value={v("b58")} onChange={set("b58")} spellCheck={false} />
        <RunButton disabled={!v("b58")} onClick={() => run("b2h", async () => ({ text: base58ToHex(v("b58")) }))}>
          Base58 to hex
        </RunButton>
        <Result state={results.b2h} />
        <Field label="Hex" value={v("hex")} onChange={set("hex")} spellCheck={false} />
        <RunButton disabled={!v("hex")} onClick={() => run("h2b", async () => ({ text: hexToBase58(v("hex")) }))}>
          Hex to base58
        </RunButton>
        <Result state={results.h2b} />
        <Note>Worked out in your browser. Never paste a wallet's secret key into any website, this one included.</Note>
      </ToolCard>

      <ToolCard n={97}>
        {F("st", "Slot (blank = now)", "", { inputMode: "numeric" })}
        <RunButton busy={st.busy} onClick={() => st.go(() => slotTime(connection, v("st")))}>
          When was it?
        </RunButton>
        <Result state={st.state} />
        {st.data && <Stats items={[[st.data.current ? "Slot now" : "Slot", st.data.slot.toLocaleString("en-US")], ["Time", st.data.time ? new Date(st.data.time).toLocaleString() : "—", "text-yellow-300"]]} />}
      </ToolCard>

      <ToolCard n={98}>
        <Field label="Transaction signature" value={v("ss")} onChange={set("ss")} spellCheck={false} />
        <RunButton busy={ss.busy} disabled={!v("ss").trim()} onClick={() => ss.go(() => sigStatus(connection, v("ss")))}>
          Did it go through?
        </RunButton>
        <Result state={ss.state} />
        {ss.data && (
          <Box tall>
            {!ss.data.found && <p className="text-red-300 font-bold">Not found: never sent, expired, or not seen yet.</p>}
            {ss.data.found && (
              <>
                <Row k="Status" v={ss.data.status} cls={ss.data.status === "Failed" ? "text-red-400" : "text-emerald-400"} />
                <Row k="Slot" v={ss.data.slot?.toLocaleString("en-US")} />
                {ss.data.err && <Row k="Error" v={ss.data.err} cls="text-red-300" />}
                <Note>
                  See what it did with the <ToolLink n={32}>Transaction Inspector</ToolLink>.
                </Note>
              </>
            )}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={99}>
        <Field label="Account address" value={v("ai")} onChange={set("ai")} spellCheck={false} />
        <RunButton busy={ai.busy} disabled={!v("ai").trim()} onClick={() => ai.go(() => accountInspect(connection, v("ai")))}>
          Inspect it
        </RunButton>
        <Result state={ai.state} />
        {ai.data && (
          <Box tall>
            {!ai.data.exists && <p className="text-emerald-200/70">This account doesn't exist (no SOL, never created).</p>}
            {ai.data.exists && (
              <>
                <Row k="Balance" v={`${fmt(ai.data.sol, 9)} SOL${solPrice ? ` · ${usd(ai.data.sol * solPrice)}` : ""}`} cls="text-yellow-300" />
                <Row k="Owned by" v={<span className="font-mono text-xs">{ai.data.owner}</span>} />
                <Row k="Data size" v={`${ai.data.bytes} bytes`} />
                <Row k="Is a program" v={ai.data.executable ? "Yes" : "No"} />
                <Row k="Free of rent" v={ai.data.rentExempt ? "Yes" : `No (needs ${fmt(ai.data.rentSol, 9)} SOL)`} />
              </>
            )}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={100}>
        <Field label="Address, coin or transaction" value={v("ex")} onChange={set("ex")} spellCheck={false} />
        {(isTx || isAddr) && (
          <Box tall>
            {(isTx
              ? [
                  ["Solscan", `https://solscan.io/tx/${ex}`],
                  ["Solana Explorer", `https://explorer.solana.com/tx/${ex}`],
                  ["SolanaFM", `https://solana.fm/tx/${ex}`],
                ]
              : [
                  ["Solscan", `https://solscan.io/account/${ex}`],
                  ["Solana Explorer", `https://explorer.solana.com/address/${ex}`],
                  ["SolanaFM", `https://solana.fm/address/${ex}`],
                  ["DexScreener", `https://dexscreener.com/solana/${ex}`],
                  ["GeckoTerminal", `https://www.geckoterminal.com/solana/tokens/${ex}`],
                  ["Birdeye", `https://birdeye.so/token/${ex}?chain=solana`],
                ]
            ).map(([label, url]) => (
              <Row key={label} k={label} v={<CopyText value={url} className="text-emerald-400 hover:text-white">Copy link</CopyText>} />
            ))}
          </Box>
        )}
        {ex && !isTx && !isAddr && <p className="text-red-300 font-bold text-sm">That isn't a Solana address or signature.</p>}
      </ToolCard>

      <ToolCard n={101}>
        <Result state={ep.state} />
        {ep.data && (
          <>
            <Stats items={[["Epoch", ep.data.epoch, "text-yellow-300"], ["Done", `${fmt(ep.data.pct, 2)}%`], ["Next one in", `about ${dur(ep.data.etaSec)}`]]} />
            <Bar pct={ep.data.pct} />
            <Box tall>
              <Row k="Slot" v={ep.data.slot.toLocaleString("en-US")} />
              <Row k="Block height" v={ep.data.blockHeight.toLocaleString("en-US")} />
              <Note>Staking rewards are paid when an epoch ends.</Note>
            </Box>
          </>
        )}
        <RunButton tone="ghost" busy={ep.busy} onClick={() => ep.go(() => epochInfo(connection))}>
          Refresh
        </RunButton>
      </ToolCard>
    </>
  );
}
