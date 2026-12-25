"use client";

// Pro Hub → Charts: a wall of up to nine live charts. Every chart has a pencil that opens a search box (any coin on
// any chain or exchange), can be moved, enlarged, given its own timeframe or removed; "Add a chart" adds one. One
// crosshair runs across all of them. What the visitor picked is kept in this browser; the candles are always fresh.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pencil, X, Maximize2, Minimize2, ChevronLeft, ChevronRight, Plus, RotateCcw, BarChart2, GitCompare } from "lucide-react";
import GridChart, { makeBus } from "./GridChart";
import CoinPicker from "./CoinPicker";
import { useCoinCandles } from "./candles";
import { useBasket, useHubFeed, useLive, slim, readSaved, save, MAJORS } from "./useHub";
import { Coin, Move, Seg, Toggle, Btn, price } from "./ui";
import { keyOf } from "../useCoinSearch";
import { watchRow } from "../browserSparklines";
import { coinChain, chainLabel } from "../chains";
import { solanaDexCoins, num } from "../hubPick";

const KEY = "pr_hub_grid_v1";
const TFS = [["1m", "1m"], ["5m", "5m"], ["15m", "15m"], ["1h", "1H"], ["4h", "4H"], ["1d", "1D"]];
const LAYOUTS = [["1", "1"], ["2", "2"], ["4", "4"], ["6", "6"], ["9", "9"]];
const TYPES = [["candles", "Candles"], ["heikin", "Heikin Ashi"], ["line", "Line"], ["area", "Area"]];
const EXTRAS = [["ema", "EMA 9/21/50"], ["bands", "Bollinger"], ["vwap", "VWAP"], ["volume", "Volume"], ["rsi", "RSI"]];
const START = { n: 4, tf: "15m", type: "candles", scale: "auto", link: true, show: { volume: true, ema: false }, charts: MAJORS.slice(0, 4).map((c) => ({ c })) };

export default function ChartWall({ coins, watchlist, onChart }) {
  const [st, setSt] = useState(START);
  const [ready, setReady] = useState(false);
  const [big, setBig] = useState(null); // chart shown alone
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const v = readSaved(KEY, null);
    if (v?.charts?.length) setSt({ ...START, ...v, show: { ...START.show, ...v.show }, charts: v.charts.filter((x) => x?.c?.baseToken?.address) });
    setReady(true);
  }, []);
  const set = useCallback((patch) => {
    setSt((s) => {
      const next = { ...s, ...(typeof patch === "function" ? patch(s) : patch) };
      save(KEY, { ...next, charts: next.charts.map((x) => ({ ...x, c: slim(x.c) })) });
      return next;
    });
  }, []);
  const [more, setMore] = useState(false); // phones: chart type, scale and indicators open on demand
  const bus = useMemo(() => (st.link ? makeBus() : null), [st.link]);
  const shown = st.charts.slice(0, st.n);
  const byKey = useMemo(() => new Map(coins.map((c) => [keyOf(c), c])), [coins]);
  // the page's own row when it has one (it carries the live price), else the saved coin
  const rowOf = (c) => byKey.get(keyOf(c)) || c;
  const rows = shown.map((x) => rowOf(x.c));
  useHubFeed(rows);

  const sets = useMemo(() => {
    const sol = solanaDexCoins(coins).filter((c) => num(c.liquidity?.usd) >= 20000 || c.onCurve);
    const by = (f, l = sol) => [...l].filter((c) => f(c) != null).sort((a, b) => f(b) - f(a)).slice(0, 9);
    const mine = coins.filter((c) => (watchlist?.has ? watchlist.has(c.baseToken?.address) : (watchlist || []).includes?.(c.baseToken?.address))).slice(0, 9);
    return [
      ["Majors", MAJORS],
      ["Busiest on Solana", by((c) => num(c.volume?.h24))],
      ["Top gainers", by((c) => num(c.priceChange?.h24), sol.filter((c) => num(c.volume?.h24) >= 20000))],
      ["Movers this hour", by((c) => num(c.priceChange?.h1), sol.filter((c) => num(c.volume?.h24) >= 20000))],
      ["My watchlist", mine],
    ].filter((x) => x[1].length >= 2);
  }, [coins, watchlist]);

  const put = (i, patch) => set((s) => ({ charts: s.charts.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));
  const swap = (i, j) => set((s) => {
    const a = [...s.charts];
    [a[i], a[j]] = [a[j], a[i]];
    return { charts: a };
  });
  const remove = (i) => {
    setBig(null);
    set((s) => ({ charts: s.charts.filter((_, k) => k !== i) }));
  };
  const add = (c) => {
    setAdding(false);
    set((s) => {
      const charts = [...s.charts.slice(0, s.n), { c: slim(c) }];
      return { charts, n: [1, 2, 4, 6, 9].find((k) => k >= charts.length) || 9 };
    });
  };
  const cols = big != null || st.n === 1 ? "grid-cols-1" : st.n <= 4 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3";
  const height = big != null || st.n === 1 ? 460 : st.n <= 4 ? 300 : 230;
  if (!ready) return null;

  return (
    <div className="space-y-2.5">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-2.5 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="sm:hidden order-last"><Toggle on={more} onClick={() => setMore(!more)}>{more ? "Fewer options" : "More options"}</Toggle></span>
          <Seg label="Timeframe of every chart" value={st.tf} options={TFS} onChange={(tf) => set((s) => ({ tf, charts: s.charts.map((x) => ({ ...x, tf: undefined })) }))} />
          <Seg label="Charts on the wall" value={String(st.n)} options={LAYOUTS} onChange={(n) => (setBig(null), set({ n: Number(n) }))} />
          <span className={more ? "contents" : "hidden sm:contents"}>
            <Seg label="Chart type" value={st.type} options={TYPES} onChange={(type) => set({ type })} />
            <Seg label="Price scale" value={st.scale} options={[["auto", "Price"], ["log", "Log"], ["pct", "%"]]} onChange={(scale) => set({ scale })} />
          </span>
        </div>
        <div className={`${more ? "flex" : "hidden sm:flex"} flex-wrap items-center gap-1.5`}>
          {EXTRAS.map(([id, label]) => (
            <Toggle key={id} on={Boolean(st.show[id])} onClick={() => set((s) => ({ show: { ...s.show, [id]: !s.show[id] } }))}>
              {label}
            </Toggle>
          ))}
          <Toggle on={st.link} title="Point at one chart and every chart shows the same moment" onClick={() => set({ link: !st.link })}>
            Linked crosshair
          </Toggle>
          <span className="mx-1 h-4 w-px bg-emerald-900/70 hidden sm:block" />
          <span className="text-[12px] text-emerald-200/55">Fill with</span>
          {sets.map(([name, list]) => (
            <Btn key={name} onClick={() => (setBig(null), set((s) => ({ charts: list.slice(0, 9).map((c) => ({ c: slim(c) })), n: Math.max(2, s.n) })))}>
              {name}
            </Btn>
          ))}
          <Btn title="Back to the first layout" onClick={() => (setBig(null), set(START))}>
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </Btn>
        </div>
      </div>

      <div className={`grid gap-2.5 ${cols}`}>
        {shown.map((x, i) =>
          big != null && big !== i ? null : (
            <WallCard
              key={`${keyOf(x.c)}:${i}`}
              coin={rows[i]}
              tf={x.tf || st.tf}
              own={Boolean(x.tf)}
              st={st}
              bus={bus}
              height={height}
              coins={coins}
              big={big === i}
              first={i === 0}
              last={i === shown.length - 1}
              onTf={(tf) => put(i, { tf: tf === st.tf ? undefined : tf })}
              onCoin={(c) => put(i, { c: slim(c) })}
              onBig={() => setBig(big === i ? null : i)}
              onLeft={() => swap(i, i - 1)}
              onRight={() => swap(i, i + 1)}
              onRemove={shown.length > 1 ? () => remove(i) : null}
              onOpen={onChart}
            />
          )
        )}
        {big == null && shown.length < 9 && (
          <div className="col-span-full flex min-h-[64px] items-center justify-center rounded-2xl border border-dashed border-emerald-800/70 bg-[#06100b] p-2.5">
            {adding ? (
              <div className="w-full max-w-sm">
                <CoinPicker auto coins={coins} onPick={add} onClose={() => setAdding(false)} />
              </div>
            ) : (
              <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-black text-emerald-300 hover:text-white">
                <Plus className="w-4 h-4" /> Add a chart
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const Icon = ({ onClick, title, children, on }) => (
  <button type="button" title={title} aria-label={title} onClick={onClick} className={`p-1.5 rounded-md hover:bg-emerald-500/15 hover:text-white ${on ? "text-emerald-300" : "text-emerald-200/60"}`}>
    {children}
  </button>
);

function WallCard({ coin, tf, own, st, bus, height, coins, big, first, last, onTf, onCoin, onBig, onLeft, onRight, onRemove, onOpen }) {
  const [editing, setEditing] = useState(false);
  const addr = coin.baseToken.address;
  const { candles, loading, tf: shownTf } = useCoinCandles(coin, tf);
  const live = useLive(addr);
  const basket = useBasket();
  const box = useRef(null);
  useEffect(() => watchRow(box.current), [addr]);
  const chain = coinChain(coin);
  const now = live?.p || num(coin.priceUsd) || candles[candles.length - 1]?.close;
  const h24 = live?.h24 ?? num(coin.priceChange?.h24);
  return (
    <div ref={box} data-addr={addr} data-wall={coin.baseToken.symbol} className="min-w-0 rounded-2xl border border-emerald-900/60 bg-[#08130e] overflow-visible">
      <div className="flex items-center gap-2 px-2.5 pt-2 pb-1.5">
        {editing ? (
          <CoinPicker
            auto
            coins={coins}
            placeholder={`Change ${coin.baseToken.symbol} to…`}
            onPick={(c) => {
              setEditing(false);
              onCoin(c);
            }}
            onClose={() => setEditing(false)}
          />
        ) : (
          <>
            <Coin c={coin} onOpen={onOpen} sub={chain && chain !== "solana" ? chainLabel(chain) : undefined} />
            <Icon title="Change this chart's coin" onClick={() => setEditing(true)}>
              <Pencil className="w-3.5 h-3.5" />
            </Icon>
            <div className="ml-auto text-right leading-tight shrink-0">
              <div data-px className="text-[13px] font-black text-white tabular-nums">{price(now)}</div>
              <Move v={h24} className="text-[11.5px]" />
            </div>
          </>
        )}
      </div>
      <div className="flex items-center gap-0.5 px-2 pb-1 text-[11px]">
        {TFS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tf === id} onClick={() => onTf(id)} className={`px-1.5 py-0.5 rounded font-bold ${tf === id ? `text-emerald-300 ${own ? "underline underline-offset-4" : ""} bg-emerald-500/10` : "text-emerald-200/45 hover:text-white"}`}>
            {label}
          </button>
        ))}
        <span className="ml-auto flex items-center">
          <Icon title={basket.inIt(coin) ? "Already in the comparison below" : basket.full ? "The comparison is full (6 coins)" : "Add to the comparison below"} on={basket.inIt(coin)} onClick={() => basket.add(coin)}>
            <GitCompare className="w-3.5 h-3.5" />
          </Icon>
          {!first && !big && (
            <Icon title="Move left" onClick={onLeft}>
              <ChevronLeft className="w-3.5 h-3.5" />
            </Icon>
          )}
          {!last && !big && (
            <Icon title="Move right" onClick={onRight}>
              <ChevronRight className="w-3.5 h-3.5" />
            </Icon>
          )}
          <Icon title={big ? "Back to the wall" : "Show this chart large"} onClick={onBig}>
            {big ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </Icon>
          <Icon title="Open the coin's page" onClick={() => onOpen?.(coin)}>
            <BarChart2 className="w-3.5 h-3.5" />
          </Icon>
          {onRemove && (
            <Icon title="Remove this chart" onClick={onRemove}>
              <X className="w-3.5 h-3.5" />
            </Icon>
          )}
        </span>
      </div>
      <div className="relative" style={{ height }}>
        {candles.length > 0 ? (
          <GridChart candles={candles} height={height} type={st.type} show={st.show} scale={st.scale} bus={bus} />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-[12px] font-bold text-emerald-200/45">{loading ? "Loading real candles…" : "No candles for this coin at this timeframe yet"}</div>
        )}
      </div>
      {candles.length > 0 && shownTf !== tf && <p className="px-2.5 pb-1.5 text-[11px] text-amber-200/80">Too few {tf} candles yet: showing {shownTf}.</p>}
    </div>
  );
}
