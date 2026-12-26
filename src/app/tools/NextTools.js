"use client";

// Tools 102-118. Their data and rules are in nextEngine.js (which the tools robot runs too).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { AlertTriangle, CheckCircle2, Copy, Check, Download, ShieldAlert, ShieldCheck, Upload } from "lucide-react";
import { useUsdInr } from "../fx";
import { savedTrades } from "../jupiterSwap";
import { ltMarkets } from "../lighter";
import { LineChart, BarList, HeatGrid } from "../vizKit";
import { ToolCard, ToolLink, CoinField, PickCoin, Field, RunButton, Result, Box, Row, Two, Stats, Checks, Note, Acct, Pills, useTask, useTools, usd, short, fmt, price, pct, pctCls, ago, num, capText, useGiven, Logo, useAccountRent, solText } from "./ui";
import { downloadText } from "./solanaTools";
import { futuresTrade } from "./calc";
import { coinXray, honeypotTest, realOrFake, topTraders, venuesOf, indiaPremium, sipTest, fundingBoard, newListings, networkFees, tickerCheck, busyHours, writerPrompt, aiWrite, taxReport, taxCsv, rupeeRates, chainName } from "./nextEngine";
import { cv, cs, moneyShort as moneyShortCur } from "../currency";

const rs = (x, d = 0) => (Number.isFinite(x) ? `₹${x.toLocaleString("en-IN", { maximumFractionDigits: d })}` : "—");
const money = (x) => (!Number.isFinite(x) ? "—" : `${x < 0 ? "-" : ""}$${Math.abs(x).toLocaleString("en-US", { maximumFractionDigits: Math.abs(x) < 100 ? 2 : 0 })}`);
const gain = (x) => (Number.isFinite(x) ? `${x >= 0 ? "+" : "-"}$${Math.abs(x).toLocaleString("en-US", { maximumFractionDigits: Math.abs(x) < 100 ? 2 : 0 })}` : "—");
const EX = { binance: "Binance", okx: "OKX", bybit: "Bybit", kucoin: "KuCoin", gate: "Gate", bitget: "Bitget", mexc: "MEXC", coindcx: "CoinDCX", wazirx: "WazirX", coinbase: "Coinbase" };
const Who = ({ w }) => <Acct a={w.wallet} label={w.name || short(w.wallet)} />;

// Loads once when its tool is opened, again on Refresh
function useAuto(n, load) {
  const { only } = useTools();
  const t = useTask();
  useEffect(() => {
    if (only === n && !t.data && !t.busy) t.go(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);
  return [t, <RunButton key="again" tone="ghost" busy={t.busy} onClick={() => t.go(load)}>Refresh</RunButton>];
}

const LEVEL = {
  good: ["border-emerald-500/50 bg-emerald-500/10", ShieldCheck, "text-emerald-400", "Looks clean"],
  ok: ["border-emerald-500/40 bg-emerald-500/[0.07]", ShieldCheck, "text-emerald-400", "No trap found"],
  careful: ["border-yellow-400/50 bg-yellow-400/10", AlertTriangle, "text-yellow-300", "Be careful"],
  bad: ["border-red-500/50 bg-red-500/10", ShieldAlert, "text-red-400", "Danger"],
};
const Verdict = ({ level, title, children }) => {
  const [box, Icon, ink, name] = LEVEL[level];
  return (
    <div className={`rounded-xl border p-3.5 flex gap-3 ${box}`}>
      <Icon className={`w-8 h-8 shrink-0 ${ink}`} />
      <div className="min-w-0">
        <p className="text-white font-black text-lg leading-tight">{title || name}</p>
        <div className="text-[13px] text-emerald-100/80">{children}</div>
      </div>
    </div>
  );
};

/* ---------- 102 ---------- */
function Xray() {
  const { connection } = useConnection();
  const { coin: ca } = useTools();
  const t = useTask();
  const d = t.data?.mint === ca ? t.data : null;
  const mk = d?.rug.market;
  return (
    <>
      <CoinField />
      <RunButton busy={t.busy} disabled={!ca} onClick={() => t.go((s) => coinXray(connection, ca, s))}>
        X-ray this coin
      </RunButton>
      <Result state={t.state} />
      {d && (
        <>
          <Verdict level={d.verdict.level}>{d.verdict.say}</Verdict>
          <Stats
            items={[
              ["Price", price(mk?.priceUsd ?? d.info?.priceUsd)],
              ["Market cap", capText(mk?.marketCap || d.info?.marketCap) || "—"],
              ["Liquidity", mk ? (mk.onCurve ? "On its curve" : capText(mk.liquidityUsd) || "$0") : "—"],
              ["24 hours", pct(mk?.change24 ?? d.info?.change24), pctCls(mk?.change24 ?? d.info?.change24)],
              ["Holders", d.info?.holders != null ? fmt(d.info.holders, 0) : "—"],
              ["Traders today", d.info?.traders24 != null ? fmt(d.info.traders24, 0) : "—"],
              ["Age", mk?.createdAt ? ago(mk.createdAt) : d.info?.createdAt ? ago(d.info.createdAt) : "—"],
              ["Rug-check score", `${d.rug.score}/100`, d.rug.score >= 80 ? "text-emerald-400" : d.rug.score >= 50 ? "text-yellow-300" : "text-red-400"],
            ]}
          />
          {[
            ["Danger", d.verdict.bad, false],
            ["Watch out", d.verdict.warn, null],
            ["Good signs", d.verdict.good, true],
          ].map(
            ([title, list, ok]) =>
              list.length > 0 && (
                <Box key={title} tall>
                  <p className="text-white font-black text-sm">{title}</p>
                  <Checks rows={list.map((x) => ({ label: x, ok }))} />
                </Box>
              )
          )}
          {d.creator && (
            <Box tall>
              <Row k="Creator" v={<Acct a={d.creator.wallet} />} />
              <Row k="Creator still holds" v={d.creator.pct != null ? `${d.creator.pct.toFixed(2)}%` : "couldn't be read"} cls={d.creator.pct > 10 ? "text-yellow-300" : "text-white"} />
            </Box>
          )}
          {d.traders?.trades > 0 && (
            <Box tall>
              <Row k={`Its last ${fmt(d.traders.trades, 0)} trades`} v={`${fmt(d.traders.wallets, 0)} wallets`} />
              <Row k="Bought" v={money(d.traders.buyUsd)} cls="text-emerald-400" />
              <Row k="Sold" v={money(d.traders.sellUsd)} cls="text-red-400" />
              {d.traders.winners[0] && <Row k="Best trader in them" v={<><Who w={d.traders.winners[0]} /> {gain(d.traders.winners[0].won + d.traders.winners[0].open)}</>} />}
            </Box>
          )}
          <Note>
            Go deeper: <ToolLink n={105}>top traders</ToolLink>, <ToolLink n={41}>early buyers</ToolLink>, <ToolLink n={40}>holder spread</ToolLink>. Checks can miss a new trick, so never put in more than you can lose.
          </Note>
        </>
      )}
    </>
  );
}

/* ---------- 103 ---------- */
function Honeypot() {
  const { coin, examples } = useTools();
  const [q, setQ] = useState(coin || "");
  useGiven(103, setQ);
  const t = useTask();
  const share = (x) => (x == null ? "—" : `${(x * 100).toFixed(x > 0 && x < 0.01 ? 2 : 1)}%`);
  return (
    <>
      <Field label="Coin address (any network) or name" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && q.trim() && t.go((s) => honeypotTest(q, s))} placeholder="0x... or a Solana address" spellCheck={false} />
      {!q && examples?.coin && (
        <button type="button" onClick={() => setQ(examples.coin.mint)} className="text-[12px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2 py-1">
          Try it with {examples.coin.sym}
        </button>
      )}
      <RunButton busy={t.busy} disabled={!q.trim()} onClick={() => t.go((s) => honeypotTest(q, s))}>
        Can it be sold?
      </RunButton>
      <Result state={t.state} />
      {t.data?.map((c) => (
        <div key={c.chain} className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Logo src={c.logo} mint={c.address} sym={c.symbol} size="w-8 h-8" />
            <p className="text-white font-black min-w-0 truncate">
              {c.name || short(c.address)} <span className="text-emerald-400">{c.symbol}</span> <span className="text-emerald-200/55 font-bold text-xs">{chainName(c.chain)}</span>
            </p>
          </div>
          <Verdict
            level={c.sell === "yes" ? "ok" : c.sell === "no" ? "bad" : "careful"}
            title={c.sell === "yes" ? "It can be sold" : c.sell === "no" ? "Don't buy it" : c.sell === "none" ? "No test for this network" : "Not tested yet"}
          >
            {c.sell === "yes" ? "A test sale works and no known trap was found in the coin." : c.sell === "no" ? `Reason: ${c.why || "it failed the scam check"}.` : c.sell === "none" ? "Contract scanners don't cover this network, so we can't promise anything about it." : `The scanner hasn't finished with this coin${c.why ? ` (${c.why})` : ""}. Try again in a few minutes.`}
          </Verdict>
          <Stats
            items={[
              c.tax && ["Tax when you buy", share(c.tax.buy), c.tax.buy > 0.05 ? "text-red-400" : "text-white"],
              c.tax && ["Tax when you sell", share(c.tax.sell), c.tax.sell > 0.05 ? "text-red-400" : "text-white"],
              ["Liquidity", c.onCurve ? "On its curve" : capText(c.liq) || "—"],
              c.buys != null && ["Buys / sells 24h", `${fmt(c.buys, 0)} / ${fmt(c.sells, 0)}`],
            ]}
          />
        </div>
      ))}
      <Note>Solana coins: authorities, trap extensions and a real sell quote. Other networks: the contract is read and a buy and a sell are test-run on it.</Note>
    </>
  );
}

/* ---------- 104 ---------- */
function RealFake() {
  const [q, setQ] = useState("");
  const { open, setCoin } = useTools();
  const t = useTask();
  const d = t.data;
  const go = () => t.go(() => realOrFake(q));
  return (
    <>
      <Field label="Coin name or ticker" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && q.trim().length > 1 && go()} placeholder="PEPE, Bonk, Trump..." />
      <RunButton busy={t.busy} disabled={q.trim().length < 2} onClick={go}>
        Find the real one
      </RunButton>
      <Result state={t.state} />
      {d?.real && (
        <div className="rounded-xl border border-emerald-500/50 bg-emerald-500/10 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <Logo src={d.real.logo} mint={d.real.id} sym={d.real.symbol} size="w-11 h-11" />
            <div className="min-w-0 flex-1">
              <p className="text-white font-black text-base truncate">
                {d.real.name} <span className="text-emerald-400">{d.real.symbol}</span>
              </p>
              <p className="text-xs text-emerald-200/70">
                The one on exchanges · {capText(d.real.mcap) || "—"} · {price(d.real.price)}
              </p>
            </div>
            <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
          </div>
          {d.real.official.length > 0 ? (
            d.real.official.map((o) => <Row key={o.chain} k={`Official on ${o.chain}`} v={<Acct a={o.address} />} />)
          ) : (
            <p className="text-[13px] text-emerald-100/80">{d.real.native ? `It is ${chainName(d.real.native)}'s own coin: it has no contract address there.` : "It has its own network, so any contract address with this name is a wrapped copy or a fake."}</p>
          )}
        </div>
      )}
      {d && !d.real && <p className="text-sm text-white font-bold">No coin called {d.q} trades on the big exchanges. Anyone can make a coin with this name, so check the address with the project itself.</p>}
      {d?.copies.length > 0 && (
        <Box>
          <p className="text-white font-black text-sm">
            {d.real ? "Other coins using this name" : "Coins using this name"} <span className="text-emerald-200/50 font-normal">({d.copies.length})</span>
          </p>
          {d.copies.map((c) => (
            <div key={`${c.chain}${c.address}`} className="flex items-center gap-2.5 py-1">
              <Logo src={c.logo} mint={c.address} sym={c.symbol} />
              <span className="min-w-0 flex-1">
                <span className="block text-white font-bold truncate">
                  {c.name} <span className="text-emerald-200/55 font-normal">{chainName(c.chain)}</span> {c.verified && <span className="text-emerald-400">verified on Solana</span>}
                </span>
                <span className="block text-xs text-emerald-200/60">
                  <Acct a={c.address} /> · {capText(c.mcap) || "no market cap"} · liquidity {c.liq != null ? capText(c.liq) || "$0" : "—"}
                </span>
              </span>
              {c.chain === "solana" && (
                <button type="button" onClick={() => { setCoin(c.address); open(102); }} className="text-xs font-bold text-emerald-400 hover:text-white underline">
                  X-ray
                </button>
              )}
            </div>
          ))}
        </Box>
      )}
      {d && <Note>{d.real ? "A coin here can still be a real project's token on another network. If its address isn't in the green box, ask the project before you buy." : "The biggest one is not always the first one. The oldest address and the project's own links tell you more."}</Note>}
    </>
  );
}

/* ---------- 105 ---------- */
function Traders() {
  const { coin: ca } = useTools();
  const [tab, setTab] = useState("winners");
  const t = useTask();
  const d = t.data?.mint === ca ? t.data : null;
  const list = d ? d[tab] || [] : [];
  const span = d?.from ? (d.to - d.from) / 3600000 : 0;
  return (
    <>
      <CoinField />
      <RunButton busy={t.busy} disabled={!ca} onClick={() => t.go(() => topTraders(ca))}>
        Show who is trading it
      </RunButton>
      <Result state={t.state} />
      {d && !d.trades && <p className="text-sm text-emerald-200/70">No trades found for this coin.</p>}
      {d?.trades > 0 && (
        <>
          <Stats items={[["Trades read", fmt(d.trades, 0)], ["Wallets", fmt(d.wallets, 0)], ["Bought", money(d.buyUsd), "text-emerald-400"], ["Sold", money(d.sellUsd), "text-red-400"]]} />
          <Pills items={[["winners", "Made money"], ["losers", "Lost money"], ["buyers", "Biggest buyers"], ["sellers", "Biggest sellers"], ["big", "Biggest trades"]]} value={tab} onChange={setTab} />
          <Box>
            {!list.length && <p className="text-emerald-200/60">Nobody in these trades.</p>}
            {tab === "big"
              ? list.map((x, i) => <Row key={i} k={<><span className={x.buy ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>{x.buy ? "Buy" : "Sell"}</span> <Who w={x} /></>} v={<>{money(x.usd)} <span className="text-emerald-200/50 font-normal">{ago(x.t)} ago</span></>} />)
              : list.map((x, i) => {
                  const net = x.won + x.open;
                  return (
                    <div key={x.wallet} className="border-b border-emerald-900/30 last:border-0 pb-1.5">
                      <Row
                        k={<>{i + 1}. <Who w={x} /></>}
                        v={tab === "buyers" ? money(x.inUsd) : tab === "sellers" ? money(x.outUsd) : gain(net)}
                        cls={tab === "buyers" ? "text-emerald-400" : tab === "sellers" ? "text-red-400" : net >= 0 ? "text-emerald-400" : "text-red-400"}
                      />
                      <p className="text-[11.5px] text-emerald-200/60">
                        {x.buys} buys {money(x.inUsd)} · {x.sells} sells {money(x.outUsd)}
                        {x.heldUsd > 1 ? ` · still holds ${money(x.heldUsd)}` : ""}
                        {x.before ? " · also sold coins it had from before" : ""}
                      </p>
                    </div>
                  );
                })}
          </Box>
          <Note>
            From the coin's newest real trades ({d.source}{span > 0 ? `, the last ${span < 1 ? `${Math.round(span * 60)} minutes` : span < 48 ? `${span.toFixed(1)} hours` : `${Math.round(span / 24)} days`}` : ""}{d.whole ? ", its whole life" : ""}). Profit counts only coins bought and sold inside them, plus what those coins still held are worth now.
          </Note>
        </>
      )}
    </>
  );
}

/* ---------- 106 ---------- */
function Everywhere() {
  const [c, setC] = useState(null);
  const t = useTask();
  const pick = (x) => {
    setC(x);
    if (x) t.go(() => venuesOf(x.cgId));
  };
  const d = c && t.data ? t.data : null;
  return (
    <>
      <PickCoin label="Coin" picked={c} onPick={pick} filter={(x) => Boolean(x.cgId)} placeholder="Bitcoin, Kaspa, Pepe..." />
      <Result state={t.state} />
      {d && (
        <>
          {d.gap != null && <Stats items={[["Cheapest", d.venues[0].name, "text-emerald-400"], ["There", price(d.venues[0].price)], ["Dearest", d.venues.at(-1).name], ["Gap", `${d.gap.toFixed(2)}%`, d.gap > 0.5 ? "text-yellow-300" : "text-white"]]} />}
          <Box tall>
            <table className="w-full text-[13px]" style={{ fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr className="text-emerald-200/55 text-xs">
                  <th className="text-left font-bold py-1">Exchange</th>
                  <th className="text-right font-bold">Price</th>
                  <th className="text-right font-bold">Above cheapest</th>
                  <th className="text-right font-bold hidden sm:table-cell">Volume 24h</th>
                </tr>
              </thead>
              <tbody>
                {d.venues.map((v) => (
                  <tr key={v.ex} className="border-t border-emerald-900/40">
                    <td className="py-1.5 text-white font-bold">{v.name}</td>
                    <td className="text-right text-white font-bold">{price(v.price)}</td>
                    <td className="text-right text-emerald-200/80">{v.over > 0.005 ? `+${v.over.toFixed(2)}%` : "cheapest"}</td>
                    <td className="text-right text-emerald-200/70 hidden sm:table-cell">{capText(v.vol) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.rupee.map((v) => (
              <Row key={v.ex} k={`${v.name} in rupees`} v={rs(v.inr, v.inr < 100 ? 4 : 0)} />
            ))}
          </Box>
          <Note>
            Prices are read about once a minute. Trading fees (often 0.1% to 0.5%) and withdrawal fees eat most small gaps. In rupees, compare with <ToolLink n={107}>India Premium</ToolLink>.
          </Note>
        </>
      )}
    </>
  );
}

/* ---------- 107 ---------- */
function India() {
  const rate = useUsdInr();
  const { only } = useTools();
  const t = useTask();
  const [sort, setSort] = useState("big");
  useEffect(() => {
    if (only === 107 && rate > 0 && !t.data) t.go(() => indiaPremium(rate));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only, rate]);
  const d = t.data;
  const rows = useMemo(() => {
    if (!d) return [];
    const by = { big: (a, b) => (b.mcap || 0) - (a.mcap || 0), high: (a, b) => b.over - a.over, low: (a, b) => a.over - b.over };
    // the extremes only among markets that really trade
    return d.rows.filter((r) => sort === "big" || r.vol > 5000).sort(by[sort]).slice(0, 40);
  }, [d, sort]);
  return (
    <>
      <Result state={t.state} />
      {d && (
        <>
          <Stats items={[["Average premium", d.avg != null ? `${d.avg >= 0 ? "+" : ""}${d.avg.toFixed(2)}%` : "—", "text-yellow-300"], ["1 US dollar (bank rate)", rs(d.rate, 2)], ...d.usdt.map((u) => [`USDT on ${EX[u.ex]}`, `${rs(u.inr, 2)}`])]} />
          <Pills items={[["big", "Biggest coins"], ["high", "Most expensive in India"], ["low", "Cheapest in India"]]} value={sort} onChange={setSort} />
          <Box>
            {rows.map((r) => (
              <div key={`${r.ex}${r.id}`} className="flex items-center gap-2.5 py-0.5">
                <Logo src={r.image} mint={r.id} sym={r.sym} />
                <span className="min-w-0 flex-1">
                  <span className="block text-white font-bold truncate">{r.name} <span className="text-emerald-200/55 font-normal">{EX[r.ex]}</span></span>
                  <span className="block text-xs text-emerald-200/60">{rs(r.inr, r.inr < 100 ? 4 : 0)} there · {rs(r.world, r.world < 100 ? 4 : 0)} in the world</span>
                </span>
                <b className={r.over > 3 ? "text-yellow-300" : r.over < 0 ? "text-emerald-400" : "text-white"}>{`${r.over >= 0 ? "+" : ""}${r.over.toFixed(2)}%`}</b>
              </div>
            ))}
          </Box>
          <Note>Premium = the exchange's rupee price against the same coin's world price in dollars at the bank rate. Indian exchanges usually cost a little more because rupees reach them slowly.</Note>
        </>
      )}
      <RunButton tone="ghost" busy={t.busy} onClick={() => t.go(() => indiaPremium(rate))}>
        Refresh
      </RunButton>
    </>
  );
}

/* ---------- 108 ---------- */
function Sip() {
  const [c, setC] = useState(null);
  const [f, setF] = useState({ amount: "1000", every: "month", years: "3", money: "inr" });
  const t = useTask();
  const d = t.data;
  const cur = (x, dd = 0) => (d?.rupees ? rs(x, dd) : usd(x, dd));
  return (
    <>
      <PickCoin label="Coin" picked={c} onPick={setC} filter={(x) => Boolean(x.cgId)} placeholder="Bitcoin, Ethereum, Solana..." />
      <Two>
        <Field label={`Amount each time (${f.money === "inr" ? "₹" : "$"})`} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} inputMode="decimal" />
        <div className="space-y-1">
          <span className="text-xs font-bold text-emerald-200/70">Money</span>
          <Pills items={[["inr", "₹ Rupees"], ["usd", "$ Dollars"]]} value={f.money} onChange={(money) => setF({ ...f, money })} />
        </div>
        <div className="space-y-1">
          <span className="text-xs font-bold text-emerald-200/70">How often</span>
          <Pills items={[["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"]]} value={f.every} onChange={(every) => setF({ ...f, every })} />
        </div>
        <div className="space-y-1">
          <span className="text-xs font-bold text-emerald-200/70">For the last</span>
          <Pills items={[["1", "1 year"], ["3", "3 years"], ["5", "5 years"], ["0", "All of it"]]} value={f.years} onChange={(years) => setF({ ...f, years })} />
        </div>
      </Two>
      <RunButton busy={t.busy} disabled={!c} onClick={() => t.go((s) => sipTest(c, { amount: num(f.amount), every: f.every, years: num(f.years), money: f.money }, s))}>
        Show what it would be worth
      </RunButton>
      <Result state={t.state} />
      {d && (
        <>
          <Stats
            items={[
              ["You put in", cur(d.put)],
              ["Worth today", cur(d.worth), d.worth >= d.put ? "text-emerald-400" : "text-red-400"],
              ["Gain or loss", `${d.pct >= 0 ? "+" : ""}${fmt(d.pct, 1)}%`, d.pct >= 0 ? "text-emerald-400" : "text-red-400"],
              ["Worst moment", `${fmt(d.worst, 1)}%`, "text-red-300"],
            ]}
          />
          <LineChart
            label={`${d.name}: money put in and what it was worth`}
            zero
            fmt={(v) => (d.rupees ? `₹${v >= 1e7 ? `${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : v >= 1e4 ? `${(v / 1e3).toFixed(0)}K` : Math.round(v).toLocaleString("en-IN")}` : `$${v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${(v / 1e3).toFixed(0)}K` : Math.round(v).toLocaleString("en-US")}`)}
            series={[
              { name: "Worth", points: d.points.map((p) => ({ t: p.t, v: p.worth })), area: true },
              { name: "Put in", points: d.points.map((p) => ({ t: p.t, v: p.put })) },
            ]}
          />
          <Box tall>
            <Row k="Buys" v={`${fmt(d.buys, 0)}, from ${new Date(d.points[0].t).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}`} />
            <Row k="Coins collected" v={`${fmt(d.coins, 6)} ${d.symbol}`} />
            <Row k="Average price paid" v={cur(d.avg, 2)} />
            {d.lump != null && <Row k="All of it on day one instead" v={cur(d.lump)} cls={d.lump > d.worth ? "text-yellow-300" : "text-white"} />}
          </Box>
          <Note>
            Real daily closing prices from {d.source}{d.rupees ? ", in rupees at each day's official rate" : d.asked === "inr" ? ". The rupee's past rates couldn't be read, so this is in dollars" : ""}. Fees and tax aren't counted. The past says nothing certain about the future.
          </Note>
        </>
      )}
    </>
  );
}

/* ---------- 109 ---------- */
function WhatIf() {
  const [a, setA] = useState(null);
  const [b, setB] = useState(null);
  const x = a && b && a.marketCap > 0 && b.marketCap > 0 ? b.marketCap / a.marketCap : null;
  return (
    <>
      <PickCoin label="This coin" picked={a} onPick={setA} filter={(c) => c.marketCap > 0 && c.priceUsd > 0} />
      <PickCoin label="With the market cap of" picked={b} onPick={setB} filter={(c) => c.marketCap > 0} />
      {x && (
        <>
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-center">
            <p className="text-[13px] text-emerald-100/80">
              1 {a.baseToken.symbol} would be worth
            </p>
            <p className="text-3xl font-black text-white">{price(Number(a.priceUsd) * x)}</p>
            <p className={`text-base font-black ${x >= 1 ? "text-emerald-400" : "text-red-400"}`}>{x >= 1 ? `${fmt(x, x < 10 ? 2 : 0)}x from today` : `${fmt((x - 1) * 100, 1)}% from today`}</p>
          </div>
          <Box tall>
            <Row k={`${a.baseToken.symbol} now`} v={`${price(Number(a.priceUsd))} · ${capText(a.marketCap)}`} />
            <Row k={`${b.baseToken.symbol} now`} v={capText(b.marketCap)} />
          </Box>
          <Note>Market cap = price x coins in circulation. This shows the size of the jump, not a chance of it happening.</Note>
        </>
      )}
      {!x && a && b && <p className="text-sm text-emerald-200/70">One of these coins has no market cap to compare.</p>}
    </>
  );
}

/* ---------- 110 ---------- */
function FuturesCalc() {
  const { only } = useTools();
  const [list, setList] = useState([]);
  const [f, setF] = useState({ side: "long", entry: "", exit: "", margin: "100", lev: "10", mmr: "1", fee: "0", funding: "0", hours: "24" });
  const [sym, setSym] = useState("");
  useEffect(() => {
    if (only !== 110 || list.length) return;
    ltMarkets().then(setList).catch(() => {});
  }, [only, list.length]);
  const m = list.find((x) => x.sym === sym);
  const use = (s) => {
    setSym(s);
    const k = list.find((x) => x.sym === s);
    if (!k) return;
    const p = k.mark || k.last;
    setF((o) => ({ ...o, entry: String(p), exit: String(Number((p * (o.side === "long" ? 1.05 : 0.95)).toPrecision(6))), mmr: String(Number((k.mmf * 100).toFixed(3))), fee: String(k.takerFee), lev: String(Math.min(num(o.lev, 10), k.maxLev)) }));
  };
  const put = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const F = (k, label, more = {}) => <Field label={label} value={f[k]} onChange={put(k)} inputMode="decimal" {...more} />;
  const lev = Math.max(1, num(f.lev, 1));
  const r = num(f.entry) > 0 && num(f.margin) > 0 ? futuresTrade({ side: f.side, entry: num(f.entry), exit: num(f.exit) || num(f.entry), margin: num(f.margin), lev, mmr: num(f.mmr), feePct: num(f.fee), fundingPct: num(f.funding), hours: num(f.hours) }) : null;
  return (
    <>
      <label className="block space-y-1">
        <span className="text-xs font-bold text-emerald-200/70">Market</span>
        <select value={sym} onChange={(e) => use(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2.5 text-sm text-white">
          <option value="">{list.length ? "Pick one to fill in its live price and rules" : "Type your own figures below"}</option>
          {list.map((x) => (
            <option key={x.id} value={x.sym}>
              {x.sym}{x.name ? ` · ${x.name}` : ""} · up to {x.maxLev}x
            </option>
          ))}
        </select>
      </label>
      <Pills items={[["long", "Long (price goes up)"], ["short", "Short (price goes down)"]]} value={f.side} onChange={(side) => setF({ ...f, side })} />
      <Two>
        {F("entry", "Entry price ($)")}
        {F("exit", "Exit price ($)")}
        {F("margin", "Your money in it ($)")}
        {F("lev", `Leverage (x)${m ? `, up to ${m.maxLev}` : ""}`)}
        {F("mmr", "Maintenance margin (%)", { hint: "The market's rule: the least that must be left in the position" })}
        {F("fee", "Fee per side (%)", { hint: "0 on CreateCrypto Futures" })}
        {F("funding", "Funding per hour (%)", { hint: "Longs pay when it is above 0" })}
        {F("hours", "Hours you hold it")}
      </Two>
      {r && (
        <>
          <Stats
            items={[
              ["Profit or loss", gain(r.net), r.net >= 0 ? "text-emerald-400" : "text-red-400"],
              ["On your money", `${r.roe >= 0 ? "+" : ""}${fmt(r.roe, 1)}%`, r.roe >= 0 ? "text-emerald-400" : "text-red-400"],
              ["Liquidated at", price(r.liq), "text-yellow-300"],
              ["That is", `${r.liqMove >= 0 ? "+" : ""}${fmt(r.liqMove, 2)}% away`],
            ]}
          />
          {r.dead && <Verdict level="bad" title="You'd be liquidated first">The price passes the liquidation price before it reaches your exit, so the whole {money(num(f.margin))} is lost.</Verdict>}
          <Box tall>
            <Row k="Position size" v={money(r.size)} />
            <Row k="Coins" v={fmt(r.coins, 6)} />
            <Row k="Fees" v={money(r.fees)} />
            <Row k={r.funding >= 0 ? "Funding you pay" : "Funding you receive"} v={money(Math.abs(r.funding))} />
          </Box>
          <Note>For a position with its own (isolated) margin. More leverage doesn't change your profit per dollar of position, only how close the liquidation price is.</Note>
        </>
      )}
    </>
  );
}

/* ---------- 111 ---------- */
function Funding() {
  const [t, again] = useAuto(111, () => fundingBoard());
  const d = t.data;
  const bar = (l) => l.map((x) => ({ key: x.symbol, name: x.coin, v: x.funding, note: `${(x.funding * 3 * 365).toFixed(0)}% a year` }));
  return (
    <>
      <Result state={t.state} />
      {d && (
        <>
          <Stats
            items={[
              ["Average rate", d.avgFunding != null ? `${d.avgFunding.toFixed(4)}%` : "—"],
              ["Markets where longs pay", d.positiveShare != null ? `${d.positiveShare}%` : "—"],
              d.fearGreed?.now && ["Fear & Greed", `${d.fearGreed.now.value} · ${d.fearGreed.now.label}`],
              d.totalOiUsd && ["Open interest, top 16", capText(d.totalOiUsd)],
            ]}
          />
          <Box tall>
            <p className="text-white font-black text-sm">Longs pay the most here (many people betting up)</p>
            <BarList signed items={bar(d.highestFunding)} fmt={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(4)}%`} />
          </Box>
          <Box tall>
            <p className="text-white font-black text-sm">Shorts pay the most here (many people betting down)</p>
            <BarList signed items={bar(d.lowestFunding)} fmt={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(4)}%`} />
          </Box>
          <Note>Binance futures, per funding period (8 hours on most markets; the yearly figure assumes it stays the same). A very high rate means the crowd is on one side: sharp moves the other way are common.</Note>
        </>
      )}
      {again}
    </>
  );
}

/* ---------- 112 ---------- */
function Listings() {
  const [t, again] = useAuto(112, () => newListings());
  const d = t.data;
  const Line = ({ c, note, right, cls }) => (
    <div className="flex items-center gap-2.5 py-0.5">
      <Logo src={c.image} mint={c.id} sym={c.sym} />
      <span className="min-w-0 flex-1">
        <span className="block text-white font-bold truncate">{c.name} <span className="text-emerald-400">{c.sym}</span></span>
        <span className="block text-xs text-emerald-200/60 truncate">{note}</span>
      </span>
      <b className={`text-right ${cls || "text-white"}`}>{right}</b>
    </div>
  );
  return (
    <>
      <Result state={t.state} />
      {d && (
        <>
          <Box>
            <p className="text-white font-black text-sm">Just listed</p>
            {d.listed.map((c) => (
              <Line key={`${c.ex}${c.id}`} c={c} note={`On ${c.ex} · ${ago(c.t)} ago${c.then > 0 ? ` at ${price(c.then)}` : ""}`} right={c.since != null ? pct(c.since) : "—"} cls={pctCls(c.since)} />
            ))}
            {!d.listed.length && <p className="text-emerald-200/65">No exchange has added a coin since our robot began listening. It checks every exchange's list about once a minute.</p>}
          </Box>
          {d.young.length > 0 && (
            <Box>
              <p className="text-white font-black text-sm">Youngest coins on the exchanges</p>
              {d.young.map((c) => (
                <Line key={c.id} c={c} note={`${c.first ? "First traded" : "Launched"} ${ago(c.born)} ago · ${capText(c.mcap) || "—"} · ${c.on.slice(0, 3).map((e) => EX[e] || e).join(", ")}`} right={pct(c.h24)} cls={pctCls(c.h24)} />
              ))}
            </Box>
          )}
          <Note>New coins often jump on a listing and fall in the days after. The figure on the right is the move since the listing (or the last 24 hours for the second list).</Note>
        </>
      )}
      {again}
    </>
  );
}

/* ---------- 113 ---------- */
function Fees() {
  const rent = useAccountRent();
  const [t, again] = useAuto(113, () => networkFees());
  const inr = useUsdInr();
  const d = t.data;
  const f = (x) => (x == null ? "—" : cv(x) < 0.0001 ? `<${cs()}0.0001` : cv(x) < 0.01 ? `${cs()}${cv(x).toFixed(4)}` : usd(x));
  const cheap = d?.rows.filter((r) => r.token != null).sort((a, b) => a.token - b.token)[0];
  return (
    <>
      <Result state={t.state} />
      {d && (
        <>
          <Box tall className="overflow-x-auto">
            <table className="w-full text-[13px] min-w-[380px]" style={{ fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr className="text-emerald-200/55 text-xs">
                  <th className="text-left font-bold py-1">Network</th>
                  <th className="text-right font-bold">Send its coin</th>
                  <th className="text-right font-bold">Send a token</th>
                  <th className="text-right font-bold">Swap</th>
                </tr>
              </thead>
              <tbody>
                {[...d.rows].sort((a, b) => (a.send ?? 1e9) - (b.send ?? 1e9)).map((r) => (
                  <tr key={r.id} className="border-t border-emerald-900/40">
                    <td className="py-1.5 text-white font-bold">
                      {r.name}
                      <span className="block text-[11px] font-normal text-emerald-200/50">{r.gwei != null ? `${r.gwei < 0.1 ? r.gwei.toPrecision(2) : r.gwei.toFixed(2)} gwei` : r.satVb ? `${r.satVb} sat/vB` : r.coin}</span>
                    </td>
                    {["send", "token", "swap"].map((k) => (
                      <td key={k} className="text-right text-white">
                        {f(r[k])}
                        {inr > 0 && r[k] != null && <span className="block text-[11px] text-emerald-200/50">{rs(r[k] * inr, r[k] * inr < 10 ? 2 : 0)}</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
          {cheap && <p className="text-sm text-white font-bold">Cheapest for sending a token right now: {cheap.name}.</p>}
          <Note>Read from each network's own nodes just now, for a normal-sized transaction. {d.rows.some((r) => r.l2) ? "Base and Arbitrum add a small charge for storing data on Ethereum, not counted here. " : ""}A first send of a coin on Solana also opens an account for it ({solText(rent)}).</Note>
        </>
      )}
      {again}
    </>
  );
}

/* ---------- 114 ---------- */
function Ticker() {
  const [q, setQ] = useState("");
  const t = useTask();
  const d = t.data;
  const go = () => t.go(() => tickerCheck(q));
  return (
    <>
      <Field label="Ticker or name you want" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && q.trim().length > 1 && go()} placeholder="MOONCAT" maxLength={32} />
      <RunButton busy={t.busy} disabled={q.trim().length < 2} onClick={go}>
        Is it free?
      </RunButton>
      <Result state={t.state} />
      {d && (
        <>
          <Verdict level={d.level === "free" ? "good" : d.level === "used" ? "careful" : "bad"} title={d.level === "free" ? "Looks free" : d.level === "used" ? "Used by small coins" : "Taken by a big coin"}>
            {d.level === "free"
              ? "We found no traded coin with this ticker or name."
              : d.level === "used"
                ? "Small coins already use it. You can still launch, but people searching for you may find them."
                : `${d.top.name} already uses it (${capText(d.top.mcap) || "on exchanges"}). Buyers will think yours is a fake.`}
          </Verdict>
          {d.hits.length > 0 && (
            <Box>
              {d.hits.slice(0, 40).map((c) => (
                <Row key={`${c.chain}${c.address}`} k={<>{c.name} <b className="text-emerald-400">{c.symbol}</b> <span className="text-emerald-200/45">{c.id ? "exchanges" : chainName(c.chain)}</span></>} v={capText(c.mcap) || "no market"} />
              ))}
            </Box>
          )}
          <Note>Solana doesn't stop two coins from using the same ticker: only the contract address is unique.</Note>
        </>
      )}
    </>
  );
}

/* ---------- 115 ---------- */
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const clock = (h) => new Date(2000, 0, 1, ((h % 24) + 24) % 24).toLocaleTimeString([], { hour: "numeric" });
function BestTime() {
  const [t, again] = useAuto(115, () => busyHours());
  const d = t.data;
  return (
    <>
      <Result state={t.state} />
      {d && (
        <>
          <Stats items={[["Busiest hours", `${clock(d.best)} – ${clock(d.best + 3)}`, "text-yellow-300"], ["Against a normal hour", `${fmt(d.times, 2)}x`], ["Busiest day", LONG[d.bestDay]], ["Quietest hour", clock(d.quiet)]]} />
          <Box tall>
            <p className="text-white font-black text-sm">SOL traded per hour, your local time</p>
            <HeatGrid rows={DAYS} cols={Array.from({ length: 24 }, (_, h) => h)} everyCol={3} value={(r, c) => d.grid[r][c]} fmt={(v) => moneyShortCur(v)} say={(r, c) => `${LONG[r]} ${clock(c)}: ${d.grid[r][c] ? `${moneyShortCur(d.grid[r][c])} an hour on average` : "no figure"}`} />
          </Box>
          <Note>From Binance's real hourly SOL trading over the last 30 days. More trading means more eyes on new coins, and also more new coins fighting for them. Launching 30 to 60 minutes before the busy hours gives yours time to be seen.</Note>
        </>
      )}
      {again}
    </>
  );
}

/* ---------- 116 ---------- */
const FRAMES = [
  { id: "logo", label: "Coin logo", w: 512, h: 512, note: "512 x 512, for every launchpad and wallet" },
  { id: "x", label: "X banner", w: 1500, h: 500, note: "1500 x 500, for the top of your X profile" },
  { id: "dex", label: "DexScreener banner", w: 1500, h: 500, note: "3:1, as DexScreener asks for" },
  { id: "tg", label: "Telegram photo", w: 640, h: 640, note: "640 x 640, shown as a circle" },
];
function Fitter() {
  const [img, setImg] = useState(null);
  const [err, setErr] = useState("");
  const [frame, setFrame] = useState("logo");
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [fit, setFit] = useState("fill");
  const [bg, setBg] = useState("#050d0a");
  const canvas = useRef(null);
  const drag = useRef(null);
  const F = FRAMES.find((x) => x.id === frame);
  const load = (file) => {
    setErr("");
    if (!file) return;
    if (!/^image\//.test(file.type)) return setErr("Pick a picture (PNG, JPG or WebP).");
    if (file.size > 15 * 1024 * 1024) return setErr("The picture must be under 15 MB.");
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      setImg(im);
      setZoom(1);
      setPos({ x: 0, y: 0 });
    };
    im.onerror = () => setErr("This picture can't be opened.");
    im.src = url;
  };
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    c.width = F.w;
    c.height = F.h;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.fillStyle = bg;
    g.fillRect(0, 0, F.w, F.h);
    const s = (fit === "fill" ? Math.max(F.w / img.width, F.h / img.height) : Math.min(F.w / img.width, F.h / img.height)) * zoom;
    const w = img.width * s;
    const h = img.height * s;
    g.drawImage(img, (F.w - w) / 2 + pos.x * F.w, (F.h - h) / 2 + pos.y * F.h, w, h);
  }, [img, F, zoom, pos, fit, bg]);
  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, pos };
  };
  const moving = (e) => {
    if (!drag.current) return;
    const b = canvas.current.getBoundingClientRect();
    setPos({ x: drag.current.pos.x + (e.clientX - drag.current.x) / b.width, y: drag.current.pos.y + (e.clientY - drag.current.y) / b.height });
  };
  const save = () =>
    canvas.current.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${frame}-${F.w}x${F.h}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  const round = frame === "logo" || frame === "tg";
  return (
    <>
      <label className="flex items-center justify-center gap-2 border border-dashed border-emerald-500/50 rounded-xl py-5 text-sm font-black text-emerald-300 hover:text-white cursor-pointer" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files?.[0]); }}>
        <Upload className="w-5 h-5" /> {img ? "Use another picture" : "Pick a picture (or drop it here)"}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => load(e.target.files?.[0])} />
      </label>
      {err && <Result state={{ error: err }} />}
      {img && (
        <>
          <Pills items={FRAMES.map((x) => [x.id, x.label])} value={frame} onChange={(id) => { setFrame(id); setPos({ x: 0, y: 0 }); setZoom(1); }} />
          <div className="flex flex-wrap items-end gap-4">
            <canvas ref={canvas} onPointerDown={down} onPointerMove={moving} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} className="rounded-xl border border-emerald-700/60 cursor-move touch-none" style={{ width: round ? 240 : "100%", maxWidth: round ? 240 : 620, aspectRatio: `${F.w} / ${F.h}` }} />
            {round && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-emerald-200/70">As people see it</p>
                <div className="flex items-center gap-3">
                  {[72, 40, 24].map((s) => (
                    <Preview key={s} from={canvas} size={s} on={[img, zoom, pos, fit, bg, frame]} />
                  ))}
                </div>
              </div>
            )}
          </div>
          <Two>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-emerald-200/70">Zoom</span>
              <input type="range" min="0.5" max="4" step="0.01" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-emerald-500" />
            </label>
            <div className="flex items-end gap-2">
              <Pills items={[["fill", "Fill"], ["whole", "Whole picture"]]} value={fit} onChange={setFit} />
              <label className="flex items-center gap-1.5 text-xs text-emerald-200/70">
                Background
                <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="w-9 h-9 rounded-lg bg-transparent border border-emerald-900/70" />
              </label>
            </div>
          </Two>
          <RunButton onClick={save}>
            <Download className="w-4 h-4" /> Download PNG
          </RunButton>
          <Note>{F.note}. Drag the picture to move it. Everything happens on your device: the picture is never uploaded.</Note>
        </>
      )}
    </>
  );
}
function Preview({ from, size, on }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !from.current) return;
    c.width = c.height = size * 2;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(from.current, 0, 0, c.width, c.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, on);
  return <canvas ref={ref} style={{ width: size, height: size }} className="rounded-full border border-emerald-700/60" />;
}

/* ---------- 117 ---------- */
function Writer() {
  const { coin: ca } = useTools();
  const [f, setF] = useState({ kind: "x", lang: "en", name: "", ticker: "", idea: "" });
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const t = useTask();
  const put = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Two>
        <Field label="Coin name" value={f.name} onChange={put("name")} maxLength={32} placeholder="Moon Cat" />
        <Field label="Ticker" value={f.ticker} onChange={put("ticker")} maxLength={10} placeholder="MOONCAT" />
      </Two>
      <Field label="What is it about?" rows={3} value={f.idea} onChange={put("idea")} maxLength={500} placeholder="A cat who missed every pump and is done waiting..." />
      <div className="space-y-1">
        <span className="text-xs font-bold text-emerald-200/70">Write me</span>
        <Pills items={[["x", "3 X posts"], ["thread", "X thread"], ["telegram", "Telegram welcome"], ["about", "Description"], ["story", "Origin story"]]} value={f.kind} onChange={(kind) => setF({ ...f, kind })} />
      </div>
      <div className="space-y-1">
        <span className="text-xs font-bold text-emerald-200/70">In</span>
        <Pills items={[["en", "English"], ["hinglish", "Hinglish"], ["hi", "हिन्दी"]]} value={f.lang} onChange={(lang) => setF({ ...f, lang })} />
      </div>
      <RunButton
        busy={t.busy}
        disabled={!f.name.trim() && !f.idea.trim()}
        onClick={() =>
          t.go(async () => {
            setText("");
            return aiWrite(writerPrompt({ ...f, facts: ca ? `contract address ${ca}` : "" }), setText);
          })
        }
      >
        {text ? "Write another version" : "Write it"}
      </RunButton>
      <Result state={t.busy && text ? null : t.state} />
      {text && (
        <>
          <pre className="bg-[#040a07] border border-emerald-900/50 rounded-xl p-3 text-sm text-emerald-50 whitespace-pre-wrap break-words font-sans">{text}</pre>
          <RunButton
            tone="ghost"
            disabled={t.busy}
            onClick={() => {
              navigator.clipboard?.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? "Copied" : "Copy the text"}
          </RunButton>
        </>
      )}
      <Note>Read it before you post: you are responsible for what you publish. It never promises profits, and neither should you.</Note>
    </>
  );
}

/* ---------- 118 ---------- */
function Tax() {
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58() || "";
  const t = useTask();
  const d = t.data;
  const run = () =>
    t.go(async (status) => {
      if (!me) throw new Error("Connect your wallet first.");
      const trades = savedTrades(me);
      if (!trades.length) throw new Error("No trades saved in this browser for this wallet yet. The report covers coins bought and sold on this site, from this device.");
      status("Reading the rupee's rate for each day...");
      const rate = await rupeeRates();
      if (!rate) throw new Error("The rupee's past rates can't be read right now. Try again in a few minutes.");
      return taxReport(trades, rate);
    });
  return (
    <>
      <RunButton busy={t.busy} onClick={run}>
        Make my report
      </RunButton>
      <Result state={t.state} />
      {d && (
        <>
          {!d.sales.length && <p className="text-sm text-white font-bold">You haven't sold any coin here yet, so there is nothing to report from this site.</p>}
          {d.years.map((y) => (
            <div key={y.fy} className="space-y-2">
              <p className="text-white font-black">Financial year {y.fy}</p>
              <Stats items={[["Sold for", rs(y.sale)], ["Gains", rs(y.gains), "text-emerald-400"], ["Tax (30% + 4% cess)", rs(y.tax), "text-red-400"], ["TDS (1%)", rs(y.tds)]]} />
              {y.losses < 0 && <p className="text-xs text-emerald-200/65">Losses of {rs(-y.losses)} can't be set off against gains.</p>}
            </div>
          ))}
          {d.sales.length > 0 && (
            <>
              <Box>
                {d.sales.map((s, i) => (
                  <Row key={i} k={<>{new Date(s.t).toLocaleDateString()} <b className="text-white">{s.symbol || short(s.mint)}</b></>} v={<>{rs(s.sale)} <span className={s.gain >= 0 ? "text-emerald-400" : "text-red-400"}>{s.gain >= 0 ? "+" : ""}{rs(s.gain)}</span>{s.covered < 0.999 ? <span className="text-yellow-300 font-normal"> part of the cost unknown</span> : ""}</>} />
                ))}
              </Box>
              <RunButton onClick={() => downloadText("india-crypto-tax.csv", taxCsv(d))}>
                <Download className="w-4 h-4" /> Download for my CA (CSV)
              </RunButton>
            </>
          )}
          {d.noPrice > 0 && <p className="text-xs text-yellow-300">{d.noPrice} old trades have no saved SOL price and are left out.</p>}
          <Note>
            Oldest coins sold first, in rupees at each day's official rate. It only knows trades made on this site from this browser, not limit orders or other apps. Paying with SOL also counts as selling that SOL, so show your CA what you paid for it. An aid for your CA, not tax advice.
          </Note>
        </>
      )}
    </>
  );
}

const DRAW = { 102: Xray, 103: Honeypot, 104: RealFake, 105: Traders, 106: Everywhere, 107: India, 108: Sip, 109: WhatIf, 110: FuturesCalc, 111: Funding, 112: Listings, 113: Fees, 114: Ticker, 115: BestTime, 116: Fitter, 117: Writer, 118: Tax };
export default function NextTools() {
  return Object.entries(DRAW).map(([n, One]) => (
    <ToolCard key={n} n={Number(n)}>
      <One />
    </ToolCard>
  ));
}
