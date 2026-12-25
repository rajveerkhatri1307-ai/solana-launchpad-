"use client";

// Chart Lab, "Test" tools: build a strategy without code and test it honestly (on this chart, on its later part, against
// luck, and on every big coin's years of daily candles), practise on hidden candles, the range ahead, and the hours and
// weekdays a coin moves.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Pause, Play, Plus, SkipBack, SkipForward, X } from "lucide-react";
import { BarList, LineChart } from "../vizKit";
import { Btn, Coin, Seg } from "../hub/ui";
import * as E from "./engine";
import { cleanStrategy, strategyText } from "./actions";
import { seasonality } from "./patterns";
import { fp, Head, inputCls, Need, Note, pc, Row, Tile, tone, when } from "./parts";

/* ---------- the strategy builder ---------- */
const A_SIDE = Object.keys(E.PARTS).filter((k) => k !== "num");
const sel = "bg-[#040a07] border border-emerald-900/70 rounded-lg px-1.5 py-1.5 text-[12.5px] text-white outline-none focus:border-emerald-400 min-w-0 max-w-full";
const tiny = `${sel} w-14 text-right tabular-nums`;

function Num({ v, onChange, label, cls = tiny }) {
  const [t, setT] = useState(String(v ?? ""));
  useEffect(() => {
    if (Number(t) !== Number(v)) setT(String(v ?? ""));
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      value={t}
      inputMode="decimal"
      aria-label={label}
      className={cls}
      onChange={(e) => {
        const x = e.target.value.replace(/[^0-9.\-]/g, "");
        setT(x);
        if (x !== "" && Number.isFinite(Number(x))) onChange(Number(x));
      }}
    />
  );
}
function Part({ p, first, onChange }) {
  const info = E.PARTS[p.k];
  return (
    <span className="inline-flex items-center gap-1 min-w-0">
      <select value={p.k} aria-label={first ? "What to look at" : "Compared with"} className={sel} onChange={(e) => onChange(e.target.value === "num" ? { k: "num", v: 50 } : { k: e.target.value, ...(E.PARTS[e.target.value].n ? { n: E.PARTS[e.target.value].n } : {}) })}>
        {(first ? A_SIDE : Object.keys(E.PARTS)).map((k) => (
          <option key={k} value={k}>{E.PARTS[k].name}</option>
        ))}
      </select>
      {info.n && <Num v={p.n ?? info.n} label={`${info.name}: how many candles`} onChange={(n) => n >= 1 && onChange({ ...p, n: Math.min(400, Math.round(n)) })} />}
      {p.k === "num" && <Num v={p.v} label="The number" cls={`${sel} w-20 text-right tabular-nums`} onChange={(v) => onChange({ k: "num", v })} />}
    </span>
  );
}
function Rules({ list, onChange, join, empty }) {
  const set = (i, r) => onChange(list.map((x, k) => (k === i ? r : x)));
  return (
    <div className="space-y-1.5">
      {list.map((r, i) => (
        <div key={i} className="rounded-xl border border-emerald-900/60 p-2">
          {i > 0 && <p className="mb-1 text-[11px] font-black text-emerald-300">{join}</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            <Part first p={r.a} onChange={(a) => set(i, { ...r, a })} />
            <select value={r.op} aria-label="How they compare" className={sel} onChange={(e) => set(i, { ...r, op: e.target.value })}>
              {Object.entries(E.OPS).map(([k, t]) => (
                <option key={k} value={k}>{t}</option>
              ))}
            </select>
            <Part p={r.b} onChange={(b) => set(i, { ...r, b })} />
            <button type="button" onClick={() => onChange(list.filter((_, k) => k !== i))} aria-label="Remove this rule" className="ml-auto text-emerald-200/50 hover:text-red-300">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ))}
      {!list.length && <p className="text-[12px] text-emerald-200/50">{empty}</p>}
      {list.length < 4 && (
        <button type="button" onClick={() => onChange([...list, { a: { k: "rsi", n: 14 }, op: "below", b: { k: "num", v: 30 } }])} className="inline-flex items-center gap-1 text-[12px] font-bold text-emerald-300 hover:text-white">
          <Plus className="w-3.5 h-3.5" /> Add a rule
        </button>
      )}
    </div>
  );
}

const MINE = "pr_lab_strats_v1";
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(MINE) || "[]").map((x) => ({ name: String(x.name).slice(0, 40), s: cleanStrategy(x.s) })).filter((x) => x.s);
  } catch {
    return [];
  }
};

export function useStrategy() {
  const [s, setS] = useState(() => ({ ...E.READY[0].s, fee: 0.1 }));
  return [s, setS];
}
/** The strategy's results on these candles (null while it has no rule or too few candles). */
export const runOn = (c, s) => (s.in.length ? E.runStrategy(c, s) : null);

export function StrategyTool({ c, step, sym, s, setS, res, jump, more, loadingMore }) {
  const [mine, setMine] = useState([]);
  const [name, setName] = useState("");
  useEffect(() => setMine(read()), []);
  const save = (l) => {
    setMine(l);
    try {
      localStorage.setItem(MINE, JSON.stringify(l.slice(0, 20)));
    } catch {}
  };
  const set = (x) => setS((v) => ({ ...v, ...x }));
  const cut = Math.floor(c.length * 0.7);
  const halves = useMemo(() => (res && c.length >= 200 ? [E.runStrategy(c, s, 0, cut), E.runStrategy(c, s, cut, c.length)] : null), [c, s, res, cut]);
  const lk = useMemo(() => (res ? E.luck(c, s, res) : null), [c, s, res]);
  const curve = useMemo(() => {
    if (!res) return null;
    const thin = Math.max(1, Math.floor(res.curve.length / 400));
    const at = (i) => i % thin === 0 || i === res.curve.length - 1;
    const first = c[Math.max(1, c.length - res.curve.length)].open;
    return [
      { name: "Strategy", points: res.curve.filter((_, i) => at(i)).map((p) => ({ t: p.t * 1000, v: (p.v - 1) * 100 })), color: "#5b8def" },
      { name: `Just holding ${sym}`, points: c.slice(-res.curve.length).filter((_, i) => at(i)).map((b) => ({ t: b.time * 1000, v: (b.close / first - 1) * 100 })), color: "#9ca3af", dash: true },
    ];
  }, [res, c, sym]);
  const n = res?.trades.length || 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {E.READY.map((r) => (
          <Btn key={r.id} onClick={() => setS({ out: [], ...r.s, fee: s.fee })} title={strategyText({ out: [], ...r.s })}>{r.name}</Btn>
        ))}
        {mine.map((r) => (
          <span key={r.name} className="inline-flex items-center rounded-lg border border-emerald-500/50 bg-emerald-500/10">
            <button type="button" onClick={() => setS({ out: [], ...r.s, fee: s.fee })} className="pl-2.5 py-1 text-[12px] font-bold text-emerald-200 hover:text-white">{r.name}</button>
            <button type="button" onClick={() => save(mine.filter((x) => x !== r))} aria-label={`Forget ${r.name}`} className="px-1.5 text-emerald-200/50 hover:text-red-300"><X className="w-3.5 h-3.5" /></button>
          </span>
        ))}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Head>Get in when</Head>
          <Seg value={s.side} options={[["long", "Buy"], ["short", "Short"]]} onChange={(side) => set({ side })} label="Buy or short" />
        </div>
        <Rules list={s.in} onChange={(l) => set({ in: l })} join="and" empty="Add at least one rule." />
        <Head>Get out when</Head>
        <Rules list={s.out} onChange={(l) => set({ out: l })} join="or" empty="No rule: only the exits below." />
        <div className="grid grid-cols-2 sm:grid-cols-5 xl:grid-cols-2 2xl:grid-cols-3 gap-2">
          {[["stop", "Stop loss %"], ["take", "Target %"], ["trail", "Trailing stop %"], ["hold", "At most, candles"], ["fee", "Fee per side %"]].map(([k, l]) => (
            <label key={k} className="text-[11.5px] text-emerald-200/60">
              {l}
              <input value={s[k] ?? ""} inputMode="decimal" placeholder="none" onChange={(e) => set({ [k]: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value.replace(/[^0-9.]/g, "")) || 0) })} className={`${inputCls} mt-0.5 text-right tabular-nums`} />
            </label>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="Name it to keep it" aria-label="Name for this strategy" className={inputCls} />
          <Btn disabled={!name.trim() || !s.in.length} onClick={() => (save([{ name: name.trim(), s }, ...mine.filter((x) => x.name !== name.trim())]), setName(""))}>Keep</Btn>
        </div>
      </div>

      {!res ? (
        <Note>{s.in.length ? `Needs at least 30 candles (${c.length} so far).` : "Add a rule to see the result."}</Note>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            <Tile l={`Strategy, after fees`} v={pc(res.total)} cls={tone(res.total)} sub={`Holding ${sym}: ${pc(res.hold)}`} />
            <Tile l="Trades" v={n} sub={n ? `${Math.round(res.winRate)}% won, in a trade ${Math.round(res.busy)}% of the time` : "none on this chart"} />
            <Tile l="Deepest fall" v={res.dd ? `-${res.dd.toFixed(1)}%` : "0%"} cls="text-red-300" sub="from its best point" />
            <Tile l="Average win / loss" v={`${pc(res.avgWin)} / ${pc(res.avgLoss)}`} sub={res.factor != null ? `won ${res.factor.toFixed(2)} for every 1 lost` : "\u00a0"} />
          </div>
          {curve && <LineChart series={curve} height={170} fmt={(v) => pc(v, 0)} fmtT={(t) => when(t / 1000, 86400).replace(/,? \d{4}$/, "")} label="The strategy's result beside just holding the coin" refs={[]} />}

          <div>
            <Head>Is it real, or luck?</Head>
            {n < 10 && <p className="text-[12.5px] text-amber-200 py-1">Only {n} trades: far too few to judge. Load more history or test it on every big coin below.</p>}
            {lk && (
              <Row l="Better than random entries">
                <b className={lk.beats >= 90 ? "text-emerald-300" : "text-white"}>{Math.round(lk.beats)}%</b> of {lk.runs} tries
              </Row>
            )}
            {halves?.every(Boolean) && (
              <>
                <Row l="First 70% of the candles">{pc(halves[0].total)} <span className="text-emerald-200/50">(holding {pc(halves[0].hold)})</span></Row>
                <Row l="Last 30%, as if unseen">{pc(halves[1].total)} <span className="text-emerald-200/50">(holding {pc(halves[1].hold)})</span></Row>
              </>
            )}
            <Note>Random entries: the same number of trades, each held as long, entered at random moments of these candles. Under 90% it could well be luck. A strategy tuned until it looks good on one chart usually fails on the next.</Note>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {more && <Btn onClick={more} disabled={loadingMore}>{loadingMore ? "Loading older candles…" : "Test on more history"}</Btn>}
            <span className="text-[12px] text-emerald-200/55">{c.length.toLocaleString()} candles since {when(c[0].time, 86400)}</span>
          </div>
          <EveryCoin s={s} />
          {(res.open || n > 0) && (
            <div>
              <Head right="newest first">Every trade</Head>
              <div className="max-h-56 overflow-y-auto pr-1">
                {res.open && <Row l={`Open since ${when(res.open.t0, step)}`}><span className={tone(res.open.ret)}>{pc(res.open.ret, 2)}</span></Row>}
                {[...res.trades].reverse().slice(0, 60).map((t) => (
                  <Row key={t.t0} l={`${when(t.t0, step)} → ${when(t.t1, step)}`} onClick={() => jump(t.t0, t.t1)}>
                    <span className="text-emerald-200/45 mr-2">{{ rule: "rule", stop: "stop", target: "target" }[t.why]}</span>
                    <span className={tone(t.ret)}>{pc(t.ret, 2)}</span>
                  </Row>
                ))}
              </div>
            </div>
          )}
          <Note>Rules are read when a candle closes and the order fills at the next candle&apos;s open, like a person could trade. If a candle touches the stop and the target, the stop counts. Past results don&apos;t promise future ones.</Note>
        </div>
      )}
    </div>
  );
}

/** The same rules on years of daily candles of every big coin (the server's market brain). */
function EveryCoin({ s }) {
  const [st, setSt] = useState({});
  const key = JSON.stringify(s);
  useEffect(() => setSt({}), [key]);
  const go = async () => {
    setSt({ busy: true });
    const j = await fetch("/api/lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "test", s }) }).then((r) => r.json()).catch(() => null);
    setSt(j?.coins ? { d: j } : { err: j?.error || "The test didn't answer. Please try again." });
  };
  const d = st.d;
  const C = ({ x }) => (
    <Row l={<Coin c={{ baseToken: { address: x.id, symbol: x.sym, name: x.name }, info: { imageUrl: x.img } }} size="w-5 h-5" sub={`${x.n} trades in ${x.years.toFixed(1)} years`} />}>
      <span className={`font-bold ${tone(x.total)}`}>{pc(x.total, 0)}</span>
      <span className="block text-[11px] text-emerald-200/50">holding {pc(x.hold, 0)}</span>
    </Row>
  );
  return (
    <div className="rounded-xl border border-emerald-900/60 p-3">
      <Head>Test it on every big coin</Head>
      <p className="mt-1 text-[12.5px] leading-snug text-emerald-100/80">Runs these rules on years of daily candles of the biggest coins, all at once. An idea that only works on one chart is usually luck.</p>
      <div className="mt-2">
        <Btn strong onClick={go} disabled={st.busy || !s.in.length}>{st.busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Testing years of candles…</> : "Test on every big coin"}</Btn>
      </div>
      {st.err && <p className="mt-2 text-[12.5px] text-amber-200">{st.err}</p>}
      {d && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            <Tile l="Coins where it beat holding" v={`${d.beat} of ${d.coins}`} cls={d.beat > d.coins / 2 ? "text-emerald-300" : "text-red-300"} />
            <Tile l="Coins where it made money" v={`${d.won} of ${d.coins}`} />
            <Tile l="Middle coin's result" v={pc(d.mid, 0)} cls={tone(d.mid)} sub={`holding: ${pc(d.midHold, 0)}`} />
            <Tile l="Average trade" v={pc(d.trade, 2)} cls={tone(d.trade)} sub={`${d.trades.toLocaleString()} trades, ${Math.round(d.winRate || 0)}% won`} />
          </div>
          {d.random != null && (
            <p className="text-[12.5px] leading-snug text-emerald-100/85">
              Trades of the same length at random moments of the same coins made {pc(d.random, 2)} on average, so these rules {Math.abs(d.trade - d.random) < 0.15 ? "added nothing" : d.trade > d.random ? <>added <b className="text-emerald-300">{pc(d.trade - d.random, 2)}</b> a trade</> : <>cost <b className="text-red-300">{pc(d.trade - d.random, 2)}</b> a trade</>}.
            </p>
          )}
          {d.years?.length > 1 && (
            <div>
              <Head right="average trade that year">Year by year</Head>
              <div className="mt-2">
                <BarList items={d.years.map((y) => ({ key: y.y, name: String(y.y), v: y.avg, note: `${y.n} trades` }))} fmt={(v) => pc(v, 1)} signed />
              </div>
            </div>
          )}
          {d.now.length > 0 && (
            <div>
              <Head right="on the last finished day">Coins that meet your rules now</Head>
              {d.now.map((x) => <C key={x.id} x={x} />)}
              {d.nowMore > 0 && <Note>And {d.nowMore} more.</Note>}
            </div>
          )}
          <details>
            <summary className="cursor-pointer text-[12.5px] font-bold text-emerald-300">Best and worst coins</summary>
            {d.best.map((x) => <C key={x.id} x={x} />)}
            <div className="h-2" />
            {d.worst.map((x) => <C key={x.id} x={x} />)}
          </details>
          <Note>Daily candles since {d.since}, {d.days.toLocaleString()} days in all, bought and sold at the day&apos;s last price, {s.fee || 0}% fee per side.{d.idle > 0 ? ` The rules never came true on ${d.idle} more coins.` : ""} These are today&apos;s big coins, the ones that survived, so real results would have been worse than this.</Note>
        </div>
      )}
    </div>
  );
}

/* ---------- replay ---------- */
const PAPER = 1000;
export function ReplayTool({ full, at, step, replay, setReplay, back, setBack, start, go, paper, openPaper, closePaper, pnl }) {
  const max = Math.max(10, full.length - 20);
  if (!replay)
    return (
      <div className="space-y-3">
        <p className="text-[12.5px] leading-snug text-emerald-100/80">While it runs, every other tool sees only the replayed candles too, so nothing gives the future away.</p>
        <label className="block text-[12px] text-emerald-200/60">
          Start {Math.min(back, max)} candles back
          <input type="range" min={10} max={max} value={Math.min(back, max)} onChange={(e) => setBack(Number(e.target.value))} className="w-full accent-emerald-400" />
        </label>
        <button type="button" disabled={full.length < 30} onClick={() => start()} className="w-full py-2 rounded-xl bg-emerald-500 text-black text-[13px] font-black disabled:opacity-40">
          {full.length < 30 ? `Needs 30 real candles (${full.length} so far)` : "Start the replay"}
        </button>
      </div>
    );
  const end = at >= full.length - 1;
  const total = paper.trades.reduce((a, t) => a + t.pnl, 0);
  const ctl = "p-2 rounded-lg border border-emerald-900/70 text-emerald-200 hover:text-white disabled:opacity-40";
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5">
        <button type="button" title="Back one candle" onClick={() => go(-1)} className={ctl}><SkipBack className="w-4 h-4" /></button>
        <button type="button" title={replay.playing ? "Pause" : "Play"} disabled={end} onClick={() => setReplay((r) => ({ ...r, playing: !r.playing }))} className="p-2 rounded-lg bg-emerald-500 text-black disabled:opacity-40">{replay.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</button>
        <button type="button" title="Next candle" disabled={end} onClick={() => go(1)} className={ctl}><SkipForward className="w-4 h-4" /></button>
        <Seg value={replay.speed} options={[[1, "1×"], [2, "2×"], [3, "5×"]]} onChange={(speed) => setReplay((r) => ({ ...r, speed }))} label="Speed" />
        <span className="ml-auto"><Btn onClick={() => setReplay(null)}>Exit</Btn></span>
      </div>
      <div className="h-1.5 rounded-full bg-emerald-950 overflow-hidden"><div className="h-full bg-emerald-400" style={{ width: `${((at + 1) / full.length) * 100}%` }} /></div>
      <div className="flex items-center justify-between text-[12px] text-emerald-200/60">
        <span>{when(full[at].time, step)}</span>
        <span>{full.length - 1 - at} still hidden</span>
      </div>
      <div className="rounded-xl border border-emerald-900/60 p-3 space-y-2">
        <Head right={fp(full[at].close)}>Practice trade, ${PAPER} each</Head>
        {!paper.pos ? (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => openPaper("long")} className="py-2 rounded-xl text-[13px] font-black text-white" style={{ background: "#16c784" }}>Buy (long)</button>
            <button type="button" onClick={() => openPaper("short")} className="py-2 rounded-xl text-[13px] font-black text-white" style={{ background: "#ea3943" }}>Sell (short)</button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[13px]">
            <span className="text-emerald-100">{paper.pos.side === "long" ? "Long" : "Short"} from {fp(paper.pos.entry)}</span>
            <span className={`font-black tabular-nums ${tone(pnl)}`}>{pc(pnl, 2)}</span>
            <span className="ml-auto"><Btn strong onClick={closePaper}>Close</Btn></span>
          </div>
        )}
        {paper.trades.length > 0 && (
          <>
            <Row l={`${paper.trades.length} trades, ${Math.round((paper.trades.filter((t) => t.pnl > 0).length / paper.trades.length) * 100)}% won`}>
              <b className={tone(total)}>{total >= 0 ? "+" : "-"}${Math.abs(total).toFixed(2)}</b>
            </Row>
            <div className="max-h-40 overflow-y-auto">
              {[...paper.trades].reverse().map((t, i) => (
                <Row key={i} l={`${t.side === "long" ? "Long" : "Short"} ${fp(t.entry)} → ${fp(t.exit)}, ${t.bars} candles`}>
                  <span className={tone(t.ret)}>{pc(t.ret, 2)}</span>
                </Row>
              ))}
            </div>
          </>
        )}
      </div>
      <Note>Real past candles only. Practice: no money moves. 0.25% is counted going in and out.</Note>
    </div>
  );
}

/* ---------- guess the next move ---------- */
const GKEY = "pr_lab_guess_v1";
const SHOW = 60;
const NEXT = 10;
/** A real moment of this chart with its date hidden: up or down over the next ten candles? */
export function GuessTool({ c, step }) {
  const [score, setScore] = useState({ n: 0, won: 0, run: 0, best: 0 });
  const [i, setI] = useState(0);
  const [pick, setPick] = useState(null);
  const from = useRef("");
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(GKEY) || "null");
      if (s?.n >= 0) setScore(s);
    } catch {}
  }, []);
  const room = c.length - SHOW - NEXT;
  const deal = () => {
    setPick(null);
    setI(SHOW + Math.floor(Math.random() * room));
  };
  const key = `${c[0]?.time}:${step}`;
  useEffect(() => {
    if (room > 20 && from.current !== key) {
      from.current = key;
      deal();
    }
  }, [key, room]); // eslint-disable-line react-hooks/exhaustive-deps
  if (room <= 20 || !i || i + NEXT >= c.length) return <Need n={100} have={c.length} />;
  const seen = c.slice(i - SHOW, i + 1 + (pick ? NEXT : 0));
  const now = c[i].close;
  const move = (c[i + NEXT].close / now - 1) * 100;
  const right = pick && (pick === "up" ? move > 0 : move < 0);
  const guess = (g) => {
    if (pick) return;
    setPick(g);
    const ok = g === "up" ? move > 0 : move < 0;
    setScore((v) => {
      const run = ok ? v.run + 1 : 0;
      const s = { n: v.n + 1, won: v.won + (ok ? 1 : 0), run, best: Math.max(v.best, run) };
      try {
        localStorage.setItem(GKEY, JSON.stringify(s));
      } catch {}
      return s;
    });
  };
  const hi = Math.max(...seen.map((b) => b.high));
  const lo = Math.min(...seen.map((b) => b.low));
  const W = 340;
  const H = 180;
  const n = SHOW + 1 + NEXT;
  const y = (p) => 8 + ((hi - p) / (hi - lo || 1)) * (H - 16);
  const w = W / n;
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] leading-snug text-emerald-100/80">Will the price be higher or lower {NEXT} candles later?</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#040a07]" role="img" aria-label={`${SHOW} real candles, the next ${NEXT} ${pick ? "shown" : "hidden"}`}>
        {!pick && <rect x={(SHOW + 1) * w} y={0} width={NEXT * w} height={H} fill="rgba(91,141,239,0.12)" />}
        {!pick && <text x={(SHOW + 1 + NEXT / 2) * w} y={H / 2 + 6} textAnchor="middle" fontSize="20" fontWeight="800" fill="#5b8def">?</text>}
        {pick && <line x1={(SHOW + 1) * w} x2={(SHOW + 1) * w} y1={0} y2={H} stroke="rgba(148,163,184,0.5)" strokeDasharray="4 4" />}
        {pick && <line x1={0} x2={W} y1={y(now)} y2={y(now)} stroke="rgba(148,163,184,0.5)" strokeDasharray="2 4" />}
        {seen.map((b, k) => {
          const up = b.close >= b.open;
          const col = up ? "#0ecb81" : "#f6465d";
          return (
            <g key={b.time}>
              <line x1={(k + 0.5) * w} x2={(k + 0.5) * w} y1={y(b.high)} y2={y(b.low)} stroke={col} strokeWidth="1" />
              <rect x={k * w + w * 0.18} width={w * 0.64} y={y(Math.max(b.open, b.close))} height={Math.max(1, y(Math.min(b.open, b.close)) - y(Math.max(b.open, b.close)))} fill={col} />
            </g>
          );
        })}
      </svg>
      {!pick ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => guess("up")} className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[13.5px] font-black text-white" style={{ background: "#16c784" }}><ArrowUp className="w-4 h-4" /> Higher</button>
          <button type="button" onClick={() => guess("down")} className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[13.5px] font-black text-white" style={{ background: "#ea3943" }}><ArrowDown className="w-4 h-4" /> Lower</button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#040a07] px-3 py-2">
          <p className="text-[13px] text-white">
            <b className={right ? "text-emerald-300" : "text-red-300"}>{right ? "Right." : "Not this time."}</b> It went {pc(move, 2)}, from {when(c[i].time, step)}.
          </p>
          <Btn strong onClick={deal}>Next one</Btn>
        </div>
      )}
      <div className="grid grid-cols-3 gap-1.5">
        <Tile l="Your score" v={score.n ? `${score.won} of ${score.n}` : "—"} sub={score.n ? `${Math.round((score.won / score.n) * 100)}% right` : "make a guess"} />
        <Tile l="A coin toss" v="50%" sub="on average" />
        <Tile l="Best run" v={score.best} sub={`now ${score.run}`} />
      </div>
      <Note>After 50 guesses, anything between 36% and 64% can be pure luck. Most people land there, which says a lot about guessing short moves.</Note>
    </div>
  );
}

/* ---------- the range ahead ---------- */
export function AheadTool({ c, step }) {
  const a = useMemo(() => E.rangeAhead(c), [c]);
  if (!a) return <Need n={150} have={c.length} />;
  const span = (h) => {
    const s = h * step;
    return s >= 86400 * 2 ? `${Math.round(s / 86400)} days` : s >= 7200 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 60)} minutes`;
  };
  const weak = a.rows.filter((r) => r.held < 72);
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] leading-snug text-emerald-100/80">From this chart's own moves, widened or narrowed to how wild it is now ({a.wild >= 1.25 ? "wilder than usual" : a.wild <= 0.8 ? "calmer than usual" : "about normal"}).</p>
      {a.rows.map((r) => (
        <div key={r.h} className="rounded-xl bg-[#040a07] px-3 py-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-black text-white">In {r.h} candles</span>
            <span className="text-[11.5px] text-emerald-200/55">about {span(r.h)}</span>
          </div>
          <Row l="8 in 10 cases">{fp(r.q[0])} – {fp(r.q[3])}</Row>
          <Row l="Half of the cases">{fp(r.q[1])} – {fp(r.q[2])}</Row>
          <Row l="On this chart's later candles it held">
            <b className={r.held >= 72 ? "text-emerald-300" : "text-amber-200"}>{Math.round(r.held)}%</b> <span className="text-emerald-200/50">should be 80%</span>
          </Row>
        </div>
      ))}
      {weak.length > 0 && <p className="text-[12.5px] text-amber-200">The range for {weak.map((r) => r.h).join(" and ")} candles held less often than it should: treat {weak.length > 1 ? "those" : "that one"} as too narrow.</p>}
      <Note>The check: worked out from the first 60% of these candles and tried on the rest. On 1,060 later stretches of seven big coins&apos; charts such a range held 79-80% of the time. For days, months and a year ahead, the AI Analyst has ranges learned from hundreds of coins.</Note>
    </div>
  );
}

/* ---------- hours and weekdays ---------- */
export function SeasonTool({ c, step }) {
  const intraday = step < 86400;
  const [by, setBy] = useState("hour");
  const mode = intraday ? by : "day";
  const s = useMemo(() => (c.length >= 20 ? seasonality(c, mode === "weekday" ? "weekday" : mode) : null), [c, mode]);
  if (!s) return <Need n={20} have={c.length} />;
  const filled = s.filter((b) => b.n);
  const name = (b) => (mode === "hour" ? `${b.label}:00` : b.label);
  const best = filled.reduce((x, b) => (b.avg > x.avg ? b : x), filled[0]);
  const worst = filled.reduce((x, b) => (b.avg < x.avg ? b : x), filled[0]);
  const least = Math.min(...filled.map((b) => b.n));
  return (
    <div className="space-y-3">
      {intraday && <Seg value={by} options={[["hour", "By hour"], ["weekday", "By weekday"]]} onChange={setBy} label="Hours or weekdays" />}
      <div className="grid grid-cols-2 gap-1.5">
        <Tile l="Strongest" v={name(best)} sub={<><span className={tone(best.avg)}>{pc(best.avg, 3)}</span> a candle, {Math.round(best.up)}% green</>} />
        <Tile l="Weakest" v={name(worst)} sub={<><span className={tone(worst.avg)}>{pc(worst.avg, 3)}</span> a candle, {Math.round(worst.up)}% green</>} />
      </div>
      <BarList items={filled.map((b) => ({ key: b.k, name: name(b), v: b.avg, note: `${Math.round(b.up)}% green` }))} fmt={(v) => pc(v, 3)} signed />
      <Note>Average move of a candle that starts then ({intraday ? "your local time" : "UTC days"}), from {c.length} real candles, at least {least} each. {least < 30 ? "Few cases: mostly chance." : "Small edges like these come and go."}</Note>
    </div>
  );
}
