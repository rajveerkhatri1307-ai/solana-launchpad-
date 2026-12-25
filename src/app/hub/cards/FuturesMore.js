"use client";

// Market → Futures, second part: who pays whom on three exchanges, how many bets are open, which side people are on,
// forced closings, and what dated contracts cost over today's price (api/hubMore.js).
import React, { useMemo, useState } from "react";
import { LineChart, BarList } from "../../vizKit";
import { useBoard, boardCoin } from "../useHub";
import { useKind, useBtc, Need, Seg, Say, B, Foot, Facts, Hero, Columns, Table, Tr, Td, Coin, Up, signed, p0, p1, usd, price, pct, dayT, median, mean, DAY, today, line } from "./kit";

const EX = [["bin", "Binance"], ["byb", "Bybit"], ["hl", "Hyperliquid"]];
const ago = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return `${m} min ago`; };
const NameCell = ({ sym, onChart }) => {
  const { rows } = useBoard();
  const r = rows?.find((x) => x.sym === sym);
  return r ? <Coin c={boardCoin(r)} onOpen={onChart} sub={null} size="w-5 h-5" /> : <b className="text-white">{sym}</b>;
};
const Rate = ({ v }) => <span className={v == null ? "text-emerald-200/40" : v < 0 ? "text-red-400 font-bold" : v > 25 ? "text-emerald-400 font-bold" : "text-emerald-50/90"}>{v == null ? "—" : signed(v, 1)}</span>;

function Everywhere({ onChart }) {
  const q = useKind("funding");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Table min={440} head={[["Coin"], ...EX.map(([, n]) => [n, "r"]), ["Open bets", "r"]]}>
            {d.rows.slice(0, 14).map((r) => (
              <Tr key={r.coin}>
                <Td><NameCell sym={r.coin} onChart={onChart} /></Td>
                {EX.map(([k]) => <Td key={k} r><Rate v={r[k]} /></Td>)}
                <Td r>{usd(r.oi)}</Td>
              </Tr>
            ))}
          </Table>
          <Foot>What someone betting on a rise pays each year at today&apos;s rate (minus = they are paid by those betting on a fall). Open bets on Hyperliquid, which also publishes the other two exchanges&apos; rates.</Foot>
        </>
      )}
    </Need>
  );
}
function Gaps({ onChart }) {
  const q = useKind("funding");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.rows.filter((r) => r.oi > 3e6).map((r) => {
          const v = EX.map(([k, n]) => [n, r[k]]).filter((x) => x[1] != null).sort((a, b) => a[1] - b[1]);
          return v.length > 1 ? { ...r, lo: v[0], hi: v.at(-1), gap: v.at(-1)[1] - v[0][1] } : null;
        }).filter(Boolean).sort((a, b) => b.gap - a.gap).slice(0, 9);
        return (
          <>
            <Table min={420} head={[["Coin"], ["Cheapest", "r"], ["Dearest", "r"], ["Gap a year", "r"]]}>
              {l.map((r) => (
                <Tr key={r.coin}>
                  <Td><NameCell sym={r.coin} onChart={onChart} /></Td>
                  <Td r>{r.lo[0]} <Rate v={r.lo[1]} /></Td>
                  <Td r>{r.hi[0]} <Rate v={r.hi[1]} /></Td>
                  <Td r><b className="text-white">{r.gap.toFixed(0)}%</b></Td>
                </Tr>
              ))}
            </Table>
            <Foot>The same bet costs very different amounts depending on where it is held. Rates change every hour or every few hours, so a yearly figure rarely lasts a year.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Crowded({ onChart }) {
  const q = useKind("funding");
  const [k, set] = useState("long");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.rows.filter((r) => r.oi > 3e6).map((r) => ({ ...r, avg: mean(EX.map(([e]) => r[e]).filter((v) => v != null)) })).filter((r) => r.avg != null).sort((a, b) => (k === "long" ? b.avg - a.avg : a.avg - b.avg)).slice(0, 9);
        return (
          <>
            <div className="mb-2.5"><Seg label="Side" value={k} options={[["long", "Betting on a rise"], ["short", "Betting on a fall"]]} onChange={set} /></div>
            <Table min={360} head={[["Coin"], ["Average rate a year", "r"], ["24h", "r"], ["Open bets", "r"]]}>
              {l.map((r) => (
                <Tr key={r.coin}>
                  <Td><NameCell sym={r.coin} onChart={onChart} /></Td>
                  <Td r><Rate v={r.avg} /></Td>
                  <Td r><Up v={r.h24} /></Td>
                  <Td r>{usd(r.oi)}</Td>
                </Tr>
              ))}
            </Table>
            <Foot>{k === "long" ? "The side that pays the most is the crowded one: if the price turns, many must sell at once." : "Here those betting on a fall pay. If the price jumps, they must buy back, which can push it further."}</Foot>
          </>
        );
      }}
    </Need>
  );
}
const PICK = [["BTC", "BTC"], ["ETH", "ETH"], ["SOL", "SOL"]];
function FundPast() {
  const q = useKind("fundpast");
  const [c, set] = useState("BTC");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.coins[c] || [];
        const v = l.map((x) => x[1]);
        const neg = v.filter((x) => x < 0).length;
        return (
          <>
            <div className="mb-2.5"><Seg label="Coin" value={c} options={PICK} onChange={set} /></div>
            <Say>
              In the last {l.length} days betting on a rise in {c} cost <B>{signed(mean(v), 1)}</B> a year on average. On <B>{neg}</B> days those betting on a fall paid instead.
            </Say>
            <Columns items={l.map((x) => ({ name: dayT(x[0] * DAY).replace(/ \d\d$/, ""), full: dayT(x[0] * DAY), v: x[1] }))} signed fmt={(x) => signed(x, 0)} label={`${c} funding a year, day by day`} />
            <Foot>Hyperliquid&apos;s hourly rates added up for each day, written as a yearly rate.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const FIVE = ["BTC", "ETH", "SOL", "XRP", "DOGE"].map((c) => [c, c]);
function BetsPast() {
  const q = useKind("bets");
  const [c, set] = useState("BTC");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.coins[c]?.oi || [];
        if (l.length < 40) return <Say>No answer for this coin right now.</Say>;
        const a = l.at(-1)[1];
        const m = l.at(-31)?.[1];
        const hi = Math.max(...l.map((x) => x[1]));
        return (
          <>
            <div className="mb-2.5"><Seg label="Coin" value={c} options={FIVE} onChange={set} /></div>
            <Hero value={usd(a)} sub={<>of open bets on {c} on OKX: {signed((a / m - 1) * 100, 0)} in 30 days, {signed((a / hi - 1) * 100, 0)} from the most of the last {l.length} days.</>} />
            <LineChart series={[{ name: "Open bets", points: line(l) }]} fmt={usd} fmtT={dayT} height={180} />
          </>
        );
      }}
    </Need>
  );
}
function PriceBets() {
  const q = useKind("bets");
  const btc = useBtc().d;
  return (
    <Need q={{ d: q.d && btc, err: q.err }}>
      {() => {
        const l = q.d.coins.BTC.oi;
        const at = (dd) => btc.c[dd - btc.from];
        const w = [];
        for (let i = l.length - 1; i >= 7 && w.length < 12; i -= 7) {
          const [d1, o1] = l[i];
          const [d0, o0] = l[i - 7];
          if (at(d1) > 0 && at(d0) > 0) w.push({ d: d1, p: (at(d1) / at(d0) - 1) * 100, o: (o1 / o0 - 1) * 100 });
        }
        const say = (x) => (x.p >= 0 ? (x.o >= 0 ? "New bets on a rise" : "Bets on a fall closed") : x.o >= 0 ? "New bets on a fall" : "Bets on a rise closed");
        return (
          <>
            <Say>
              Last 7 days: price <B>{signed(w[0].p)}</B>, open bets <B>{signed(w[0].o)}</B>. That usually means: <B>{say(w[0]).toLowerCase()}</B>.
            </Say>
            <Table min={380} head={[["Week to"], ["Price", "r"], ["Open bets", "r"], ["Usually means", "r"]]}>
              {w.slice(0, 8).map((x) => (
                <Tr key={x.d}>
                  <Td className="text-emerald-200/70 whitespace-nowrap">{dayT(x.d * DAY)}</Td>
                  <Td r><Up v={x.p} /></Td>
                  <Td r><Up v={x.o} /></Td>
                  <Td r className="text-[12px]">{say(x)}</Td>
                </Tr>
              ))}
            </Table>
            <Foot>Open bets are counted in dollars, so they also grow a little when the price does. Bitcoin on OKX.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Accounts() {
  const q = useKind("bets");
  const [c, set] = useState("BTC");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.coins[c]?.long || [];
        if (l.length < 50) return <Say>No answer for this coin right now.</Say>;
        const v = l.at(-1)[1];
        const s = l.map((x) => x[1]);
        return (
          <>
            <div className="mb-2.5"><Seg label="Coin" value={c} options={FIVE} onChange={set} /></div>
            <Hero value={`${v}%`} sub={<>of accounts with a {c} position on OKX bet on a rise. In two weeks it ranged from {Math.min(...s)}% to {Math.max(...s)}%.</>} />
            <LineChart series={[{ name: "Accounts betting on a rise", points: l.map((x) => ({ t: x[0], v: x[1] })) }]} refs={[{ v: 50, name: "half" }]} fmt={(x) => `${x.toFixed(0)}%`} fmtT={(t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} height={170} />
            <Foot>Counted by accounts, not money: small traders decide this figure. When nearly everyone is on one side, the move often goes the other way.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Takers() {
  const q = useKind("bets");
  const [c, set] = useState("BTC");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.coins[c]?.take || [];
        if (l.length < 20) return <Say>No answer for this coin right now.</Say>;
        const s = (a) => a.reduce((x, r) => [x[0] + r[1], x[1] + r[2]], [0, 0]);
        const [b, a] = s(l.slice(-24));
        const share = (b / (a + b)) * 100;
        return (
          <>
            <div className="mb-2.5"><Seg label="Coin" value={c} options={FIVE} onChange={set} /></div>
            <Say>
              In 24 hours people in a hurry bought <B>{usd(b)}</B> and sold <B>{usd(a)}</B> of {c} futures: <B>{share.toFixed(1)}%</B> buying.
            </Say>
            <Columns items={l.map((r) => ({ name: `${new Date(r[0]).getHours()}h`, full: new Date(r[0]).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }), v: r[1] - r[2] }))} signed fmt={(v) => `${v < 0 ? "-" : "+"}${usd(Math.abs(v))}`} label="Bought minus sold by hour" height={150} />
            <Foot>Market orders on OKX futures, bought minus sold, hour by hour in your local time.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Forced() {
  const q = useKind("liq");
  return (
    <Need q={q}>
      {(d) => {
        const L = d.rows.reduce((a, r) => a + r.long, 0);
        const S = d.rows.reduce((a, r) => a + r.short, 0);
        const l = d.rows.filter((r) => r.long + r.short > 0).sort((a, b) => b.long + b.short - a.long - a.short);
        return (
          <>
            <Say>
              In the last hour OKX closed <B>{usd(L)}</B> of bets on a rise and <B>{usd(S)}</B> of bets on a fall by force{!d.full && " at least"}. {L > S * 2 ? "Falling prices are clearing out those who hoped for more." : S > L * 2 ? "Rising prices are squeezing those who bet against." : ""}
            </Say>
            {l.length > 0 && <BarList items={l.slice(0, 7).map((r) => ({ name: r.c, v: r.long + r.short, note: `${Math.round((r.long / (r.long + r.short)) * 100)}% were bets on a rise` }))} fmt={usd} />}
            {d.big.length > 0 && (
              <>
                <p className="text-[12px] font-bold text-emerald-200/70 mt-3 mb-1">The biggest ones</p>
                <ul className="text-[12.5px] divide-y divide-emerald-900/40">
                  {d.big.slice(0, 5).map((x, i) => (
                    <li key={i} className="flex justify-between gap-2 py-1.5 tabular-nums">
                      <span><b className="text-white">{x.c}</b> <span className={x.long ? "text-red-400" : "text-emerald-400"}>{x.long ? "bet on a rise closed" : "bet on a fall closed"}</span></span>
                      <span><b className="text-white">{usd(x.usd)}</b> at {price(x.p)} · <span className="text-emerald-200/55">{ago(x.t)}</span></span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <Foot>OKX only, ten big coins. All exchanges together are several times more.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Premium() {
  const q = useKind("options");
  const [c, set] = useState("BTC");
  return (
    <Need q={q}>
      {(d) => {
        const l = d[c].dated;
        return (
          <>
            <div className="mb-2.5"><Seg label="Coin" value={c} options={[["BTC", "Bitcoin"], ["ETH", "Ethereum"]]} onChange={set} /></div>
            {l.length ? <BarList items={l.map((x) => ({ name: dayT(x.end), v: x.year, note: `${price(x.p)}, ${signed(x.pct, 1)} over today` }))} signed fmt={(v) => signed(v, 1)} /> : <Say>No dated contracts right now.</Say>}
            <Foot>Contracts that end on a fixed date on Deribit: how much more they cost than today&apos;s price, written per year. High = people pay up to bet on a rise; under zero = fear.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Venues() {
  const q = useKind("venues");
  const [k, set] = useState("oi");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="mb-2.5"><Seg label="Show" value={k} options={[["oi", "Open bets"], ["vol", "Traded in 24h"]]} onChange={set} /></div>
          <BarList items={[...d.rows].filter((r) => r[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 10).map((r) => ({ name: r.name, v: r[k], note: r.pairs ? `${r.pairs} markets` : "" }))} fmt={usd} />
          <Foot>As reported by the exchanges to CoinGecko. Traded amounts are easier to inflate than open bets.</Foot>
        </>
      )}
    </Need>
  );
}
function OnChain() {
  const q = useKind("perps");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.days;
        const a = l.at(-1)[1];
        return (
          <>
            <Hero value={usd(a)} sub={<>of open bets sit on on-chain futures exchanges, {signed((a / l.at(-31)[1] - 1) * 100, 0)} in 30 days and {signed((a / l.at(-366)[1] - 1) * 100, 0)} in a year.</>} />
            <LineChart series={[{ name: "Open bets on-chain", points: line(l.filter((_, i) => (l.length - 1 - i) % 3 === 0)) }]} fmt={usd} fmtT={dayT} height={160} />
            <div className="mt-3"><BarList items={d.rows.slice(0, 7).map((r) => ({ name: r.name.replace(/ Perps?$/, ""), v: r.oi }))} fmt={usd} /></div>
            <Foot>DefiLlama. These exchanges let people trade from their own wallet, like Trade → Futures on this site (Lighter).</Foot>
          </>
        );
      }}
    </Need>
  );
}
export const SET = { fundall: Everywhere, fundgap: Gaps, crowded: Crowded, fundpast: FundPast, betspast: BetsPast, pricebets: PriceBets, accounts: Accounts, takers: Takers, forced: Forced, premium: Premium, venues: Venues, onchain: OnChain };
