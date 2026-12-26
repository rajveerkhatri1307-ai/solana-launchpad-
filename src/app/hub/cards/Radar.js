"use client";

// Pro Hub → Radar: what is happening right now, in 32 cards. Every figure is real: pump.fun's own trades of the Solana
// coins this site lists (scam-checked), Binance's trades, book and candles, Lighter's futures, public chain servers'
// fees, mempool.space and the clock. Data: /api/radar (api/radarData.js), one shared read per kind for every card.
import React, { useEffect, useMemo, useState } from "react";
import { BarList, useInk } from "../../vizKit";
import { useShared } from "../useHub";
import { Coin, Table, Td, Tr, Wait, Nothing, Seg, Move, Stat, price, usd, inr, agoText, has } from "../ui";
import { useUsdInr } from "../../fx";
import { fmtPct } from "../../pctFormat";
import { openFutures } from "../../social/mentions";
import TokenLogo from "../../TokenLogo";
import { cv, cs, groupNum } from "../../currency";
import { useMoreRows } from "../room";
import { SOURCES } from "../../worldSources";
import { chainName } from "../../chains";

const EVERY = { cex: 30000, sol: 10000, curves: 30000, tape: 15000, walls: 15000, day: 120000, fees: 30000, lighter: 30000, btcq: 30000, funding: 60000, opts: 60000, chains: 30000, calls: 20000 };
// rows a list shows at first; a card with room beside a longer one shows more of its real rows (hub/room.js)
const ROW = { table: 41, bars: 40, line: 30, two: 40 };
function useRadar(k) {
  const { data, err } = useShared(`/api/radar?k=${k}`, EVERY[k] || 30000, (d) => !d?.[k]?.d);
  const v = data?.[k];
  return { d: v?.d || null, at: v?.at || 0, err: err || v?.error || null };
}
function Need({ q, h = 220, children }) {
  if (q.d) return children(q.d);
  return <Wait h={h} text={q.err && !/starting/i.test(q.err) ? "This source isn't answering right now. It is asked again on its own." : undefined} />;
}
const Foot = ({ children, at }) => (
  <p className="mt-2.5 text-[11px] text-emerald-200/45 leading-snug">
    {children}
    {at ? ` Read ${agoText(at)}.` : ""}
  </p>
);
// a coin of the radar as the row the coin page opens
const row = (c) => ({ chainId: "solana", baseToken: { address: c.a, name: c.n || c.y, symbol: c.y }, info: { imageUrl: c.i || "" }, ...(c.m ? { marketCap: c.m } : {}), ...(c.curve ? { onCurve: true } : {}) });
const RCoin = ({ c, onChart, sub }) => <Coin c={row(c)} onOpen={onChart ? () => onChart(row(c)) : null} sub={sub ?? null} size="w-5 h-5" />;
const logo = (c) => <TokenLogo src={c.i} mint={c.a} symbol={c.y} sizeClass="w-4 h-4" />;
const usdFine = (v) => (!has(v) ? "—" : v >= 1000 ? usd(v) : `${cs()}${groupNum(cv(Number(v)), 0, 0)}`);
const tiny = (v, r) => {
  if (!has(v)) return "—";
  const x = r ? v * r : v;
  const s = r ? "₹" : "$";
  if (x === 0) return `${s}0`;
  if (x < 0.01) return `< ${s}0.01`;
  return `${s}${x.toLocaleString(r ? "en-IN" : "en-US", { maximumFractionDigits: x < 1 ? 3 : 2 })}`;
};
const pctPlain = (v) => (has(v) ? `${Math.round(v)}%` : "—");

/* ---------- Solana right now: pump.fun's real trades of the last 15 minutes ---------- */
function Trades({ side, onChart }) {
  const q = useRadar("sol");
  const all = (side === "b" ? q.d?.buys : q.d?.sells) || [];
  const more = useMoreRows(ROW.table, all.length - 8);
  return (
    <Need q={q}>
      {(d) => {
        const l = all.slice(0, 8 + more);
        return !l.length ? (
          <Nothing>No {side === "b" ? "buys" : "sells"} read in the last 15 minutes.</Nothing>
        ) : (
          <>
            <Table head={[["Coin"], ["Size", "r"], ["When", "r"]]} min={300}>
              {l.map((x, i) => (
                <Tr key={`${x.a}${x.ms}${i}`}>
                  <Td><RCoin c={x} onChart={onChart} /></Td>
                  <Td r className={`font-black ${side === "b" ? "text-emerald-400" : "text-red-400"}`}>{usdFine(x.usd)}</Td>
                  <Td r className="text-emerald-200/60 text-[12px] whitespace-nowrap">{agoText(x.ms)}</Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>Single trades on pump.fun and PumpSwap, from {d.trades.toLocaleString("en-US")} trades of {d.coins} listed, scam-checked coins.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const BigBuys = (p) => <Trades side="b" {...p} />;
const BigSells = (p) => <Trades side="s" {...p} />;

function Busy({ onChart }) {
  const q = useRadar("sol");
  const more = useMoreRows(ROW.bars, (q.d?.busy?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.busy.length ? (
          <Nothing>No trades read in the last 15 minutes.</Nothing>
        ) : (
          <>
            <BarList items={d.busy.slice(0, 8 + more).map((x) => ({ key: x.a, name: x.y, logo: logo(x), v: x.n, note: `${pctPlain(x.share)} buying`, x }))} fmt={(v) => `${v} trades`} onPick={onChart ? (it) => onChart(row(it.x)) : null} />
            <Foot at={q.at}>Trades in the last 15 minutes; "buying" is the share of the money that went into buys.</Foot>
          </>
        )
      }
    </Need>
  );
}
function Flow({ out, onChart }) {
  const q = useRadar("sol");
  const all = (out ? q.d?.outflow : q.d?.inflow) || [];
  const more = useMoreRows(ROW.bars, all.length - 6);
  return (
    <Need q={q}>
      {(d) => {
        const l = all.slice(0, 6 + more);
        return !l.length ? (
          <Nothing>No coin took in more than it paid out in the last 15 minutes.</Nothing>
        ) : (
          <>
            <BarList items={l.map((x) => ({ key: x.a, name: x.y, logo: logo(x), v: x.net, note: `${usd(x.b)} in · ${usd(x.s)} out`, x }))} signed fmt={(v) => `${v > 0 ? "+" : "-"}${usd(Math.abs(v))}`} onPick={onChart ? (it) => onChart(row(it.x)) : null} />
            <Foot at={q.at}>Money spent on buys minus money taken out by sells, last 15 minutes.</Foot>
          </>
        );
      }}
    </Need>
  );
}
const FlowIn = (p) => <Flow {...p} />;
const FlowOut = (p) => <Flow out {...p} />;

function Pressure({ onChart }) {
  const q = useRadar("sol");
  const ink = useInk();
  const more = useMoreRows(32, (q.d?.pressure?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.pressure.length ? (
          <Nothing>No coin had $3,000+ traded in 8+ trades in the last 15 minutes.</Nothing>
        ) : (
          <>
            <ul className="space-y-2">
              {d.pressure.slice(0, 8 + more).map((x) => (
                <li key={x.a} className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-2.5">
                  <RCoin c={x} onChart={onChart} />
                  <span className="flex h-3 rounded overflow-hidden gap-[2px]" title={`${x.share}% of the money bought, ${100 - x.share}% sold`}>
                    <span style={{ width: `${x.share}%`, background: ink.up }} />
                    <span style={{ width: `${100 - x.share}%`, background: ink.down }} />
                  </span>
                  <span className="text-[12px] font-bold text-white text-right whitespace-nowrap">
                    {x.share}% <span className="font-normal text-emerald-200/55">of {usd(x.b + x.s)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <Foot at={q.at}>Share of the money that bought (green) and sold (red), coins with $3,000+ traded in 8+ trades in 15 minutes.</Foot>
          </>
        )
      }
    </Need>
  );
}

function Curves({ onChart }) {
  const q = useRadar("curves");
  const ink = useInk();
  const [all, setAll] = useState(false);
  const shown = 8 + useMoreRows(ROW.table, (q.d?.rows?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.rows.length ? (
          <Nothing>No listed coin on a pump.fun curve right now.</Nothing>
        ) : (
          <>
            <Table head={[["Coin"], ["Curve sold"], ["SOL in it", "r"], ["Market cap", "r"]]} min={420}>
              {(all ? d.rows : d.rows.slice(0, shown)).map((x) => (
                <Tr key={x.a}>
                  <Td><RCoin c={x} onChart={onChart} /></Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span className="relative h-2 w-24 rounded-full overflow-hidden" style={{ background: ink.faint }}>
                        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${x.done}%`, background: ink.series[0] }} />
                      </span>
                      <span className="text-[12px] font-bold text-white">{x.done.toFixed(1)}%</span>
                    </span>
                  </Td>
                  <Td r className="text-[12.5px]">{has(x.sol) ? x.sol.toFixed(2) : "—"}</Td>
                  <Td r className="text-[12.5px]">{usd(x.m)}</Td>
                </Tr>
              ))}
            </Table>
            {d.rows.length > shown && (
              <button type="button" onClick={() => setAll(!all)} className="mt-2 text-[12px] font-bold text-emerald-300 hover:text-white underline underline-offset-2">
                {all ? `Show the ${shown} closest` : `Show all ${d.rows.length}`}
              </button>
            )}
            <Foot at={q.at}>Read on-chain from each coin&apos;s pump.fun curve: the share of its 793.1M coins for sale already bought. At 100% it moves to PumpSwap.</Foot>
          </>
        )
      }
    </Need>
  );
}

/* ---------- big coins on Binance ---------- */
const Who = ({ c }) => <span className="font-black text-white text-[13px]">{c}</span>;
function Whales() {
  const q = useRadar("tape");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {d.coins.map((c) => (
              <div key={c.c} className="min-w-0">
                <p className="mb-1.5">
                  <Who c={c.c} /> <span className="text-[11px] text-emerald-200/55">last {Math.max(1, Math.round((c.to - c.from) / 60000))} min</span>
                </p>
                <ul className="space-y-1">
                  {c.big.map((t, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className={`font-black ${t.buy ? "text-emerald-400" : "text-red-400"}`}>{t.buy ? "Buy" : "Sell"} {usd(t.usd)}</span>
                      <span className="text-emerald-200/60 whitespace-nowrap">{price(t.p)} · {agoText(t.t)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <Foot at={q.at}>The biggest single trades among Binance&apos;s last 1,000 trades of each coin. Buy = the taker bought.</Foot>
        </>
      )}
    </Need>
  );
}
function Takers() {
  const q = useRadar("tape");
  const ink = useInk();
  return (
    <Need q={q}>
      {(d) => (
        <>
          <ul className="space-y-3">
            {d.coins.map((c) => (
              <li key={c.c}>
                <div className="flex items-baseline justify-between text-[12.5px] mb-1">
                  <Who c={c.c} />
                  <span className="text-emerald-200/60">{usd(c.usd)} traded in {Math.max(1, Math.round((c.to - c.from) / 60000))} min</span>
                </div>
                <span className="flex h-3 rounded overflow-hidden gap-[2px]">
                  <span style={{ width: `${c.buyShare}%`, background: ink.up }} />
                  <span style={{ width: `${100 - c.buyShare}%`, background: ink.down }} />
                </span>
                <div className="flex justify-between text-[11.5px] mt-0.5">
                  <span className="text-emerald-300 font-bold">Buyers {c.buyShare.toFixed(1)}%</span>
                  <span className="text-red-300 font-bold">Sellers {(100 - c.buyShare).toFixed(1)}%</span>
                </div>
              </li>
            ))}
          </ul>
          <Foot at={q.at}>Who started the trades (paid the spread) in Binance&apos;s last 1,000 trades, by money.</Foot>
        </>
      )}
    </Need>
  );
}
function Walls() {
  const q = useRadar("walls");
  const side = (l, buy) =>
    l.map((w) => (
      <li key={w.p} className="flex justify-between gap-2 text-[12.5px]">
        <span className={`font-bold ${buy ? "text-emerald-400" : "text-red-400"}`}>{price(w.p)}</span>
        <span className="text-white">{usd(w.usd)}</span>
        <span className="text-emerald-200/55 w-14 text-right">{fmtPct(w.away)}</span>
      </li>
    ));
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {d.coins.map((c) => (
              <div key={c.c} className="min-w-0 rounded-xl border border-emerald-900/50 p-2.5">
                <p className="flex justify-between mb-1.5">
                  <Who c={c.c} />
                  <span className="text-[12px] text-emerald-200/60">{price(c.mid)}</span>
                </p>
                <p className="text-[10.5px] uppercase tracking-wide text-red-300/80 font-bold">Sell walls above</p>
                <ul className="space-y-0.5 mb-1.5">{side([...c.asks].sort((a, b) => b.p - a.p), false)}</ul>
                <p className="text-[10.5px] uppercase tracking-wide text-emerald-300/80 font-bold">Buy walls below</p>
                <ul className="space-y-0.5">{side([...c.bids].sort((a, b) => b.p - a.p), true)}</ul>
              </div>
            ))}
          </div>
          <Foot at={q.at}>The biggest resting orders within 2% of the price on Binance, grouped in steps of 0.1%. Walls can be pulled at any moment.</Foot>
        </>
      )}
    </Need>
  );
}
function Book() {
  const q = useRadar("walls");
  const ink = useInk();
  return (
    <Need q={q}>
      {(d) => (
        <>
          <ul className="space-y-3">
            {d.coins.map((c) => {
              const all = c.bid1 + c.ask1;
              const b = all > 0 ? (c.bid1 / all) * 100 : 50;
              return (
                <li key={c.c}>
                  <div className="flex items-baseline justify-between text-[12.5px] mb-1">
                    <Who c={c.c} />
                    <span className="text-emerald-200/60">{usd(all)} waiting within 1%</span>
                  </div>
                  <span className="flex h-3 rounded overflow-hidden gap-[2px]">
                    <span style={{ width: `${b}%`, background: ink.up }} />
                    <span style={{ width: `${100 - b}%`, background: ink.down }} />
                  </span>
                  <div className="flex justify-between text-[11.5px] mt-0.5">
                    <span className="text-emerald-300 font-bold">To buy {usd(c.bid1)}</span>
                    <span className="text-red-300 font-bold">To sell {usd(c.ask1)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          <Foot at={q.at}>Money in Binance&apos;s order book within 1% of the price, on each side.</Foot>
        </>
      )}
    </Need>
  );
}
function Sessions() {
  const q = useRadar("day");
  const more = useMoreRows(ROW.table, q.d?.extra?.length || 0);
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Table head={[["Coin"], ["Asia", "r"], ["Europe", "r"], ["America", "r"], ["Late", "r"], ["Today", "r"]]} min={460}>
            {[...d.coins, ...(d.extra || []).slice(0, more)].map((c) => (
              <Tr key={c.c}>
                <Td><Who c={c.c} /></Td>
                {c.parts.map((p) => (
                  <Td key={p.name} r>
                    {p.move == null ? <span className="text-emerald-200/40">—</span> : <Move v={p.move} />}
                    {p.live && <span className="block text-[10px] text-amber-300/80 font-bold">now</span>}
                  </Td>
                ))}
                <Td r><Move v={c.day} /></Td>
              </Tr>
            ))}
          </Table>
          <Foot at={q.at}>Today (UTC) in parts: Asia 05:30-13:30, Europe 13:30-19:30, America 19:30-02:30, late 02:30-05:30 India time. From Binance&apos;s hourly candles.</Foot>
        </>
      )}
    </Need>
  );
}
function Wild() {
  const q = useRadar("day");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {d.coins.map((c) => {
              const vs = c.wild30 > 0 ? (c.wild24 / c.wild30 - 1) * 100 : null;
              return (
                <Stat key={c.c} label={`${c.c}: an hour's swing`} value={has(c.wild24) ? `${c.wild24.toFixed(2)}%` : "—"} sub={vs == null ? "" : `${vs >= 0 ? `${Math.round(vs)}% wilder` : `${Math.round(-vs)}% calmer`} than its 30-day normal (${c.wild30.toFixed(2)}%)`} />
              );
            })}
          </div>
          <Foot at={q.at}>Average distance between each hour&apos;s high and low in the last 24 hours, against the 30 days before. Binance&apos;s hourly candles.</Foot>
        </>
      )}
    </Need>
  );
}

/* ---------- networks ---------- */
function Fees() {
  const q = useRadar("fees");
  const rate = useUsdInr();
  const [cur, setCur] = useState("inr");
  const r = cur === "inr" && rate > 0 ? rate : 0;
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="mb-2">
            <Seg value={r ? "inr" : "usd"} options={[["inr", "₹"], ["usd", "$"]]} onChange={setCur} label="Currency" />
          </div>
          <Table head={[["Network"], ["Send coins", "r"], ["Send a token", "r"], ["A swap", "r"]]} min={420}>
            {d.rows.map((x) => (
              <Tr key={x.name}>
                <Td>
                  <span className="font-bold text-white text-[13px]">{x.name}</span>
                  <span className="block text-[10.5px] text-emerald-200/50">{x.satvb != null ? `${x.satvb} sat/vB` : x.gwei != null ? `${x.gwei} gwei` : x.pri ? `priority ${x.pri.toLocaleString("en-US")} µ-lamports` : "base fee, no priority needed"}</span>
                </Td>
                <Td r className="text-[12.5px] font-bold text-white">{tiny(x.send, r)}</Td>
                <Td r className="text-[12.5px]">{tiny(x.token, r)}</Td>
                <Td r className="text-[12.5px]">{tiny(x.swap, r)}</Td>
              </Tr>
            ))}
          </Table>
          <Foot at={q.at}>Each network&apos;s own fee price right now (public servers; Bitcoin from mempool.space, fastest), for a plain send, a token send and a typical swap. Apps can add their own fees.</Foot>
        </>
      )}
    </Need>
  );
}
function BtcQueue() {
  const q = useRadar("btcq");
  const nextMore = Math.max(0, (q.d?.next?.length || 0) - 6);
  const found = q.d?.recent?.length || 0;
  // room goes first to the last blocks found (a heading row and at least 2 blocks), then to the further projected
  // blocks; all rows of the same table, so the room counted is the room drawn
  const split = (g) => {
    const f = g >= 3 ? Math.min(found, g - 1) : 0;
    const e = Math.min(nextMore, g - (f ? f + 1 : 0));
    return [e, f];
  };
  const more = useMoreRows(ROW.table, nextMore + (found ? found + 1 : 0), (g) => {
    const [e, f] = split(g);
    return e + (f ? f + 1 : 0);
  });
  const [extraNext, foundRows] = split(more);
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="grid grid-cols-3 gap-2.5 mb-3">
            <Stat label="Payments waiting" value={d.count.toLocaleString("en-US")} />
            <Stat label="Their size" value={`${d.vmb} MB`} />
            <Stat label="Next block's typical fee" value={d.next[0] ? `${d.next[0].fee} sat/vB` : "—"} sub={has(d.fast) ? `mempool.space suggests ${d.fast} sat/vB to be sure` : ""} />
          </div>
          {d.next.length > 0 && (
            <Table head={[["Next block"], ["Payments", "r"], ["Typical fee", "r"], ["Fee range", "r"]]} min={360}>
              {d.next.slice(0, 6 + extraNext).map((b, i) => (
                <Tr key={i}>
                  <Td className="font-bold text-white">{i === 0 ? "Next (~10 min)" : `+${i}`}</Td>
                  <Td r>{b.n.toLocaleString("en-US")}</Td>
                  <Td r>{b.fee} sat/vB</Td>
                  <Td r className="text-emerald-200/60">{b.lo}-{b.hi}</Td>
                </Tr>
              ))}
              {foundRows > 0 && (
                <tr className="border-t border-emerald-900/60">
                  <td colSpan={4} className="pt-3 pb-1.5 text-[11.5px] font-bold text-emerald-200/55">Last blocks found: miner, payments, typical fee, when</td>
                </tr>
              )}
              {foundRows > 0 &&
                d.recent.slice(0, foundRows).map((b) => (
                  <Tr key={b.h}>
                    <Td className="font-bold text-white">
                      <span className="tabular-nums">{b.h.toLocaleString("en-US")}</span>
                      {b.pool && <span className="ml-1.5 font-semibold text-emerald-200/60">{b.pool}</span>}
                    </Td>
                    <Td r>{b.n.toLocaleString("en-US")}</Td>
                    <Td r>{has(b.fee) ? `${b.fee} sat/vB` : "—"}</Td>
                    <Td r className="text-emerald-200/60 whitespace-nowrap">{agoText(b.t)}</Td>
                  </Tr>
                ))}
            </Table>
          )}
          <Foot at={q.at}>Bitcoin payments not yet in a block, and the blocks they would fill{foundRows > 0 ? ", then the last blocks miners found" : ""}, from mempool.space.</Foot>
        </>
      )}
    </Need>
  );
}

/* ---------- futures on Lighter ---------- */
const FutBtn = ({ s, side }) => (
  <button type="button" onClick={() => openFutures(s, side)} className="px-2 py-0.5 rounded-md text-[11px] font-black text-white" style={{ background: side === "long" ? "#16c784" : "#ea3943" }}>
    {side === "long" ? "Long" : "Short"}
  </button>
);
function OpenBets() {
  const q = useRadar("lighter");
  const more = useMoreRows(ROW.table, (q.d?.top?.length || 0) - 10);
  return (
    <Need q={q}>
      {(d) => (
        <>
          <p className="text-[12px] text-emerald-200/60 mb-2">
            {usd(d.oi)} open across {d.markets} markets on Lighter, where trading is free here.
          </p>
          <Table head={[["Market"], ["Open bets", "r"], ["24h", "r"], [""]]} min={380}>
            {d.top.slice(0, 10 + more).map((m) => (
              <Tr key={m.id}>
                <Td className="font-black text-white">{m.s}</Td>
                <Td r className="font-bold">{usd(m.oi)}</Td>
                <Td r><Move v={m.ch} /></Td>
                <Td r>
                  <span className="inline-flex gap-1">
                    <FutBtn s={m.s} side="long" />
                    <FutBtn s={m.s} side="short" />
                  </span>
                </Td>
              </Tr>
            ))}
          </Table>
          <Foot at={q.at}>Open interest = the value of positions still open (one side), from Lighter.</Foot>
        </>
      )}
    </Need>
  );
}
function FutMoves() {
  const q = useRadar("lighter");
  const list = (l) =>
    l.map((m) => (
      <li key={m.id} className="flex items-center justify-between gap-2 text-[12.5px]">
        <span className="font-black text-white w-20 truncate">{m.s}</span>
        <Move v={m.ch} />
        <span className="text-emerald-200/55 hidden sm:inline">{usd(m.vol)}</span>
        <FutBtn s={m.s} side={m.ch >= 0 ? "long" : "short"} />
      </li>
    ));
  return (
    <Need q={q}>
      {(d) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[10.5px] uppercase tracking-wide text-emerald-300/80 font-bold mb-1">Up most</p>
              <ul className="space-y-1">{list(d.up)}</ul>
            </div>
            <div>
              <p className="text-[10.5px] uppercase tracking-wide text-red-300/80 font-bold mb-1">Down most</p>
              <ul className="space-y-1">{list(d.down)}</ul>
            </div>
          </div>
          <Foot at={q.at}>Lighter&apos;s futures markets with $100K+ traded in 24 hours: crypto, gold, oil, shares and currencies.</Foot>
        </>
      )}
    </Need>
  );
}

/* ---------- people and tools ---------- */
const callRow = (c) => ({ ...(c.c ? { chainId: c.c } : {}), baseToken: { address: c.a, name: c.n || c.y, symbol: c.y }, priceUsd: c.p, ...(c.m ? { marketCap: c.m } : {}), info: { imageUrl: c.i || "" } });
function Searched({ onChart }) {
  const { data, err } = useShared("/api/world-calls?src=cg&n=36", 60000);
  const more = useMoreRows(ROW.table, (data?.calls?.length || 0) - 12);
  if (!data) return <Wait h={220} text={err ? "This source isn't answering right now. It is asked again on its own." : undefined} />;
  const l = (data.calls || []).slice(0, 12 + more);
  return !l.length ? (
    <Nothing>No coin rose into CoinGecko&apos;s most searched in the last 48 hours.</Nothing>
  ) : (
    <>
      <Table head={[["Coin"], ["Price", "r"], ["Since", "r"], ["When", "r"]]} min={360}>
        {l.map((x) => (
          <Tr key={x.id}>
            <Td><Coin c={callRow(x)} onOpen={onChart ? () => onChart(callRow(x)) : null} sub={null} size="w-5 h-5" /></Td>
            <Td r className="text-[12.5px]">{price(x.p)}</Td>
            <Td r>{x.p0 > 0 && x.p > 0 ? <Move v={(x.p / x.p0 - 1) * 100} /> : "—"}</Td>
            <Td r className="text-[12px] text-emerald-200/60 whitespace-nowrap">{agoText(x.t)}</Td>
          </Tr>
        ))}
      </Table>
      <Foot>Coins that entered CoinGecko&apos;s most searched list, newest first, and their move since then.</Foot>
    </>
  );
}

// the market's clock: real times computed here, nothing asked for
function nyOffset(d) {
  // US Eastern time: daylight time from the 2nd Sunday of March to the 1st Sunday of November (both at 07:00 UTC)
  const y = d.getUTCFullYear();
  const sun = (m, n) => {
    const first = new Date(Date.UTC(y, m, 1));
    return Date.UTC(y, m, 1 + ((7 - first.getUTCDay()) % 7) + (n - 1) * 7, 7);
  };
  return d.getTime() >= sun(2, 2) && d.getTime() < sun(10, 1) ? -4 : -5;
}
function nextWeekday(fromMs, hourUtc, minUtc = 0, days = [1, 2, 3, 4, 5]) {
  for (let i = 0; i < 9; i++) {
    const d = new Date(fromMs);
    d.setUTCDate(d.getUTCDate() + i);
    d.setUTCHours(hourUtc, minUtc, 0, 0);
    if (d.getTime() > fromMs && days.includes(d.getUTCDay())) return d.getTime();
  }
  return null;
}
function clockRows(now) {
  const d = new Date(now);
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const toMon = (8 - d.getUTCDay()) % 7 || 7;
  const week = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + toMon);
  const month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  const hour = Math.ceil((now + 1) / 3600000) * 3600000;
  const eight = Math.ceil((now + 1) / (8 * 3600000)) * 8 * 3600000;
  const fri = nextWeekday(now, 8, 0, [5]);
  const off = nyOffset(d);
  const usOpen = nextWeekday(now, 9 - off, 30);
  const usClose = nextWeekday(now, 16 - off, 0);
  const inOpen = nextWeekday(now, 3, 45);
  const inClose = nextWeekday(now, 10, 0);
  return [
    ["Daily candle closes", day, "00:00 UTC = 5:30 am India"],
    ["Weekly candle closes", week, "Monday 00:00 UTC"],
    ["Monthly candle closes", month, "1st of the month, 00:00 UTC"],
    ["Lighter funding paid", hour, "every hour"],
    ["Binance funding paid", eight, "every 8 hours"],
    ["Deribit weekly options expire", fri, "Fridays 08:00 UTC"],
    ["US shares open", usOpen, "9:30 am New York, weekdays"],
    ["US shares close", usClose, "4:00 pm New York, weekdays"],
    ["NSE India opens", inOpen, "9:15 am India, weekdays"],
    ["NSE India closes", inClose, "3:30 pm India, weekdays"],
  ].sort((a, b) => a[1] - b[1]);
}
const left = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const dd = Math.floor(s / 86400);
  const hh = Math.floor((s % 86400) / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return dd ? `${dd}d ${hh}h ${mm}m` : hh ? `${hh}h ${String(mm).padStart(2, "0")}m ${String(ss).padStart(2, "0")}s` : `${mm}m ${String(ss).padStart(2, "0")}s`;
};
function Clock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const rows = useMemo(() => clockRows(now), [now]);
  return (
    <>
      <ul className="divide-y divide-emerald-900/35">
        {rows.map(([name, at, note]) => (
          <li key={name} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0">
              <span className="block text-[13px] font-bold text-white truncate">{name}</span>
              <span className="block text-[11px] text-emerald-200/50">
                {note} · {new Date(at).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })}
              </span>
            </span>
            <span className="text-[13px] font-black text-emerald-300 whitespace-nowrap" style={{ fontVariantNumeric: "tabular-nums" }}>{left(at - now)}</span>
          </li>
        ))}
      </ul>
      <Foot>Your own clock. Stock market holidays aren&apos;t counted.</Foot>
    </>
  );
}

const CONV = [
  ["bitcoin", "BTC"],
  ["ethereum", "ETH"],
  ["solana", "SOL"],
  ["tether", "USDT"],
  ["binancecoin", "BNB"],
  ["ripple", "XRP"],
  ["dogecoin", "DOGE"],
  ["cardano", "ADA"],
  ["tron", "TRX"],
  ["the-open-network", "TON"],
];
function Convert() {
  const rate = useUsdInr();
  const { data } = useShared(`/api/cex-live?ids=${CONV.map((c) => c[0]).join(",")}&bn=1`, 5000);
  const [id, setId] = useState("bitcoin");
  const [amt, setAmt] = useState("1");
  const [dir, setDir] = useState("coin");
  const p = Number(data?.prices?.[id]?.p) || 0;
  const n = Number(String(amt).replace(/,/g, "")) || 0;
  const sym = CONV.find((c) => c[0] === id)?.[1];
  const inINR = dir === "coin" ? n * p * rate : n;
  const coins = dir === "coin" ? n : p > 0 && rate > 0 ? n / (p * rate) : 0;
  const usdV = p > 0 ? coins * p : 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <input value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" aria-label="Amount" className="w-32 rounded-lg bg-[#040a07] border border-emerald-900/70 px-2.5 py-1.5 text-white font-bold text-[14px] outline-none focus:border-emerald-500" />
        <Seg value={dir} options={[["coin", sym || "Coin"], ["inr", "₹"]]} onChange={setDir} label="Amount in" />
        <select value={id} onChange={(e) => setId(e.target.value)} aria-label="Coin" className="rounded-lg bg-[#040a07] border border-emerald-900/70 px-2 py-1.5 text-white font-bold text-[13px] outline-none">
          {CONV.map(([cid, s]) => (
            <option key={cid} value={cid}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {dir === "coin" ? <Stat label="In rupees" value={p > 0 && rate > 0 ? inr(inINR) : "—"} /> : <Stat label={`In ${sym}`} value={coins > 0 ? coins.toLocaleString("en-US", { maximumSignificantDigits: 6 }) : "—"} />}
        <Stat label="In dollars" value={usdV > 0 ? `$${usdV.toLocaleString("en-US", { maximumFractionDigits: usdV < 1 ? 4 : 2 })}` : "—"} />
      </div>
      <Foot>
        {p > 0 ? `1 ${sym} = ${price(p)} (${data?.prices?.[id]?.ex || "exchange"} live price)` : "Reading the live price…"}
        {rate > 0 ? `, $1 = ₹${rate.toFixed(2)} bank rate. Indian exchanges can be a little higher.` : "."}
      </Foot>
    </>
  );
}

/* ---------- new: fastest movers of the last 15 minutes, exchange coins this hour, new listings ---------- */
const Two = ({ a, b, la = "Up most", lb = "Down most" }) => (
  <div className="grid gap-3 sm:grid-cols-2">
    <div>
      <p className="text-[10.5px] uppercase tracking-wide text-emerald-300/80 font-bold mb-1">{la}</p>
      {a}
    </div>
    <div>
      <p className="text-[10.5px] uppercase tracking-wide text-red-300/80 font-bold mb-1">{lb}</p>
      {b}
    </div>
  </div>
);
function Fast({ onChart }) {
  const q = useRadar("sol");
  const more = useMoreRows(ROW.line, Math.max(q.d?.fast?.length || 0, q.d?.drop?.length || 0) - 6);
  const list = (l, up) =>
    !l?.length ? (
      <p className="text-[12px] text-emerald-200/50 py-2">None {up ? "rose" : "fell"} with 6+ trades and $1,500+ traded.</p>
    ) : (
      <ul className="space-y-1.5">
        {l.slice(0, 6 + more).map((x) => (
          <li key={x.a} className="flex items-center justify-between gap-2 text-[12.5px]">
            <RCoin c={x} onChart={onChart} />
            <span className={`font-black tabular-nums ${up ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(x.ch)}</span>
          </li>
        ))}
      </ul>
    );
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Two a={list(d.fast, true)} b={list(d.drop, false)} la="Rising fastest" lb="Falling fastest" />
          <Foot at={q.at}>From each coin&apos;s first to its last real pump.fun trade of the last 15 minutes; listed, scam-checked coins with 6+ trades and $1,500+ traded.</Foot>
        </>
      )}
    </Need>
  );
}
const cexRow = (x) => ({ cgId: x.id, baseToken: { address: x.id, name: x.n || x.y, symbol: x.y }, info: { imageUrl: x.i || "" }, priceUsd: x.p });
const CCoin = ({ x, onChart }) => <Coin c={cexRow(x)} onOpen={onChart ? () => onChart(cexRow(x)) : null} size="w-5 h-5" />;
function CexHour({ onChart }) {
  const q = useRadar("cex");
  const more = useMoreRows(ROW.two, Math.max(q.d?.up?.length || 0, q.d?.down?.length || 0) - 8);
  const list = (l, up) =>
    !l?.length ? (
      <p className="text-[12px] text-emerald-200/50 py-2">None right now.</p>
    ) : (
      <ul className="space-y-1.5">
        {l.slice(0, 8 + more).map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-2 text-[12.5px]">
            <CCoin x={x} onChart={onChart} />
            <span className="text-right">
              <span className={`block font-black tabular-nums ${up ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(x.h1)}</span>
              <span className="block text-[10.5px] text-emerald-200/50">{price(x.p)}</span>
            </span>
          </li>
        ))}
      </ul>
    );
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Two a={list(d.up, true)} b={list(d.down, false)} la="Up most this hour" lb="Down most this hour" />
          <Foot at={q.at}>Coins traded on Binance, OKX, Bybit, KuCoin, Gate, Bitget, MEXC and more, with $1M+ traded in 24 hours: the change over the last hour from the exchanges&apos; own prices.</Foot>
        </>
      )}
    </Need>
  );
}
function Listed({ onChart }) {
  const q = useRadar("cex");
  const n = q.d?.listed?.length ? q.d.listed.length : q.d?.young?.length || 0;
  const more = useMoreRows(ROW.table, n - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.listed?.length ? (
          !d.young?.length ? (
            <Nothing>No new pair on the exchanges we follow in the last days.</Nothing>
          ) : (
            <>
              <p className="text-[12px] text-emerald-200/60 mb-2">No exchange we follow added a new coin in the last days. The youngest coins they trade:</p>
              <Table head={[["Coin"], ["Launched", "r"], ["24h", "r"], ["Exchanges", "r"]]} min={380}>
                {d.young.slice(0, 8 + more).map((x) => (
                  <Tr key={x.id}>
                    <Td><CCoin x={x} onChart={onChart} /></Td>
                    <Td r className="text-[12px] text-emerald-200/70 whitespace-nowrap">{x.born ? agoText(x.born) : "—"}</Td>
                    <Td r>{x.h24 != null ? <Move v={x.h24} /> : "—"}</Td>
                    <Td r className="text-[12.5px]">{x.on || "—"}</Td>
                  </Tr>
                ))}
              </Table>
              <Foot at={q.at}>Launch dates from CoinPaprika and CoinGecko (else the first trading day); exchanges = how many of Binance, OKX, Bybit, KuCoin, Gate, Bitget, MEXC and the Indian ones list it.</Foot>
            </>
          )
        ) : (
          <>
            <Table head={[["Coin"], ["Where"], ["When", "r"], ["Since", "r"]]} min={380}>
              {d.listed.slice(0, 8 + more).map((x) => (
                <Tr key={`${x.id}${x.ex}`}>
                  <Td><CCoin x={x} onChart={onChart} /></Td>
                  <Td className="text-[12.5px]">{x.ex}</Td>
                  <Td r className="text-[12px] text-emerald-200/70 whitespace-nowrap">{agoText(x.t)}</Td>
                  <Td r>{x.since != null ? <Move v={x.since} /> : "—"}</Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>Pairs an exchange started trading that it never showed before (each exchange followed for 12+ hours first). &quot;Since&quot; = the price now against the first price seen.</Foot>
          </>
        )
      }
    </Need>
  );
}

/* ---------- Solana: the newest coins that are trading ---------- */
function Young({ onChart }) {
  const q = useRadar("sol");
  const more = useMoreRows(ROW.table, (q.d?.young?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.young?.length ? (
          <Nothing>No listed coin under 3 hours old traded in the last 15 minutes.</Nothing>
        ) : (
          <>
            <Table head={[["Coin"], ["Age", "r"], ["Trades", "r"], ["Buying", "r"], ["Market cap", "r"]]} min={420}>
              {d.young.slice(0, 8 + more).map((x) => (
                <Tr key={x.a}>
                  <Td><RCoin c={x} onChart={onChart} /></Td>
                  <Td r className="text-[12px] text-emerald-200/70 whitespace-nowrap">{agoText(x.born).replace(/ ago$/, "")}</Td>
                  <Td r className="font-bold">{x.n}</Td>
                  <Td r className={`font-bold ${x.share >= 50 ? "text-emerald-400" : "text-red-400"}`}>{pctPlain(x.share)}</Td>
                  <Td r className="text-[12.5px]">{usd(x.m)}</Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>Listed, scam-checked Solana coins under 3 hours old with real pump.fun trades in the last 15 minutes, busiest first. Buying = share of the money that went into buys.</Foot>
          </>
        )
      }
    </Need>
  );
}

/* ---------- funding on four exchanges ---------- */
const EXN = { l: "Lighter", b: "Binance", y: "Bybit", h: "Hyperliquid" };
const fund = (v) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(4)}%`);
function Funding() {
  const q = useRadar("funding");
  const more = useMoreRows(ROW.table, (q.d?.rows?.length || 0) - 9);
  return (
    <Need q={q}>
      {(d) =>
        !d.rows?.length ? (
          <Nothing>Lighter&apos;s funding list has none of its biggest markets right now.</Nothing>
        ) : (
          <>
            <Table head={[["Market"], ["Lighter", "r"], ["Binance", "r"], ["Bybit", "r"], ["Hyperliquid", "r"], [""]]} min={560}>
              {d.rows.slice(0, 9 + more).map((m) => {
                const vals = ["l", "b", "y", "h"].filter((k) => m[k] != null);
                const low = vals.reduce((a, k) => (a == null || m[k] < m[a] ? k : a), null);
                return (
                  <Tr key={m.s}>
                    <Td className="font-black text-white">{m.s}</Td>
                    {["l", "b", "y", "h"].map((k) => (
                      <Td key={k} r className={`text-[12px] tabular-nums whitespace-nowrap ${k === low ? "font-black text-emerald-300" : m[k] == null ? "text-emerald-200/35" : "text-white/85"}`}>
                        {k === low && <span className="mr-1 inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 align-middle" />}
                        {fund(m[k])}
                      </Td>
                    ))}
                    <Td r>
                      <span className="inline-flex gap-1">
                        <FutBtn s={m.s} side="long" />
                        <FutBtn s={m.s} side="short" />
                      </span>
                    </Td>
                  </Tr>
                );
              })}
            </Table>
            <Foot at={q.at}>Funding per 8 hours, from Lighter&apos;s own list of every exchange&apos;s current rate. Positive: long bets pay short ones; negative: shorts pay longs. Green dot = the cheapest of the four to hold a long bet now. Lighter&apos;s biggest markets by open bets; trading on Lighter is free here.</Foot>
          </>
        )
      }
    </Need>
  );
}
function FundGaps() {
  const q = useRadar("funding");
  const more = useMoreRows(ROW.table, (q.d?.gaps?.length || 0) - 7);
  return (
    <Need q={q}>
      {(d) =>
        !d.gaps?.length ? (
          <Nothing>No market has a funding rate on three exchanges right now.</Nothing>
        ) : (
          <>
            <Table head={[["Market"], ["Pays least", "r"], ["Pays most", "r"], ["Gap", "r"]]} min={420}>
              {d.gaps.slice(0, 7 + more).map((g) => (
                <Tr key={g.s}>
                  <Td className="font-black text-white">{g.s}</Td>
                  <Td r className="text-[12px] whitespace-nowrap">
                    <span className="text-emerald-300 font-bold">{fund(g.lo[1])}</span> <span className="text-emerald-200/55">{EXN[g.lo[0]]}</span>
                  </Td>
                  <Td r className="text-[12px] whitespace-nowrap">
                    <span className="text-red-300 font-bold">{fund(g.hi[1])}</span> <span className="text-emerald-200/55">{EXN[g.hi[0]]}</span>
                  </Td>
                  <Td r className="font-black text-white tabular-nums">{(g.gap * 100).toFixed(4)}%</Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>For a long bet, per 8 hours: where holding it costs least and most right now, among Lighter, Binance, Bybit and Hyperliquid (markets with 3+ of them). Rates change every hour.</Foot>
          </>
        )
      }
    </Need>
  );
}

/* ---------- the biggest options trades of the last hour (Deribit) ---------- */
const dayMon = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
function Options() {
  const q = useRadar("opts");
  const ink = useInk();
  const more = useMoreRows(ROW.table, (q.d?.top?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) => {
        const s = d.sum || {};
        const calls = s.callBuy || 0;
        const puts = s.putBuy || 0;
        const tot = calls + puts;
        return !d.top?.length ? (
          <Nothing>No BTC or ETH option traded on Deribit in the last hour.</Nothing>
        ) : (
          <>
            {tot > 0 && (
              <div className="mb-3">
                <div className="flex justify-between text-[12px] font-bold mb-1">
                  <span className="text-emerald-300">Calls bought {usd(calls)}</span>
                  <span className="text-red-300">Puts bought {usd(puts)}</span>
                </div>
                <span className="flex h-3 rounded overflow-hidden gap-[2px]" title="Money paid by buyers of calls (bets on a rise) and of puts (bets on a fall or protection), last hour">
                  <span style={{ width: `${(calls / tot) * 100}%`, background: ink.up }} />
                  <span style={{ width: `${(puts / tot) * 100}%`, background: ink.down }} />
                </span>
              </div>
            )}
            <Table head={[["Option"], ["Side"], ["Paid", "r"], ["Size", "r"], ["When", "r"]]} min={460}>
              {d.top.slice(0, 8 + more).map((t, i) => (
                <Tr key={`${t.ms}${i}`}>
                  <Td className="whitespace-nowrap">
                    <span className="font-black text-white text-[13px]">{t.coin} ${t.strike.toLocaleString("en-US")} {t.put ? "put" : "call"}</span>
                    <span className="block text-[11px] text-emerald-200/55">ends {dayMon(t.exp)}{t.blk ? " · block trade" : ""}{t.iv ? ` · IV ${t.iv}%` : ""}</span>
                  </Td>
                  <Td className={`text-[12px] font-bold ${t.side === "b" ? "text-emerald-400" : "text-red-400"}`}>{t.side === "b" ? "Bought" : "Sold"}</Td>
                  <Td r className="font-black">{usd(t.prem)}</Td>
                  <Td r className="text-[12px] text-emerald-200/70 whitespace-nowrap">{t.amt} {t.coin}</Td>
                  <Td r className="text-[12px] text-emerald-200/60 whitespace-nowrap">{agoText(t.ms)}</Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>Deribit&apos;s BTC and ETH options traded in the last hour ({d.trades.toLocaleString("en-US")} trades), biggest money paid first (fills of one order at the same moment added together). Side = what the one who started the trade did. Call = the right to buy at that price, put = to sell.</Foot>
          </>
        );
      }}
    </Need>
  );
}

/* ---------- other chains ---------- */
const chRow = (x) => ({ chainId: x.c, baseToken: { address: x.a, name: x.n || x.y, symbol: x.y }, info: { imageUrl: x.i || "" }, priceUsd: x.p });
const ChCoin = ({ x, onChart }) => <Coin c={chRow(x)} onOpen={onChart ? () => onChart(chRow(x)) : null} sub={chainName(x.c)} size="w-5 h-5" />;
function ChainMoves({ onChart }) {
  const q = useRadar("chains");
  const more = useMoreRows(ROW.two, Math.max(q.d?.up?.length || 0, q.d?.down?.length || 0) - 7);
  const list = (l, up) =>
    !l?.length ? (
      <p className="text-[12px] text-emerald-200/50 py-2">None right now.</p>
    ) : (
      <ul className="space-y-1.5">
        {l.slice(0, 7 + more).map((x) => (
          <li key={`${x.c}${x.a}`} className="flex items-center justify-between gap-2 text-[12.5px]">
            <ChCoin x={x} onChart={onChart} />
            <span className="text-right">
              <span className={`block font-black tabular-nums ${up ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(x.h1)}</span>
              <span className="block text-[10.5px] text-emerald-200/50">{price(x.p)}</span>
            </span>
          </li>
        ))}
      </ul>
    );
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Two a={list(d.up, true)} b={list(d.down, false)} la="Up most this hour" lb="Down most this hour" />
          <Foot at={q.at}>Coins on Ethereum, Base, BNB Chain, Arbitrum and 30+ other chains that passed the scam check, with $50K+ traded in 24 hours and $20K+ in their main pool: the change over the last hour in that pool.</Foot>
        </>
      )}
    </Need>
  );
}
function ChainFresh({ onChart }) {
  const q = useRadar("chains");
  const more = useMoreRows(ROW.table, (q.d?.fresh?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.fresh?.length ? (
          <Nothing>No scam-checked pool under 6 hours old has $10K+ in it right now.</Nothing>
        ) : (
          <>
            <Table head={[["Coin"], ["Age", "r"], ["In pool", "r"], ["Traded 24h", "r"], ["1h", "r"]]} min={440}>
              {d.fresh.slice(0, 8 + more).map((x) => (
                <Tr key={`${x.c}${x.a}`}>
                  <Td><ChCoin x={x} onChart={onChart} /></Td>
                  <Td r className="text-[12px] text-emerald-200/70 whitespace-nowrap">{x.t ? agoText(x.t).replace(/ ago$/, "") : "—"}</Td>
                  <Td r className="text-[12.5px]">{usd(x.l)}</Td>
                  <Td r className="text-[12.5px]">{usd(x.v)}</Td>
                  <Td r>{x.h1 != null ? <Move v={x.h1} /> : "—"}</Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>Pools that opened in the last 6 hours on every chain but Solana, that passed the scam check, with $10K+ in the pool and $10K+ traded; busiest first.</Foot>
          </>
        )
      }
    </Need>
  );
}
function ChainMood() {
  const q = useRadar("chains");
  const more = useMoreRows(ROW.bars, (q.d?.chains?.length || 0) - 9);
  return (
    <Need q={q}>
      {(d) =>
        !d.chains?.length ? (
          <Nothing>Not enough coins on any chain yet.</Nothing>
        ) : (
          <>
            <BarList items={d.chains.slice(0, 9 + more).map((x) => ({ key: x.c, name: chainName(x.c), v: x.h1, note: `${x.n} coins · ${x.up}% rising` }))} signed fmt={(v) => fmtPct(v)} />
            <Foot at={q.at}>Each chain&apos;s middle coin over the last hour, among its scam-checked coins with $20K+ traded in 24 hours (chains with 8+ such coins).</Foot>
          </>
        )
      }
    </Need>
  );
}

/* ---------- callouts ---------- */
const srcName = (s) => SOURCES[s]?.name || s;
function CallsHour({ onChart }) {
  const q = useRadar("calls");
  const more = useMoreRows(ROW.table, (q.d?.last?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.last?.length ? (
          <Nothing>No coin was called in the last hour.</Nothing>
        ) : (
          <>
            <Table head={[["Coin"], ["Called by"], ["When", "r"], ["Since", "r"]]} min={420}>
              {d.last.slice(0, 8 + more).map((x) => (
                <Tr key={`${x.s}${x.a}${x.t}`}>
                  <Td><Coin c={callRow(x)} onOpen={onChart ? () => onChart(callRow(x)) : null} sub={x.c && x.c !== "solana" ? chainName(x.c) : null} size="w-5 h-5" /></Td>
                  <Td className="text-[12px]">{srcName(x.s)}</Td>
                  <Td r className="text-[12px] text-emerald-200/60 whitespace-nowrap">{agoText(x.t)}</Td>
                  <Td r>{x.d ? <span className="text-[12px] text-emerald-200/50">Gone</span> : x.p0 > 0 && x.p > 0 ? <Move v={(x.p / x.p0 - 1) * 100} /> : "—"}</Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>Coins called in the last hour by the scanners, exchanges and people Community follows (scam-checked, $1,000+ in their pool). Since = the price now against the price at the call.</Foot>
          </>
        )
      }
    </Need>
  );
}
function CallsBest({ onChart }) {
  const q = useRadar("calls");
  const more = useMoreRows(ROW.table, (q.d?.best?.length || 0) - 8);
  return (
    <Need q={q}>
      {(d) =>
        !d.best?.length ? (
          <Nothing>No call of the last 24 hours can be priced right now.</Nothing>
        ) : (
          <>
            <Table head={[["Coin"], ["Called by"], ["Called", "r"], ["Since the call", "r"]]} min={420}>
              {d.best.slice(0, 8 + more).map((x) => (
                <Tr key={`${x.s}${x.a}${x.t}`}>
                  <Td><Coin c={callRow(x)} onOpen={onChart ? () => onChart(callRow(x)) : null} sub={x.c && x.c !== "solana" ? chainName(x.c) : null} size="w-5 h-5" /></Td>
                  <Td className="text-[12px]">{srcName(x.s)}</Td>
                  <Td r className="text-[12px] text-emerald-200/60 whitespace-nowrap">{agoText(x.t)}</Td>
                  <Td r><Move v={(x.p / x.p0 - 1) * 100} /></Td>
                </Tr>
              ))}
            </Table>
            <Foot at={q.at}>Calls of the last 24 hours that are up most right now against their price at the call. Coins that lost their market count in each source&apos;s record on Community, not here.</Foot>
          </>
        )
      }
    </Need>
  );
}

export const SET = {
  rfast: Fast,
  rcex: CexHour,
  rlisted: Listed,
  rbuys: BigBuys,
  rsells: BigSells,
  rbusy: Busy,
  rin: FlowIn,
  rout: FlowOut,
  rpress: Pressure,
  rcurve: Curves,
  rwhale: Whales,
  rtaker: Takers,
  rwalls: Walls,
  rbook: Book,
  rsessions: Sessions,
  rwild: Wild,
  rfees: Fees,
  rbtcq: BtcQueue,
  roi: OpenBets,
  rfmove: FutMoves,
  rsearch: Searched,
  rclock: Clock,
  rconv: Convert,
  rnewc: Young,
  rfund: Funding,
  rfgap: FundGaps,
  ropt: Options,
  rchup: ChainMoves,
  rchnew: ChainFresh,
  rchmood: ChainMood,
  rcall: CallsHour,
  rcbest: CallsBest,
};
