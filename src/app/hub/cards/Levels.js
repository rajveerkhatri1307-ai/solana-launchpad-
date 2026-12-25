"use client";

// Market → Levels: the prices traders watch. Highs and lows, breaks, averages, pivots and where most of the trading
// happened, from each coin's daily candles.
import React, { useMemo, useState } from "react";
import { BarList } from "../../vizKit";
import { CardPage } from "./Cards";
import { useShared, useBoard } from "../useHub";
import { useKind, useCoinPick, CoinBar, Need, Seg, Say, B, Foot, Facts, CoinRows, Up, Track, Table, Tr, Td, topCoins, spanText, pct, signed, price, usd, DAY, dayText } from "./kit";

const useCoins = () => useKind("coins");
const live = (d) => d.rows.filter((r) => (r.vol || 0) >= 2e6);
/** A coin's last days: [day, high, low, close, dollars traded]. */
const useDays = (id, n = 365) => {
  const { data, err } = useShared(id ? `/api/market-brain?days1=${encodeURIComponent(id)}&days=${n}` : null, 1800000);
  return { d: data?.days?.length ? data.days : null, err: err || (data && !data.days ? "No long price history for this coin." : null) };
};
const useP = (id) => useBoard().rows?.find((r) => r.id === id)?.p || null;

function YearRange({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("big");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r.hi1 > r.lo1).map((r) => ({ ...r, pos: ((r.p - r.lo1) / (r.hi1 - r.lo1)) * 100 }));
        const s = k === "big" ? l.slice(0, 12) : [...l].sort((a, b) => (k === "top" ? b.pos - a.pos : a.pos - b.pos)).slice(0, 12);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Show" value={k} options={[["big", "Biggest coins"], ["top", "Near the top"], ["low", "Near the bottom"]]} onChange={set} />
            </div>
            <CoinRows rows={s} onChart={onChart} min={420} cols={[["Year's low", (r) => price(r.lo1)], ["Where it is", (r) => <Track lo={r.lo1} hi={r.hi1} v={r.p} w="7rem" />], ["Year's high", (r) => price(r.hi1)]]} />
            <Foot>The lowest and highest price of the last 365 days and where today&apos;s price stands between them.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Breaks({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("brk");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r[k]).sort((a, b) => b[k] - a[k] || b.mcap - a.mcap).slice(0, 12);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Direction" value={k} options={[["brk", "Broke up"], ["brd", "Broke down"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} empty={k === "brk" ? "No big coin is above the high of its last 20 days now." : "No big coin is under the low of its last 20 days now."} cols={[[k === "brk" ? "Above the high of" : "Under the low of", (r) => (r[k] === 365 ? "a year" : `${r[k]} days`)], ["24h", (r) => <Up v={r.h24} />], ["Volume against usual", (r) => (r.volx ? `${r.volx.toFixed(1)}x` : "—"), "Yesterday's"]]} />
            <Foot>Live price against the highs and lows of the closed days before. Many breaks fail: heavy trading makes one more believable.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Near({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("up");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => (k === "up" ? r.h55 > 0 : r.l55 < 0)).sort((a, b) => (k === "up" ? a.h55 - b.h55 : b.l55 - a.l55)).slice(0, 10);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Direction" value={k} options={[["up", "Close to a new high"], ["down", "Close to a new low"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} cols={[[k === "up" ? "Needs" : "Room left", (r) => <b className="text-white">{signed(k === "up" ? r.h55 : r.l55)}</b>], ["Usual day", (r) => pct(r.atr, 1)], ["Days of usual moves", (r) => (r.atr ? (Math.abs(k === "up" ? r.h55 : r.l55) / r.atr).toFixed(1) : "—")]]} />
            <Foot>The way to the highest (lowest) price of the last 55 days, and how many usual days that is.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Pivots() {
  const [coin, pick] = useCoinPick();
  const q = useCoins();
  return (
    <>
      <CoinBar coin={coin} onPick={pick} />
      <Need q={q}>
        {(d) => {
          const r = d.rows.find((x) => x.id === coin.id);
          if (!r?.y) return <Say>No daily candles for this coin.</Say>;
          const [H, L, C] = r.y;
          const P = (H + L + C) / 3;
          const l = [["Resistance 3", H + 2 * (P - L)], ["Resistance 2", P + H - L], ["Resistance 1", 2 * P - L], ["Pivot", P], ["Support 1", 2 * P - H], ["Support 2", P - (H - L)], ["Support 3", L - 2 * (H - P)]];
          let put = false;
          const rows = [];
          for (const x of l) {
            if (!put && r.p >= x[1]) (rows.push(["Price now", r.p, true]), (put = true));
            rows.push(x);
          }
          if (!put) rows.push(["Price now", r.p, true]);
          return (
            <>
              <ul className="space-y-1 text-[13px] tabular-nums">
                {rows.map(([name, v, now]) => (
                  <li key={name} className={`grid grid-cols-[1fr_auto_4.5rem] gap-3 rounded-lg px-2.5 py-1.5 ${now ? "bg-emerald-500 text-black font-black" : "bg-[#040a07]"}`}>
                    <span className={now ? "" : "text-emerald-200/70"}>{name}</span>
                    <b className={now ? "" : "text-white"}>{price(v)}</b>
                    <span className="text-right">{now ? "" : signed((v / r.p - 1) * 100)}</span>
                  </li>
                ))}
              </ul>
              <Foot>Classic pivot points from yesterday&apos;s high, low and close. Day traders watch them because other day traders do.</Foot>
            </>
          );
        }}
      </Need>
    </>
  );
}
function Averages() {
  const [coin, pick] = useCoinPick();
  const q = useDays(coin.id, 420);
  const p = useP(coin.id);
  return (
    <>
      <CoinBar coin={coin} onPick={pick} />
      <Need q={q}>
        {(d) => {
          const now = p || d.at(-1)[3];
          const c = [...d.map((x) => x[3]), now];
          const l = [7, 20, 50, 100, 200, 365].filter((n) => c.length >= n).map((n) => ({ n, v: c.slice(-n).reduce((a, x) => a + x, 0) / n }));
          const above = l.filter((x) => now > x.v).length;
          return (
            <>
              <Say>
                {coin.sym} is above <B>{above} of {l.length}</B> of its averages.
              </Say>
              <BarList items={l.map((x) => ({ name: `${x.n} days`, v: (now / x.v - 1) * 100, note: `average ${price(x.v)}` }))} signed fmt={(v) => signed(v)} />
              <Foot>How far today&apos;s price is from the average price of each stretch. Those averages often act as floors in good times and ceilings in bad ones.</Foot>
            </>
          );
        }}
      </Need>
    </>
  );
}
function Squeeze({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r.sq >= 30).sort((a, b) => b.sq - a.sq).slice(0, 10);
        return (
          <>
            <CoinRows rows={l} onChart={onChart} empty="No big coin is squeezed now: prices are swinging widely." cols={[["Narrowest in", (r) => (r.sq >= 370 ? "over a year" : spanText(r.sq))], ["Band width", (r) => pct(r.bw, 1)], ["30 days", (r) => <Up v={r.m30} />]]} />
            <Foot>The Bollinger band (20 days) hasn&apos;t been this narrow for that long. A squeeze ends with a big move; the band doesn&apos;t say which way.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Crossed({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("up");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => (k === "up" ? r.x50 > 0 : r.x50 < 0)).sort((a, b) => b.mcap - a.mcap).slice(0, 12);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Direction" value={k} options={[["up", "Crossed above"], ["down", "Fell below"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} empty="No big coin crossed its 50-day average this way in the last 3 days." cols={[["When", (r) => (Math.abs(r.x50) === 1 ? "today" : `${Math.abs(r.x50) - 1} day${Math.abs(r.x50) > 2 ? "s" : ""} ago`)], ["Now from it", (r) => <Up v={r.a50} />], ["7 days", (r) => <Up v={r.m7} />]]} />
            <Foot>Coins whose price changed sides of their 50-day average in the last 3 days: an early sign that a trend may be turning.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Shelves() {
  const [coin, pick] = useCoinPick();
  const [n, set] = useState(365);
  const q = useDays(coin.id, n);
  const p = useP(coin.id);
  return (
    <>
      <CoinBar coin={coin} onPick={pick}>
        <Seg label="Period" value={n} options={[[90, "90 days"], [365, "1 year"], [1095, "3 years"]]} onChange={set} />
      </CoinBar>
      <Need q={q}>
        {(d) => {
          const now = p || d.at(-1)[3];
          const lo = Math.log(Math.min(...d.map((x) => x[2])));
          const hi = Math.log(Math.max(...d.map((x) => x[1])));
          const K = 12;
          const b = new Array(K).fill(0);
          const w = (hi - lo) / K;
          // a day's trading is spread evenly between its low and its high
          for (const [, h, l, , v] of d) {
            const a = (Math.log(l) - lo) / w;
            const z = (Math.log(h) - lo) / w;
            for (let i = Math.max(0, Math.floor(a)); i <= Math.min(K - 1, Math.floor(z)); i++) b[i] += (v * (Math.min(z, i + 1) - Math.max(a, i))) / Math.max(1e-9, z - a);
          }
          const all = b.reduce((x, y) => x + y, 0);
          const at = Math.min(K - 1, Math.max(0, Math.floor((Math.log(now) - lo) / w)));
          const above = b.slice(at + 1).reduce((x, y) => x + y, 0) / all;
          const items = b.map((v, i) => ({ key: i, name: `${price(Number(Math.exp(lo + w * i).toPrecision(3)))} - ${price(Number(Math.exp(lo + w * (i + 1)).toPrecision(3)))}${i === at ? "  now" : ""}`, v: (v / all) * 100 })).reverse();
          return (
            <>
              <Say>
                <B>{Math.round(above * 100)}%</B> of the money traded in this period changed hands above today&apos;s price: those buyers wait to get out even.
              </Say>
              <BarList items={items} fmt={(v) => `${v.toFixed(0)}%`} />
              <Foot>Share of the money traded at each price on the coin&apos;s main exchange. Each day&apos;s trading is spread evenly from its low to its high, since daily candles don&apos;t say more.</Foot>
            </>
          );
        }}
      </Need>
    </>
  );
}
function Room({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).slice(0, 14).filter((r) => r.h55 > 0 && r.l55 < 0).map((r) => ({ ...r, ratio: r.h55 / -r.l55 }));
        return (
          <>
            <CoinRows rows={l} onChart={onChart} cols={[["Up to the high", (r) => <Up v={r.h55} />], ["Down to the low", (r) => <Up v={r.l55} />], ["Room up for each 1% down", (r) => `${r.ratio.toFixed(1)}%`]]} />
            <Foot>The biggest coins: how far it is to the high and the low of the last 55 days. It shows the room, not the odds.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const SET = { yearrange: YearRange, breaks: Breaks, nearbreak: Near, crossed: Crossed, squeeze: Squeeze, room: Room, pivots: Pivots, averages: Averages, shelves: Shelves };
export { SET };
export default function Levels(ctx) {
  return <CardPage page="levels" set={SET} title="Levels" note="The prices other traders are looking at: year's highs and lows, breaks, averages, pivots, and where most of the money changed hands." {...ctx} />;
}
