"use client";

// Market → Ethereum: the network block by block over the last 24 hours (gas, blob fees, how full blocks are, the ETH
// burnt), today's cheapest hours, what a send costs now, and Ether against Bitcoin since 2017. Every figure is read from
// public Ethereum servers (api/hubMore.js "eth") or from real daily closes (market brain); nothing is estimated.
import React, { useMemo, useState } from "react";
import { LineChart } from "../../vizKit";
import { CardPage } from "./Cards";
import { useKind, Need, Seg, Say, B, Foot, Facts, Hero, Columns, useBtc, useCloses, usd, Wait, Nothing } from "./kit";

const gwei = (v) => (v == null ? "—" : v >= 10 ? `${v.toFixed(1)} gwei` : v >= 1 ? `${v.toFixed(2)} gwei` : `${v.toPrecision(2)} gwei`);
const pct = (v) => (v == null ? "—" : `${Math.round(v)}%`);
const hourName = (t) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", hour12: true }).replace(/\s/g, " ").toLowerCase();
const hourSpan = (t) => `${hourName(t)} to ${hourName(t + 3600e3)}`;
// the hours of the last day, without the hour still running (it has only some of its blocks)
const whole = (d) => (d?.hourly || []).filter((h) => h.n >= 200);

function Now() {
  const q = useKind("eth");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Hero value={gwei(d.base)} sub={`the base fee of the newest block (#${d.block.toLocaleString("en-US")}); it is burnt, and a tip of about ${gwei(d.tip)} goes to the block's maker.`} />
          <Facts
            items={[
              ["Send ETH", d.costs.send != null ? usd(d.costs.send) : "—", "21,000 gas"],
              ["Send a token", d.costs.token != null ? usd(d.costs.token) : "—", "65,000 gas"],
              ["A swap", d.costs.swap != null ? usd(d.costs.swap) : "—", "180,000 gas"],
              ["Blocks full", pct(d.used), "last 25 blocks; over 50% raises the fee"],
              ["A block every", `${d.every} s`, `${d.blocks24.toLocaleString("en-US")} in 24 hours`],
              ["Blob fee", gwei(d.blob), `blob space ${pct(d.blobUsed)} used`],
            ]}
          />
          <Foot>Read from public Ethereum servers in the last few minutes. Costs at the base fee plus the middle tip of the last 25 blocks, at Binance&apos;s ETH price. Wallets usually add a little to be sure.</Foot>
        </>
      )}
    </Need>
  );
}

function Gas() {
  const q = useKind("eth");
  return (
    <Need q={q}>
      {(d) => {
        const h = whole(d);
        if (h.length < 6) return <Nothing>Not enough hours read yet.</Nothing>;
        const hi = h.reduce((a, x) => (x.base > a.base ? x : a), h[0]);
        const lo = h.reduce((a, x) => (x.base < a.base ? x : a), h[0]);
        return (
          <>
            <Say>
              Over the last day the base fee was highest from <B>{hourSpan(hi.t)}</B> ({gwei(hi.base)}) and lowest from <B>{hourSpan(lo.t)}</B> ({gwei(lo.base)}), your time.
            </Say>
            <LineChart
              series={[
                { name: "Base fee", points: h.map((x) => ({ t: x.t, v: x.base })) },
                { name: "Middle tip", points: h.filter((x) => x.tip != null).map((x) => ({ t: x.t, v: x.tip })), dash: true },
              ]}
              fmt={(v) => gwei(v)}
              fmtT={(t) => hourName(t)}
              height={200}
              label="Ethereum's base fee and tip, hour by hour"
            />
            <Foot>The average base fee of each hour&apos;s blocks (about 300 an hour) and the middle tip paid on top, last 24 hours.</Foot>
          </>
        );
      }}
    </Need>
  );
}

function Cheapest() {
  const q = useKind("eth");
  return (
    <Need q={q}>
      {(d) => {
        const h = whole(d);
        if (h.length < 12) return <Nothing>Not enough hours read yet.</Nothing>;
        const sorted = [...h].sort((a, b) => a.base - b.base);
        const cheap = new Set(sorted.slice(0, 3).map((x) => x.t));
        const ratio = sorted.at(-1).base / Math.max(1e-9, sorted[0].base);
        return (
          <>
            <Say>
              The three cheapest hours of the last day were <B>{sorted.slice(0, 3).map((x) => hourName(x.t)).join(", ")}</B> (your time). The dearest hour cost <B>{ratio.toFixed(1)} times</B> the cheapest.
            </Say>
            <Columns items={h.map((x) => ({ name: hourName(x.t), full: hourSpan(x.t), v: x.base, strong: cheap.has(x.t) }))} fmt={(v) => gwei(v)} every={3} height={170} label="Base fee by hour" nameHead="Hour" />
            <Foot>Each hour&apos;s average base fee over the last 24 hours; the bold ones were cheapest. Only one day: a quiet hour today can be busy tomorrow.</Foot>
          </>
        );
      }}
    </Need>
  );
}

function Full() {
  const q = useKind("eth");
  return (
    <Need q={q}>
      {(d) => {
        const h = whole(d);
        if (h.length < 6) return <Nothing>Not enough hours read yet.</Nothing>;
        const over = h.filter((x) => x.used > 50).length;
        return (
          <>
            <Say>
              Blocks were more than half full in <B>{over} of {h.length}</B> hours. Ethereum aims for half-full blocks: fuller ones raise the next fee by up to 12.5%, emptier ones lower it.
            </Say>
            <Columns items={h.map((x) => ({ name: hourName(x.t), full: hourSpan(x.t), v: x.used }))} fmt={(v) => `${Math.round(v)}%`} every={3} refs={[{ v: 50, name: "half" }]} height={160} label="How full blocks were, by hour" nameHead="Hour" />
            <Foot>Gas used against each block&apos;s limit ({(d.limit / 1e6).toFixed(0)} million gas now), averaged by hour, last 24 hours.</Foot>
          </>
        );
      }}
    </Need>
  );
}

function Burn() {
  const q = useKind("eth");
  return (
    <Need q={q}>
      {(d) => {
        const h = whole(d);
        return (
          <>
            <Hero value={`${d.burn24.toLocaleString("en-US", { maximumFractionDigits: 2 })} ETH`} sub={d.ethUsd ? `burnt in the last 24 hours, about ${usd(d.burn24 * d.ethUsd)} at today's price.` : "burnt in the last 24 hours."} />
            {h.length >= 6 && <Columns items={h.map((x) => ({ name: hourName(x.t), full: hourSpan(x.t), v: x.burn }))} fmt={(v) => `${v.toFixed(2)} ETH`} every={3} height={150} label="ETH burnt by hour" nameHead="Hour" />}
            <Foot>Every block burns its base fee times the gas it used (since August 2021). Block by block from fee histories; each block&apos;s gas limit read once every 1,024 blocks (it moves at most 0.1% a block). New ETH paid to stakers isn&apos;t counted here.</Foot>
          </>
        );
      }}
    </Need>
  );
}

function Blobs() {
  const q = useKind("eth");
  return (
    <Need q={q}>
      {(d) => {
        const h = whole(d).filter((x) => x.blob != null);
        if (h.length < 6) return <Nothing>No blob figures read yet.</Nothing>;
        const avg = h.reduce((a, x) => a + x.blobUsed, 0) / h.length;
        return (
          <>
            <Say>
              Layer-2 networks (Base, Arbitrum, Optimism…) post their data to Ethereum as blobs. Blob space was <B>{Math.round(avg)}%</B> used on average today, and its fee is <B>{gwei(d.blob)}</B> now.
            </Say>
            <Columns items={h.map((x) => ({ name: hourName(x.t), full: hourSpan(x.t), v: x.blobUsed }))} fmt={(v) => `${Math.round(v)}%`} every={3} height={150} label="Blob space used, by hour" nameHead="Hour" />
            <Foot>Blob gas used against each block&apos;s blob limit, averaged by hour, last 24 hours. When blob space is cheap, layer-2 fees stay low.</Foot>
          </>
        );
      }}
    </Need>
  );
}

function EthBtc() {
  const bq = useBtc();
  const eq = useCloses("ethereum");
  const btc = bq.d;
  const eth = eq.d;
  const [span, setSpan] = useState("3y");
  const pts = useMemo(() => {
    if (!btc?.c || !eth?.c) return null;
    const out = [];
    for (let i = 0; i < eth.c.length; i++) {
      const e = eth.c[i];
      const b = btc.c[eth.from + i - btc.from];
      if (e > 0 && b > 0) out.push({ t: (eth.from + i) * 86400000, v: e / b });
    }
    return out;
  }, [btc, eth]);
  if (!pts) return <Wait h={260} text={bq.err || eq.err ? "This source isn't answering right now. It is asked again on its own." : undefined} />;
  if (pts.length < 60) return <Nothing>Not enough real closes yet.</Nothing>;
  const days = { "1y": 365, "3y": 1095, all: 1e6 }[span];
  const l = pts.slice(-days);
  const now = l.at(-1).v;
  const hi = l.reduce((a, x) => (x.v > a.v ? x : a), l[0]);
  const first = l[0].v;
  return (
    <>
      <div className="mb-2.5">
        <Seg label="Period" value={span} options={[["1y", "1 year"], ["3y", "3 years"], ["all", "Since 2017"]]} onChange={setSpan} />
      </div>
      <Say>
        One ETH buys <B>{now.toFixed(4)} BTC</B> today: {now >= first ? "up" : "down"} <B>{Math.abs((now / first - 1) * 100).toFixed(0)}%</B> over this period, and {((1 - now / hi.v) * 100).toFixed(0)}% below its high of {hi.v.toFixed(4)} on {new Date(hi.t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}.
      </Say>
      <LineChart series={[{ name: "ETH in BTC", points: l }]} fmt={(v) => v.toFixed(4)} height={200} label="Ether priced in Bitcoin" />
      <Foot>Daily closes of ETH and BTC (Binance), today&apos;s live prices last. A rising line = Ether doing better than Bitcoin.</Foot>
    </>
  );
}

const SET = { ethnow: Now, ethgas: Gas, ethcheap: Cheapest, ethfull: Full, ethburn: Burn, ethblobs: Blobs, ethbtc: EthBtc };
export { SET };
export default function Ethereum(ctx) {
  return <CardPage page="eth" set={SET} title="Ethereum" note="Ethereum's network block by block over the last day: fees, the cheapest hours, how full blocks are, the ETH burnt, layer-2 data, and Ether against Bitcoin." {...ctx} />;
}
