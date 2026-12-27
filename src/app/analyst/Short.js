"use client";

// Short term: where the price may be in 1 hour to 3 days, from the coin's own hourly and 4-hour candles
// (analyst/shortTerm.js). Every range says how often it held on later candles the engine never learned from; up or
// down is a coin toss this short, so the page gives sizes, reach and touch chances, never a direction. Under the
// headline: buy now or wait for a level, sell now or wait (BuyWait.js), each with its tested record.
import { useMemo, useState } from "react";
import { Target } from "lucide-react";
import { LineChart } from "../vizKit";
import { Panel, Seg, Table, Td, Tr } from "../hub/ui";
import { MoneySeg, useMoney } from "./common";
import { SHORT_H, busyHours, touchChance } from "./shortTerm";
import BuyWait from "./BuyWait";

const HOUR = 3600000;
const clock = (t) => new Date(t).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
/** a UTC hour of the day as the visitor's own clock time */
const localHour = (h) => {
  const d = new Date();
  d.setUTCHours(h, 0, 0, 0);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

export default function Short({ rep, coin, onAddAlert }) {
  const s = rep.a?.short;
  const m = useMoney();
  const have = s?.list || [];
  const [id, setId] = useState(() => (have.some((h) => h.id === "24h") ? "24h" : have[0]?.id));
  const [target, setTarget] = useState("");
  const h = have.find((x) => x.id === id) || have[0];

  const chart = useMemo(() => {
    if (!h) return null;
    const now = Date.now();
    const past = (rep.a.hourly || []).slice(-Math.max(24, Math.min(96, h.hours * 2))).map(([t, c]) => ({ t: t * 1000 + HOUR, v: c }));
    const start = { t: now, lo: s.price, hi: s.price };
    const steps = have.filter((x) => x.hours <= h.hours);
    const band = (name, a, b, opacity) => ({ name, opacity, points: [start, ...steps.map((x) => ({ t: now + x.hours * HOUR, lo: x.q[a], hi: x.q[b] }))] });
    return {
      now,
      series: [{ name: "Real price (hourly)", points: [...past, { t: now, v: s.price }] }],
      bands: [band("8 in 10 cases", 0, 4, 0.13), band("Half of the cases", 1, 3, 0.2)],
    };
  }, [h, s, have, rep.a.hourly]);

  if (!h) return null;
  const tgt = Number(String(target).replace(/[^0-9.]/g, "")) / (m.cur !== "usd" && m.rate > 0 ? m.rate : 1);
  const hours = busyHours(s.hours);
  const pctOf = (v) => `${v >= s.price ? "+" : ""}${(((v - s.price) / s.price) * 100).toFixed(Math.abs(v / s.price - 1) < 0.1 ? 2 : 1)}%`;

  return (
    <Panel
      title={`${rep.name} short term: the next hours`}
      note={`From ${rep.sym}'s own hourly and 4-hour candles, starting at the price now (${m.fmt(s.price)}). Each range was checked on later candles the engine never learned from.`}
      right={
        <>
          <Seg label="How far ahead" value={h.id} onChange={setId} options={have.map((x) => [x.id, x.name])} />
          <MoneySeg />
        </>
      }
    >
      <p className="text-[15px] sm:text-[17px] font-bold text-white leading-snug mb-3">
        In 8 of 10 past cases like now, the price {h.name} later was between <span className="text-emerald-300">{m.fmt(h.q[0])}</span> and <span className="text-emerald-300">{m.fmt(h.q[4])}</span>.
        <span className="block text-[12.5px] font-medium text-emerald-100/65 mt-1">
          A typical move is about {h.move.toFixed(h.move < 1 ? 2 : 1)}% either way. In 9 of 10 cases the highest price stayed under {m.fmt(h.reachHi)} and the lowest above {m.fmt(h.reachLo)}.
          {h.held != null
            ? h.widened && h.held < 80
              ? ` On ${rep.sym}'s later candles the plain range held only ${h.held.toFixed(0)}% of ${h.tests.toLocaleString("en-US")} tests, so it was widened to keep its 8-in-10 promise.`
              : ` On ${rep.sym}'s later candles this range held ${h.held.toFixed(0)}% of the time (${h.tests.toLocaleString("en-US")} tests).`
            : ""}
        </span>
      </p>
      <BuyWait rep={rep} coin={coin || { id: rep.id || rep.sym, sym: rep.sym, name: rep.name, img: rep.img }} onAddAlert={onAddAlert} />
      <div className="mt-4" />
      {chart && <LineChart series={chart.series} bands={chart.bands} split={chart.now} splitName="now" height={260} fmt={m.fmt} fmtT={clock} label={`${rep.name}: price range over the next ${h.name}`} />}

      <div className="mt-3">
        <Table min={720} head={[["When"], ["8 in 10 cases ended between", "r"], ["Typical move", "r"], ["Highest it may reach", "r"], ["Lowest it may reach", "r"], ["Range held in tests", "r"]]}>
          {have.map((x) => (
            <Tr key={x.id}>
              <Td><b className="text-white">Next {x.name}</b></Td>
              <Td r>
                {m.fmt(x.q[0])} – {m.fmt(x.q[4])}
              </Td>
              <Td r>±{x.move.toFixed(x.move < 1 ? 2 : 1)}%</Td>
              <Td r>
                <span className="text-emerald-300">{m.fmt(x.reachHi)}</span> <span className="text-emerald-200/50">{pctOf(x.reachHi)}</span>
              </Td>
              <Td r>
                <span className="text-red-300">{m.fmt(x.reachLo)}</span> <span className="text-emerald-200/50">{pctOf(x.reachLo)}</span>
              </Td>
              <Td r>{x.held != null ? <span title={`${x.tests.toLocaleString("en-US")} later cases, about ${x.indep} of them separate`}>{x.held.toFixed(0)}%</span> : "—"}</Td>
            </Tr>
          ))}
        </Table>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-xl border border-emerald-900/60 bg-[#040a07] p-3">
          <p className="flex items-center gap-1.5 text-[13px] font-black text-white">
            <Target className="w-4 h-4 text-emerald-400" /> Can it reach my price?
          </p>
          <label className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-800/70 focus-within:border-emerald-500 bg-black/20 px-3">
            <span className="text-emerald-200/60 text-sm">{m.sym}</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" placeholder={`A price, for example ${m.fmt(h.reachHi).replace(/[$₹]/g, "")}`} aria-label="Your price" className="flex-1 min-w-0 bg-transparent py-2 text-sm text-white outline-none placeholder:text-emerald-100/35" />
          </label>
          {tgt > 0 ? (
            <ul className="mt-2 space-y-1 text-[13px]">
              {have.map((x) => {
                const c = touchChance(x, s.price, tgt);
                return (
                  <li key={x.id} className="flex justify-between gap-2">
                    <span className="text-emerald-100/70">Within {x.name}</span>
                    <b className="text-white">{c == null ? "—" : c >= 99 ? "very likely" : c < 1 ? "under 1%" : `about ${Math.round(c)}%`}</b>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-[12px] text-emerald-100/55">Type a price above or below {m.fmt(s.price)}: how often the price touched a level that far away within each time, in {rep.sym}&apos;s past cases like now.</p>
          )}
          <p className="mt-2 text-[11px] text-emerald-200/45">Tested on 20 big coins: these chances were within about 5 points of what really happened.</p>
        </div>
        {hours && (
          <div className="rounded-xl border border-emerald-900/60 bg-[#040a07] p-3">
            <p className="text-[13px] font-black text-white">When {rep.sym} moves most</p>
            <p className="mt-1 text-[12px] text-emerald-100/60">From its last {Math.max(1, Math.round((s.at - (s.list.find((x) => x.tf === "h1")?.since || s.at)) / 86400))} days of hourly candles, in your own time.</p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[13px]">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-200/50">Busiest hours</p>
                {hours.busy.map((x) => (
                  <p key={x.h} className="text-white font-bold">
                    {localHour(x.h)} <span className="text-emerald-200/50 font-medium">{x.f.toFixed(1)}× a usual hour</span>
                  </p>
                ))}
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-200/50">Calmest hours</p>
                {hours.calm.map((x) => (
                  <p key={x.h} className="text-white font-bold">
                    {localHour(x.h)} <span className="text-emerald-200/50 font-medium">{x.f.toFixed(1)}×</span>
                  </p>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="text-[12px] text-emerald-100/60 mt-2 leading-snug">How to use it: up or down over a few hours is close to a coin toss, so use these ranges to place stops and targets and to size a trade, and the buy-or-wait answer to time a trade you have already decided on, not to guess the direction.</p>
    </Panel>
  );
}

export { SHORT_H };
