"use client";

// Market → Seasons: how coins did in each month, on each weekday, around the holidays and in the days that follow
// today's date, year by year from their real closes. Bitcoin since 2010, other coins since they were listed.
import React, { useMemo, useState } from "react";
import { HeatGrid, BarList, LineChart, useInk } from "../../vizKit";
import { CardPage } from "./Cards";
import { useKind, useBtc, useCloses, useCoinPick, CoinBar, Need, Seg, Columns, Hero, Say, B, Foot, Facts, CoinRows, Up, dayText, p0, p1, signed, median, mean, MON, MONTH, DAY, today, usd } from "./kit";

const dn = (y, m, d) => Date.UTC(y, m, d) / DAY;
const at = (s, d) => s.c[d - s.from];
const ymd = (d) => {
  const x = new Date(d * DAY);
  return [x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()];
};
const NOW = () => ymd(today());
/** The change from one day's close to another's; null when either is missing. */
const move = (s, a, b) => {
  const x = at(s, a);
  const y = at(s, b);
  return x > 0 && y > 0 ? (y / x - 1) * 100 : null;
};
const upShare = (l) => (l.length ? Math.round((l.filter((v) => v > 0).length / l.length) * 100) : null);
/** Every calendar month: { y, m, v, whole } with the running month last. */
function monthMoves(s) {
  const [Y, M] = NOW();
  const out = [];
  const [y0, m0] = ymd(s.from);
  for (let k = y0 * 12 + m0 + 1; k <= Y * 12 + M; k++) {
    const y = Math.floor(k / 12);
    const m = k % 12;
    const now = y === Y && m === M;
    const v = move(s, dn(y, m, 1) - 1, now ? s.from + s.c.length - 1 : dn(y, m + 1, 1) - 1);
    if (v != null) out.push({ y, m, v, now });
  }
  return out;
}
const Pick = ({ h = 220, children, right }) => {
  const [coin, set] = useCoinPick();
  const q = useCloses(coin.id);
  return (
    <>
      <CoinBar coin={coin} onPick={set}>
        {right}
      </CoinBar>
      <Need q={q} h={h}>
        {(s) => children(s, coin)}
      </Need>
    </>
  );
};

function Grid() {
  return (
    <Pick h={300}>
      {(s, coin) => {
        const l = monthMoves(s);
        const years = [...new Set(l.map((x) => x.y))].sort((a, b) => b - a);
        const by = new Map(l.map((x) => [x.y * 12 + x.m, x.v]));
        // a +5,000% month would leave every other square grey: colour stops at 60%
        return (
          <>
            <HeatGrid rows={years.map(String)} cols={MON} labelW={36} cellH={24} figures diverge value={(r, c) => { const v = by.get(years[r] * 12 + c); return v == null ? NaN : Math.max(-60, Math.min(60, v)); }} fmt={(v) => p0(v)} say={(r, c) => { const v = by.get(years[r] * 12 + c); return `${MONTH[c]} ${years[r]}: ${v == null ? "no figure" : signed(v)}`; }} />
            <Foot>{coin.sym}: from the last close of one month to the last close of the next; this month so far. Colours and figures stop at 60% either way: tap a square for the exact change.</Foot>
          </>
        );
      }}
    </Pick>
  );
}
function Typical() {
  return (
    <Pick>
      {(s, coin) => {
        const l = monthMoves(s).filter((x) => !x.now);
        const m = MON.map((name, i) => {
          const v = l.filter((x) => x.m === i).map((x) => x.v);
          return { name, full: `${MONTH[i]}, ${v.length} years`, v: median(v) ?? NaN, note: v.length ? `higher ${v.filter((q) => q > 0).length} of ${v.length} times` : "", strong: i === NOW()[1] };
        });
        const cur = m[NOW()[1]];
        return (
          <>
            <Say>
              {coin.sym} in <B>{MONTH[NOW()[1]]}</B>: {cur.note || "no full month yet"}{Number.isFinite(cur.v) && <>, middle change <B>{signed(cur.v)}</B></>}.
            </Say>
            <Columns items={m} signed every={1} fmt={(v) => signed(v, 0)} label="Middle change by month" nameHead="Month" />
            <Foot>The middle of all years: half were better, half worse. With under 10 years a month&apos;s record is thin.</Foot>
          </>
        );
      }}
    </Pick>
  );
}
function Quarters() {
  return (
    <Pick>
      {(s) => {
        const [Y, M] = NOW();
        const q = Math.floor(M / 3);
        const years = [];
        for (let y = Y; y > ymd(s.from)[0]; y--) years.push(y);
        const val = (y, k) => (y === Y && k > q ? null : move(s, dn(y, k * 3, 1) - 1, y === Y && k === q ? s.from + s.c.length - 1 : dn(y, k * 3 + 3, 1) - 1));
        const whole = (y) => move(s, dn(y, 0, 1) - 1, y === Y ? s.from + s.c.length - 1 : dn(y + 1, 0, 1) - 1);
        const v = (r, c) => (c < 4 ? val(years[r], c) : whole(years[r]));
        return (
          <>
            <HeatGrid rows={years.map(String)} cols={["Jan-Mar", "Apr-Jun", "Jul-Sep", "Oct-Dec", "Whole year"]} labelW={36} cellH={26} figures diverge value={(r, c) => { const x = v(r, c); return x == null ? NaN : Math.max(-150, Math.min(150, x)); }} fmt={p0} say={(r, c) => `${years[r]} ${["January to March", "April to June", "July to September", "October to December", "whole year"][c]}: ${v(r, c) == null ? "no figure" : signed(v(r, c))}`} />
            <Foot>This quarter and this year so far. Colours and figures stop at 150%: tap a square for the exact change.</Foot>
          </>
        );
      }}
    </Pick>
  );
}
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const YEARS = [[1, "1 year"], [3, "3 years"], [99, "All"]];
function Weekday() {
  const [y, set] = useState(3);
  return (
    <Pick right={<Seg label="Period" value={y} options={YEARS} onChange={set} />}>
      {(s) => {
        const by = WD.map(() => []);
        const end = s.from + s.c.length - 1;
        for (let d = Math.max(s.from + 1, end - y * 365); d < end; d++) {
          const v = move(s, d - 1, d);
          if (v != null) by[new Date(d * DAY).getUTCDay()].push(v);
        }
        const order = [1, 2, 3, 4, 5, 6, 0];
        const it = order.map((i) => ({ name: WD[i], v: mean(by[i]) || 0, note: `up ${upShare(by[i])}% of ${by[i].length}` }));
        const best = [...it].sort((a, b) => b.v - a.v)[0];
        return (
          <>
            <Say>
              Best weekday on average: <B>{best.name}</B>, {signed(best.v, 2)}.
            </Say>
            <BarList items={it} signed fmt={(v) => signed(v, 2)} />
            <Foot>Average change from one midnight (UTC, 5:30 in the morning in India) to the next. Gaps this small are often luck.</Foot>
          </>
        );
      }}
    </Pick>
  );
}
function Weekend() {
  const [y, set] = useState(3);
  return (
    <Pick right={<Seg label="Period" value={y} options={YEARS} onChange={set} />}>
      {(s) => {
        const end = s.from + s.c.length - 1;
        const we = [];
        const wk = [];
        let a = 1;
        let b = 1;
        for (let d = Math.max(s.from + 1, end - y * 365); d < end; d++) {
          const v = move(s, d - 1, d);
          if (v == null) continue;
          const w = new Date(d * DAY).getUTCDay();
          if (w === 0 || w === 6) (we.push(Math.abs(v)), (a *= 1 + v / 100));
          else (wk.push(Math.abs(v)), (b *= 1 + v / 100));
        }
        return (
          <>
            <Facts cols={2} items={[["Held only on weekends", signed((a - 1) * 100, 0), `usual move ${mean(we).toFixed(1)}% a day`], ["Held only Monday to Friday", signed((b - 1) * 100, 0), `usual move ${mean(wk).toFixed(1)}% a day`]]} />
            <Say>
              Weekend days move <B>{Math.round((mean(we) / mean(wk)) * 100)}%</B> as much as weekdays{mean(we) < mean(wk) ? ": fewer people trade, so prices drift less." : "."}
            </Say>
            <Foot>All days of the period added up one after another, no fees counted. Days run midnight to midnight UTC.</Foot>
          </>
        );
      }}
    </Pick>
  );
}
function PartOfMonth() {
  return (
    <Pick>
      {(s) => {
        const g = [["Day 1-5", 1, 5], ["Day 6-10", 6, 10], ["Day 11-15", 11, 15], ["Day 16-20", 16, 20], ["Day 21-25", 21, 25], ["Day 26-end", 26, 31]];
        const by = g.map(() => []);
        for (let d = s.from + 1; d < s.from + s.c.length - 1; d++) {
          const v = move(s, d - 1, d);
          if (v == null || d < dn(2013, 0, 1)) continue;
          const x = ymd(d)[2];
          by[g.findIndex((q) => x >= q[1] && x <= q[2])].push(v);
        }
        const t = ymd(today())[2];
        return (
          <>
            <Columns nameHead="Days" every={1} signed items={g.map(([name, a, b], i) => ({ name, v: mean(by[i]) || 0, note: `up on ${upShare(by[i])}% of ${by[i].length} days`, strong: t >= a && t <= b }))} fmt={(v) => signed(v, 2)} label="Average daily change by part of the month" />
            <Foot>Average change per day since 2013 or the coin&apos;s listing. Bold = now.</Foot>
          </>
        );
      }}
    </Pick>
  );
}
function MonthEnd() {
  return (
    <Pick>
      {(s) => {
        const turn = [];
        const rest = [];
        for (const { y, m } of monthMoves(s).filter((x) => x.y >= 2013)) {
          const a = move(s, dn(y, m, 1) - 3, dn(y, m, 1) + 2); // the last 2 days of a month and the first 3 of the next
          const b = move(s, dn(y, m, 1) + 2, dn(y, m + 1, 1) - 3);
          if (a != null && dn(y, m, 1) + 2 < today()) turn.push(a);
          if (b != null && dn(y, m + 1, 1) - 3 < today()) rest.push(b);
        }
        return (
          <>
            <Facts cols={2} items={[["Around the 1st (5 days)", signed(mean(turn), 1), `up ${upShare(turn)}% of ${turn.length} times`], ["The other ~25 days", signed(mean(rest), 1), `up ${upShare(rest)}% of ${rest.length} times`]]} />
            <Say>
              Per day that is <B>{signed(mean(turn) / 5, 2)}</B> around the turn of the month against <B>{signed(mean(rest) / 25.4, 2)}</B> in the rest of it.
            </Say>
            <Foot>The last 2 days of a month and the first 3 of the next, when salaries and fund money are invested. Since 2013 or the coin&apos;s listing.</Foot>
          </>
        );
      }}
    </Pick>
  );
}
function ThisDate() {
  const btc = useBtc();
  return (
    <Need q={btc}>
      {(s) => {
        const [Y, M, D] = NOW();
        const l = [];
        for (let y = Y; y >= 2010; y--) {
          const d = M === 1 && D === 29 ? dn(y, 1, 28) : dn(y, M, D);
          if (at(s, d) > 0) l.push({ y, p: at(s, d) });
        }
        const now = l[0]?.p;
        return (
          <>
            <Say>
              Bitcoin on <B>{D} {MONTH[M]}</B> of every year, and what $100 bought that day is worth now.
            </Say>
            <ul className="divide-y divide-emerald-900/40 text-[13px]">
              {l.map((x) => (
                <li key={x.y} className="grid grid-cols-[3.5rem_1fr_1fr] gap-2 py-1.5 tabular-nums">
                  <span className="text-emerald-200/65">{x.y}</span>
                  <b className="text-white text-right">${x.p.toLocaleString("en-US", { maximumFractionDigits: x.p < 10 ? 2 : 0 })}</b>
                  <span className="text-right">{x.y === Y ? "today" : <>${((now / x.p) * 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}</>}</span>
                </li>
              ))}
            </ul>
          </>
        );
      }}
    </Need>
  );
}
function Next30() {
  const [n, set] = useState(30);
  return (
    <Pick right={<Seg label="Days ahead" value={n} options={[[7, "7 days"], [30, "30 days"], [90, "90 days"]]} onChange={set} />}>
      {(s, coin) => {
        const [Y, M, D] = NOW();
        const l = [];
        for (let y = Y - 1; y >= 2010; y--) {
          const d = dn(y, M, D);
          const v = move(s, d, d + n);
          if (v != null && d + n < today()) l.push({ name: String(y), v });
        }
        if (!l.length) return <Say>{coin.sym} hasn&apos;t lived through this time of year yet.</Say>;
        const v = l.map((x) => x.v);
        return (
          <>
            <Say>
              In the {n} days after {D} {MONTH[M]}, {coin.sym} rose in <B>{v.filter((x) => x > 0).length} of {v.length}</B> years, middle change <B>{signed(median(v))}</B>.
            </Say>
            <BarList items={l} signed fmt={(x) => signed(x)} />
          </>
        );
      }}
    </Pick>
  );
}
function Race() {
  const btc = useBtc();
  const [set, setSet] = useState("last");
  return (
    <Need q={btc} h={280}>
      {(s) => {
        const [Y] = NOW();
        const pick = set === "last" ? [Y, Y - 1, Y - 2, Y - 3] : [Y, Y - 4, Y - 8, Y - 12];
        const series = pick.map((y) => {
          const a = at(s, dn(y, 0, 1) - 1);
          const p = [];
          for (let d = dn(y, 0, 1) - 1; d < dn(y + 1, 0, 1); d++) if (at(s, d) > 0) p.push({ t: d - dn(y, 0, 1) + 1, v: (at(s, d) / a - 1) * 100 });
          return { name: String(y), points: p };
        });
        return (
          <>
            <div className="mb-2">
              <Seg label="Years" value={set} options={[["last", "Last 4 years"], ["cycle", "Same year of each 4-year cycle"]]} onChange={setSet} />
            </div>
            <LineChart series={series} refs={[{ v: 0, name: "1 January" }]} fmt={(v) => signed(v, 0)} fmtT={(t) => dayText(dn(Y, 0, 1) + Math.round(t) - 1, false)} height={250} label="Bitcoin's path through each year" />
            <Foot>Bitcoin&apos;s change since the last close of the year before.</Foot>
          </>
        );
      }}
    </Need>
  );
}
// Diwali (Lakshmi Puja) by year
const DIWALI = { 2010: [10, 5], 2011: [9, 26], 2012: [10, 13], 2013: [10, 3], 2014: [9, 23], 2015: [10, 11], 2016: [9, 30], 2017: [9, 19], 2018: [10, 7], 2019: [9, 27], 2020: [10, 14], 2021: [10, 4], 2022: [9, 24], 2023: [10, 12], 2024: [9, 31], 2025: [9, 20], 2026: [10, 8] };
export const diwali = (y) => (DIWALI[y] ? dn(y, ...DIWALI[y]) : null);
const DAYS = {
  diwali: ["Diwali", "the 7 days after Diwali", (y) => diwali(y) && [diwali(y), diwali(y) + 7]],
  before: ["Before Diwali", "the 30 days before Diwali", (y) => diwali(y) && [diwali(y) - 30, diwali(y)]],
  xmas: ["Christmas", "Christmas Eve to New Year's Eve", (y) => [dn(y, 11, 24), dn(y, 11, 31)]],
  new: ["New Year", "the first 7 days of the year", (y) => [dn(y, 0, 1) - 1, dn(y, 0, 7)]],
  india: ["Independence Day", "the 7 days after 15 August", (y) => [dn(y, 7, 15), dn(y, 7, 22)]],
};
function Holidays() {
  const btc = useBtc();
  const [k, set] = useState("diwali");
  return (
    <Need q={btc}>
      {(s) => {
        const l = [];
        for (let y = NOW()[0]; y >= 2011; y--) {
          const r = DAYS[k][2](y);
          const v = r && r[1] < today() ? move(s, r[0], r[1]) : null;
          if (v != null) l.push({ name: String(y), v });
        }
        const v = l.map((x) => x.v);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Holiday" value={k} options={Object.entries(DAYS).map(([id, d]) => [id, d[0]])} onChange={set} />
            </div>
            <Say>
              Bitcoin in {DAYS[k][1]}: up in <B>{v.filter((x) => x > 0).length} of {v.length}</B> years, middle change <B>{signed(median(v))}</B>.
            </Say>
            <BarList items={l} signed fmt={(x) => signed(x)} />
          </>
        );
      }}
    </Need>
  );
}
function MonthCoins({ onChart }) {
  const q = useKind("season");
  const [w, set] = useState("next");
  return (
    <Need q={q}>
      {(d) => {
        const m = w === "this" ? d.month : (d.month + 1) % 12;
        const x = d[w];
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Month" value={w} options={[["next", MONTH[(d.month + 1) % 12]], ["this", MONTH[d.month]]]} onChange={set} />
            </div>
            <CoinRows
              rows={x.best}
              onChart={onChart}
              cols={[["Years up", (r) => `${r.up} of ${r.n}`], ["Middle change", (r) => <Up v={r.mid} />], ["Each year", (r) => <span className="text-[11.5px] text-emerald-200/70">{r.l.slice(-5).map((y) => p0(y[1])).join("  ")}</span>, "The last five years, oldest first"]]}
              min={430}
            />
            <Foot>
              Big coins with at least 4 full {MONTH[m]}s behind them ({x.n} coins), the most reliable first. {x.up != null && `${x.up}% of them usually rise in ${MONTH[m]}.`} Four to nine years is a short record.
            </Foot>
          </>
        );
      }}
    </Need>
  );
}
// Days the Federal Reserve announced its decision (the second day of each meeting), from federalreserve.gov; the 2027
// dates are the Fed's own published calendar
const FED = ["2017-02-01", "2017-03-15", "2017-05-03", "2017-06-14", "2017-07-26", "2017-09-20", "2017-11-01", "2017-12-13", "2018-01-31", "2018-03-21", "2018-05-02", "2018-06-13", "2018-08-01", "2018-09-26", "2018-11-08", "2018-12-19", "2019-01-30", "2019-03-20", "2019-05-01", "2019-06-19", "2019-07-31", "2019-09-18", "2019-10-30", "2019-12-11", "2020-01-29", "2020-04-29", "2020-06-10", "2020-07-29", "2020-09-16", "2020-11-05", "2020-12-16", "2021-01-27", "2021-03-17", "2021-04-28", "2021-06-16", "2021-07-28", "2021-09-22", "2021-11-03", "2021-12-15", "2022-01-26", "2022-03-16", "2022-05-04", "2022-06-15", "2022-07-27", "2022-09-21", "2022-11-02", "2022-12-14", "2023-02-01", "2023-03-22", "2023-05-03", "2023-06-14", "2023-07-26", "2023-09-20", "2023-11-01", "2023-12-13", "2024-01-31", "2024-03-20", "2024-05-01", "2024-06-12", "2024-07-31", "2024-09-18", "2024-11-07", "2024-12-18", "2025-01-29", "2025-03-19", "2025-05-07", "2025-06-18", "2025-07-30", "2025-09-17", "2025-10-29", "2025-12-10", "2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17", "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09", "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-10-27", "2027-12-08"].map((d) => Date.parse(d) / DAY);
function Fed() {
  const btc = useBtc();
  return (
    <Need q={btc}>
      {(s) => {
        const next = FED.find((d) => d >= today());
        const past = FED.filter((d) => d < today() - 1);
        const day = past.map((d) => move(s, d - 1, d)).filter((v) => v != null);
        const all = [];
        for (let d = past[0]; d < today(); d++) {
          const v = move(s, d - 1, d);
          if (v != null) all.push(Math.abs(v));
        }
        const week = past.map((d) => move(s, d, d + 7)).filter((v) => v != null);
        const last = past.slice(-12);
        return (
          <>
            <Hero value={next ? `${next - today() === 0 ? "Today" : `In ${next - today()} days`}` : "—"} sub={next ? `The next US interest rate decision: ${dayText(next)}, at half past eleven at night or half past midnight in India.` : "The Fed hasn't published more dates."} />
            <Facts items={[["Usual move that day", `${mean(day.map(Math.abs)).toFixed(1)}%`, `any day: ${mean(all).toFixed(1)}%`], ["Up on the day", `${upShare(day)}%`, `of ${day.length} meetings`], ["Up a week later", `${upShare(week)}%`, `middle ${signed(median(week))}`]]} />
            <Columns items={last.map((d) => ({ name: `${MON[ymd(d)[1]]} ${String(ymd(d)[0]).slice(2)}`, full: dayText(d), v: move(s, d - 1, d) ?? NaN, note: move(s, d, d + 7) != null ? `a week later ${signed(move(s, d, d + 7))}` : "" }))} signed fmt={(v) => signed(v)} height={140} label="Bitcoin on the last 12 decision days" />
            <Foot>Meeting dates: federalreserve.gov, scheduled meetings since 2017. Bitcoin&apos;s change on the day of the decision, midnight to midnight UTC.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const IST = (u) => `${String((u + 5) % 24).padStart(2, "0")}:30`;
function Hours() {
  const q = useKind("hours");
  const [k, set] = useState("range");
  return (
    <Need q={q}>
      {(d) => {
        const order = Array.from({ length: 24 }, (_, i) => d.rows[(i + 19) % 24]); // from 00:30 in India
        const wild = [...d.rows].sort((a, b) => b.range - a.range)[0];
        const calm = [...d.rows].sort((a, b) => a.range - b.range)[0];
        return (
          <>
            <Say>
              Bitcoin moves most in the hour from <B>{IST(wild.u)}</B> in India ({wild.range}% from low to high) and least from <B>{IST(calm.u)}</B> ({calm.range}%).
            </Say>
            <div className="mb-2">
              <Seg label="Show" value={k} options={[["range", "How far it moves"], ["sum", "Which way"], ["vol", "Money traded"]]} onChange={set} />
            </div>
            <Columns key={k} items={order.map((r) => ({ name: IST(r.u).slice(0, 2), full: `${IST(r.u)} to ${IST(r.u + 1)} in India`, v: r[k], note: `up ${r.up}% of ${r.n} days` }))} signed={k === "sum"} fmt={k === "vol" ? (v) => usd(v) : (v) => (k === "sum" ? signed(v) : `${v.toFixed(2)}%`)} label="Bitcoin by hour of the day" nameHead="Hour in India" />
            <Foot>{k === "sum" ? "All the hour's changes of the last year added up. " : k === "range" ? "The middle distance from the hour's low to its high. " : "Average traded in the hour on Binance. "}The last 365 days of Binance&apos;s hourly candles.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function DayParts() {
  const q = useKind("hours");
  const ink = useInk();
  const P = [["asia", "Asia's day", "05:30 to 13:30 in India"], ["europe", "Europe's morning", "13:30 to 19:30"], ["america", "America's day", "19:30 to 05:30"]];
  return (
    <Need q={q}>
      {(d) => (
        <>
          <BarList items={P.map(([k, name, when]) => ({ name, v: d.parts[k].sum, note: when }))} signed fmt={(v) => signed(v)} key={ink.mode} />
          <div className="mt-3">
            <Facts items={P.map(([k, name]) => [`${name}: usual hour`, `${d.parts[k].range}%`, `${usd(d.parts[k].vol)} traded`])} />
          </div>
          <Foot>Bitcoin&apos;s hourly changes of the last 365 days added up for each part of the day. It shows who has been buying and who selling this year; it can change from year to year.</Foot>
        </>
      )}
    </Need>
  );
}
function Decades() {
  const btc = useBtc();
  return (
    <Need q={btc}>
      {(s) => {
        const [Y] = NOW();
        const l = [];
        for (let y = Y; y >= 2011; y--) {
          const v = move(s, dn(y, 0, 1) - 1, y === Y ? s.from + s.c.length - 1 : dn(y + 1, 0, 1) - 1);
          if (v == null) continue;
          let hi = 0;
          let lo = Infinity;
          for (let d = dn(y, 0, 1); d < dn(y + 1, 0, 1); d++) if (at(s, d) > 0) ((hi = Math.max(hi, at(s, d))), (lo = Math.min(lo, at(s, d))));
          l.push({ y, v, hi, lo });
        }
        const up = l.filter((x) => x.v > 0 && x.y !== Y).length;
        const f = (v) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 2 : 0 })}`;
        return (
          <>
            <Say>
              Bitcoin ended <B>{up} of {l.filter((x) => x.y !== Y).length}</B> years higher.
            </Say>
            <ul className="divide-y divide-emerald-900/40 text-[13px] tabular-nums">
              {l.map((x) => (
                <li key={x.y} className="grid grid-cols-[3rem_5rem_1fr] gap-2 py-1.5">
                  <span className="text-emerald-200/65">{x.y}</span>
                  <span className="text-right"><Up v={x.v} d={0} /></span>
                  <span className="text-right text-emerald-100/75">{f(x.lo)} to {f(x.hi)}</span>
                </li>
              ))}
            </ul>
            <Foot>Lowest and highest daily close of the year. {Y} so far.</Foot>
          </>
        );
      }}
    </Need>
  );
}

const SET = { monthgrid: Grid, monthtype: Typical, monthcoins: MonthCoins, next30: Next30, quarters: Quarters, race: Race, holidays: Holidays, fed: Fed, hours: Hours, dayparts: DayParts, weekday: Weekday, weekend: Weekend, monthpart: PartOfMonth, monthend: MonthEnd, thisdate: ThisDate, years: Decades };
export { SET };
export default function Seasons(ctx) {
  return <CardPage page="seasons" set={SET} title="Seasons" note="What the calendar did to prices in the past: months, weekdays, holidays, hours. Past habits are not promises, so every card says how many years it rests on." {...ctx} />;
}
