"use client";

// Market → Rare today: what is unusual about each big coin right now, measured against its own whole history (from
// api/marketStats.js, pack "coins").
import React, { useMemo, useState } from "react";
import { BarList } from "../../vizKit";
import { CardPage } from "./Cards";
import { useKind, useCloses, useCoinPick, CoinBar, Need, Seg, Say, B, Foot, CoinRows, Up, Track, dayText, spanText, p0, p1, pct, signed, price, median, today, DAY } from "./kit";

const useCoins = () => useKind("coins");
const live = (d, vol = 1e6) => d.rows.filter((r) => (r.vol || 0) >= vol);
const OWN = "Against each coin's own daily candles since it was listed. Only coins with $1M+ traded a day.";

function Since({ onChart }) {
  const q = useCoins();
  const [dir, set] = useState("up");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d)
          .filter((r) => r.since >= 20 && (dir === "up" ? r.h24 > 3 : r.h24 < -3))
          .sort((a, b) => b.since - a.since)
          .slice(0, 9);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Direction" value={dir} options={[["up", "Biggest rise since"], ["down", "Biggest fall since"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} empty="Nothing out of the ordinary today: no coin is having its strongest day of the last 20." cols={[["24h", (r) => <Up v={r.h24} />], [dir === "up" ? "No day as strong since" : "No day as weak since", (r) => (r.sinceAll ? "its listing" : dayText(today() - 1 - r.since))]]} />
            <Foot>{OWN} The last 24 hours against past whole days.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Streaks({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => Math.abs(r.streak) >= 4).sort((a, b) => Math.abs(b.streak) - Math.abs(a.streak) || b.mcap - a.mcap).slice(0, 10);
        return (
          <>
            <CoinRows rows={l} onChart={onChart} empty="No coin has moved the same way for 4 days or more." cols={[["Days in a row", (r) => <span className={r.streak > 0 ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>{Math.abs(r.streak)} {r.streak > 0 ? "up" : "down"}</span>], ["Its record", (r) => `${r.streak > 0 ? r.recUp : r.recDown} days`], ["7 days", (r) => <Up v={r.m7} />]]} />
            <Foot>{OWN} Today counts as it stands now.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Busy({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r.volD >= 14).sort((a, b) => b.volD - a.volD).slice(0, 10);
        return (
          <>
            <CoinRows rows={l} onChart={onChart} empty="No coin had its busiest day of the last two weeks yesterday." cols={[["Busiest day in", (r) => spanText(r.volD)], ["Against usual", (r) => (r.volx ? `${r.volx.toFixed(1)}x` : "—"), "Yesterday's money traded against the average of the 20 days before"], ["24h", (r) => <Up v={r.h24} />]]} />
            <Foot>Money traded yesterday on the coin&apos;s main exchange against every day before. Big days often mark a start or an end of a move.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Calm({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("calm");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r[k] >= 45).sort((a, b) => b[k] - a[k]).slice(0, 10);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Show" value={k} options={[["calm", "Calmest in"], ["wild", "Wildest in"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} empty={k === "calm" ? "No coin is unusually calm now." : "No coin is unusually wild now."} cols={[[k === "calm" ? "Never calmer for" : "Never wilder for", (r) => spanText(r[k])], ["Usual daily move", (r) => `${r.move?.toFixed(1)}%`], ["30 days", (r) => <Up v={r.m30} />]]} />
            <Foot>The size of the daily moves of the last 30 days. {k === "calm" ? "Long calm spells tend to end in a big move; which way isn't known beforehand." : "Wild coins need smaller positions for the same risk."}</Foot>
          </>
        );
      }}
    </Need>
  );
}
function AllTime({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("near");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r.ath != null && r.athAt);
        const s = [...l].sort((a, b) => (k === "near" ? b.ath - a.ath : k === "far" ? a.ath - b.ath : a.athAt - b.athAt)).slice(0, 10);
        const half = Math.round((l.filter((r) => r.ath <= -80).length / l.length) * 100);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Sort" value={k} options={[["near", "Nearest"], ["far", "Furthest"], ["old", "Oldest high"]]} onChange={set} />
            </div>
            <CoinRows rows={s} onChart={onChart} cols={[["From its high", (r) => <Up v={r.ath} />], ["Has to rise", (r) => (r.ath > -0.05 ? "at the high" : `${(1 / (1 + r.ath / 100)).toFixed(r.ath < -90 ? 0 : 1)}x`)], ["High made", (r) => dayText(Math.floor(r.athAt / DAY))]]} />
            <Foot>
              <b className="text-emerald-100/80">{half}%</b> of these coins are 80% or more below their all-time high. CoinGecko&apos;s highs, today&apos;s prices.
            </Foot>
          </>
        );
      }}
    </Need>
  );
}
function Echo({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d, 5e6).filter((r) => r.aft && Math.abs(r.h24) >= 3).sort((a, b) => Math.abs(b.h24) - Math.abs(a.h24)).slice(0, 10);
        return (
          <>
            <CoinRows rows={l} min={460} onChart={onChart} empty="No big coin has moved 3% or more today." cols={[["24h", (r) => <Up v={r.h24} />], ["Days like it", (r) => r.aft[0]], ["Up next day", (r) => `${r.aft[1]}%`], ["Up a week later", (r) => `${r.aft[3]}%`], ["Middle, a week later", (r) => <Up v={r.aft[4]} />]]} />
            <Foot>Every past day on which the coin moved at least as far the same way, and what came after. 50% is a coin toss; with few such days the share means little.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Tight({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r.tight >= 7).sort((a, b) => b.tight - a.tight).slice(0, 10);
        return (
          <>
            <CoinRows rows={l} onChart={onChart} empty="No coin had an unusually narrow day yesterday." cols={[["Narrowest day in", (r) => spanText(r.tight)], ["Yesterday's low to high", (r) => `${((r.y[0] / r.y[1] - 1) * 100).toFixed(1)}%`], ["Usual", (r) => pct(r.atr, 1)]]} />
            <Foot>Yesterday&apos;s distance from low to high was smaller than on any day of that stretch. Traders watch these coins for a break out of the narrow range.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Stretched({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("low");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r.str != null).sort((a, b) => (k === "low" ? a.str - b.str || a.a50 - b.a50 : b.str - a.str || b.a50 - a.a50)).slice(0, 10);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Side" value={k} options={[["low", "Far below"], ["high", "Far above"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} cols={[["From its 50-day average", (r) => <Up v={r.a50} />], [k === "low" ? "Was lower on" : "Was higher on", (r) => `${k === "low" ? r.str : 100 - r.str}% of its days`]]} />
            <Foot>How far the price stands from its 50-day average, against every day the coin has had. Like a rubber band: stretched far it often snaps back, sometimes only after stretching further.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Best({ onChart }) {
  const q = useCoins();
  const [k, set] = useState("best");
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d).filter((r) => r[k]).sort((a, b) => (k === "best" ? b.best[0] - a.best[0] : a.worst[0] - b.worst[0])).slice(0, 10);
        return (
          <>
            <div className="mb-2.5">
              <Seg label="Show" value={k} options={[["best", "Best days"], ["worst", "Worst days"]]} onChange={set} />
            </div>
            <CoinRows rows={l} onChart={onChart} cols={[["In one day", (r) => <Up v={r[k][0]} />], ["On", (r) => dayText(r[k][1], false)], ["30 days in all", (r) => <Up v={r.m30} />]]} />
            <Foot>The biggest one-day moves among big coins in the last 30 days, closing price to closing price.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function OwnDays() {
  const [coin, pick] = useCoinPick();
  const q = useCloses(coin.id);
  const [k, set] = useState("best");
  return (
    <>
      <CoinBar coin={coin} onPick={pick}>
        <Seg label="Show" value={k} options={[["best", "Best"], ["worst", "Worst"]]} onChange={set} />
      </CoinBar>
      <Need q={q}>
        {(s) => {
          const from = Math.max(1, s.from < 15706 ? 15706 - s.from : 1); // since 2013 for Bitcoin: before, it was worth cents
          const l = [];
          for (let i = from; i < s.c.length - 1; i++) if (s.c[i] > 0 && s.c[i - 1] > 0) l.push({ d: s.from + i, v: (s.c[i] / s.c[i - 1] - 1) * 100, w: s.c[i + 7] > 0 ? (s.c[i + 7] / s.c[i] - 1) * 100 : null });
          const top = [...l].sort((a, b) => (k === "best" ? b.v - a.v : a.v - b.v)).slice(0, 10);
          const all = s.c.at(-1) / s.c[from];
          const miss = [...l].sort((a, b) => b.v - a.v).slice(0, 10).reduce((a, x) => a / (1 + x.v / 100), all);
          return (
            <>
              <BarList items={top.map((x) => ({ name: dayText(x.d), v: x.v, note: x.w != null ? `week after ${signed(x.w, 0)}` : "" }))} signed fmt={(v) => p1(v)} />
              <Say>
                <span className="block mt-3">
                  Holding all the time made <B>{all.toFixed(all < 10 ? 2 : 0)}x</B>. Missing only the ten best days: <B>{miss.toFixed(miss < 10 ? 2 : 0)}x</B>.
                </span>
              </Say>
            </>
          );
        }}
      </Need>
    </>
  );
}
function Ranges({ onChart }) {
  const q = useCoins();
  return (
    <Need q={q}>
      {(d) => {
        const l = live(d, 5e6).filter((r) => r.rng > 0 && r.atr > 0).map((r) => ({ ...r, used: r.rng / r.atr })).sort((a, b) => b.used - a.used).slice(0, 10);
        return (
          <>
            <CoinRows rows={l} onChart={onChart} cols={[["Low to high, 24h", (r) => `${r.rng.toFixed(1)}%`], ["Usual day", (r) => `${r.atr.toFixed(1)}%`], ["Used up", (r) => <b className={r.used > 1.5 ? "text-white" : ""}>{Math.round(r.used * 100)}%</b>]]} />
            <Foot>How far each coin has travelled today against its usual day of the last two weeks. Over 100% = it has already gone further than usual.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const SET = { since: Since, echo: Echo, streaks: Streaks, busy: Busy, bestdays: Best, calm: Calm, stretched: Stretched, alltime: AllTime, tight: Tight, usedup: Ranges, owndays: OwnDays };
export { SET };
export default function Rare(ctx) {
  return <CardPage page="rare" set={SET} title="Rare today" note="Things that don't happen every day: records, streaks, unusual calm and unusual trading, each against the coin's own history." {...ctx} />;
}
