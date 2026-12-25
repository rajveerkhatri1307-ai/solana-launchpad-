"use client";

// Chart Lab, "Find" tools: highs and lows, classic patterns, candle patterns, signals, divergences, the biggest candles,
// and past stretches that looked like now, each with what this coin really did afterwards.
import React, { useEffect, useMemo, useState } from "react";
import { Newspaper } from "lucide-react";
import { LineChart } from "../vizKit";
import { Btn, Coin, Seg } from "../hub/ui";
import * as E from "./engine";
import { AHEAD, PATTERNS } from "./patterns";
import { fp, Head, Need, Note, pc, Record, RecordNote, Row, tone, when } from "./parts";

const Words = { worked: ["went its way", "text-emerald-300"], failed: ["failed", "text-red-300"], neither: ["went nowhere", "text-emerald-200/60"], open: ["still running", "text-amber-200"], forming: ["still forming", "text-amber-200"] };
const State = ({ s }) => <span className={`text-[12px] font-bold ${Words[s]?.[1] || ""}`}>{Words[s]?.[0] || s}</span>;

export function StructureTool({ c, step, jump }) {
  const s = useMemo(() => E.structure(c), [c]);
  if (!s) return <Need n={30} have={c.length} />;
  return (
    <div className="space-y-4">
      <p className="text-[13px] font-bold text-white">
        {s.trend > 0 ? "Trend: up. Price keeps closing above its last highs." : s.trend < 0 ? "Trend: down. Price keeps closing below its last lows." : "No trend yet: price hasn't closed beyond a finished swing."}
      </p>
      <div>
        <Head right="newest first">Breaks and turns</Head>
        {s.events.slice(-8).reverse().map((e) => (
          <Row key={e.i} l={`${e.turn ? "Turned" : "Broke"} ${e.dir > 0 ? "up" : "down"} through ${fp(e.p)}`} title="Show it on the chart" onClick={() => jump(e.from, e.t)}>
            <span className="text-emerald-200/55 mr-2">{when(e.t, step)}</span>
            <State s={e.state} />
          </Row>
        ))}
        {!s.events.length && <Note>No break on these candles.</Note>}
      </div>
      <div>
        <Head>What came next on this chart</Head>
        <Record name="A break in the trend's direction went on" s={s.goOn} />
        <Record name="A turn of the trend went on" s={s.turns} />
        <RecordNote />
      </div>
      <Note>HH = higher high, HL = higher low, LH = lower high, LL = lower low. A turn is the first close beyond the last swing against the trend.</Note>
    </div>
  );
}

export function ShapesTool({ c, step, jump }) {
  const s = useMemo(() => E.shapes(c), [c]);
  if (!s) return <Need n={40} have={c.length} />;
  return (
    <div className="space-y-4">
      <div>
        <Head right="tap one to see it">Newest patterns</Head>
        {s.list.slice(-7).reverse().map((x) => (
          <Row key={`${x.k}${x.start}`} l={<span className="text-white font-bold">{E.SHAPES[x.k].name}</span>} onClick={() => jump(x.pts[0].t, c[Math.min(c.length - 1, x.broke?.i ?? x.end)].time)}>
            <span className="text-emerald-200/55 mr-2">{when(x.pts.at(-1).t, step)}</span>
            <State s={x.state} />
          </Row>
        ))}
        {!s.list.length && <Note>No classic pattern on these candles. Try another candle size.</Note>}
      </div>
      {s.stats.length > 0 && (
        <div>
          <Head right="on this chart">How often each one worked</Head>
          {[...s.stats].sort((a, b) => b.n - a.n).map((x) => (
            <Record key={x.k} name={E.SHAPES[x.k].name} s={x} />
          ))}
          <Record name="All patterns together" s={s.all} />
          <RecordNote />
        </div>
      )}
    </div>
  );
}

export function CandlesTool({ scan, have, step, jump }) {
  if (!scan) return <Need n={20} have={have} />;
  return (
    <div className="space-y-4">
      <div>
        <Head right={`next ${AHEAD} candles`}>What came after each one</Head>
        {scan.stats.filter((x) => x.seen > 0).map((x) =>
          PATTERNS[x.k].bias ? (
            <Record key={x.k} name={`${PATTERNS[x.k].name} (middle move ${pc(x.mid, 2)})`} s={x} hint={PATTERNS[x.k].what} />
          ) : (
            <Row key={x.k} l={PATTERNS[x.k].name} title={PATTERNS[x.k].what}>{x.seen} times · then ±{x.size?.toFixed(2)}%</Row>
          )
        )}
        <Note>Here a pattern &ldquo;went its way&rdquo; when price was higher (or lower) {AHEAD} candles later. A coin toss gets about half.</Note>
      </div>
      <div>
        <Head>Newest</Head>
        {scan.hits.slice(-8).reverse().map((h) => (
          <Row key={`${h.k}${h.i}`} l={PATTERNS[h.k].name} onClick={() => jump(h.time - 12 * step, h.time + AHEAD * step)}>
            <span className="text-emerald-200/55 mr-2">{when(h.time, step)}</span>
            <span className={h.ret == null ? "text-emerald-200/50" : tone(h.ret)}>{h.ret == null ? "waiting" : pc(h.ret, 2)}</span>
          </Row>
        ))}
      </div>
    </div>
  );
}

export function DivergeTool({ c, step, jump }) {
  const d = useMemo(() => E.divergences(c), [c]);
  if (!d) return <Need n={50} have={c.length} />;
  return (
    <div className="space-y-4">
      <p className="text-[12.5px] leading-snug text-emerald-100/80">Price makes a new low but RSI, which measures the push behind it, doesn&apos;t: the sellers are tiring. The other way round at a new high.</p>
      <div>
        <Head right="newest first">Found on this chart</Head>
        {d.list.slice(-8).reverse().map((x) => (
          <Row key={x.b.i} l={<span className={x.kind === "up" ? "text-emerald-300" : "text-red-300"}>{x.kind === "up" ? "Selling tires" : "Buying tires"}</span>} onClick={() => jump(x.a.t, x.b.t)}>
            <span className="text-emerald-200/55 mr-2">{when(x.b.t, step)} · RSI {Math.round(x.ra)} → {Math.round(x.rb)}</span>
            <State s={x.state} />
          </Row>
        ))}
        {!d.list.length && <Note>None on these candles.</Note>}
      </div>
      <div>
        <Head>What came next</Head>
        <Record name="After selling tired, price rose" s={d.up} />
        <Record name="After buying tired, price fell" s={d.down} />
        <RecordNote />
      </div>
    </div>
  );
}

export function MovesTool({ c, step, jump, why }) {
  const m = useMemo(() => E.bigMoves(c), [c]);
  if (!m) return <Need n={30} have={c.length} />;
  const After = ({ x, name }) =>
    x.n ? (
      <Row l={name}>
        higher {x.n < 10 ? `${Math.round((x.up / 100) * x.n)} of ${x.n}` : `${Math.round(x.up)}% of ${x.n}`}, middle {pc(x.mid)}
      </Row>
    ) : null;
  return (
    <div className="space-y-4">
      <div>
        <Head right="tap one to see it">The biggest candles</Head>
        {m.rows.map((r) => (
          <div key={r.i} className="flex items-center gap-1 border-b border-emerald-900/35 last:border-0">
            <button type="button" onClick={() => jump(r.t - 30 * step, r.t + 15 * step, false, r.t)} className="flex-1 min-w-0 flex items-center justify-between gap-2 py-1.5 text-[12.5px] text-left hover:bg-emerald-500/[0.06]">
              <span className={`shrink-0 w-14 font-black tabular-nums ${tone(r.move)}`}>{pc(r.move)}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-emerald-100/90">{when(r.t, step)}</span>
                <span className="block text-[11.5px] text-emerald-200/55 tabular-nums">{[r.vol != null && `${r.vol.toFixed(1)}× volume`, r.next != null && `then ${pc(r.next)}`].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            <Btn onClick={() => why(r.t)} title="Look for that day's news and explain it">
              <Newspaper className="w-3.5 h-3.5" /> Why?
            </Btn>
          </div>
        ))}
        <Note>&ldquo;Then&rdquo; = where price was {m.ahead} candles later.</Note>
      </div>
      <div>
        <Head right={`${m.ahead} candles later`}>After any big candle here</Head>
        <After x={m.afterUp} name="After a big green one" />
        <After x={m.afterDown} name="After a big red one" />
      </div>
    </div>
  );
}

/* ---------- has this happened before? ---------- */
const LENS = [20, 40, 80];
export function AlikeTool({ c, step, sym, coin, jump, alike, setAlike }) {
  const len = alike.len;
  const a = useMemo(() => E.lookAlikes(c, len, Math.round(len / 2)), [c, len]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] text-emerald-200/70">Match the last</span>
        <Seg value={len} options={LENS.map((l) => [l, `${l} candles`])} onChange={(l) => setAlike({ len: l, ahead: Math.round(l / 2) })} label="How many candles to match" />
      </div>
      {!a ? (
        <Need n={len * 3 + Math.round(len / 2)} have={c.length} />
      ) : !a.list.length ? (
        <Note>Nothing earlier on this chart looks like the last {len} candles.</Note>
      ) : (
        <div>
          <Head right={`next ${a.ahead} candles`}>Earlier on this chart</Head>
          {a.list.map((x, i) => (
            <Row key={x.s} l={`${i + 1}. ${when(x.t0, step)}`} onClick={() => jump(x.t0, x.t1 + a.ahead * step)}>
              <span className="text-emerald-200/55 mr-2">{Math.round(x.r * 100)}% alike</span>
              <span className={`font-bold ${tone(x.end)}`}>{pc(x.end)}</span>
            </Row>
          ))}
          <Row l="The middle one">
            <span className={`font-black ${tone(a.mid)}`}>{pc(a.mid)}</span>
          </Row>
          <Row l={`Any ${a.ahead} candles here, alike or not`}>
            <span className={tone(a.usualMid)}>{pc(a.usualMid)}</span>
          </Row>
          <Note>
            Up after {a.list.filter((x) => x.end > 0).length} of {a.list.length} look-alikes; this chart is usually up {Math.round(a.usualUp)}% of the time. A handful of cases is a hint at most.
          </Note>
        </div>
      )}
      <Twins coin={coin} sym={sym} />
    </div>
  );
}

/** The coin's last days against years of daily candles of every big coin (the server's market brain). */
function Twins({ coin, sym }) {
  const [len, setLen] = useState(40);
  const [st, setSt] = useState({});
  const addr = coin?.baseToken?.address;
  useEffect(() => setSt({}), [addr, len]);
  const find = async () => {
    setSt({ busy: true });
    const { candlesOnce } = await import("../hub/candles");
    const days = await candlesOnce(coin, "1d", len + 5).catch(() => []);
    const closes = days.slice(-len).map((b) => b.close);
    if (closes.length < len) return setSt({ err: `${sym} has only ${days.length} days of candles; this needs ${len}.` });
    const j = await fetch("/api/lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "twins", id: coin.cgId || "", closes }) })
      .then((r) => r.json())
      .catch(() => null);
    setSt(j?.list ? { d: j, mine: closes } : { err: j?.error || "The search didn't answer. Please try again." });
  };
  const d = st.d;
  // both halves on one scale: % from the last day of the matched stretch
  const lines = useMemo(() => {
    if (!d?.list.length) return null;
    const pts = (arr, base) => arr.map((v, i) => ({ t: (i - len + 1) * 86400000, v: (v / base - 1) * 100 }));
    return [
      { name: `${sym} now`, points: pts(st.mine, st.mine.at(-1)), color: "#e5e7eb" },
      ...d.list.slice(0, 3).map((x) => ({ name: `${x.sym} ${new Date(x.t1 * 1000).getUTCFullYear()}`, points: pts(x.path, x.path[len - 1]) })),
      { name: `Middle of all ${d.list.length}`, points: d.mid.map((v, i) => ({ t: i * 86400000, v })), dash: true, color: "#facc15" },
    ];
  }, [d, st.mine, len, sym]);
  return (
    <div className="border-t border-emerald-900/60 pt-3">
      <Head>Twin finder: every big coin&apos;s history</Head>
      <p className="mt-1 text-[12.5px] leading-snug text-emerald-100/80">Takes {sym}&apos;s last days and looks for the same shape in years of daily candles of the biggest coins.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Seg value={len} options={[[20, "20 days"], [40, "40 days"], [90, "90 days"]]} onChange={setLen} label="How many days to match" />
        <Btn strong onClick={find} disabled={st.busy}>{st.busy ? "Searching years of candles…" : "Find twins"}</Btn>
      </div>
      {st.err && <p className="mt-2 text-[12.5px] text-amber-200">{st.err}</p>}
      {d && !d.list.length && <p className="mt-2 text-[12.5px] text-emerald-200/60">Nothing in {d.coins} coins&apos; history looks like {sym}&apos;s last {len} days.</p>}
      {lines && (
        <div className="mt-3 space-y-3">
          <LineChart series={lines} height={210} split={0} splitName="Now" fmt={(v) => pc(v, 0)} fmtT={(t) => (t === 0 ? "Now" : `${t > 0 ? "+" : ""}${Math.round(t / 86400000)} days`)} label={`${sym}'s last ${len} days beside its closest twins and what came next`} />
          <div>
            <Head right={`next ${d.ahead} days`}>Closest twins</Head>
            {d.list.map((x) => (
              <Row key={`${x.id}${x.t0}`} l={<Coin c={{ baseToken: { address: x.id, symbol: x.sym, name: x.name }, info: { imageUrl: x.img } }} size="w-5 h-5" sub={`${when(x.t0, 86400)} to ${when(x.t1, 86400)}`} />}>
                <span className="text-emerald-200/55 mr-2">{Math.round(x.r * 100)}% alike</span>
                <span className={`font-bold ${tone(x.end)}`}>{pc(x.end)}</span>
              </Row>
            ))}
          </div>
          <p className="text-[12.5px] leading-snug text-emerald-100/85">
            {d.up} of {d.list.length} twins were higher {d.ahead} days later (middle {pc(d.end)}). Any stretch of these coins, alike or not: higher {Math.round(d.usual.up)}% of the time, middle {pc(d.usual.mid)}.
          </p>
          <Note>Searched {d.tried.toLocaleString()} stretches of {d.coins} coins. Coins move together, so at most two twins come from the same weeks. Similar shapes don&apos;t have to end the same way.</Note>
        </div>
      )}
    </div>
  );
}
