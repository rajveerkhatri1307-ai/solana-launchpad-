"use client";

// Market → Money flow, second part: money locked in apps, what it earns, digital dollars over the years, hacks
// (DefiLlama, api/hubMore.js).
import React, { useMemo, useState } from "react";
import { LineChart, BarList } from "../../vizKit";
import TokenLogo from "../../TokenLogo";
import { useBoard, boardCoin } from "../useHub";
import { useKind, useBtc, Need, Seg, Say, B, Foot, Facts, Hero, Columns, Table, Tr, Td, Up, Coin, signed, usd, dayT, monthT, dayText, DAY, today, line } from "./kit";

const YRS = [[365, "1 year"], [5000, "All"]];
const thin = (l, max = 400) => (l.length <= max ? l : l.filter((_, i) => (l.length - 1 - i) % Math.ceil(l.length / max) === 0));
const since = (l, n) => l.filter((x) => x[0] >= today() - n);
const ch = (l, n) => {
  const a = l.find((x) => x[0] >= today() - n);
  return a ? (l.at(-1)[1] / a[1] - 1) * 100 : null;
};
function Locked() {
  const q = useKind("tvl");
  const [n, set] = useState(5000);
  return (
    <Need q={q}>
      {(d) => {
        const hi = d.days.reduce((a, x) => (x[1] > a[1] ? x : a));
        return (
          <>
            <Hero value={usd(d.days.at(-1)[1])} sub={<>is put to work in apps on all chains, {signed(ch(d.days, 30), 0)} in 30 days. The most ever was {usd(hi[1])} on {dayText(hi[0])}.</>} />
            <div className="mb-2"><Seg label="Period" value={n} options={YRS} onChange={set} /></div>
            <LineChart series={[{ name: "Money in apps", points: line(thin(since(d.days, n))) }]} fmt={usd} fmtT={n > 400 ? monthT : dayT} height={180} />
            <Foot>It falls when prices fall, since most of it is held in coins. DefiLlama.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function ByChain() {
  const q = useKind("tvl");
  const [k, set] = useState("d30");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Table min={400} head={[["Chain"], ["Money in apps", "r"], ["7 days", "r"], ["30 days", "r"], ["1 year", "r"]]}>
            {d.rows.slice(0, 12).map((r) => (
              <Tr key={r.name}>
                <Td><b className="text-white">{r.name}</b></Td>
                <Td r>{usd(r.now)}</Td>
                <Td r><Up v={r.d7} /></Td>
                <Td r><Up v={r.d30} /></Td>
                <Td r><Up v={r.y1} d={0} /></Td>
              </Tr>
            ))}
          </Table>
          <Foot>Change in dollars, so a chain whose coin fell loses value even when nobody left.</Foot>
        </>
      )}
    </Need>
  );
}
function Apps() {
  const q = useKind("defi");
  const [k, set] = useState("apps");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="mb-2.5"><Seg label="Show" value={k} options={[["apps", "Biggest apps"], ["kinds", "Kinds of apps"]]} onChange={set} /></div>
          <BarList items={d[k].slice(0, 12).map((x) => ({ name: x.name, v: x.now, note: `${x.d7 == null ? "" : `${signed(x.d7, 0)} in 7 days`}` }))} fmt={usd} />
          <Foot>Money held in them right now. DefiLlama; the same dollar can be counted in two apps when one builds on the other.</Foot>
        </>
      )}
    </Need>
  );
}
function Value({ onChart }) {
  const q = useKind("defi");
  const { rows } = useBoard();
  return (
    <Need q={q}>
      {(d) =>
        d.value?.length ? (
          <>
            <Table min={420} head={[["App's coin"], ["Market cap", "r"], ["Fees a year", "r"], ["Price for $1 of fees", "r"]]}>
              {d.value.slice(0, 12).map((r) => {
                const b = rows?.find((x) => x.id === r.id);
                return (
                  <Tr key={r.id}>
                    <Td>{b ? <Coin c={boardCoin(b)} onOpen={onChart} sub={null} size="w-5 h-5" /> : <span className="inline-flex items-center gap-2 font-bold text-white"><TokenLogo src={r.img} mint={r.id} symbol={r.sym} sizeClass="w-5 h-5" />{r.sym}</span>}</Td>
                    <Td r>{usd(r.mcap)}</Td>
                    <Td r>{usd(r.fees)}</Td>
                    <Td r><b className="text-white">${r.x < 10 ? r.x.toFixed(1) : r.x.toFixed(0)}</b></Td>
                  </Tr>
                );
              })}
            </Table>
            <Foot>Coins of apps with real income, the cheapest first: the coin&apos;s market cap for each dollar the app&apos;s users pay in a year (the last 30 days, times twelve). Fees go to the app&apos;s users or team in many cases, not to coin holders.</Foot>
          </>
        ) : (
          <Say>The fees are still being read.</Say>
        )
      }
    </Need>
  );
}
const APY = ({ l, note }) => (
  <Table min={400} head={[["App"], ["Coin"], ["Pays a year", "r"], ["Its 30-day average", "r"], ["Money in it", "r"]]}>
    {l.map((r, i) => (
      <Tr key={i}>
        <Td><b className="text-white">{r.app}</b> <span className="text-[11px] text-emerald-200/50">{r.chain}</span></Td>
        <Td>{r.coin}</Td>
        <Td r><b className="text-emerald-400">{r.apy.toFixed(1)}%</b></Td>
        <Td r>{r.avg != null ? `${r.avg.toFixed(1)}%` : "—"}</Td>
        <Td r>{usd(r.tvl)}</Td>
      </Tr>
    ))}
  </Table>
);
function DollarYield() {
  const q = useKind("yields");
  const [k, set] = useState("big");
  return (
    <Need q={q}>
      {(d) => {
        const l = [...d.dollars].filter((r) => r.days >= 90 && !(r.extra > r.base)).sort((a, b) => (k === "big" ? b.tvl - a.tvl : b.avg - a.avg)).slice(0, 10);
        return (
          <>
            <div className="mb-2.5"><Seg label="Sort" value={k} options={[["big", "Biggest"], ["pays", "Pays most"]]} onChange={set} /></div>
            <APY l={l} />
            <Foot>Where digital dollars earn interest, in apps with $20M+ that have done it for at least 90 days and don&apos;t pay mostly in their own new coins. Not a bank: apps can be hacked and a dollar coin can lose its value, and nothing is insured.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Staking() {
  const q = useKind("yields");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <p className="text-[12px] font-bold text-emerald-200/70 mb-1">Solana</p>
          <APY l={d.sol} />
          <p className="text-[12px] font-bold text-emerald-200/70 mt-3 mb-1">Ethereum</p>
          <APY l={d.eth} />
          <Foot>What locking a coin up to guard its network pays, in the same coin. The coin&apos;s own price can move far more than this.</Foot>
        </>
      )}
    </Need>
  );
}
function Dollars() {
  const q = useKind("dollars");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Hero value={usd(d.days.at(-1)[1])} sub={<>of digital dollars exist, {signed(ch(d.days, 30))} in 30 days and {signed(ch(d.days, 365), 0)} in a year. More of them means more money ready to buy coins.</>} />
          <LineChart series={[{ name: "Digital dollars", points: line(d.days) }]} fmt={usd} fmtT={monthT} height={180} />
          <div className="mt-3"><BarList items={d.big.map((x) => ({ name: x.sym, v: x.now }))} fmt={usd} /></div>
        </>
      )}
    </Need>
  );
}
function DollarsBtc() {
  const q = useKind("dollars");
  const btc = useBtc().d;
  return (
    <Need q={{ d: q.d && btc, err: q.err }}>
      {() => {
        const at = (d) => btc.c[d - btc.from];
        const l = since(q.d.days, 1500).filter((x) => at(x[0]) > 0);
        const s = l[0];
        // the dollars' total on any day: the last reading at or before it
        const val = (d) => {
          let r = null;
          for (const x of q.d.days) if (x[0] <= d) r = x[1];
          else break;
          return r;
        };
        const m = [];
        for (let d = 18262; d + 28 < today(); d += 7) {
          const a = val(d - 28);
          const b = val(d);
          if (a > 0 && b > 0 && at(d) > 0 && at(d + 28) > 0) m.push({ up: b > a, v: at(d + 28) / at(d) - 1 });
        }
        const g = (u) => m.filter((x) => x.up === u);
        const w = (l2) => Math.round((l2.filter((x) => x.v > 0).length / l2.length) * 100);
        return (
          <>
            <LineChart series={[{ name: "Digital dollars", points: l.map((x) => ({ t: x[0] * DAY, v: (x[1] / s[1]) * 100 })) }, { name: "Bitcoin's price", points: l.map((x) => ({ t: x[0] * DAY, v: (at(x[0]) / at(s[0])) * 100 })) }]} fmt={(v) => v.toFixed(0)} fmtT={monthT} height={200} />
            <Say>
              <span className="block mt-3">
                After four weeks in which digital dollars grew, Bitcoin rose in the next four weeks <B>{w(g(true))}%</B> of the time ({g(true).length} weeks){g(false).length > 15 ? <>; after four weeks in which they shrank, <B>{w(g(false))}%</B> ({g(false).length} weeks)</> : null}.
              </span>
            </Say>
            <Foot>Both lines start at 100. Measured every week since 2020; the four-week stretches overlap, so the real number of separate cases is much smaller.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Pegs() {
  const q = useKind("dollars");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <BarList items={[...d.big.map((x) => ({ name: x.sym, v: x.off, note: usd(x.now) })), ...d.pegs.slice(0, 6).filter((x) => !d.big.some((b) => b.sym === x.sym)).map((x) => ({ name: x.sym, v: x.off, note: usd(x.now) }))]} signed fmt={(v) => signed(v, 2)} />
          <Foot>How far each dollar coin&apos;s price is from $1: the five biggest, then the furthest off among those over $50M. A few hundredths are normal; a few percent is a warning.</Foot>
        </>
      )}
    </Need>
  );
}
const CUR = { EUR: "Euro", RUB: "Rouble", BRL: "Brazilian real", JPY: "Yen", CHF: "Swiss franc", CAD: "Canadian dollar", GBP: "British pound", INR: "Rupee", TRY: "Turkish lira", SGD: "Singapore dollar", IDR: "Indonesian rupiah" };
function OtherCur() {
  const q = useKind("dollars");
  return (
    <Need q={q}>
      {(d) => {
        const all = d.other.reduce((a, x) => a + x.usd, 0);
        return (
          <>
            <BarList items={d.other.map((x) => ({ name: CUR[x.cur] || x.cur, v: x.usd }))} fmt={usd} />
            <Foot>Coins tied to other currencies, worth {usd(all)} together: {((all / d.days.at(-1)[1]) * 100).toFixed(1)}% of what dollar coins are worth. No rupee coin of any size exists.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function DexPast() {
  const q = useKind("dexpast");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.days;
        const wk = [];
        for (let i = l.length; i - 7 >= 0 && wk.length < 78; i -= 7) wk.unshift([l[i - 1][0], l.slice(i - 7, i).reduce((a, x) => a + x[1], 0) / 7]);
        return (
          <>
            <Say>
              Exchanges that run on-chain traded <B>{usd(wk.at(-1)[1])}</B> a day in the last week, <B>{signed((wk.at(-1)[1] / wk.at(-53)[1] - 1) * 100, 0)}</B> against the same week a year ago.
            </Say>
            <Columns items={wk.map((x) => ({ name: monthT(x[0] * DAY).replace(/ 20/, " "), full: `Week to ${dayText(x[0])}`, v: x[1] }))} fmt={usd} label="Money traded a day on on-chain exchanges, by week" />
            <Foot>Average per day of each week. DefiLlama.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const HackRow = ({ x, onNow }) => (
  <li className="grid grid-cols-[1fr_auto] gap-x-3 py-1.5 text-[13px]">
    <b className="text-white truncate">{x.name}</b>
    <b className="text-red-400 tabular-nums">{usd(x.usd)}</b>
    <span className="text-[11.5px] text-emerald-200/60 truncate">{dayT(x.t)}{x.how ? ` · ${x.how}` : ""}</span>
    <span className="text-[11.5px] text-emerald-200/60 text-right">{x.back ? `${usd(x.back)} given back` : ""}</span>
  </li>
);
function Hacks() {
  const q = useKind("hacks");
  const [k, set] = useState("last");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Say>
            In the last 12 months <B>{usd(d.year.usd)}</B> was stolen in {d.year.n} hacks{d.year.back > 0 && <>, and <B>{usd(d.year.back)}</B> of it was given back</>}.
          </Say>
          <div className="mb-1.5"><Seg label="Show" value={k} options={[["last", "Latest"], ["big", "Biggest ever"]]} onChange={set} /></div>
          <ul className="divide-y divide-emerald-900/40">{d[k].slice(0, 8).map((x, i) => <HackRow key={i} x={x} />)}</ul>
        </>
      )}
    </Need>
  );
}
function HackYears() {
  const q = useKind("hacks");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Columns every={1} items={d.years.map((y) => ({ name: String(y.y).slice(2), full: String(y.y), v: y.usd, note: `${y.n} hacks` }))} fmt={usd} label="Stolen by year" nameHead="Year" />
          <p className="text-[12px] font-bold text-emerald-200/70 mt-3 mb-1.5">How they got in</p>
          <BarList items={d.how.map((h) => ({ name: h.name, v: h.usd, note: `${h.n} hacks` }))} fmt={usd} />
          <Foot>All hacks DefiLlama has on record. Stolen keys and fooled people cost more than broken code: never share a seed phrase.</Foot>
        </>
      )}
    </Need>
  );
}
export const SET = { locked: Locked, bychain: ByChain, defiapps: Apps, feevalue: Value, dollaryield: DollarYield, staking: Staking, dollars: Dollars, dollarsbtc: DollarsBtc, pegs: Pegs, othercur: OtherCur, dexpast: DexPast, hacks: Hacks, hackyears: HackYears };
