"use client";

// Market → Options: what people who pay for protection and for big wins expect, from every open option on Deribit
// (api/hubMore.js "options").
import React, { useMemo, useState } from "react";
import { LineChart, BarList, useInk } from "../../vizKit";
import { CardPage } from "./Cards";
import { useDesk } from "../useHub";
import { useKind, useBtc, Need, Seg, Say, B, Foot, Facts, Hero, Columns, Table, Tr, Td, Track, signed, usd, price, pct, dayT, n0, mean, median, DAY, today, line } from "./kit";
import { formatUsdPrice } from "../../chartHelpers";

let coinNow = "BTC";
const Which = ({ c, set }) => <Seg label="Coin" value={c} options={[["BTC", "Bitcoin"], ["ETH", "Ethereum"]]} onChange={(v) => set((coinNow = v))} />;
const day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const inDays = (t) => {
  const n = Math.max(0, Math.round((t - Date.now()) / DAY));
  return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
};
// strikes are dollar contract terms (Deribit quotes in USD): dollars whatever the visitor's currency
const P = (v) => (v >= 1000 ? `$${Math.round(v).toLocaleString("en-US")}` : formatUsdPrice(v));
/** Shares one coin choice and one end date between the cards. */
function Opt({ date = false, min = 0, children, h }) {
  const q = useKind("options");
  const [c, set] = useState(coinNow);
  const [end, setEnd] = useState(null);
  return (
    <Need q={q} h={h}>
      {(d) => {
        const x = d[c];
        const l = x.ends.filter((e) => e.k.length > 5 && e.calls + e.puts > min);
        const e = l.find((y) => y.end === end) || l.reduce((a, b) => (b.calls + b.puts > (a?.calls || 0) + (a?.puts || 0) ? b : a), null);
        return (
          <>
            <div className="flex flex-wrap gap-2 mb-3">
              <Which c={c} set={set} />
              {date && (
                <select aria-label="Ends on" value={e?.end || ""} onChange={(v) => setEnd(Number(v.target.value))} className="rounded-xl bg-[#040a07] border border-emerald-900/60 px-2.5 py-1.5 text-[12.5px] font-bold text-white">
                  {l.map((y) => <option key={y.end} value={y.end}>{dayT(y.end)}</option>)}
                </select>
              )}
            </div>
            {children(x, e, c)}
          </>
        );
      }}
    </Need>
  );
}
function Expected() {
  return (
    <Opt>
      {(x) => {
        const l = x.ends.filter((e) => e.lo);
        const lo = Math.min(...l.map((e) => e.lo));
        const hi = Math.max(...l.slice(0, 9).map((e) => e.hi));
        return (
          <>
            <ul className="space-y-2">
              {l.slice(0, 9).map((e) => (
                <li key={e.end} className="grid grid-cols-[4rem_1fr_3.4rem] items-center gap-2 text-[12.5px] tabular-nums">
                  <span className="text-emerald-200/65">{day(e.end)}</span>
                  <Band lo={e.lo} hi={e.hi} at={x.spot} min={Math.min(lo, l[Math.min(8, l.length - 1)].lo)} max={hi} />
                  <b className="text-white text-right">±{e.pct}%</b>
                  <span />
                  <span className="text-[11.5px] text-emerald-200/60 -mt-1.5">{P(e.lo)} to {P(e.hi)}</span>
                </li>
              ))}
            </ul>
            <Foot>The range option prices allow for by each date: about 2 chances in 3 to end inside it. The thin line is today&apos;s price. It is a price for risk, not a forecast.</Foot>
          </>
        );
      }}
    </Opt>
  );
}
function Band({ lo, hi, at, min, max }) {
  const ink = useInk();
  const X = (v) => `${Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100))}%`;
  return (
    <span className="relative block h-3.5">
      <span className="absolute inset-x-0 top-1/2 h-px" style={{ background: ink.faint }} />
      <span className="absolute top-0.5 bottom-0.5 rounded" style={{ left: X(lo), width: `calc(${X(hi)} - ${X(lo)})`, background: ink.series[0], opacity: 0.8 }} />
      <span className="absolute -top-0.5 -bottom-0.5 w-0.5" style={{ left: X(at), background: ink.mode === "dark" ? "#fff" : "#0f2a33" }} />
    </span>
  );
}
function Strikes() {
  return (
    <Opt date>
      {(x, e, c) => {
        const l = [...e.k].filter((k) => k[1] + k[2] > 0);
        // the strikes with most contracts, in order of price
        const top = [...l].sort((a, b) => b[1] + b[2] - a[1] - a[2]).slice(0, 18).sort((a, b) => a[0] - b[0]);
        return (
          <>
            <Columns stack={["Bets on a rise (calls)", "Bets on a fall (puts)"]} items={top.map((k) => ({ name: k[0] >= 1000 ? `${k[0] / 1000}K` : String(k[0]), full: P(k[0]), v: k[1], v2: k[2] }))} fmt={(v) => n0(v)} nameHead="Price" label="Open contracts by price" />
            <Foot>Open contracts ending {dayT(e.end)}, at the 18 prices with the most. One contract = 1 {c}. Price now: {P(x.spot)}.</Foot>
          </>
        );
      }}
    </Opt>
  );
}
function Pain() {
  return (
    <Opt>
      {(x) => (
        <>
          <Table min={340} head={[["Ends"], ["Max pain", "r"], ["From today", "r"], ["Contracts", "r"]]}>
            {x.ends.filter((e) => e.pain && e.calls + e.puts > 500).slice(0, 10).map((e) => (
              <Tr key={e.end}>
                <Td className="text-emerald-200/70">{dayT(e.end)}</Td>
                <Td r><b className="text-white">{P(e.pain)}</b></Td>
                <Td r>{signed((e.pain / x.spot - 1) * 100)}</Td>
                <Td r>{n0(e.calls + e.puts)}</Td>
              </Tr>
            ))}
          </Table>
          <Foot>The price at which all open options together would pay out the least on that day. Some traders expect the price to be pulled towards it in the last hours; the evidence for that is weak.</Foot>
        </>
      )}
    </Opt>
  );
}
function PutCall() {
  return (
    <Opt>
      {(x) => {
        const c = x.ends.reduce((a, e) => a + e.calls, 0);
        const p = x.ends.reduce((a, e) => a + e.puts, 0);
        const r = p / c;
        return (
          <>
            <Hero value={r.toFixed(2)} sub={<>puts for each call. {r > 0.8 ? "People are paying for protection against a fall." : r < 0.5 ? "Most of the open bets hope for a rise." : "A usual mix: a little more hope than fear."}</>} />
            <BarList items={x.ends.filter((e) => e.calls + e.puts > 500).slice(0, 9).map((e) => ({ name: dayT(e.end), v: e.puts / Math.max(1, e.calls), note: `${n0(e.calls)} calls, ${n0(e.puts)} puts` }))} fmt={(v) => v.toFixed(2)} />
            <Foot>By end date. Over 1 = more bets on a fall than on a rise.</Foot>
          </>
        );
      }}
    </Opt>
  );
}
function Term() {
  return (
    <Opt>
      {(x) => {
        const l = x.ends.filter((e) => e.iv);
        const a = l.find((e) => e.end - Date.now() > 5 * DAY)?.iv;
        const b = l.at(-1)?.iv;
        return (
          <>
            <Say>
              {a > b + 2 ? <>Near dates are dearer (<B>{a}%</B>) than far ones (<B>{b}%</B>): people are nervous about the coming days.</> : <>Near dates cost <B>{a}%</B> and far ones <B>{b}%</B>: {b > a + 2 ? "the calm, usual shape." : "about the same."}</>}
            </Say>
            <Columns every={1} items={l.slice(0, 13).map((e) => ({ name: day(e.end), full: dayT(e.end), v: e.iv, note: `±${e.pct}% by then` }))} fmt={(v) => `${Math.round(v)}%`} label="Expected swings by end date" nameHead="Ends" />
            <Foot>Implied volatility: how wild option buyers expect the price to be, per year, for each end date.</Foot>
          </>
        );
      }}
    </Opt>
  );
}
function Smile() {
  return (
    <Opt date min={300}>
      {(x, e) => {
        const l = e.k.filter((k) => k[3] > 0 && k[0] > x.spot * 0.5 && k[0] < x.spot * 2);
        const near = (m) => l.reduce((a, k) => (Math.abs(k[0] / x.spot - m) < Math.abs(a[0] / x.spot - m) ? k : a), l[0]);
        const dn = near(0.88);
        const up = near(1.12);
        return (
          <>
            <Say>
              Insurance against a fall to {P(dn[0])} is priced for swings of <B>{dn[3]}%</B> a year; a bet on a rise to {P(up[0])} for <B>{up[3]}%</B>. {dn[3] > up[3] + 1.5 ? "Fear of a fall is dearer than hope of a rise." : up[3] > dn[3] + 1.5 ? "Hope of a rise is dearer than fear." : "Both cost about the same."}
            </Say>
            <LineChart series={[{ name: "Expected swings", points: l.map((k) => ({ t: k[0], v: k[3] })) }]} split={x.spot} splitName="now" fmt={(v) => `${v.toFixed(0)}%`} fmtT={(t) => P(t)} height={190} label="Volatility by price" />
            <Foot>Options ending {dayT(e.end)}: how wild a move each price level is priced for.</Foot>
          </>
        );
      }}
    </Opt>
  );
}
function Vix() {
  const q = useKind("options");
  const [c, set] = useState(coinNow);
  return (
    <Need q={q}>
      {(d) => {
        const l = d[c].dvol;
        if (!l?.length) return <Say>Deribit isn&apos;t answering for this figure right now.</Say>;
        const v = l.at(-1)[1];
        const r = Math.round((l.filter((x) => x[1] < v).length / l.length) * 100);
        return (
          <>
            <div className="mb-3"><Which c={c} set={set} /></div>
            <Hero value={v.toFixed(1)} sub={<>is the options market&apos;s own fear gauge for the next 30 days: about ±{(v * Math.sqrt(30 / 365)).toFixed(0)}% in a month. It was lower on {r}% of the last {l.length} days.</>} />
            <LineChart series={[{ name: "Volatility index", points: line(l.filter((_, i) => (l.length - 1 - i) % 3 === 0)) }]} fmt={(x) => x.toFixed(0)} fmtT={dayT} height={170} />
            <Foot>Deribit&apos;s DVOL index, like the VIX for US shares.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Real() {
  const q = useKind("options");
  const btc = useBtc().d;
  const calc = useMemo(() => {
    if (!q.d?.BTC.dvol?.length || !btc) return null;
    const r = btc.c.map((v, i) => (v > 0 && btc.c[i - 1] > 0 ? Math.log(v / btc.c[i - 1]) : null));
    const vol = (end) => {
      const w = r.slice(end - 30, end).filter((x) => x != null);
      const m = mean(w);
      return w.length > 25 ? Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / (w.length - 1)) * Math.sqrt(365) * 100 : null;
    };
    const l = q.d.BTC.dvol.map(([d, iv]) => ({ d, iv, rv: vol(d - btc.from + 1), next: d + 31 < today() ? vol(d - btc.from + 31) : null }));
    const done = l.filter((x) => x.next);
    return { l, over: Math.round((done.filter((x) => x.iv > x.next).length / done.length) * 100), n: done.length, gap: median(done.map((x) => x.iv - x.next)) };
  }, [q.d, btc]);
  return (
    <Need q={{ d: calc, err: q.err }}>
      {(x) => (
        <>
          <Say>
            Expected for the next month: <B>{x.l.at(-1).iv.toFixed(0)}%</B>. What really happened in the last one: <B>{x.l.at(-1).rv?.toFixed(0)}%</B>.
          </Say>
          <LineChart series={[{ name: "Expected by options", points: x.l.filter((_, i) => i % 3 === 0).map((p) => ({ t: p.d * DAY, v: p.iv })) }, { name: "What happened (30 days before)", points: x.l.filter((p, i) => i % 3 === 0 && p.rv).map((p) => ({ t: p.d * DAY, v: p.rv })) }]} fmt={(v) => `${v.toFixed(0)}%`} fmtT={dayT} height={190} />
          <Foot>On {x.over}% of {x.n} days Bitcoin then moved less than options expected (middle gap {Math.round(x.gap)} points): buying options usually costs more than the swings that follow.</Foot>
        </>
      )}
    </Need>
  );
}
function Ladder() {
  return (
    <Opt date min={300}>
      {(x, e) => {
        const l = e.k.filter((k) => k[4] != null && k[4] >= 0.03 && k[4] <= 0.97);
        const step = Math.max(1, Math.ceil(l.length / 11));
        const s = l.filter((_, i) => i % step === 0).reverse();
        return (
          <>
            <BarList items={s.map((k) => ({ name: `Above ${P(k[0])}`, v: k[4] * 100, note: `${signed((k[0] / x.spot - 1) * 100, 0)} from today` }))} fmt={(v) => `${Math.round(v)}%`} max={100} />
            <Foot>The chance option prices give to ending above each level on {dayT(e.end)}. Worked out from how much a call gets cheaper from one price to the next.</Foot>
          </>
        );
      }}
    </Opt>
  );
}
const List = ({ l, c, k }) => (
  <Table min={380} head={[["Bet"], ["Ends", "r"], [k === "oi" ? "Contracts" : "Paid in 24h", "r"], ["Swings priced", "r"]]}>
    {l.map((o, i) => (
      <Tr key={i}>
        <Td><b className={o.call ? "text-emerald-400" : "text-red-400"}>{o.call ? "Above" : "Below"}</b> <b className="text-white">{P(o.k)}</b></Td>
        <Td r className="whitespace-nowrap">{dayT(o.end)}</Td>
        <Td r>{k === "oi" ? n0(o.oi) : usd(o.usd)}</Td>
        <Td r>{o.iv}%</Td>
      </Tr>
    ))}
  </Table>
);
function Biggest() {
  return (
    <Opt>
      {(x, _, c) => (
        <>
          <List l={x.open.slice(0, 9)} c={c} k="oi" />
          <Foot>The options with the most open contracts. Every contract has a buyer and a seller, so a big one shows where the fight is, not who will win.</Foot>
        </>
      )}
    </Opt>
  );
}
function Busiest() {
  return (
    <Opt>
      {(x, _, c) => (
        <>
          <List l={x.busy.slice(0, 9)} c={c} k="usd" />
          <Foot>Where the most money was paid for options in the last 24 hours.</Foot>
        </>
      )}
    </Opt>
  );
}
function Calendar() {
  return (
    <Opt>
      {(x, _, c) => {
        const all = x.ends.reduce((a, e) => a + e.calls + e.puts, 0);
        const big = x.ends.reduce((a, e) => (e.calls + e.puts > a.calls + a.puts ? e : a));
        return (
          <>
            <Say>
              The biggest end date is <B>{dayT(big.end)}</B>, {inDays(big.end)}, with <B>{usd((big.calls + big.puts) * x.spot)}</B> of contracts: {Math.round(((big.calls + big.puts) / all) * 100)}% of all.
            </Say>
            <BarList items={x.ends.filter((e) => e.calls + e.puts > 0).map((e) => ({ name: dayT(e.end), v: (e.calls + e.puts) * x.spot, note: inDays(e.end) }))} fmt={usd} />
            <Foot>All options end at 08:00 UTC, half past one in the afternoon in India. Big end dates can bring busier hours around them.</Foot>
          </>
        );
      }}
    </Opt>
  );
}
function Bettors() {
  const q = useKind("options");
  const o = useDesk("odds");
  return (
    <Need q={{ d: q.d && o.d, err: q.err || o.err }}>
      {() => {
        const ev = (o.d.rows || o.d.events || []).filter((e) => e.kind === "above" && (e.sym === "BTC" || e.sym === "ETH"));
        const l = [];
        for (const e of ev) {
          const x = q.d[e.sym];
          const near = x.ends.filter((y) => Math.abs(y.end - e.end) < 14 * 3600000).sort((a, b) => Math.abs(a.end - e.end) - Math.abs(b.end - e.end))[0];
          if (!near) continue;
          for (const r of e.rows) {
            const i = near.k.findIndex((k) => k[0] >= r.k);
            if (i < 1) continue;
            const [a, b] = [near.k[i - 1], near.k[i]];
            if (a[4] == null || b[4] == null) continue;
            const p = a[4] + ((r.k - a[0]) / (b[0] - a[0])) * (b[4] - a[4]);
            if (r.yes > 0.04 && r.yes < 0.96) l.push({ c: e.sym, k: r.k, end: e.end, bet: r.yes * 100, opt: p * 100 });
          }
        }
        l.sort((a, b) => a.end - b.end || b.k - a.k);
        return l.length ? (
          <>
            <Table min={360} head={[["Ends above"], ["On", "r"], ["Bettors", "r"], ["Options", "r"], ["Gap", "r"]]}>
              {l.slice(0, 14).map((x) => (
                <Tr key={`${x.c}${x.k}${x.end}`}>
                  <Td><span className="text-emerald-200/65">{x.c}</span> <b className="text-white">{P(x.k)}</b></Td>
                  <Td r>{day(x.end)}</Td>
                  <Td r>{x.bet.toFixed(0)}%</Td>
                  <Td r>{x.opt.toFixed(0)}%</Td>
                  <Td r>{signed(x.bet - x.opt, 0).replace("%", "")}</Td>
                </Tr>
              ))}
            </Table>
            <Foot>The same question asked in two markets: bettors on Polymarket and option buyers on Deribit. Bets close some hours after the options, so a gap of a few points is normal.</Foot>
          </>
        ) : (
          <Say>No betting question ends on the same day as an option right now.</Say>
        );
      }}
    </Need>
  );
}
const SET = { expected: Expected, ladder: Ladder, dvol: Vix, realvol: Real, strikes: Strikes, maxpain: Pain, putcall: PutCall, optdates: Calendar, term: Term, smile: Smile, optbig: Biggest, optbusy: Busiest, bettors: Bettors };
export { SET };
export default function Options(ctx) {
  return <CardPage page="options" set={SET} title="Options" note="What the people who pay for protection, or for a big win, expect of Bitcoin and Ethereum. Read from every open option on Deribit, the biggest options exchange." {...ctx} />;
}
