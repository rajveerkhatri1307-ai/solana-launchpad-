"use client";

// Market → Strength: which coins lead, which fall behind, what risk they carry, and which move together
// (api/marketStats.js: packs "coins", "months" and "pairs").
import React, { useMemo, useState } from "react";
import { LineChart, BarList } from "../../vizKit";
import { CardPage } from "./Cards";
import { useBoard, boardCoin } from "../useHub";
import { BigCoinPicker } from "../../analyst/common";
import TokenLogo from "../../TokenLogo";
import { useKind, useCloses, Need, Seg, Say, B, Foot, Facts, CoinRows, Dots, Up, Table, Tr, Td, topCoins, dayT, p0, p1, signed, MON, MONTH, DAY, median } from "./kit";

const useCoins = () => useKind("coins");
const N = [[25, "25 biggest"], [50, "50"], [90, "90"]];
const pickOf = (onChart, rows) => (i) => {
  const r = rows.find((x) => x.id === i.key);
  if (r) onChart?.(boardCoin(r));
};

function Rotation({ onChart }) {
  const q = useCoins();
  const [n, set] = useState(25);
  return (
    <Need q={q} h={380}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.rs).slice(0, n);
        return (
          <>
            <div className="mb-2">
              <Seg label="Coins" value={n} options={N} onChange={set} />
            </div>
            <Dots
              items={l.map((r) => ({ key: r.id, name: r.sym, full: `${r.sym} · ${r.name}`, x: r.rs[0], y: r.rs[1], x0: r.rs[2], y0: r.rs[2] - r.rs[3] }))}
              trail
              xName="Strength against Bitcoin (90 days)"
              yName="Strength gained in 7 days"
              midX={0}
              midY={0}
              corners={["Catching up", "Leading", "Falling behind", "Losing steam"]}
              fmtX={(v) => signed(v, 0)}
              fmtY={(v) => signed(v, 0)}
              height={380}
              onPick={pickOf(onChart, l)}
            />
            <Foot>Right = its price in Bitcoin is above its own 90-day average. Up = that got better in the last week. The thin line shows where it stood a week ago; coins usually circle clockwise. Tap a coin for its page.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Climbers({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("up");
  return (
    <Need q={q}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.m30 != null && r.r30was != null);
        const now = [...l].sort((a, b) => b.m30 - a.m30).map((r) => r.id);
        const was = [...l].sort((a, b) => b.r30was - a.r30was).map((r) => r.id);
        const pos = (a, id) => a.indexOf(id) + 1;
        const s = l.map((r) => ({ ...r, now: pos(now, r.id), was: pos(was, r.id) })).sort((a, b) => (k === "up" ? b.was - b.now - (a.was - a.now) : a.was - a.now - (b.was - b.now))).slice(0, 9);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Direction" value={k} options={[["up", "Climbing"], ["down", "Slipping"]]} onChange={set} />
            </div>
            <CoinRows rows={s} onChart={onChart} cols={[["Place now", (r) => `${r.now} of ${l.length}`], ["A week ago", (r) => r.was], ["30 days", (r) => <Up v={r.m30} />]]} />
            <Foot>Coins ranked by their 30-day change, now and a week ago: who gained or lost the most places.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function RiskReward({ onChart }) {
  const q = useCoins();
  const [n, set] = useState(25);
  return (
    <Need q={q} h={360}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.vol90 && r.m90 != null).slice(0, n);
        const b = d.rows.find((r) => r.id === "bitcoin");
        return (
          <>
            <div className="mb-2">
              <Seg label="Coins" value={n} options={N} onChange={set} />
            </div>
            <Dots items={l.map((r) => ({ key: r.id, name: r.sym, full: `${r.sym} · ${r.name}`, x: r.vol90, y: r.m90 }))} xName="Risk: usual daily move" yName="Reward: change in 90 days" midX={b?.vol90 ?? null} midY={b?.m90 ?? null} corners={["Better and calmer than Bitcoin", "Better, but wilder", "Worse, but calmer", "Worse and wilder"]} fmtX={(v) => `${v.toFixed(1)}%`} fmtY={(v) => signed(v, 0)} height={340} onPick={pickOf(onChart, l)} />
            <Foot>The two lines cross at Bitcoin. Tap a coin for its page.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function UpDown({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("best");
  return (
    <Need q={q}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.upc != null && r.dnc != null && r.cor > 0.3).map((r) => ({ ...r, edge: r.upc - r.dnc })).sort((a, b) => (k === "best" ? b.edge - a.edge : a.edge - b.edge)).slice(0, 9);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Show" value={k} options={[["best", "Good deal"], ["worst", "Bad deal"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} cols={[["Bitcoin's good days", (r) => `${r.upc}%`, "Of Bitcoin's rise on days it rose"], ["Bitcoin's bad days", (r) => `${r.dnc}%`, "Of Bitcoin's fall on days it fell"], ["Difference", (r) => <Up v={r.edge} d={0} />]]} />
            <Foot>Over 90 days: 120% on good days = when Bitcoin rises 1% the coin rises 1.2%. A good deal rises with Bitcoin but falls less with it. Only coins that clearly follow Bitcoin.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Steady({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.r2 != null && r.m90 > 5).sort((a, b) => b.r2 - a.r2).slice(0, 9);
        return (
          <>
            <CoinRows rows={l} onChart={onChart} empty="No big coin has risen over 90 days: there are no climbers to rank now." cols={[["How straight", (r) => `${Math.round(r.r2 * 100)}%`, "100% = a straight line up"], ["90 days", (r) => <Up v={r.m90} d={0} />], ["Worst fall on the way", (r) => <Up v={r.dd90} d={0} />]]} />
            <Foot>Coins that rose over 90 days, the smoothest climb first. A straight climb is easier to hold than a jump.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function PerRisk({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.vol90 && r.m90 != null).map((r) => ({ ...r, pr: Math.log(1 + r.m90 / 100) / ((r.vol90 / 100) * Math.sqrt(90)) })).sort((a, b) => b.pr - a.pr);
        const b = l.findIndex((r) => r.id === "bitcoin") + 1;
        return (
          <>
            <CoinRows rows={l.slice(0, 9)} onChart={onChart} cols={[["Return per risk", (r) => r.pr.toFixed(2)], ["90 days", (r) => <Up v={r.m90} d={0} />], ["Usual daily move", (r) => `${r.vol90.toFixed(1)}%`]]} />
            <Foot>The 90-day change divided by how wild the ride was. Over 1 is very good, under 0 a loss. {b > 0 && `Bitcoin is number ${b} of ${l.length}.`}</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Own({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.cor != null).sort((a, b) => a.cor - b.cor).slice(0, 9);
        return (
          <>
            <CoinRows rows={l} onChart={onChart} cols={[["Moves with Bitcoin", (r) => r.cor.toFixed(2)], ["30 days", (r) => <Up v={r.m30} d={0} />], ["90 days", (r) => <Up v={r.m90} d={0} />]]} />
            <Foot>1 = always the same way as Bitcoin, 0 = nothing in common (90 days). Coins that go their own way spread the risk of a portfolio, but they can fall on their own too.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Beta({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("hi");
  return (
    <Need q={q}>
      {(d) => {
        const l = topCoins(d.rows, 200).filter((r) => r.beta != null && r.cor > 0.4).sort((a, b) => (k === "hi" ? b.beta - a.beta : a.beta - b.beta)).slice(0, 10);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Show" value={k} options={[["hi", "Moves more"], ["lo", "Moves less"]]} onChange={set} />
            </div>
            <BarList items={l.map((r) => ({ key: r.id, name: r.sym, v: r.beta, logo: <TokenLogo src={r.img} mint={r.id} symbol={r.sym} sizeClass="w-4 h-4" />, row: r }))} fmt={(v) => `${v.toFixed(1)}%`} onPick={(x) => onChart?.(boardCoin(x.row))} />
            <Foot>How far the coin usually moves when Bitcoin moves 1% (90 days). Only coins that clearly follow Bitcoin.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const PairList = ({ l, right, onChart }) => (
  <ul className="divide-y divide-emerald-900/40">
    {l.map((x) => (
      <li key={x.a.id + x.b.id} className="flex items-center gap-2 py-2 text-[13px]">
        {[x.a, x.b].map((c, i) => (
          <React.Fragment key={c.id}>
            {i === 1 && <span className="text-emerald-200/40">and</span>}
            <button type="button" onClick={() => onChart?.(boardCoin({ ...c, name: c.sym }))} className="inline-flex items-center gap-1.5 font-black text-white hover:opacity-80">
              <TokenLogo src={c.img} mint={c.id} symbol={c.sym} sizeClass="w-5 h-5" />
              {c.sym}
            </button>
          </React.Fragment>
        ))}
        <span className="ml-auto text-right tabular-nums">{right(x)}</span>
      </li>
    ))}
  </ul>
);
function Twins({ onChart }) {
  const q = useKind("pairs");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <PairList l={d.twins.slice(0, 9)} onChart={onChart} right={(x) => <b className="text-white">{x.c.toFixed(2)}</b>} />
          <Foot>Pairs whose daily moves were most alike in the last 90 days (1 = identical), out of {d.coins} coins. Holding both is nearly the same as holding twice as much of one.</Foot>
        </>
      )}
    </Need>
  );
}
function Split({ onChart }) {
  const q = useKind("pairs");
  return (
    <Need q={q}>
      {(d) => (
        <>
          {d.split.length ? (
            <PairList l={d.split.slice(0, 9)} onChart={onChart} right={(x) => <>{x.gap > 0 ? x.a.sym : x.b.sym} is <b className="text-white">{Math.abs(x.gap > 0 ? x.gap : (1 / (1 + x.gap / 100) - 1) * 100).toFixed(1)}%</b> dearer than usual</>} />
          ) : (
            <Say>No close pair has come apart now: coins that usually move together still do.</Say>
          )}
          <Foot>Coins that moved alike for a year, whose prices are now further apart than usual for 90 days. Such gaps often close, but sometimes one of the two has really changed.</Foot>
        </>
      )}
    </Need>
  );
}
const C = (id, sym, name) => ({ id, sym, name });
const PRE = [["ETH / BTC", C("ethereum", "ETH", "Ethereum"), C("bitcoin", "BTC", "Bitcoin")], ["SOL / BTC", C("solana", "SOL", "Solana"), C("bitcoin", "BTC", "Bitcoin")], ["SOL / ETH", C("solana", "SOL", "Solana"), C("ethereum", "ETH", "Ethereum")], ["DOGE / BTC", C("dogecoin", "DOGE", "Dogecoin"), C("bitcoin", "BTC", "Bitcoin")]];
function Ratio() {
  const [p, set] = useState([PRE[0][1], PRE[0][2]]);
  const [n, setN] = useState(365);
  const a = useCloses(p[0].id);
  const b = useCloses(p[1].id);
  const pts = useMemo(() => {
    if (!a.d || !b.d) return null;
    const from = Math.max(a.d.from, b.d.from);
    const end = Math.min(a.d.from + a.d.c.length, b.d.from + b.d.c.length);
    const out = [];
    for (let d = from; d < end; d++) {
      const v = a.d.c[d - a.d.from] / b.d.c[d - b.d.from];
      if (v > 0 && Number.isFinite(v)) out.push({ t: d * DAY, v });
    }
    return out;
  }, [a.d, b.d]);
  const l = pts?.slice(-n);
  const cur = l?.at(-1)?.v;
  const f = (v) => (v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toPrecision(3).replace(/e.*/, (m) => m));
  const all = pts?.map((x) => x.v) || [];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-2.5">
        <Seg label="Pair" value={PRE.find((x) => x[1].id === p[0].id && x[2].id === p[1].id)?.[0]} options={PRE.map((x) => [x[0], x[0]])} onChange={(k) => { const x = PRE.find((y) => y[0] === k); set([x[1], x[2]]); }} />
        <Seg label="Period" value={n} options={[[90, "90 days"], [365, "1 year"], [5000, "All"]]} onChange={setN} />
      </div>
      <div className="flex items-center gap-2 mb-3 max-w-lg">
        <BigCoinPicker placeholder={p[0].sym} label="First coin" onPick={(r) => set([C(r.id, r.sym, r.name), p[1]])} />
        <span className="text-emerald-200/50 text-[13px]">in</span>
        <BigCoinPicker placeholder={p[1].sym} label="Second coin" onPick={(r) => set([p[0], C(r.id, r.sym, r.name)])} />
      </div>
      <Need q={{ d: l?.length > 5 ? l : null, err: a.err || b.err }}>
        {(x) => (
          <>
            <Say>
              1 {p[0].sym} = <B>{f(cur)}</B> {p[1].sym}, <B>{signed((cur / x[0].v - 1) * 100)}</B> over this period. It was cheaper in {p[1].sym} on only {Math.round((all.filter((v) => v < cur).length / all.length) * 100)}% of all days.
            </Say>
            <LineChart series={[{ name: `${p[0].sym} in ${p[1].sym}`, points: x.filter((_, i) => x.length < 800 || i % 7 === 0 || i === x.length - 1) }]} fmt={f} fmtT={dayT} height={210} />
          </>
        )}
      </Need>
    </>
  );
}
function MonthTable({ onChart }) {
  const q = useKind("months");
  const [all, set] = useState(false);
  const Face = ({ c }) => (
    <button type="button" onClick={() => onChart?.(boardCoin({ ...c, name: c.sym }))} className="inline-flex items-center gap-1 font-bold text-white hover:opacity-80">
      <TokenLogo src={c.img} mint={c.id} symbol={c.sym} sizeClass="w-4 h-4" />
      {c.sym} <Up v={c.v} d={0} />
    </button>
  );
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Table min={620} head={[["Month"], ["Best coin"], ["Worst coin"], ["Coins up", "r"], ["Middle coin", "r"], ["Bitcoin", "r"]]}>
            {d.list.slice(0, all ? 25 : 8).map((x) => (
              <Tr key={`${x.y}-${x.m}`}>
                <Td className="text-emerald-200/70 whitespace-nowrap">{MON[x.m]} {x.y}{x.now ? " so far" : ""}</Td>
                <Td><Face c={x.best[0]} /></Td>
                <Td><Face c={x.worst[0]} /></Td>
                <Td r>{x.up}%</Td>
                <Td r><Up v={x.mid} /></Td>
                <Td r><Up v={x.btc} /></Td>
              </Tr>
            ))}
          </Table>
          <button type="button" onClick={() => set(!all)} className="mt-2 text-[12px] font-bold text-emerald-200/70 underline underline-offset-2">{all ? "Show less" : "Show two years"}</button>
          <Foot>Among today&apos;s biggest coins, so coins that crashed and vanished are missing from the worst.</Foot>
        </>
      )}
    </Need>
  );
}
function Winners() {
  const q = useKind("months");
  return (
    <Need q={q}>
      {(d) => {
        const t = d.test;
        return t.n < 12 ? (
          <Say>Not enough whole months yet.</Say>
        ) : (
          <>
            <BarList items={[{ name: "Last month's best fifth", v: t.top }, { name: "The middle coin", v: t.all }, { name: "Last month's worst fifth", v: t.low }]} signed fmt={(v) => signed(v)} />
            <Say>
              <span className="block mt-3">
                Coins that led one month did better than the middle coin the next month in <B>{t.topBeats}%</B> of {t.n} months since {MONTH[t.from[1]]} {t.from[0]}. {t.topBeats < 50 ? "Chasing last month's winners has not paid." : "Winners kept a small lead."}
              </span>
            </Say>
            <Foot>The middle change in the following month. Measured on coins that are still big today, no fees counted.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const SET = { rotation: Rotation, climbers: Climbers, updown: UpDown, riskreward: RiskReward, steady: Steady, perrisk: PerRisk, beta: Beta, owngoers: Own, twins: Twins, split: Split, ratio: Ratio, months: MonthTable, winners: Winners };
export { SET };
export default function Strength(ctx) {
  return <CardPage page="strength" set={SET} title="Strength" note="Who leads and who follows: every big coin against Bitcoin, against its own risk, and against the others." {...ctx} />;
}
