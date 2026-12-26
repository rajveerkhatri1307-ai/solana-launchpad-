"use client";

// Market → Bitcoin cycle: halvings, tops and bottoms, long averages, and the network behind the coin (miners, fees,
// addresses). Prices since August 2010 (api/marketStats.js, pack "btc"); the network from mempool.space and Blockchain.com.
import React, { useEffect, useMemo, useState } from "react";
import { LineChart, BarList } from "../../vizKit";
import { CardPage } from "./Cards";
import { useKind, useBtc, Need, Seg, Hero, Say, B, Foot, Facts, Columns, Table, Tr, Td, Up, dayText, dayT, monthT, spanText, p0, signed, median, n0, usd, price, DAY, today, line } from "./kit";
import { money as moneyCur, cv } from "../../currency";

const HALVINGS = [["2012", Date.UTC(2012, 10, 28)], ["2016", Date.UTC(2016, 6, 9)], ["2020", Date.UTC(2020, 4, 11)], ["2024", Date.UTC(2024, 3, 20)]].map(([n, t]) => [n, t / DAY]);
const at = (s, d) => s.c[d - s.from];
const last = (s) => s.c[s.c.length - 1] ?? s.c[s.c.length - 2];
// in the visitor's currency (currency.js)
const money = (v) => moneyCur(v, { digits: cv(v) < 10 ? 2 : 0 });
/** The average of the last n days on every day (null until there are n). */
function avgLine(s, n) {
  const out = new Array(s.c.length).fill(null);
  let sum = 0;
  let k = 0;
  for (let i = 0; i < s.c.length; i++) {
    if (s.c[i] > 0) ((sum += s.c[i]), k++);
    if (i >= n && s.c[i - n] > 0) ((sum -= s.c[i - n]), k--);
    if (i >= n - 1 && k > n * 0.95) out[i] = sum / k;
  }
  return out;
}
const useAvg = (s, n) => useMemo(() => (s ? avgLine(s, n) : null), [s, n]);
const pts = (s, arr, { from = 0, step = 7 } = {}) => {
  const out = [];
  for (let i = Math.max(0, from); i < arr.length; i++) if (arr[i] > 0 && ((arr.length - 1 - i) % step === 0)) out.push({ t: (s.from + i) * DAY, v: arr[i] });
  return out;
};
/** Where today's figure stands among all days: 0 = the lowest ever. */
const rankOf = (l, v) => Math.round((l.filter((x) => x < v).length / l.length) * 100);
/** Bitcoin's big falls: top day, bottom day, day it was back at the top's price. A fall counts from 50%. */
export function bears(s) {
  const out = [];
  let top = 0;
  let ti = 0;
  let low = Infinity;
  let li = 0;
  for (let i = 0; i < s.c.length; i++) {
    const v = s.c[i];
    if (!(v > 0)) continue;
    if (v >= top) {
      if (low < top * 0.5) out.push({ top, t: s.from + ti, low, l: s.from + li, back: s.from + i });
      top = v;
      ti = i;
      low = Infinity;
    } else if (v < low) ((low = v), (li = i));
  }
  if (low < top * 0.5) out.push({ top, t: s.from + ti, low, l: s.from + li, back: null });
  return out.filter((b) => b.top >= 10);
}

function Clock() {
  const q = useKind("chain");
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <Need q={q}>
      {(d) => {
        const left = Math.max(0, d.halving.at - now);
        const part = [["days", Math.floor(left / DAY)], ["hours", Math.floor(left / 3600000) % 24], ["minutes", Math.floor(left / 60000) % 60], ["seconds", Math.floor(left / 1000) % 60]];
        return (
          <>
            <div className="grid grid-cols-4 gap-2 mb-3 text-center">
              {part.map(([k, v]) => (
                <div key={k} className="rounded-xl bg-[#040a07] border border-emerald-900/50 py-2.5">
                  <div className="text-[24px] font-black text-white tabular-nums leading-none">{v.toLocaleString("en-US")}</div>
                  <div className="text-[11px] text-emerald-200/60 mt-1">{k}</div>
                </div>
              ))}
            </div>
            <Say>
              <B>{n0(d.halving.left)}</B> blocks to go, at 10 minutes a block. Then miners&apos; pay for a block falls from <B>{d.halving.now}</B> to <B>{d.halving.then}</B> bitcoin: half as many new coins a day.
            </Say>
            <Foot>Block {n0(d.height)} now (mempool.space). Around {new Date(d.halving.at).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}; the real day moves with how fast blocks are found.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function SinceHalving() {
  const q = useBtc();
  return (
    <Need q={q} h={300}>
      {(s) => {
        const series = HALVINGS.map(([name, h]) => {
          const a = at(s, h);
          const p = [];
          for (let k = 0; k <= 1460; k += 4) if (h + k <= today() && at(s, h + k) > 0) p.push({ t: k, v: at(s, h + k) / a });
          return { name, points: p };
        });
        const day = today() - HALVINGS.at(-1)[1];
        const same = HALVINGS.slice(0, -1).map(([n, h]) => [n, at(s, h + day) / at(s, h)]);
        return (
          <>
            <Say>
              Today is day <B>{n0(day)}</B> after the 2024 halving and Bitcoin is worth <B>{(last(s) / at(s, HALVINGS.at(-1)[1])).toFixed(2)}x</B> its price that day. On the same day of earlier cycles: {same.map(([n, v]) => `${n} ${v.toFixed(1)}x`).join(", ")}.
            </Say>
            <LineChart series={series} log fmt={(v) => `${v < 10 ? v.toFixed(2) : v.toFixed(0)}x`} fmtT={(t) => `day ${Math.round(t)}`} height={260} label="Price since each halving, as a multiple" />
            <Foot>Each line starts at 1x on the day of its halving. Log scale: equal steps are equal multiples.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function SinceTop() {
  const q = useBtc();
  return (
    <Need q={q} h={300}>
      {(s) => {
        const b = bears(s).slice(-4);
        const series = b.map((x) => {
          const p = [];
          const end = Math.min(today(), x.back || today(), x.t + 1300);
          for (let d = x.t; d <= end; d += 3) if (at(s, d) > 0) p.push({ t: d - x.t, v: (at(s, d) / x.top - 1) * 100 });
          return { name: `Top of ${dayText(x.t)}`, points: p };
        });
        const cur = b.at(-1);
        return (
          <>
            {cur && !cur.back && (
              <Say>
                The last top was <B>{money(cur.top)}</B> on {dayText(cur.t)}, <B>{today() - cur.t}</B> days ago. Bitcoin is <B>{p0((last(s) / cur.top - 1) * 100)}</B> from it.
              </Say>
            )}
            <LineChart series={series} fmt={p0} fmtT={(t) => `day ${Math.round(t)}`} height={250} label="Fall from each top" />
            <Foot>Daily closes. Tops followed by a fall of at least 50%, until the price was back.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function BearTable() {
  const q = useBtc();
  return (
    <Need q={q}>
      {(s) => {
        const b = bears(s).reverse();
        const done = b.filter((x) => x.back);
        return (
          <>
            <Table min={520} head={[["Top"], ["Fell", "r"], ["Days down", "r"], ["Bottom", "r"], ["Days back up", "r"], ["Low to next top", "r"]]}>
              {b.map((x, i) => {
                const next = i > 0 ? b[i - 1].top : null;
                return (
                  <Tr key={x.t}>
                    <Td>
                      <b className="text-white">{money(x.top)}</b> <span className="text-emerald-200/60 text-[11.5px]">{dayText(x.t)}</span>
                    </Td>
                    <Td r><Up v={(x.low / x.top - 1) * 100} d={0} /></Td>
                    <Td r>{x.l - x.t}</Td>
                    <Td r>{money(x.low)}</Td>
                    <Td r>{x.back ? x.back - x.l : "still below"}</Td>
                    <Td r>{next ? `${(next / x.low).toFixed(0)}x` : "—"}</Td>
                  </Tr>
                );
              })}
            </Table>
            <Foot>
              Every fall of 50% or more since 2010, by daily closes. {done.length >= 3 && `From top to bottom took ${Math.round(median(done.map((x) => x.l - x.t)))} days in the middle case, and ${Math.round(median(done.map((x) => x.back - x.l)))} more to be back.`}
            </Foot>
          </>
        );
      }}
    </Need>
  );
}
function Week200() {
  const q = useBtc();
  const avg = useAvg(q.d, 1400);
  return (
    <Need q={q} h={280}>
      {(s) => {
        const a = avg.at(-1) ?? avg.at(-2);
        const x = last(s) / a;
        const under = s.c.filter((v, i) => v > 0 && avg[i] > 0 && v < avg[i]).length;
        const all = avg.filter((v) => v > 0).length;
        return (
          <>
            <Hero value={money(a)} sub={<>is the average price of the last 200 weeks. Bitcoin stands at <b className="text-white">{x.toFixed(2)}x</b> of it. It closed below this line on only {Math.round((under / all) * 100)}% of the days since 2014.</>} />
            <LineChart series={[{ name: "Bitcoin", points: pts(s, s.c, { from: 1400 }) }, { name: "200-week average", points: pts(s, avg) }]} log fmt={usd} fmtT={monthT} height={230} />
            <Foot>Log scale.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Mayer() {
  const q = useBtc();
  const avg = useAvg(q.d, 200);
  return (
    <Need q={q}>
      {(s) => {
        const m = s.c.map((v, i) => (v > 0 && avg[i] > 0 ? v / avg[i] : null));
        const from = Date.UTC(2013, 0, 1) / DAY - s.from;
        const l = m.slice(from).filter((v) => v > 0);
        const v = m.at(-1) ?? m.at(-2);
        const r = rankOf(l, v);
        // what followed days with about this multiple
        const f = [];
        for (let i = from; i + 365 < m.length; i++) if (m[i] && Math.abs(m[i] / v - 1) < 0.04 && s.c[i + 365] > 0) f.push((s.c[i + 365] / s.c[i] - 1) * 100);
        return (
          <>
            <Hero value={`${v.toFixed(2)}x`} sub={<>the 200-day average. Lower than on {100 - r}% of the days since 2013. Over 2.4x it was usually too hot; under 0.8x usually cheap.</>} />
            <LineChart series={[{ name: "Price against its 200-day average", points: pts({ from: s.from }, m, { from }) }]} refs={[{ v: 2.4, name: "2.4x" }, { v: 1, name: "the average" }]} fmt={(x) => `${x.toFixed(1)}x`} fmtT={monthT} height={190} />
            {f.length > 60 && <Foot>A year after the {f.length} past days near this level Bitcoin was higher {Math.round((f.filter((x) => x > 0).length / f.length) * 100)}% of the time (middle change {signed(median(f), 0)}). Many of those days lie next to each other.</Foot>}
          </>
        );
      }}
    </Need>
  );
}
function PiCycle() {
  const q = useBtc();
  const a = useAvg(q.d, 111);
  const b = useAvg(q.d, 350);
  return (
    <Need q={q}>
      {(s) => {
        const two = b.map((v) => (v ? v * 2 : null));
        const cross = [];
        for (let i = 360; i < s.c.length; i++) if (a[i] && two[i] && a[i - 1] && two[i - 1] && a[i] >= two[i] && a[i - 1] < two[i - 1]) cross.push(s.from + i);
        const gap = (a.at(-1) / two.at(-1) - 1) * 100;
        return (
          <>
            <Say>
              The 111-day average is <B>{p0(gap)}</B> from twice the 350-day average. In the past the two met within days of several tops{gap < -20 ? "; they are far apart now" : ""}.
            </Say>
            <LineChart series={[{ name: "111-day average", points: pts(s, a, { from: 360 }) }, { name: "350-day average x 2", points: pts(s, two, { from: 360 }) }]} log fmt={usd} fmtT={monthT} height={210} />
            {cross.length > 0 && <Foot>They met on {cross.filter((d) => at(s, d) > 50).map((d) => dayText(d)).join(", ")}. Not every top gave this sign.</Foot>}
          </>
        );
      }}
    </Need>
  );
}
function Drawdown() {
  const q = useBtc();
  return (
    <Need q={q}>
      {(s) => {
        let top = 0;
        const dd = s.c.map((v) => (v > 0 ? ((top = Math.max(top, v)), (v / top - 1) * 100) : null));
        const v = dd.at(-1) ?? dd.at(-2);
        const from = Date.UTC(2012, 0, 1) / DAY - s.from;
        const l = dd.slice(from).filter((x) => x != null);
        return (
          <>
            <Hero value={p0(v)} sub={<>from the highest close ever, {money(top)}. Bitcoin was this far down or further on {Math.round((l.filter((x) => x <= v).length / l.length) * 100)}% of the days since 2012.</>} />
            <LineChart series={[{ name: "Below the highest close", points: dd.map((x, i) => ({ t: (s.from + i) * DAY, v: x })).filter((p, i) => i >= from && p.v != null && (dd.length - 1 - i) % 7 === 0) }]} fmt={p0} fmtT={monthT} height={190} />
          </>
        );
      }}
    </Need>
  );
}
function Paid() {
  const q = useKind("chain");
  return (
    <Need q={q}>
      {(d) => {
        if (!d.mvrv) return <Say>Blockchain.com isn&apos;t answering for this figure right now.</Say>;
        const l = d.mvrv.filter((x) => x[0] > 15300);
        const v = l.at(-1)[1];
        const r = rankOf(l.map((x) => x[1]), v);
        return (
          <>
            <Hero value={v.toFixed(2)} sub={<>All bitcoins are worth {v < 1 ? <b className="text-white">{((1 - v) * 100).toFixed(0)}% less</b> : <b className="text-white">{((v - 1) * 100).toFixed(0)}% more</b>} than what they cost when each last moved. It was lower on {r}% of days since 2011.</>} />
            <LineChart series={[{ name: "Value against cost", points: line(l) }]} refs={[{ v: 1, name: "worth what holders paid" }]} fmt={(x) => x.toFixed(1)} fmtT={monthT} height={190} />
            <Foot>Known as MVRV. Blockchain.com&apos;s figure up to {dayText(l.at(-1)[0])}. Under 1 the average holder is at a loss: near past bottoms.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Growth() {
  const q = useBtc();
  const fit = useMemo(() => {
    if (!q.d) return null;
    // a straight line through log(price) against log(days since the first block, 3 January 2009)
    const g = Date.UTC(2009, 0, 3) / DAY;
    const s = q.d;
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    s.c.forEach((v, i) => {
      if (!(v > 0)) return;
      const x = Math.log(s.from + i - g);
      const y = Math.log(v);
      n++;
      sx += x;
      sy += y;
      sxx += x * x;
      sxy += x * y;
    });
    const k = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    const a = (sy - k * sx) / n;
    const f = (d) => Math.exp(a + k * Math.log(d - g));
    const off = s.c.map((v, i) => (v > 0 ? v / f(s.from + i) : null)).filter(Boolean).sort((x, y) => x - y);
    return { f, lo: off[Math.floor(off.length * 0.1)], hi: off[Math.floor(off.length * 0.9)] };
  }, [q.d]);
  return (
    <Need q={q} h={300}>
      {(s) => {
        const v = last(s);
        const m = fit.f(today());
        const from = Date.UTC(2013, 0, 1) / DAY;
        const days = [];
        for (let d = from; d <= today(); d += 14) days.push(d);
        return (
          <>
            <Say>
              The line that fits all of Bitcoin&apos;s prices since 2010 stands at <B>{money(m)}</B> today. The price is <B>{p0((v / m - 1) * 100)}</B> from it.
            </Say>
            <LineChart series={[{ name: "Bitcoin", points: days.filter((d) => at(s, d) > 0).map((d) => ({ t: d * DAY, v: at(s, d) })) }, { name: "Long growth line", dash: true, points: days.map((d) => ({ t: d * DAY, v: fit.f(d) })) }]} bands={[{ name: "8 in 10 days were inside", points: days.map((d) => ({ t: d * DAY, lo: fit.f(d) * fit.lo, hi: fit.f(d) * fit.hi })) }]} log fmt={usd} fmtT={monthT} height={260} />
            <Foot>A line drawn through the past (power law). It bends to new prices, and nothing forces Bitcoin to follow it.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Patience() {
  const q = useBtc();
  return (
    <Need q={q}>
      {(s) => {
        const H = [[30, "1 month"], [90, "3 months"], [180, "6 months"], [365, "1 year"], [730, "2 years"], [1095, "3 years"], [1460, "4 years"], [1825, "5 years"]];
        const from = Date.UTC(2013, 0, 1) / DAY - s.from;
        const l = H.map(([h, name]) => {
          const r = [];
          for (let i = from; i + h < s.c.length; i++) if (s.c[i] > 0 && s.c[i + h] > 0) r.push(s.c[i + h] / s.c[i]);
          r.sort((a, b) => a - b);
          return { name, v: Math.round((r.filter((x) => x > 1).length / r.length) * 100), note: `middle ${r[r.length >> 1].toFixed(1)}x, worst ${p0((r[0] - 1) * 100)}` };
        });
        return (
          <>
            <BarList items={l} fmt={(v) => `${v}%`} max={100} />
            <Foot>The share of all buying days since 2013 that were in profit after holding this long. Early years helped a lot: each cycle has brought smaller gains than the one before.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Supply() {
  const q = useKind("chain");
  const s = useBtc().d;
  return (
    <Need q={q}>
      {(d) => {
        const max = 21e6;
        const day = d.halving.now * 144;
        return (
          <>
            <Hero value={`${((d.mined / max) * 100).toFixed(2)}%`} sub={<>of all bitcoins that will ever exist are out: {n0(d.mined)} of 21 million.</>} />
            <BarList items={[{ name: "Mined", v: d.mined }, { name: "Still to come", v: max - d.mined }]} fmt={(v) => n0(v)} />
            <div className="mt-3">
              <Facts items={[["New coins a day", n0(day), s?.p > 0 ? usd(day * s.p) : ""], ["Growth a year", `${((day * 365 * 100) / d.mined).toFixed(2)}%`, "gold: about 1.5-2%"], ["Last coin", "about 2140"]]} />
            </div>
            <Foot>Counted from the block height by Bitcoin&apos;s own rule. Coins lost for ever are included.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Fees() {
  const q = useKind("chain");
  const s = useBtc().d;
  return (
    <Need q={q}>
      {(d) => {
        // a usual transfer (one input, two outputs) takes about 140 units of space
        const cost = (f) => (s?.p > 0 ? moneyCur((f * 140 * s.p) / 1e8, { digits: 2 }) : "");
        return (
          <>
            <Facts items={[["Next block", `${d.fees.fast} sat`, cost(d.fees.fast)], ["Within the hour", `${d.fees.hour} sat`, cost(d.fees.hour)], ["No hurry", `${d.fees.low} sat`, cost(d.fees.low)], ["Transfers waiting", n0(d.queue.n), d.queue.blocks != null ? `about ${Math.ceil(d.queue.blocks)} blocks' worth` : ""], ["Last block", n0(d.height)], d.reward && ["Transfers in a day", n0(d.reward.tx), "last 144 blocks"]]} />
            <Foot>Price per unit of space in a block (mempool.space) and what a usual transfer costs at that price.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Difficulty() {
  const q = useKind("chain");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Hero value={signed(d.diff.change)} sub={<>is how the next difficulty change looks, on {new Date(d.diff.at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} ({n0(d.diff.left)} blocks). The one before was {signed(d.diff.was)}.</>} />
          <Say>
            A block was found every <B>{(d.diff.blockS / 60).toFixed(1)} minutes</B> lately; the rule is 10. {d.diff.change < -2 ? "Slower blocks mean miners have switched machines off." : d.diff.change > 2 ? "Faster blocks mean miners have added machines." : "Miners are about where they were."}
          </Say>
          <BarList items={[{ name: "This period", v: d.diff.done }]} fmt={(v) => `${v}% done`} max={100} />
        </>
      )}
    </Need>
  );
}
function Hash() {
  const q = useKind("chain");
  return (
    <Need q={q}>
      {(d) => {
        const l = d.hash;
        const avg = (n, e = l.length) => l.slice(Math.max(0, e - n), e).reduce((a, x) => a + x[1], 0) / Math.min(n, e);
        const a = avg(30);
        const b = avg(60);
        const y = avg(30, 30);
        return (
          <>
            <Hero value={`${n0(a)} EH/s`} sub={<>of computing power guards Bitcoin (30-day average), {signed((a / y - 1) * 100, 0)} in a year. {a < b ? "The 30-day average is under the 60-day one: some miners are giving up, as near past bottoms." : "Its 30-day average is above the 60-day one: miners are adding machines."}</>} />
            <LineChart series={[{ name: "30-day average", points: l.map((x, i) => ({ t: x[0] * DAY, v: i >= 29 ? avg(30, i + 1) : NaN })).filter((p, i) => Number.isFinite(p.v) && i % 3 === 0) }, { name: "60-day average", points: l.map((x, i) => ({ t: x[0] * DAY, v: i >= 59 ? avg(60, i + 1) : NaN })).filter((p, i) => Number.isFinite(p.v) && i % 3 === 0) }]} fmt={(v) => `${n0(v)} EH/s`} fmtT={dayT} height={190} />
            <Foot>1 EH/s = a billion billion tries a second. mempool.space.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Miners() {
  const q = useKind("chain");
  return (
    <Need q={q}>
      {(d) =>
        d.reward ? (
          <>
            <Facts cols={2} items={[["Miners earned in a day", d.reward.usd ? usd(d.reward.usd) : `${d.reward.btc} BTC`, `${d.reward.btc} BTC, last 144 blocks`], ["Of that, fees", `${d.reward.feePct}%`, "the rest is new coins"], ["One petahash a second earns", d.reward.perPh ? `$${d.reward.perPh.toFixed(2)} a day` : "—", "a new mining machine does about 0.2-0.3"], ["Transfers in them", n0(d.reward.tx)]]} />
            {d.pools && (
              <>
                <p className="text-[12px] font-bold text-emerald-200/70 mb-1.5">Who found the blocks of the last 7 days</p>
                <BarList items={d.pools.map(([name, n]) => ({ name, v: (n / d.poolBlocks) * 100 }))} fmt={(v) => `${v.toFixed(1)}%`} />
                <Foot>
                  The two biggest pools found {(((d.pools[0][1] + d.pools[1][1]) / d.poolBlocks) * 100).toFixed(0)}% together. mempool.space.
                </Foot>
              </>
            )}
          </>
        ) : (
          <Say>mempool.space isn&apos;t answering for this figure right now.</Say>
        )
      }
    </Need>
  );
}
function Used() {
  const q = useKind("chain");
  const [k, set] = useState("addresses");
  return (
    <Need q={q}>
      {(d) => {
        const l = d[k];
        const seven = (e) => l.slice(Math.max(0, e - 7), e).reduce((a, x) => a + x[1], 0) / Math.min(7, e);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Show" value={k} options={[["addresses", "Addresses used"], ["transfers", "Transfers"]]} onChange={set} />
            </div>
            {l ? (
              <>
                <Say>
                  About <B>{n0(seven(l.length))}</B> {k === "addresses" ? "addresses were used" : "transfers were made"} a day lately, <B>{signed((seven(l.length) / seven(Math.max(7, l.length - Math.round(365 / Math.max(1, l[1][0] - l[0][0])))) - 1) * 100, 0)}</B> against a year ago.
                </Say>
                <LineChart series={[{ name: k === "addresses" ? "Addresses a day" : "Transfers a day", points: l.map((x, i) => ({ t: x[0] * DAY, v: seven(i + 1) })).slice(6) }]} fmtT={dayT} height={190} />
                <Foot>Blockchain.com up to {dayText(l.at(-1)[0])}, smoothed over 7 readings.</Foot>
              </>
            ) : (
              <Say>Blockchain.com isn&apos;t answering for this figure right now.</Say>
            )}
          </>
        );
      }}
    </Need>
  );
}
function Companies() {
  const q = useKind("holders");
  const s = useBtc().d;
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Say>
            {d.n} listed companies hold <B>{n0(d.total)}</B> bitcoins together, {((d.total / 21e6) * 100).toFixed(1)}% of all there will ever be.
          </Say>
          <Table min={420} head={[["Company"], ["Bitcoins", "r"], ["Paid each", "r"], ["Result now", "r"]]}>
            {d.rows.slice(0, 10).map((r) => {
              const each = r.paid && r.btc ? r.paid / r.btc : null;
              return (
                <Tr key={r.name}>
                  <Td>
                    <b className="text-white">{r.name}</b> <span className="text-[11px] text-emerald-200/50">{r.land}</span>
                  </Td>
                  <Td r>{n0(r.btc)}</Td>
                  <Td r>{each ? money(each) : "—"}</Td>
                  <Td r>{each && s?.p ? <Up v={(s.p / each - 1) * 100} d={0} /> : "—"}</Td>
                </Tr>
              );
            })}
          </Table>
          <Foot>CoinGecko, from the companies&apos; own reports.</Foot>
        </>
      )}
    </Need>
  );
}
function DayInCycle() {
  const q = useBtc();
  return (
    <Need q={q}>
      {(s) => {
        // the top within two years of a halving, then the lowest close before the next halving (or until today)
        const done = HALVINGS.map(([name, h], i) => {
          const end = Math.min(today(), HALVINGS[i + 1]?.[1] ?? today());
          let hi = 0;
          let hd = 0;
          for (let d = h; d < Math.min(end, h + 730); d++) if (at(s, d) > hi) ((hi = at(s, d)), (hd = d));
          let lo = Infinity;
          let ld = 0;
          for (let d = hd; d < end; d++) if (at(s, d) > 0 && at(s, d) < lo) ((lo = at(s, d)), (ld = d));
          return { name, now: !HALVINGS[i + 1], top: hd - h, low: ld - h, x: hi / at(s, h), fall: (lo / hi - 1) * 100 };
        });
        const h = HALVINGS.at(-1)[1];
        const day = today() - h;
        return (
          <>
            <Table min={400} head={[["Halving"], ["Top came on day", "r"], ["Top, times the halving price", "r"], ["Bottom on day", "r"], ["Top to bottom", "r"]]}>
              {done.map((x) => (
                <Tr key={x.name}>
                  <Td><b className="text-white">{x.name}</b>{x.now && <span className="text-[11px] text-emerald-200/55"> so far</span>}</Td>
                  <Td r>{x.top}</Td>
                  <Td r>{x.x.toFixed(1)}x</Td>
                  <Td r>{x.low}</Td>
                  <Td r><Up v={x.fall} d={0} /></Td>
                </Tr>
              ))}
            </Table>
            <Say>
              <span className="block mt-3">
                Now is day <B>{day}</B> of the 2024 cycle. Three finished cycles are far too few to call it a law, and each top was a smaller multiple than the one before. Tops counted within two years of each halving.
              </span>
            </Say>
          </>
        );
      }}
    </Need>
  );
}
function LowTo() {
  const q = useBtc();
  return (
    <Need q={q} h={280}>
      {(s) => {
        const b = bears(s).filter((x) => x.top > 200 || x.t > 15900).slice(-4);
        const series = b.map((x) => {
          const p = [];
          for (let k = 0; k <= 1100; k += 4) if (x.l + k <= today() && at(s, x.l + k) > 0) p.push({ t: k, v: at(s, x.l + k) / x.low });
          return { name: `Low of ${dayText(x.l)}`, points: p };
        }).filter((x) => x.points.length > 2);
        const cur = b.at(-1);
        return (
          <>
            {cur && (
              <Say>
                The lowest close since the last top was <B>{money(cur.low)}</B> on {dayText(cur.l)}. Bitcoin is <B>{signed((last(s) / cur.low - 1) * 100)}</B> above it. Nobody can know yet if that was the bottom.
              </Say>
            )}
            <LineChart series={series} log fmt={(v) => `${v.toFixed(1)}x`} fmtT={(t) => `day ${Math.round(t)}`} height={230} label="Price since each low" />
          </>
        );
      }}
    </Need>
  );
}

const SET = { halving: Clock, sincehalving: SinceHalving, dayincycle: DayInCycle, sincetop: SinceTop, sincelow: LowTo, bears: BearTable, week200: Week200, mayer: Mayer, picycle: PiCycle, drawdown: Drawdown, mvrv: Paid, growth: Growth, patience: Patience, supply: Supply, hash: Hash, difficulty: Difficulty, btcfees: Fees, miners: Miners, used: Used, companies: Companies };
export { SET };
export default function Cycle(ctx) {
  return <CardPage page="cycle" set={SET} title="Bitcoin's cycle" note="Sixteen years of Bitcoin: halvings, tops, bottoms, and the network behind the coin. Every coin tends to follow it." {...ctx} />;
}
