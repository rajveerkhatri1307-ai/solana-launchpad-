"use client";

// Pro Hub → Money flow: where money is trading and moving. Chains and exchanges against their own usual day, digital
// dollars arriving on or leaving each chain, and on Solana: who is buying, and which kind of coin the money goes to.
import React, { useMemo, useState } from "react";
import { Panel, Seg, Stat, Wait, Source, usd, signedUsd, has } from "./ui";
import { BarList } from "../vizKit";
import { useDesk } from "./useHub";
import { solanaDexCoins, num } from "../hubPick";
import { solanaMood } from "./Overview";
import { fmtPct } from "../pctFormat";
import { lifeStart } from "./life";

const against = (v, avg) => {
  const d = avg > 0 ? Math.round((v / avg - 1) * 100) : null;
  return d == null ? "" : d === 0 ? "as usual" : `${d > 0 ? "+" : ""}${d}% vs usual`;
};

const BUCKETS = {
  size: ["Coin's size", [["Under $50K", (c) => num(c.marketCap) < 5e4], ["$50K – $250K", (c) => num(c.marketCap) < 2.5e5], ["$250K – $1M", (c) => num(c.marketCap) < 1e6], ["$1M – $10M", (c) => num(c.marketCap) < 1e7], ["$10M – $100M", (c) => num(c.marketCap) < 1e8], ["Over $100M", () => true]], (c) => num(c.marketCap) > 0],
  age: ["Coin's age", [["Under 1 hour", (c) => hours(c) < 1], ["1 – 6 hours", (c) => hours(c) < 6], ["6 – 24 hours", (c) => hours(c) < 24], ["1 – 7 days", (c) => hours(c) < 168], ["1 – 12 weeks", (c) => hours(c) < 2016], ["Older", () => true]], (c) => lifeStart(c) > 0],
};
const hours = (c) => (Date.now() - lifeStart(c)) / 3600000;
const DEX = { raydium: "Raydium", pumpswap: "PumpSwap", pumpfun: "pump.fun curve", meteora: "Meteora", orca: "Orca", meteoradbc: "Meteora curve", launchlab: "Raydium LaunchLab", "pump-fun": "pump.fun curve", "raydium-clmm": "Raydium", "meteora-damm-v2": "Meteora", "raydium-cp": "Raydium" };

function buckets(coins, by) {
  if (by === "dex") {
    const m = new Map();
    for (const c of coins) {
      const id = String(c.dexId || "").toLowerCase();
      if (!id) continue;
      const name = DEX[id] || id.replace(/[-_]/g, " ").replace(/\b\w/g, (x) => x.toUpperCase());
      m.set(name, (m.get(name) || 0) + (num(c.volume?.h24) || 0));
    }
    const s = [...m].sort((a, b) => b[1] - a[1]);
    const rest = s.slice(6).reduce((t, x) => t + x[1], 0);
    return [...s.slice(0, 6), ...(rest > 0 ? [["Others", rest]] : [])];
  }
  const [, steps, ok] = BUCKETS[by];
  const out = steps.map(([name]) => [name, 0]);
  for (const c of coins) {
    if (!ok(c)) continue;
    const i = steps.findIndex(([, f]) => f(c));
    out[i][1] += num(c.volume?.h24) || 0;
  }
  return out;
}

export default function MoneyFlow({ coins }) {
  const chains = useDesk("chains");
  const stables = useDesk("stables");
  const [span, setSpan] = useState("d7");
  const [by, setBy] = useState("size");
  const [where, setWhere] = useState("chains");
  const mood = useMemo(() => solanaMood(coins), [coins]);
  const sol = useMemo(() => solanaDexCoins(coins).filter((c) => num(c.volume?.h24) > 0), [coins]);
  const total = sol.reduce((s, c) => s + (num(c.volume?.h24) || 0), 0);
  const parts = buckets(sol, by);
  const c = chains.d;
  const s = stables.d;
  const flows = s ? [...s.chains].filter((x) => has(x[span])).sort((a, b) => b[span] - a[span]) : [];
  const shownFlows = flows.length > 12 ? [...flows.slice(0, 6), ...flows.slice(-6)] : flows;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 xl:grid-cols-2">
        <Panel
          title="Where trading happens"
          note={where === "chains" ? "Money traded on each chain's own exchanges in the last 24 hours, against the chain's average day this month." : "The busiest decentralised exchanges in the last 24 hours, against their average day this month."}
          right={<Seg label="Show" value={where} options={[["chains", "Chains"], ["dexs", "Exchanges"]]} onChange={setWhere} />}
        >
          {c ? <BarList items={(where === "chains" ? c.rows : c.dexs).slice(0, 12).map((x) => ({ name: x.name, v: x.vol, note: against(x.vol, x.avg) }))} fmt={usd} /> : <Wait h={340} text={chains.err || undefined} />}
          <Source at={c?.at}>DefiLlama, exchanges and launch curves only (apps that pass orders on to them aren&apos;t counted twice)</Source>
        </Panel>
        <Panel title="Where digital dollars go" note="Change in the amount of USDT, USDC and other dollar coins on each chain. Dollars arriving on a chain can be spent there." right={<Seg label="Period" value={span} options={[["d7", "7 days"], ["d30", "30 days"]]} onChange={setSpan} />}>
          {s ? (
            <>
              <div className="grid grid-cols-3 mb-3 rounded-xl bg-[#040a07] divide-x divide-emerald-900/50">
                <Stat label="In circulation" value={usd(s.total)} />
                <Stat label="7 days" value={signedUsd(s.d7)} />
                <Stat label="30 days" value={signedUsd(s.d30)} />
              </div>
              <BarList items={shownFlows.map((x) => ({ name: x.name, v: x[span], note: x.now - x.d7 < x.now * 0.2 ? "new chain" : `of ${usd(x.now)}` }))} fmt={signedUsd} signed />
            </>
          ) : (
            <Wait h={340} text={stables.err || undefined} />
          )}
          <Source at={s?.at}>DefiLlama</Source>
        </Panel>
      </div>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Panel title="Solana right now" note="From the coins this site follows and has checked.">
          {mood ? (
            <div className="space-y-3">
              <Split v={mood.up} a="rising" b="falling" label="Coins over 24 hours" />
              {mood.buy != null && <Split v={mood.buy} a="buys" b="sells" label="The typical coin's trades this hour" />}
              <p className="text-[13px] text-emerald-100/80">
                The typical coin moved <b className="text-white">{fmtPct(mood.mid)}</b> in 24 hours: half did better, half did worse.
              </p>
            </div>
          ) : (
            <Wait h={160} />
          )}
        </Panel>
        <Panel title="Which Solana coins get the money" note={by === "size" ? "Money traded in 24 hours, by the coin's market cap." : by === "age" ? "Money traded in 24 hours, by how long the coin has existed." : "Money traded in 24 hours, by where it trades."} right={<Seg label="Group by" value={by} options={[["size", "Size"], ["age", "Age"], ["dex", "Exchange"]]} onChange={setBy} />}>
          {total > 0 ? <BarList items={parts.map(([name, v]) => ({ name, v, note: `${Math.round((v / total) * 100)}%` }))} fmt={usd} /> : <Wait h={200} />}
        </Panel>
      </div>
    </div>
  );
}
function Split({ v, a, b, label }) {
  return (
    <div>
      <div className="text-[12px] font-bold text-emerald-200/65 mb-1">{label}</div>
      <div className="flex h-2.5 gap-[2px]" role="img" aria-label={`${v}% ${a}, ${100 - v}% ${b}`}>
        <span className="rounded-l-full bg-emerald-500" style={{ width: `${v}%` }} />
        <span className="flex-1 rounded-r-full bg-red-500" />
      </div>
      <div className="flex justify-between text-[12px] mt-1 text-emerald-100/80 tabular-nums">
        <span><b className="text-white">{v}%</b> {a}</span>
        <span><b className="text-white">{100 - v}%</b> {b}</span>
      </div>
    </div>
  );
}
