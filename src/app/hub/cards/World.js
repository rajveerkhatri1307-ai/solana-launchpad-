"use client";

// Market → World: gold, oil, shares, currencies and the news calendar beside Bitcoin. Prices of metals, shares and
// oil from Lighter's perpetual markets, gold's long past from PAX Gold (api/hubMore.js).
import React, { useEffect, useMemo, useState } from "react";
import { LineChart, BarList } from "../../vizKit";
import { CardPage } from "./Cards";
import { useKind, useBtc, Need, Seg, Say, B, Foot, Facts, Hero, Table, Tr, Td, Up, signed, price, usd, dayT, monthT, dayText, mean, median, DAY, today, line } from "./kit";

const KIND = [["all", "All"], ["metal", "Metals"], ["energy", "Energy"], ["index", "Indexes"], ["share", "Shares"], ["crypto", "Crypto shares"], ["money", "Currencies"]];
const btcOf = (btc) => {
  const p = btc.c.at(-1) ?? btc.c.at(-2);
  const n = btc.c.length - 1;
  const ch = (k) => (btc.c[n - k] > 0 ? (p / btc.c[n - k] - 1) * 100 : null);
  return { p, ch };
};
function Board() {
  const q = useKind("markets");
  const btc = useBtc().d;
  const [k, set] = useState("all");
  return (
    <Need q={q}>
      {(d) => {
        const b = btc && btcOf(btc);
        const l = d.rows.filter((r) => k === "all" || r.kind === k);
        return (
          <>
            <div className="mb-2.5"><Seg label="Kind" value={k} options={KIND} onChange={set} /></div>
            <Table min={460} head={[["Market"], ["Price", "r"], ["24h", "r"], ["30 days", "r"], ["90 days", "r"]]}>
              {b && (
                <Tr>
                  <Td><b className="text-white">Bitcoin</b></Td>
                  <Td r>{price(b.p)}</Td>
                  <Td r><Up v={b.ch(1)} /></Td>
                  <Td r><Up v={b.ch(30)} /></Td>
                  <Td r><Up v={b.ch(90)} /></Td>
                </Tr>
              )}
              {l.map((r) => (
                <Tr key={r.sym}>
                  <Td><b className="text-white">{r.name}</b> <span className="text-[11px] text-emerald-200/50">{r.sym}</span></Td>
                  <Td r>{r.kind === "money" ? r.p.toFixed(r.p > 20 ? 2 : 4) : price(r.p)}</Td>
                  <Td r><Up v={r.h24} /></Td>
                  <Td r><Up v={r.m30} /></Td>
                  <Td r><Up v={r.m90} /></Td>
                </Tr>
              ))}
            </Table>
            <Foot>Live prices of futures that trade day and night on Lighter; they can differ a little from the official exchange price, most of all at weekends. Bitcoin&apos;s 24h here runs from midnight UTC. All of these can be traded in Trade → Futures.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const ONE = ["XAU", "US500", "US100", "WTI", "NVDA", "COIN", "MSTR", "XAG"];
function Same() {
  const q = useKind("markets");
  const btc = useBtc().d;
  const [n, setN] = useState(90);
  const [on, setOn] = useState(["XAU", "US500"]);
  return (
    <Need q={{ d: q.d && btc, err: q.err }}>
      {() => {
        const from = today() - n;
        const idx = (days) => {
          const l = days.filter((x) => x[0] >= from);
          return l.length > 5 ? l.map((x) => ({ t: x[0] * DAY, v: (x[1] / l[0][1] - 1) * 100 })) : [];
        };
        const b = btc.c.map((v, i) => [btc.from + i, v]).filter((x) => x[0] >= from && x[1] > 0);
        const series = [{ name: "Bitcoin", points: idx(b) }, ...on.map((s) => q.d.rows.find((r) => r.sym === s)).filter(Boolean).map((r) => ({ name: r.name, points: idx(r.days) }))].filter((s) => s.points.length);
        return (
          <>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              <Seg label="Period" value={n} options={[[30, "30 days"], [90, "90 days"], [300, "300 days"]]} onChange={setN} />
              {ONE.map((s) => {
                const r = q.d.rows.find((x) => x.sym === s);
                const is = on.includes(s);
                return r ? (
                  <button key={s} type="button" aria-pressed={is} onClick={() => setOn(is ? on.filter((x) => x !== s) : [...on, s].slice(-4))} className={`rounded-full px-2.5 py-1 text-[12px] font-bold border ${is ? "bg-emerald-500 text-black border-emerald-500" : "border-emerald-900/70 text-emerald-100/75 hover:text-white"}`}>
                    {r.name}
                  </button>
                ) : null;
              })}
            </div>
            <LineChart series={series} refs={[{ v: 0, name: "start" }]} fmt={(v) => signed(v, 0)} fmtT={dayT} height={240} label="Change since the first day" />
            <Foot>All start at 0% on the same day. Up to four beside Bitcoin.</Foot>
          </>
        );
      }}
    </Need>
  );
}
/** Correlation of daily moves on days both have. */
const link = (a, b) => {
  const m = new Map(b);
  const x = [];
  const y = [];
  for (let i = 1; i < a.length; i++) {
    const [d1, p1] = a[i];
    const [d0, p0] = a[i - 1];
    if (m.get(d1) > 0 && m.get(d0) > 0 && p0 > 0 && p1 > 0) ((x.push(Math.log(p1 / p0))), y.push(Math.log(m.get(d1) / m.get(d0))));
  }
  if (x.length < 25) return null;
  const mx = mean(x);
  const my = mean(y);
  let c = 0;
  let sx = 0;
  let sy = 0;
  x.forEach((v, i) => ((c += (v - mx) * (y[i] - my)), (sx += (v - mx) ** 2), (sy += (y[i] - my) ** 2)));
  return c / Math.sqrt(sx * sy);
};
function Linked() {
  const q = useKind("markets");
  const btc = useBtc().d;
  const [n, setN] = useState(90);
  return (
    <Need q={{ d: q.d && btc, err: q.err }}>
      {() => {
        const b = btc.c.map((v, i) => [btc.from + i, v]).filter((x) => x[1] > 0);
        const l = q.d.rows.map((r) => {
          // shares and indexes stand still at weekends: those days say nothing
          const days = r.days.filter((x) => x[0] >= today() - n && (r.kind === "metal" || r.kind === "energy" || r.kind === "money" || (new Date(x[0] * DAY).getUTCDay() + 6) % 7 < 5));
          return { name: r.name, v: link(days, b) };
        }).filter((x) => x.v != null).sort((x, y) => y.v - x.v);
        return (
          <>
            <div className="mb-2.5"><Seg label="Period" value={n} options={[[60, "60 days"], [90, "90 days"], [300, "300 days"]]} onChange={setN} /></div>
            <BarList items={l.length > 14 ? [...l.slice(0, 9), ...l.slice(-5)] : l} signed fmt={(v) => v.toFixed(2)} max={1} />
            <Foot>1 = always moves the same way as Bitcoin on the same day, 0 = nothing in common, minus = the opposite way.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function InGold() {
  const q = useKind("gold");
  const btc = useBtc().d;
  return (
    <Need q={{ d: q.d && btc, err: q.err }}>
      {() => {
        const l = q.d.days.map(([d, g]) => [d, btc.c[d - btc.from] / g]).filter((x) => x[1] > 0 && Number.isFinite(x[1]));
        const v = l.at(-1)[1];
        const hi = l.reduce((a, x) => (x[1] > a[1] ? x : a));
        const y = l.find((x) => x[0] >= today() - 365)?.[1];
        return (
          <>
            <Hero value={`${v.toFixed(1)} oz`} sub={<>of gold buy one bitcoin, {signed((v / y - 1) * 100, 0)} in a year. The most since 2020 was {hi[1].toFixed(1)} oz on {dayText(hi[0])}.</>} />
            <LineChart series={[{ name: "One bitcoin in ounces of gold", points: line(l.filter((_, i) => (l.length - 1 - i) % 7 === 0)) }]} fmt={(x) => `${x.toFixed(0)} oz`} fmtT={monthT} height={190} />
            <Foot>Gold&apos;s price from PAX Gold, a coin backed one for one by gold in a vault.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function News() {
  const q = useKind("events");
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  return (
    <Need q={q}>
      {(d) => {
        const l = d.rows.filter((x) => x.t > now - 6 * 3600000);
        const left = (t) => {
          const m = Math.round((t - now) / 60000);
          return m < 0 ? "done" : m < 60 ? `in ${m} min` : m < 2880 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} days`;
        };
        return l.length ? (
          <>
            <ul className="divide-y divide-emerald-900/40">
              {l.slice(0, 9).map((x) => (
                <li key={x.t + x.name} className="py-2 grid grid-cols-[1fr_auto] gap-x-3 text-[13px]">
                  <span className="min-w-0"><b className="text-white">{x.name}</b>{x.big && <span className="ml-1.5 rounded bg-amber-400/15 text-amber-300 px-1.5 text-[10.5px] font-black">BIG</span>}</span>
                  <b className="text-emerald-300 text-right">{left(x.t)}</b>
                  <span className="text-[11.5px] text-emerald-200/60">{x.cur} · {new Date(x.t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="text-[11.5px] text-emerald-200/60 text-right">{[x.exp && `expected ${x.exp}`, x.was && `before ${x.was}`].filter(Boolean).join(", ")}</span>
                </li>
              ))}
            </ul>
            <Foot>This week&apos;s economic news that can move prices, in your local time (Forex Factory&apos;s calendar). New weeks are published at the weekend.</Foot>
          </>
        ) : (
          <Say>Nothing important is left on this week&apos;s calendar. The next one is published at the weekend.</Say>
        );
      }}
    </Need>
  );
}
const CUR = { INR: "Indian rupee", EUR: "Euro", GBP: "British pound", JPY: "Japanese yen", CNY: "Chinese yuan", BRL: "Brazilian real", TRY: "Turkish lira", KRW: "Korean won", AUD: "Australian dollar", CHF: "Swiss franc" };
function Money() {
  const q = useKind("fx");
  const [k, set] = useState("y1");
  return (
    <Need q={q}>
      {(d) => {
        const l = [...d.other].filter((x) => x[k] != null).sort((a, b) => b[k] - a[k]);
        const i = l.findIndex((x) => x.c === "INR");
        return (
          <>
            <div className="mb-2.5"><Seg label="Period" value={k} options={[["m1", "1 month"], ["y1", "1 year"]]} onChange={set} /></div>
            <BarList items={l.map((x) => ({ name: CUR[x.c] || x.c, v: x[k], note: `${x.now >= 100 ? x.now.toFixed(1) : x.now.toFixed(2)} for $1` }))} signed fmt={(v) => signed(v)} />
            <Foot>Each currency against the US dollar. The rupee is number {i + 1} of {l.length}. European Central Bank rates of {new Date(d.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} (Frankfurter).</Foot>
          </>
        );
      }}
    </Need>
  );
}
function CryptoShares() {
  const q = useKind("markets");
  const btc = useBtc().d;
  return (
    <Need q={{ d: q.d && btc, err: q.err }}>
      {() => {
        const b = btc.c.map((v, i) => [btc.from + i, v]).filter((x) => x[1] > 0);
        const bc = btcOf(btc);
        const at = (days, n) => days.find((x) => x[0] >= today() - n)?.[1];
        const l = q.d.rows.filter((r) => r.kind === "crypto").map((r) => ({ ...r, y: r.days[0][0] <= today() - 300 ? (r.p / at(r.days, 300) - 1) * 100 : null, l: link(r.days.filter((x) => x[0] >= today() - 90), b) }));
        const by = (btc.c.at(-1) / btc.c.at(-301) - 1) * 100;
        return (
          <>
            <Table min={400} head={[["Company"], ["Price", "r"], ["30 days", "r"], ["300 days", "r"], ["Moves with Bitcoin", "r"]]}>
              {l.map((r) => (
                <Tr key={r.sym}>
                  <Td><b className="text-white">{r.name}</b></Td>
                  <Td r>{price(r.p)}</Td>
                  <Td r><Up v={r.m30} /></Td>
                  <Td r><Up v={r.y} d={0} /></Td>
                  <Td r>{r.l?.toFixed(2) ?? "—"}</Td>
                </Tr>
              ))}
              <Tr>
                <Td className="text-emerald-200/70">Bitcoin itself</Td>
                <Td r>{price(bc.p)}</Td>
                <Td r><Up v={bc.ch(30)} /></Td>
                <Td r><Up v={by} d={0} /></Td>
                <Td r>1.00</Td>
              </Tr>
            </Table>
            <Foot>Shares of companies that live from crypto. They often move more than Bitcoin itself.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function BadDays() {
  const q = useKind("markets");
  const btc = useBtc().d;
  const [s, set] = useState("US500");
  return (
    <Need q={{ d: q.d && btc, err: q.err }}>
      {() => {
        const r = q.d.rows.find((x) => x.sym === s);
        if (!r) return <Say>No figures for this market right now.</Say>;
        const at = (d) => btc.c[d - btc.from];
        const mv = [];
        for (let i = 1; i < r.days.length; i++) {
          const [d, p] = r.days[i];
          const [d0, p0] = r.days[i - 1];
          if (at(d) > 0 && at(d0) > 0 && d < today()) mv.push({ d, v: (p / p0 - 1) * 100, b: (at(d) / at(d0) - 1) * 100 });
        }
        const bad = [...mv].sort((a, b) => a.v - b.v).slice(0, 8);
        const fell = bad.filter((x) => x.b < 0).length;
        return (
          <>
            <div className="mb-2.5"><Seg label="Market" value={s} options={[["US500", "US shares"], ["US100", "US tech"], ["XAU", "Gold"], ["WTI", "Oil"]]} onChange={set} /></div>
            <Say>
              On the 8 worst days of {r.name} Bitcoin fell <B>{fell}</B> times, by {signed(mean(bad.map((x) => x.b)))} on average.
            </Say>
            <Table min={300} head={[["Day"], [r.name, "r"], ["Bitcoin", "r"]]}>
              {bad.map((x) => (
                <Tr key={x.d}>
                  <Td className="text-emerald-200/70">{dayText(x.d)}</Td>
                  <Td r><Up v={x.v} /></Td>
                  <Td r><Up v={x.b} /></Td>
                </Tr>
              ))}
            </Table>
            <Foot>Since {dayText(r.days[0][0])}, midnight to midnight UTC.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const SET = { worldboard: Board, sameline: Same, linked: Linked, ingold: InGold, news: News, currencies: Money, cryptoshares: CryptoShares, baddays: BadDays };
export { SET };
export default function World(ctx) {
  return <CardPage page="world" set={SET} title="World markets" note="Gold, oil, shares and currencies beside Bitcoin, and the news days that move them all." {...ctx} />;
}
