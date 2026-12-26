"use client";

// Market → Health: is the whole market strong or weak, and what followed days like this one? Worked out from every
// big coin's own daily candles (api/marketStats.js).
import React, { useMemo, useState } from "react";
import { LineChart, BarList, useInk } from "../../vizKit";
import { CardPage } from "./Cards";
import { useKind, useBtc, Need, Seg, Columns, Hero, Say, B, Foot, Facts, dayText, dayT, monthT, p1, pct, signed, median, DAY, today } from "./kit";

const useHealth = () => useKind("health");
const SPANS = [[90, "90 days"], [365, "1 year"], [1095, "3 years"]];
const cut = (d, key, n) => d[key].map((v, i) => ({ t: (d.day0 + i) * DAY, v })).slice(-n).filter((p) => p.v != null);
const Who = ({ d, children }) => (
  <Foot>
    From the daily candles of {d.coins} of today&apos;s biggest coins. Coins that died are not in it, so the far past looks better than it was.{children ? ` ${children}` : ""}
  </Foot>
);
const useSpan = (first = 365) => {
  const [n, set] = useState(first);
  return [n, <div key="s" className="mb-2"><Seg label="Period" value={n} options={SPANS} onChange={set} /></div>];
};
const word = (s) => (s >= 80 ? "Very strong" : s >= 60 ? "Strong" : s > 40 ? "Mixed" : s > 20 ? "Weak" : "Very weak");

function Score() {
  const q = useHealth();
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Hero value={d.score == null ? "—" : `${d.score} / 100`} sub={d.score != null && <>{word(d.score)}. The plain average of the shares below: 0 = every coin weak, 100 = every coin strong.</>} />
          <BarList items={d.parts.filter((p) => p.v != null).map((p) => ({ name: p.name, v: p.v }))} fmt={(v) => `${v}%`} max={100} />
          <Who d={d} />
        </>
      )}
    </Need>
  );
}
function Above() {
  const q = useHealth();
  const [n, seg] = useSpan();
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Say>
            Today <B>{pct(d.a20.at(-1))}</B> of coins are above their 20-day average, <B>{pct(d.a50.at(-1))}</B> above their 50-day one and <B>{pct(d.a200.at(-1))}</B> above their 200-day one.
          </Say>
          {seg}
          <LineChart series={[{ name: "20 days", points: cut(d, "a20", n) }, { name: "50 days", points: cut(d, "a50", n) }, { name: "200 days", points: cut(d, "a200", n) }].slice(n > 100 ? 1 : 0)} fmt={(v) => `${Math.round(v)}%`} fmtT={dayT} height={210} label="Share of coins above their averages" />
          <Who d={d} />
        </>
      )}
    </Need>
  );
}
function Advance() {
  const q = useHealth();
  const [n, seg] = useSpan();
  return (
    <Need q={q}>
      {(d) => {
        const l = cut(d, "ad", n + 1);
        const base = l[0]?.v || 0;
        const btc = d.btc.slice(-n);
        const b = btc.at(-1) / btc.find((x) => x > 0) - 1;
        const a = l.at(-1).v - base;
        return (
          <>
            <Say>
              Over this period the line ended <B>{a >= 0 ? "higher" : "lower"}</B> than it started ({a >= 0 ? "+" : ""}{Math.round(a)}), while Bitcoin moved <B>{p1(b * 100)}</B>.{a < 0 && b > 0 ? " Bitcoin rose without most coins behind it." : ""}
            </Say>
            {seg}
            <LineChart series={[{ name: "Risers minus fallers, added up", points: l.map((p) => ({ t: p.t, v: p.v - base })) }]} fmtT={dayT} height={190} />
            <Who d={d} />
          </>
        );
      }}
    </Need>
  );
}
function Highs() {
  const q = useHealth();
  const ink = useInk();
  return (
    <Need q={q}>
      {(d) => {
        const N = d.hi.length;
        const w = Array.from({ length: 26 }, (_, i) => {
          const a = N - (26 - i) * 7;
          const s = (k) => d[k].slice(a, a + 7).reduce((x, v) => x + (v || 0), 0);
          return { name: dayText(d.day0 + a, false), full: `Week from ${dayText(d.day0 + a)}`, v: s("hi") - s("lo"), note: `${s("hi")} new highs, ${s("lo")} new lows` };
        });
        return (
          <>
            <Say>
              In the last 7 days <B>{d.hi.slice(-7).reduce((a, v) => a + (v || 0), 0)}</B> times a coin made its highest price of a year and <B>{d.lo.slice(-7).reduce((a, v) => a + (v || 0), 0)}</B> times its lowest.
            </Say>
            <Columns items={w} signed fmt={(v) => `${v > 0 ? "+" : ""}${v}`} label="New highs minus new lows by week" key={ink.mode} />
            <Who d={d} />
          </>
        );
      }}
    </Need>
  );
}
function Risers() {
  const q = useHealth();
  return (
    <Need q={q}>
      {(d) => {
        const l = d.up.slice(-45).map((v, i, a) => ({ name: dayText(d.day0 + d.up.length - a.length + i, false), v, weak: v != null && v > 25 && v < 75 }));
        const wide = d.up.slice(-365).filter((v) => v >= 90).length;
        const fell = d.up.slice(-365).filter((v) => v != null && v <= 10).length;
        return (
          <>
            <Say>
              Yesterday <B>{pct(d.up.at(-1))}</B> of coins rose. In the last year there were <B>{wide}</B> days when 9 in 10 coins rose, and <B>{fell}</B> when 9 in 10 fell.
            </Say>
            <Columns items={l} fmt={(v) => `${Math.round(v)}%`} refs={[{ v: 50, name: "half" }]} label="Share of coins that rose each day" />
            <Who d={d}>Strong colour: more than 3 in 4 coins moved the same way.</Who>
          </>
        );
      }}
    </Need>
  );
}
function UpVolume() {
  const q = useHealth();
  return (
    <Need q={q}>
      {(d) => {
        const N = d.upV.length;
        const ten = (e) => {
          const s = d.upV.slice(e - 10, e).filter((v) => v != null);
          return s.reduce((a, v) => a + v, 0) / s.length;
        };
        const pts = Array.from({ length: 180 }, (_, i) => ({ t: (d.day0 + N - 180 + i) * DAY, v: ten(N - 179 + i) }));
        return (
          <>
            <Hero value={pct(pts.at(-1).v)} sub="of the money traded in the last 10 days went through coins that were rising that day. Over 60% = buyers in charge, under 40% = sellers." />
            <LineChart series={[{ name: "Money in rising coins (10 days)", points: pts }]} refs={[{ v: 50, name: "half" }]} fmt={(v) => `${Math.round(v)}%`} fmtT={dayT} height={180} />
            <Who d={d} />
          </>
        );
      }}
    </Need>
  );
}
function Season() {
  const q = useHealth();
  const [n, seg] = useSpan(1095);
  return (
    <Need q={q}>
      {(d) => {
        const v = d.season.at(-1);
        return (
          <>
            <Hero value={v == null ? "—" : `${v}%`} sub={<>of the 50 biggest coins beat Bitcoin over the last 90 days. {v >= 75 ? "Three in four or more: an altcoin season." : v <= 25 ? "One in four or fewer: a Bitcoin season." : "Neither an altcoin season (75%+) nor a Bitcoin season (25% or less)."}</>} />
            {seg}
            <LineChart series={[{ name: "Coins ahead of Bitcoin", points: cut(d, "season", n) }]} refs={[{ v: 75, name: "altcoin season" }, { v: 25, name: "Bitcoin season" }]} fmt={(x) => `${Math.round(x)}%`} fmtT={dayT} height={200} />
            <Who d={d}>Measured with the 50 biggest coins of today.</Who>
          </>
        );
      }}
    </Need>
  );
}
function BigSmall() {
  const q = useHealth();
  const [n, seg] = useSpan();
  return (
    <Need q={q}>
      {(d) => {
        const a = d.big.at(-1);
        const b = d.small.at(-1);
        return (
          <>
            <Say>
              Over 30 days the 30 biggest coins moved <B>{p1(a)}</B> on average and the smaller ones <B>{p1(b)}</B>. {b > a + 2 ? "Money is going into smaller, riskier coins." : a > b + 2 ? "Money prefers the big, safer coins." : "Both move about alike."}
            </Say>
            {seg}
            <LineChart series={[{ name: "30 biggest", points: cut(d, "big", n) }, { name: "Smaller ones", points: cut(d, "small", n) }]} refs={[{ v: 0, name: "" }]} fmt={(v) => signed(v, 0)} fmtT={dayT} height={200} />
            <Who d={d}>30-day change, averaged over the coins of each group.</Who>
          </>
        );
      }}
    </Need>
  );
}
function Typical() {
  const q = useHealth();
  const [n, seg] = useSpan(1095);
  return (
    <Need q={q}>
      {(d) => {
        const x = d.typical[n];
        return (
          <>
            {x && (
              <Say>
                $100 in the middle one of {x.n} coins became <B>${x.l.at(-1)[1].toFixed(0)}</B>; $100 in Bitcoin became <B>${x.l.at(-1)[2]?.toFixed(0) ?? "—"}</B>.
              </Say>
            )}
            {seg}
            {x && <LineChart series={[{ name: "The middle coin", points: x.l.map((p) => ({ t: p[0] * DAY, v: p[1] })) }, { name: "Bitcoin", points: x.l.filter((p) => p[2]).map((p) => ({ t: p[0] * DAY, v: p[2] })) }]} fmt={(v) => `$${v.toFixed(0)}`} fmtT={dayT} height={200} />}
            <Foot>The middle coin of those already trading on the first day and still big today: half did better, half did worse. Coins that died since would make it lower.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Alike() {
  const q = useHealth();
  const [n, seg] = useSpan();
  return (
    <Need q={q}>
      {(d) => {
        const v = d.alike.at(-1);
        const hist = d.alike.filter((x) => x != null);
        const rank = Math.round((hist.filter((x) => x < v).length / hist.length) * 100);
        return (
          <>
            <Hero value={v == null ? "—" : v.toFixed(2)} sub={<>1 = the typical coin does exactly what Bitcoin does, 0 = nothing in common. That is higher than on {rank}% of the days of 3 years: {rank > 65 ? "picking coins matters less now, Bitcoin moves everything." : rank < 35 ? "coins go their own way now, picking matters more." : "about usual."}</>} />
            {seg}
            <LineChart series={[{ name: "Typical coin with Bitcoin (30 days)", points: cut(d, "alike", n) }]} fmt={(x) => x.toFixed(2)} fmtT={dayT} height={180} />
            <Who d={d} />
          </>
        );
      }}
    </Need>
  );
}
function Wild() {
  const q = useHealth();
  const [n, seg] = useSpan();
  return (
    <Need q={q}>
      {(d) => {
        const v = d.wild.at(-1);
        const hist = d.wild.filter((x) => x != null);
        const rank = Math.round((hist.filter((x) => x < v).length / hist.length) * 100);
        return (
          <>
            <Hero value={Number.isFinite(v) ? `${v.toFixed(1)}% a day` : "—"} sub={<>is the typical coin&apos;s usual daily move over the last 30 days: wilder than on {rank}% of the days of 3 years.</>} />
            {seg}
            <LineChart series={[{ name: "Usual daily move", points: cut(d, "wild", n) }]} fmt={(x) => `${x.toFixed(1)}%`} fmtT={dayT} height={180} />
            <Who d={d} />
          </>
        );
      }}
    </Need>
  );
}
const Stat3 = ({ s, name }) =>
  s ? (
    <div>
      <p className="text-[11.5px] font-bold text-emerald-200/60">{name}</p>
      <p className="text-[17px] font-black text-white tabular-nums">{s.up}% higher</p>
      <p className="text-[11.5px] text-emerald-200/65">middle {signed(s.mid)}, 8 in 10 from {signed(s.lo, 0)} to {signed(s.hi, 0)}</p>
    </div>
  ) : null;
function After() {
  const q = useHealth();
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Say>
            <B>{pct(d.now50)}</B> of coins are above their 50-day average. On the <B>{d.after.n}</B> past days since {new Date(d.since * DAY).getUTCFullYear()} with about the same share, this is what followed:
          </Say>
          <div className="grid gap-3 grid-cols-2 mb-3">
            <Stat3 s={d.after.stat[0]} name="Bitcoin, 7 days later" />
            <Stat3 s={d.after.stat[1]} name="Bitcoin, 30 days later" />
            <Stat3 s={d.after.stat[2]} name="Bitcoin, 90 days later" />
            <Stat3 s={d.after.typ} name="The middle coin, 30 days later" />
          </div>
          <Foot>Days at least a week apart. Many of them belong to the same few bad or good years, so this is a picture of the past, not a forecast.</Foot>
        </>
      )}
    </Need>
  );
}
function Steps() {
  const q = useHealth();
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Columns
            nameHead="Coins above their 50-day average"
            items={d.steps.map((s) => ({ name: `${s.b}%`, full: `${s.b}-${s.b + 10}% of coins above`, v: s.mid ?? NaN, note: s.up != null ? `higher ${s.up}% of ${s.n} days` : `only ${s.n} days`, strong: d.now50 >= s.b && d.now50 < s.b + 10 }))}
            signed
            fmt={(v) => signed(v, 1)}
            label="Bitcoin's middle 30-day change by share of coins above their average"
          />
          <Foot>Bold = where the market is now. The middle 30-day change of Bitcoin after each kind of day since {new Date(d.since * DAY).getUTCFullYear()}. Differences of a point or two are chance.</Foot>
        </>
      )}
    </Need>
  );
}
function Panic() {
  const q = useHealth();
  return (
    <Need q={q}>
      {(d) => {
        const btc = d.btc;
        const l = d.crash.map((v, i) => ({ i, v })).filter((x) => x.v >= 40);
        const after = l.map((x) => (btc[x.i + 30] && btc[x.i] ? (btc[x.i + 30] / btc[x.i] - 1) * 100 : null)).filter((v) => v != null);
        const last = l.at(-1);
        const top = [...l].sort((a, b) => b.v - a.v).slice(0, 6);
        return (
          <>
            <Say>
              In 3 years there were <B>{l.length}</B> panic days, when at least 4 in 10 coins fell 10% or more in one day.{last && <> The last one was <B>{dayText(d.day0 + last.i)}</B>{d.crash.length - 1 - last.i > 0 ? `, ${d.crash.length - 1 - last.i} days ago` : ", yesterday"}.</>}
            </Say>
            <BarList items={top.map((x) => ({ name: dayText(d.day0 + x.i), v: x.v }))} fmt={(v) => `${Math.round(v)}% of coins`} max={100} />
            {after.length >= 5 && <Foot>A month after these days Bitcoin was higher {after.filter((v) => v > 0).length} times out of {after.length} (middle change {signed(median(after))}).</Foot>}
          </>
        );
      }}
    </Need>
  );
}
function Mood() {
  const q = useKind("mood");
  const btc = useBtc().d;
  const [n, set] = useState(365);
  const calc = useMemo(() => {
    if (!q.d || !btc) return null;
    const at = (d) => btc.c[d - btc.from];
    const groups = [["Extreme fear (0-24)", 0, 25], ["Fear (25-44)", 25, 45], ["Neutral (45-54)", 45, 55], ["Greed (55-74)", 55, 75], ["Extreme greed (75+)", 75, 101]];
    return groups.map(([name, a, b]) => {
      const r = q.d.days.filter((x) => x[1] >= a && x[1] < b && at(x[0]) > 0 && at(x[0] + 30) > 0 && x[0] + 30 < today()).map((x) => (at(x[0] + 30) / at(x[0]) - 1) * 100);
      return { name, n: r.length, up: r.length ? Math.round((r.filter((v) => v > 0).length / r.length) * 100) : null, v: median(r) };
    });
  }, [q.d, btc]);
  return (
    <Need q={q}>
      {(d) => {
        const v = d.days.at(-1)[1];
        const low = d.days.filter((x) => x[1] <= v).length / d.days.length;
        return (
          <>
            <Say>
              Today the index stands at <B>{v}</B>. It was this low or lower on <B>{Math.round(low * 100)}%</B> of all days since 2018.
            </Say>
            <div className="mb-2">
              <Seg label="Period" value={n} options={[[90, "90 days"], [365, "1 year"], [5000, "Since 2018"]]} onChange={set} />
            </div>
            <LineChart series={[{ name: "Fear & Greed", points: d.days.slice(-n).filter((_, i, a) => a.length < 900 || i % 7 === 0 || i === a.length - 1).map((x) => ({ t: x[0] * DAY, v: x[1] })) }]} refs={[{ v: 25, name: "extreme fear below" }, { v: 75, name: "extreme greed above" }]} fmt={(x) => String(Math.round(x))} fmtT={n > 1000 ? monthT : dayT} height={180} />
            {calc && (
              <div className="mt-3">
                <p className="text-[12px] font-bold text-emerald-200/70 mb-1.5">What Bitcoin did in the 30 days after (middle change)</p>
                <BarList items={calc.filter((c) => c.n >= 30).map((c) => ({ name: c.name, v: c.v, note: `higher ${c.up}% of ${c.n} days` }))} signed fmt={(x) => signed(x)} />
              </div>
            )}
            <Foot>Index: alternative.me. Price: Bitcoin&apos;s daily closes.</Foot>
          </>
        );
      }}
    </Need>
  );
}

const SET = { score: Score, above: Above, advance: Advance, highs: Highs, risers: Risers, upvolume: UpVolume, altseason: Season, bigsmall: BigSmall, typical: Typical, alike: Alike, wild: Wild, after: After, steps: Steps, panic: Panic, mood: Mood };
export { SET };
export default function Health(ctx) {
  return <CardPage page="health" set={SET} title="Market health" note="Is the whole market strong, or only a few coins? Each card looks at all big coins together, day by day, for years." {...ctx} />;
}
