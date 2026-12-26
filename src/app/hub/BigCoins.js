"use client";

// Pro Hub → Big coins: the ~280 biggest coins measured from years of their own daily candles (the market brain
// robot): trend, strength, how rare today's price is, volume, calm or wild, and the range the price usually stays
// in over the next month.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { GitCompare, Brain } from "lucide-react";
import { Panel, Toggle, Coin, Move, Table, Tr, Td, Btn, Nothing, Wait, Source, price, has } from "./ui";
import { useBoard, useBasket, boardCoin, useHubFeed, useLive } from "./useHub";
import { watchRow } from "../browserSparklines";
import { fmtPct } from "../pctFormat";

const FILTERS = [
  ["all", "All", "The biggest coins by market cap.", () => true, (a, b) => b.mcap - a.mcap],
  ["trend", "Strong uptrend", "Above their 20, 50 and 200-day averages, with the 50-day above the 200-day and a rising month.", (r) => r.tr === 5, (a, b) => b.m30 - a.m30],
  ["high", "New highs", "The price is higher than on every day for a week or more. The longer, the rarer.", (r) => r.up >= 7, (a, b) => b.up - a.up],
  ["low", "New lows", "The price is lower than on every day for a week or more.", (r) => r.down >= 7, (a, b) => b.down - a.down],
  ["beat", "Beating Bitcoin", "Did better than Bitcoin over 30 days, best first.", (r) => r.btc > 0, (a, b) => b.btc - a.btc],
  ["vol", "Busy yesterday", "Yesterday's trading was 1.5 times or more the coin's 20-day average.", (r) => r.volx >= 1.5, (a, b) => b.volx - a.volx],
  ["cold", "Oversold", "RSI under 30: fell fast lately. It can keep falling.", (r) => r.rsi != null && r.rsi < 30, (a, b) => a.rsi - b.rsi],
  ["heat", "Overbought", "RSI over 70: rose fast lately. It can keep rising.", (r) => r.rsi > 70, (a, b) => b.rsi - a.rsi],
  ["calm", "Unusually calm", "Moving less than on 90% of days in its last two years. Big moves often start from calm.", (r) => r.cal != null && r.cal <= 10, (a, b) => a.cal - b.cal],
  ["cross", "Average crossed", "The 50-day average crossed the 200-day one within the last 30 days (up = golden cross, down = death cross).", (r) => r.cross, (a, b) => a.cross[1] - b.cross[1]],
  ["score", "Best past odds", "", (r) => r.rank && r.rank["30"] >= 80, (a, b) => b.rank["30"] - a.rank["30"]],
];

function Range({ o }) {
  if (!o) return <span className="text-emerald-200/40">—</span>;
  const [lo, mid, hi] = o;
  const W = 60; // the bar's ends, in %
  const x = (v) => 50 + (Math.max(-W, Math.min(W, v)) / W) * 50;
  return (
    <span className="inline-flex items-center gap-2 justify-end" title={`Over the next 30 days coins like this stayed between ${fmtPct(lo)} and ${fmtPct(hi)} eight times in ten; the middle was ${fmtPct(mid)}`}>
      <span className="text-emerald-100/80">{lo.toFixed(0)}%</span>
      <span className="relative w-20 h-1.5 rounded-full bg-emerald-900/50">
        <span className="absolute top-0 bottom-0 rounded-full bg-emerald-400/60" style={{ left: `${x(lo)}%`, right: `${100 - x(hi)}%` }} />
        <span className="absolute -top-0.5 -bottom-0.5 w-px bg-emerald-100/60" style={{ left: "50%" }} />
      </span>
      <span className="text-emerald-100/80 w-10 text-left">+{hi.toFixed(0)}%</span>
    </span>
  );
}
const Trend = ({ v }) => (
  <span className="inline-flex items-center gap-1" title={v == null ? "Under 200 days of trading: no long trend yet" : `${v} of 5 checks point up: above the 20, 50 and 200-day averages, 50-day above 200-day, a rising month`}>
    {v == null ? (
      <span className="text-emerald-200/40">new</span>
    ) : (
      <>
        <span className="inline-flex gap-[3px]" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`w-1.5 h-3 rounded-[2px] ${i < v ? "bg-emerald-400" : "bg-emerald-900/70"}`} />
          ))}
        </span>
        <span className="text-emerald-100/75 text-[12px]">{v}/5</span>
      </>
    )}
  </span>
);

const Row = React.memo(function Row({ r, onChart, inIt, full, add, note }) {
  const live = useLive(r.id);
  const c = useMemo(() => boardCoin(r), [r]);
  const box = useRef(null);
  useEffect(() => watchRow(box.current), []);
  return (
    <Tr onClick={onChart ? () => onChart(c) : undefined} label={`Open ${c.baseToken?.name || c.name || c.baseToken?.symbol || "coin"}`}>
      <Td>
        <span ref={box} data-addr={r.id} className="block max-w-[11rem]">
          <Coin c={c} onOpen={onChart} />
        </span>
      </Td>
      <Td r className="text-white font-bold">{price(live?.p || r.p)}</Td>
      <Td r><Move v={live?.h24 ?? r.h24} span="24h" /></Td>
      <Td r><Move v={r.m7} span="7 days" /></Td>
      <Td r><Move v={r.m30} span="30 days" /></Td>
      <Td r><Move v={r.y1} span="1 year" /></Td>
      <Td><Trend v={r.tr} /></Td>
      <Td r className="text-emerald-100/80">{has(r.rsi) ? r.rsi.toFixed(0) : "—"}</Td>
      <Td r className="text-emerald-100/80">{has(r.fall) ? `${r.fall.toFixed(0)}%` : "—"}</Td>
      <Td r className="text-emerald-100/80">{note(r)}</Td>
      <Td r><Range o={r.o?.[1]} /></Td>
      <Td r>
        <button type="button" title={inIt ? "In the comparison (Charts)" : full ? "The comparison is full (6 coins)" : "Add to the comparison (Charts)"} aria-label="Compare" disabled={inIt || full} onClick={() => add(c)} className={`p-1.5 rounded-md hover:bg-emerald-500/15 ${inIt ? "text-emerald-400" : "text-emerald-200/60 hover:text-white disabled:opacity-40"}`}>
          <GitCompare className="w-4 h-4" />
        </button>
      </Td>
    </Tr>
  );
});
// the last column says what is special about a coin today
const special = (r) => {
  if (r.up >= 7) return r.up >= r.days ? "All its days' high" : `Highest in ${r.up} days`;
  if (r.down >= 7) return r.down >= r.days ? "All its days' low" : `Lowest in ${r.down} days`;
  if (r.cross) return `${r.cross[0] === "up" ? "Golden" : "Death"} cross ${r.cross[1]}d ago`;
  if (r.volx >= 1.5) return `${r.volx.toFixed(1)}x usual volume`;
  if (r.cal != null && r.cal <= 10) return "Unusually calm";
  if (Math.abs(r.streak) >= 5) return `${Math.abs(r.streak)} days ${r.streak > 0 ? "up" : "down"} in a row`;
  return "—";
};

export default function BigCoins({ onChart, onAnalyst }) {
  const { rows, loading, err } = useBoard();
  const [id, setId] = useState("all");
  const [n, setN] = useState(25);
  const [q, setQ] = useState("");
  const basket = useBasket();
  const f = FILTERS.find((x) => x[0] === id);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((x) => [x[0], (rows || []).filter(x[3]).length])), [rows]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((r) => (s ? r.sym.toLowerCase().startsWith(s) || r.name.toLowerCase().includes(s) : f[3](r))).sort(s ? (a, b) => b.mcap - a.mcap : f[4]);
  }, [rows, f, q]);
  const shown = list.slice(0, n);
  const key = shown.map((r) => r.id).join();
  useHubFeed(useMemo(() => shown.map(boardCoin), [key])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Panel
      title="Big coins, measured"
      note={q ? "Search in the biggest coins." : id === "score" ? "Coins whose make-up today went with better results than the others over the next 30 days. On past dates since 2020 the top fifth beat the middle coin 55 times in 100: a small edge, not a promise." : f[2]}
      right={<input value={q} onChange={(e) => (setQ(e.target.value), setN(25))} placeholder="Find a coin" aria-label="Find a coin in this list" className="h-8 w-40 rounded-lg border border-emerald-900/70 focus:border-emerald-400 bg-[#040a07] px-2.5 text-[12.5px] text-white placeholder:text-emerald-200/40 outline-none" />}
    >
      <div className="flex flex-wrap gap-1.5 mb-3">
        {FILTERS.filter((x) => x[0] === "all" || counts[x[0]] > 0).map(([k, name]) => (
          <Toggle key={k} on={id === k && !q} onClick={() => (setId(k), setQ(""), setN(25))}>
            {name}
          </Toggle>
        ))}
      </div>
      {!rows ? (
        <Wait h={320} text={err || "The market brain is reading years of candles…"} />
      ) : shown.length ? (
        <Table
          min={1080}
          head={[["Coin"], ["Price", "r"], ["24h", "r"], ["7 days", "r"], ["30 days", "r"], ["1 year", "r"], ["Trend", "", "Five checks from its own daily candles"], ["RSI", "r", "Strength of the last 14 days: under 30 fell fast, over 70 rose fast"], ["From high", "r", "Against its highest price of the last year"], ["What stands out", "r"], ["Usual range, next 30 days", "r", "Where 8 in 10 coins like this ended up 30 days later"], ["", "r"]]}
        >
          {shown.map((r) => (
            <Row key={r.id} r={r} onChart={onChart} inIt={basket.inIt({ baseToken: { address: r.id } })} full={basket.full} add={basket.add} note={special} />
          ))}
        </Table>
      ) : (
        <Nothing>{q ? "Not among the biggest coins. The search box in Charts finds any coin." : "No coin fits this today."}</Nothing>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {list.length > n && <Btn onClick={() => setN(n + 25)}>Show 25 more</Btn>}
        {onAnalyst && (
          <Btn onClick={onAnalyst}>
            <Brain className="w-3.5 h-3.5" /> Full outlook of one coin in AI Analyst
          </Btn>
        )}
      </div>
      <Source>
        From each coin&apos;s own daily candles (Binance, else its main exchange){loading > 20 ? `, still reading ${loading} coins` : ""}. The usual range says how far prices like this moved before, up or down; it is not a price target.
      </Source>
    </Panel>
  );
}
