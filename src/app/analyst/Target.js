"use client";

// "Can it reach my price?": counts, over every day of the coin's own history, how often a move of that size happened
// within the chosen time, how long it took and how far the price first went the other way. Real highs and lows only.
import { useEffect, useMemo, useState } from "react";
import { Panel, Seg, Nothing } from "../hub/ui";
import { SPAN, MoneySeg, signed, dateOf, useMoney } from "./common";
import { targetCases } from "./math";

export default function Target({ sym, name, price, hist }) {
  const m = useMoney();
  const [text, setText] = useState("");
  const [days, setDays] = useState(90);
  useEffect(() => setText(""), [sym]);
  const toUsd = (v) => (m.cur === "inr" ? v / m.rate : v);
  const typed = Number(text.replace(/[^0-9.]/g, ""));
  const target = typed > 0 ? toUsd(typed) : price * 1.25;
  const r = useMemo(() => (hist?.length && price > 0 ? targetCases(hist, price, target, days) : null), [hist, price, target, days]);
  const put = (pct) => {
    const v = price * (1 + pct / 100) * (m.cur === "inr" ? m.rate : 1);
    setText(String(Number(v.toPrecision(5))));
  };
  const years = hist?.length ? Math.max(1, Math.round((hist[hist.length - 1][0] - hist[0][0]) / 31557600)) : 0;
  return (
    <Panel title="Can it reach my price?" note={`Counted on every day of ${sym}'s own ${years} years of prices.`} right={<MoneySeg />}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[12px] font-bold text-emerald-200/65">
          Your price ({m.cur === "inr" ? "₹" : "$"})
          <input value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder={String(Number((target * (m.cur === "inr" ? m.rate : 1)).toPrecision(5)))} className="mt-1 block w-40 rounded-lg border border-emerald-800/70 bg-[#040a07] px-3 py-2 text-[15px] font-bold text-white outline-none focus:border-emerald-400" />
        </label>
        <div className="flex flex-wrap gap-1 pb-0.5">
          {[-30, -15, 10, 25, 50, 100].map((p) => (
            <button key={p} type="button" onClick={() => put(p)} className="rounded-lg border border-emerald-900/70 px-2 py-1.5 text-[12px] font-bold text-emerald-100/80 hover:border-emerald-500/60 hover:text-white">
              {p > 0 ? "+" : ""}{p}%
            </button>
          ))}
        </div>
        <Seg label="Within" value={String(days)} onChange={(v) => setDays(Number(v))} options={[["7", "1 week"], ["30", "1 month"], ["90", "3 months"], ["180", "6 months"], ["365", "1 year"]]} />
      </div>
      {!r ? (
        <Nothing>{sym} hasn't traded long enough to count {SPAN[days]} stretches. Pick a shorter time.</Nothing>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div>
            <p className="text-[40px] leading-none font-black text-white tabular-nums">{r.share < 1 && r.share > 0 ? "<1" : Math.round(r.share)}%</p>
            <p className="text-[12px] text-emerald-200/65 mt-1">of past {SPAN[days]} stretches made a move of {signed(r.move)}</p>
            <div className="mt-2 h-2 rounded-full bg-emerald-950 overflow-hidden">
              <div className="h-full origin-left bg-emerald-500" style={{ transform: `scaleX(${Math.min(1, r.share / 100)})` }} />
            </div>
          </div>
          <ul className="text-[13px] text-emerald-50/85 space-y-1.5 leading-snug">
            <li>
              Starting from {r.n.toLocaleString("en-US")} past days since {dateOf(r.since)}, {name} went {r.up ? "up" : "down"} that much within {SPAN[days]} <b className="text-white">{r.hit.toLocaleString("en-US")}</b> times.
            </li>
            {r.recentShare != null && (
              <li>
                In the last two years: <b className="text-white">{Math.round(r.recentShare)}%</b> of the time. Big coins move less as they grow, so this figure matters more.
              </li>
            )}
            {r.hit > 0 && (
              <li>
                When it happened, it took <b className="text-white">{Math.round(r.wait)} days</b> in the middle case, and the price first went <b className="text-white">{signed(r.against)}</b> the other way (1 in 10: {signed(r.againstBad)} or more).
              </li>
            )}
            <li>
              It was still {r.up ? "at or above" : "at or below"} that price on the last day <b className="text-white">{Math.round(r.stayed)}%</b> of the time.
            </li>
            {r.lastHit && <li>Last time a move this big completed: {dateOf(r.lastHit)}.</li>}
          </ul>
        </div>
      )}
      <p className="text-[12px] text-emerald-100/50 mt-3">Past stretches overlap and the future can differ: this is what happened before, not a promise.</p>
    </Panel>
  );
}
