"use client";

// Pro Hub → Overview: the market in one screen. Six figures, the day in plain sentences (each one only written when
// its figure is there), every big coin's move as a coloured tile, and today's movers.
import React, { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useInk, LineChart } from "../vizKit";
import { useDesk, useBoard, useShared, boardCoin, useHubFeed, useLive } from "./useHub";
import { Panel, Stat, Seg, Coin, Move, Wait, Source, usd, signedUsd, price, has } from "./ui";
import { fmtPct } from "../pctFormat";
import { solanaDexCoins, num } from "../hubPick";
import { watchRow } from "../browserSparklines";
import { chartKeyOf } from "./odds";

const p1 = (v, d = 1) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(d)}%`;
const mid = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : null;
};
/** Solana's coins right now: how many rise, how the typical one moved, and how often its trades are buys. */
export function solanaMood(coins) {
  const l = solanaDexCoins(coins);
  const h24 = l.map((c) => num(c.priceChange?.h24)).filter((v) => v != null);
  if (h24.length < 15) return null;
  const buys = l
    .map((c) => {
      const b = num(c.txns?.h1?.buys);
      const s = num(c.txns?.h1?.sells);
      return b != null && s != null && b + s >= 20 ? b / (b + s) : null;
    })
    .filter((v) => v != null);
  return { up: Math.round((h24.filter((v) => v > 0).length / h24.length) * 100), mid: mid(h24), buy: buys.length >= 10 ? Math.round(mid(buys) * 100) : null };
}

const B = ({ children }) => <b className="text-white font-black">{children}</b>;
function story({ world, themes, stables, odds, deriv, btc, sol }) {
  const out = [];
  if (world?.pct != null)
    out.push(["overview", <>The whole market is worth <B>{usd(world.mcap)}</B>, <B>{p1(world.pct)}</B> since yesterday{world.up != null && <>. <B>{world.up}%</B> of the 200 biggest coins are up</>}.</>]);
  if (btc) {
    const trend = btc.a200 == null ? "" : btc.a200 < 0 ? `, ${Math.abs(btc.a200).toFixed(0)}% under its 200-day average, so its long trend still points down` : `, ${btc.a200.toFixed(0)}% above its 200-day average, so its long trend points up`;
    out.push(["big", <>Bitcoin is at <B>{price(btc.p)}</B> ({fmtPct(btc.h24)}){trend}. It moves about {btc.move}% on a usual day now{btc.cal >= 80 ? ", wilder than most of the last two years" : btc.cal != null && btc.cal <= 20 ? ", calmer than most of the last two years" : ""}.</>]);
  }
  const big = (themes?.rows || []).filter((t) => !t.chain && t.mcap >= 3e8 && t.pct != null);
  if (big.length > 8) {
    const s = [...big].sort((a, b) => b.pct - a.pct);
    const names = (t) => (t.lead || []).join(" and ");
    out.push(["themes", <>Strongest theme: <B>{s[0].name}</B> ({p1(s[0].pct)}{names(s[0]) ? `, led by ${names(s[0])}` : ""}). Weakest: <B>{s.at(-1).name}</B> ({p1(s.at(-1).pct)}).</>]);
  }
  const f = deriv?.avgFunding;
  if (has(f)) out.push(["futures", f < 0 ? <>Futures traders lean on a <B>fall</B>: those betting on a rise are being paid {Math.abs(f).toFixed(4)}% every 8 hours to stay.</> : <>Futures traders lean on a <B>rise</B>: they pay {f.toFixed(4)}% every 8 hours to keep those bets open.</>]);
  if (stables?.d7 != null) {
    // a chain that had almost no dollars a week ago has just been launched or added: not dollars moving in
    const c = [...stables.chains].filter((x) => x.now - x.d7 > x.now * 0.2).sort((a, b) => b.d7 - a.d7);
    out.push(["money", <><B>{usd(Math.abs(stables.d7))}</B> of digital dollars {stables.d7 >= 0 ? "came into" : "left"} crypto in 7 days. Most arrived on <B>{c[0].name}</B> ({signedUsd(c[0].d7)}); most left <B>{c.at(-1).name}</B> ({signedUsd(c.at(-1).d7)}).</>]);
  }
  const k = chartKeyOf(odds?.rows, "bitcoin");
  if (k) out.push(["odds", <>People betting real money give a <B>{Math.round(k.yes * 100)}%</B> chance that Bitcoin is above <B>${k.k.toLocaleString("en-US")}</B> on {new Date(k.end).toLocaleDateString([], { day: "numeric", month: "long" })}.</>]);
  if (sol) out.push(["scan", <>On Solana's exchanges <B>{sol.up}%</B> of coins are up; the typical coin moved <B>{fmtPct(sol.mid)}</B>{sol.buy != null && <>, and {sol.buy}% of its trades this hour were buys</>}.</>]);
  return out;
}

function Tile({ r, span, onChart, ink, full }) {
  const live = useLive(r.id);
  const v = span === "h24" ? live?.h24 ?? r.h24 : r[span];
  const box = React.useRef(null);
  React.useEffect(() => watchRow(box.current), []);
  const k = has(v) ? Math.min(1, Math.abs(v) / full) : 0;
  const c = ink.mode === "dark" ? (v >= 0 ? [22, 199, 132] : [234, 57, 67]) : v >= 0 ? [15, 157, 88] : [217, 45, 58];
  return (
    <button ref={box} data-addr={r.id} type="button" onClick={() => onChart?.(boardCoin(r))} title={`${r.name}: ${price(live?.p || r.p)}, ${fmtPct(v)}`} className="rounded-md px-1 py-2 text-center outline-none focus-visible:ring-2 ring-white/70 hover:opacity-85" style={{ background: has(v) ? `rgba(${c.join(",")},${(0.1 + k * (ink.mode === "dark" ? 0.5 : 0.42)).toFixed(3)})` : ink.faint }}>
      <span className="block text-[12.5px] font-black text-white truncate leading-tight">{r.sym}</span>
      <span className="block text-[11.5px] font-bold text-white/90 tabular-nums leading-tight">{has(v) ? p1(v) : "—"}</span>
    </button>
  );
}
// a mover shows the same live figure as its tile
function Mover({ r, span, onChart }) {
  const live = useLive(r.id);
  return (
    <li data-addr={r.id} className="flex items-center justify-between gap-1.5 min-w-0">
      <Coin c={boardCoin(r)} onOpen={onChart} sub={null} size="w-5 h-5" />
      <Move v={span === "h24" ? live?.h24 ?? r.h24 : r[span]} className="text-[12.5px]" />
    </li>
  );
}
const SPAN = [["h1", "1 hour"], ["h24", "24 hours"], ["m7", "7 days"], ["m30", "30 days"], ["y1", "1 year"]];
const FULL = { h1: 2, h24: 8, m7: 20, m30: 40, y1: 100 };

export default function Overview({ coins, onChart, go }) {
  const ink = useInk();
  const world = useDesk("world").d;
  const themes = useDesk("themes").d;
  const stables = useDesk("stables").d;
  const odds = useDesk("odds").d;
  const chains = useDesk("chains").d;
  const { data: deriv } = useShared("/api/derivatives", 60000);
  const { rows, loading } = useBoard();
  const [span, setSpan] = useState("h24");
  const btc = rows?.find((r) => r.id === "bitcoin");
  const sol = useMemo(() => solanaMood(coins), [coins]);
  const lines = story({ world, themes, stables, odds, deriv, btc, sol });
  const tiles = rows?.slice(0, 72);
  const moves = useMemo(() => {
    const l = (rows || []).filter((r) => has(r[span]) && (r.vol || 0) >= 2e6).sort((a, b) => b[span] - a[span]);
    return [l.slice(0, 6), l.slice(-6).reverse()];
  }, [rows, span]);
  useHubFeed(useMemo(() => [...new Set([...(rows || []).slice(0, 72), ...moves.flat()])].map(boardCoin), [rows, moves]));
  const fg = deriv?.fearGreed;
  const hist = (world?.hist || []).filter((p) => p[1] > 0);
  return (
    <div className="space-y-3">
      <Panel className="!p-1.5 sm:!p-2">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-emerald-900/50 xl:divide-x">
          <Stat label="All crypto" value={usd(world?.mcap)} sub={world?.pct != null ? <><Move v={world.pct} /> in 24h</> : "loading"} />
          <Stat label="Traded in 24h" value={usd(world?.vol)} sub={has(world?.volPct) ? <><Move v={world.volPct} /> on the day before</> : "on exchanges"} />
          <Stat label="Bitcoin's share" value={world?.btc ? `${world.btc.toFixed(1)}%` : "—"} sub={has(world?.btcShift) ? `${world.btcShift >= 0 ? "+" : ""}${world.btcShift.toFixed(2)} points today` : world?.eth ? `Ethereum ${world.eth.toFixed(1)}%` : ""} />
          <Stat label="Fear & Greed" value={fg?.now ? fg.now.value : "—"} sub={fg?.now ? `${fg.now.label}${fg.weekAgo != null ? ` · ${typeof fg.weekAgo === "object" ? fg.weekAgo.value : fg.weekAgo} a week ago` : ""}` : "0 = fear, 100 = greed"} />
          <Stat label="Digital dollars" value={usd(stables?.total)} sub={stables ? `${signedUsd(stables.d7)} in 7 days` : ""} />
          <Stat label="Traded on-chain in 24h" value={usd(chains?.total)} sub="decentralised exchanges" />
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Panel title="Today in plain words" note="Written from the figures on this page as they stand now.">
          {lines.length ? (
            <ul className="divide-y divide-emerald-900/40">
              {lines.map(([id, text], i) => (
                <li key={i}>
                  <button type="button" onClick={() => go(id)} className="group w-full flex items-start gap-3 py-2.5 text-left text-[13.5px] leading-relaxed text-emerald-100/85">
                    <span className="flex-1">{text}</span>
                    {id !== "overview" && <ArrowRight className="w-4 h-4 mt-0.5 shrink-0 text-emerald-300/40 group-hover:text-emerald-300" />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Wait h={220} />
          )}
        </Panel>
        <div className="space-y-3 min-w-0">
          {hist.length >= 12 && (
            <Panel title="Value of all crypto">
              <LineChart series={[{ name: "All coins", points: hist.map((p) => ({ t: p[0], v: p[1] })), area: true }]} height={130} fmt={usd} fmtT={(t) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "numeric" })} table={false} />
            </Panel>
          )}
          <Panel title="Movers" note={`Big coins, ${SPAN.find((s) => s[0] === span)[1]}. Change the period above the tiles.`}>
            {rows ? (
              <div className="grid grid-cols-2 gap-x-4">
                {moves.map((l, k) => (
                  <ul key={k} className="space-y-2 min-w-0">
                    <li className="text-[11.5px] font-bold text-emerald-200/60">{k ? "Weakest" : "Strongest"}</li>
                    {l.map((r) => (
                      <Mover key={r.id} r={r} span={span} onChart={onChart} />
                    ))}
                  </ul>
                ))}
              </div>
            ) : (
              <Wait h={150} />
            )}
          </Panel>
        </div>
      </div>

      <Panel title="Every big coin at a glance" note="By market cap, biggest first. Stronger colour = bigger move. Tap a coin for its page." right={<Seg label="Period" value={span} options={SPAN} onChange={setSpan} />}>
        {tiles ? (
          <div className="grid gap-1 grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-9 2xl:grid-cols-12">
            {tiles.map((r) => (
              <Tile key={r.id} r={r} span={span} onChart={onChart} ink={ink} full={FULL[span]} />
            ))}
          </div>
        ) : (
          <Wait h={260} text={loading ? "The market brain is reading years of candles…" : undefined} />
        )}
        <Source at={world?.at}>Totals: {world?.from || "CoinGecko"} · stablecoins and on-chain trading: DefiLlama · prices: the coins&apos; own exchanges</Source>
      </Panel>
    </div>
  );
}
