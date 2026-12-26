"use client";

// Pro Hub → Odds: what people betting real money (Polymarket) think will happen: Bitcoin's price on a date, how high
// or low it may go, US interest rates. A price of 0.63 = the crowd gives 63 chances in 100.
import React, { useMemo, useState } from "react";
import { Panel, Wait, Toggle, Source, Nothing, usd } from "./ui";
import { BarList, useInk } from "../vizKit";
import { useDesk, useBoard } from "./useHub";
import { ladderRange } from "./odds";
import { money as moneyCur, cv } from "../currency";

const D = (t) => new Date(t).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
// in the visitor's currency (currency.js)
const money = (v) => moneyCur(Number(v), { digits: cv(Number(v)) < 10 ? 2 : 0 });
const chance = (v) => (v < 0.01 ? "under 1%" : v > 0.99 ? "over 99%" : `${Math.round(v * 100)}%`);

function Ladder({ e, now }) {
  const ink = useInk();
  const r = ladderRange(e.rows);
  const rows = [...e.rows].sort((a, b) => b.k - a.k);
  const at = rows.findIndex((x) => x.k <= now);
  return (
    <div>
      {r.mid && (
        <p className="text-[13px] text-emerald-100/85 mb-2.5">
          They see it near <b className="text-white">{money(Math.round(r.mid))}</b>
          {r.lo && r.hi ? <>, and give 8 chances in 10 to <b className="text-white">{money(Math.round(r.lo))} – {money(Math.round(r.hi))}</b></> : ""}.
        </p>
      )}
      <ul className="space-y-1">
        {rows.map((x, i) => (
          <React.Fragment key={x.k}>
            {i === at && now > 0 && (
              <li className="flex items-center gap-2 text-[11.5px] font-bold text-emerald-300 py-0.5">
                <span className="flex-1 h-px bg-emerald-500/50" /> now {money(now)} <span className="flex-1 h-px bg-emerald-500/50" />
              </li>
            )}
            <li className="grid grid-cols-[5.5rem_1fr_4rem] items-center gap-2 text-[13px]" title={`${chance(x.yes)} chance of being above ${money(x.k)}`}>
              <span className="text-emerald-100/85 tabular-nums">over {money(x.k)}</span>
              <span className="h-2 rounded-full bg-emerald-900/40 overflow-hidden">
                <span className="block h-full rounded-full" style={{ width: `${Math.max(1, x.yes * 100)}%`, background: ink.series[0] }} />
              </span>
              <span className="text-right font-bold text-white tabular-nums">{chance(x.yes)}</span>
            </li>
          </React.Fragment>
        ))}
      </ul>
    </div>
  );
}
function Reach({ e, now }) {
  const up = e.rows.filter((x) => x.dir === "up" && !(now > x.k)).sort((a, b) => a.k - b.k).slice(0, 6);
  const down = e.rows.filter((x) => x.dir === "down" && !(now > 0 && now < x.k)).sort((a, b) => b.k - a.k).slice(0, 6);
  return (
    <div className="space-y-3">
      {up.length > 0 && <div><p className="text-[12px] font-bold text-emerald-200/60 mb-1.5">Chance of going up to</p><BarList items={up.map((x) => ({ name: money(x.k), v: x.yes * 100 }))} max={100} fmt={(v) => chance(v / 100)} /></div>}
      {down.length > 0 && <div><p className="text-[12px] font-bold text-emerald-200/60 mb-1.5">Chance of going down to</p><BarList items={down.map((x) => ({ name: money(x.k), v: x.yes * 100 }))} max={100} fmt={(v) => chance(v / 100)} /></div>}
    </div>
  );
}

export default function OddsDesk() {
  const { d, err } = useDesk("odds");
  const { rows } = useBoard();
  const [f, setF] = useState("");
  const [n, setN] = useState(9);
  const groups = useMemo(() => {
    const m = new Map();
    for (const e of d?.rows || []) {
      const k = e.tag === "rates" ? "rates" : e.sym || "other";
      m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  }, [d]);
  const name = (k) => (k === "rates" ? "US interest rates" : k === "other" ? "Other crypto" : k);
  const list = (d?.rows || []).filter((e) => !f || (e.tag === "rates" ? "rates" : e.sym || "other") === f);
  const now = (e) => rows?.find((r) => r.id === e.coin)?.p || 0;
  return (
    <Panel title="What people bet on" note="On prediction markets people buy Yes or No with real money, so the price is the crowd's chance. They are often right on average and often wrong on a single event.">
      {groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          <Toggle on={!f} onClick={() => setF("")}>All</Toggle>
          {groups.map((g) => (
            <Toggle key={g} on={f === g} onClick={() => setF(g)}>{name(g)}</Toggle>
          ))}
        </div>
      )}
      {!d ? (
        <Wait h={320} text={err || undefined} />
      ) : list.length ? (
        <div className="md:columns-2 xl:columns-3 gap-x-8">
          {list.slice(0, n).map((e) => (
            <article key={e.id} className="min-w-0 border-t border-emerald-900/50 pt-3 pb-6 break-inside-avoid">
              <h4 className="text-[14px] font-black text-white leading-snug">{e.title.replace("___", "each price")}</h4>
              <p className="text-[11.5px] text-emerald-200/55 mb-2.5">Settles {D(e.end)} · {usd(e.vol24)} bet today{e.vol > 0 ? `, ${usd(e.vol)} in all` : ""}</p>
              {e.kind === "above" ? <Ladder e={e} now={now(e)} /> : e.kind === "hit" ? <Reach e={e} now={now(e)} /> : <BarList items={e.rows.map((x) => ({ name: x.name === "Yes" ? "It happens" : x.name, v: x.yes * 100 }))} max={100} fmt={(v) => chance(v / 100)} />}
            </article>
          ))}
        </div>
      ) : (
        <Nothing>No open bets on this right now.</Nothing>
      )}
      {list.length > n && <div className="mt-4 text-center"><button type="button" onClick={() => setN(n + 9)} className="text-[12.5px] font-bold text-emerald-300 hover:text-white">Show more</button></div>}
      <Source at={d?.at}>Polymarket&apos;s public prices. This site takes no bets.</Source>
    </Panel>
  );
}
