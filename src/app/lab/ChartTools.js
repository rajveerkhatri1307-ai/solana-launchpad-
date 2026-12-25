"use client";

// Chart Lab: classic signals, how wild the coin is, longer candle sizes, volume by price, and the coin against another
// one. The figures come from measure.js; for a comparison the other coin's candles are Binance's, at the same times.
import React, { useEffect, useMemo, useState } from "react";
import { binanceJson } from "../binance";
import { technicalRead } from "../analyzerMath";
import { LineChart } from "../vizKit";
import { Btn, Seg } from "../hub/ui";
import { joinCandles, SIGNALS, together, volumeSummary } from "./measure";
import { fp, Head, inputCls, Need, Note, pc, Record, Row, Tile, tone, when } from "./parts";

export function SignalsTool({ scan, have, pick, setPick }) {
  if (!scan) return <Need n={40} have={have} />;
  const fresh = scan.stats.filter((s) => s.ago != null && s.ago <= 3);
  return (
    <div className="space-y-4">
      {fresh.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {fresh.map((s) => (
            <span key={s.k} className={`px-2 py-0.5 rounded-lg text-[12px] font-bold border ${SIGNALS[s.k].bias > 0 ? "border-emerald-500/50 text-emerald-200 bg-emerald-500/10" : "border-red-500/50 text-red-200 bg-red-500/10"}`}>
              {s.ago ? `${s.ago} candle${s.ago > 1 ? "s" : ""} ago` : "Now"}: {SIGNALS[s.k].name}
            </span>
          ))}
        </div>
      )}
      <div>
        <Head right="tap one to mark it">Went the signal&apos;s way 5 candles later</Head>
        {scan.stats.map((s) => (
          <button key={s.k} type="button" disabled={!s.seen} onClick={() => setPick(pick === s.k ? "" : s.k)} aria-pressed={pick === s.k} className={`block w-full text-left rounded-lg px-1.5 -mx-1.5 disabled:opacity-60 ${pick === s.k ? "bg-emerald-500/15" : "hover:bg-emerald-500/[0.06]"}`}>
            <Record
              s={s}
              name={
                <>
                  <span className={`inline-block w-2 h-2 rounded-full mr-1.5 ${SIGNALS[s.k].bias > 0 ? "bg-emerald-400" : "bg-red-400"}`} />
                  {SIGNALS[s.k].name}
                  {s.med5 != null && <span className="text-emerald-200/50"> · middle {pc(s.med5, 2)}</span>}
                </>
              }
            />
          </button>
        ))}
      </div>
      <Note>Every time each signal fired on these candles. The white mark is a coin toss: most signals end up close to it, which is why no single one should decide a trade.</Note>
    </div>
  );
}

export function VolatilityTool({ v, have }) {
  if (!v) return <Need n={30} have={have} />;
  const squeeze = v.bwRank != null && v.bwRank <= 15;
  const wild = v.atrRank != null && v.atrRank >= 85;
  const calm = !squeeze && v.atrRank != null && v.atrRank <= 25;
  return (
    <div className="space-y-3">
      <p className={`rounded-xl px-3 py-2 text-[13px] leading-snug font-bold border ${squeeze ? "border-amber-400/50 bg-amber-500/10 text-amber-100" : wild ? "border-red-500/50 bg-red-500/10 text-red-100" : "border-emerald-800/60 bg-[#040a07] text-emerald-100"}`}>
        {squeeze
          ? `Squeezed: the Bollinger bands are tighter than ${100 - v.bwRank}% of the time on this chart. Quiet stretches often end in a big move, up or down.`
          : wild
          ? `Wild: candles are bigger than ${v.atrRank}% of the time on this chart. Use a wider stop or a smaller amount.`
          : calm
          ? `Calm: candles are smaller than ${100 - v.atrRank}% of the time on this chart.`
          : `About normal: busier than ${v.atrRank ?? "—"}% of the candles on this chart.`}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        <Tile l="A usual candle moves" v={v.atrPct != null ? `±${v.atrPct.toFixed(2)}%` : "—"} sub={`${fp(v.atrAbs)} (ATR 14)`} />
        <Tile l="Band width" v={v.bw != null ? `${v.bw.toFixed(1)}%` : "—"} sub={`wider than ${v.bwRank ?? "—"}% of the time`} />
        <Tile l="Usual high to low" v={v.range != null ? `${v.range.toFixed(2)}%` : "—"} sub="per candle" />
        <Tile l="Swing now / whole chart" v={v.sd20 != null ? `${v.sd20.toFixed(2)}% / ${v.sdAll.toFixed(2)}%` : "—"} />
        <Tile l="Deepest fall from a high" v={`-${v.maxDd.toFixed(1)}%`} cls="text-red-300" />
        <Tile l="Biggest candle up / down" v={`${pc(v.bigUp)} / ${pc(v.bigDown)}`} />
        <Tile l="Longest run up / down" v={`${v.streakUp} / ${v.streakDown}`} sub="closes in a row" />
        <Tile l="One usual candle away" v={v.atrAbs ? `${fp(v.last - v.atrAbs)} – ${fp(v.last + v.atrAbs)}` : "—"} sub="drawn on the chart" />
      </div>
      <Note>All measured on the candles shown.</Note>
    </div>
  );
}

const NAME = { 300: "5 minutes", 900: "15 minutes", 3600: "1 hour", 14400: "4 hours", 86400: "1 day" };
export function MtfTool({ c, step }) {
  const v = useMemo(() => {
    const rows = [300, 900, 3600, 14400, 86400].filter((s) => s >= step && s % step === 0).slice(0, 4).map((s) => {
      const l = s === step ? c : joinCandles(c, s);
      return { s, n: l.length, r: technicalRead(l) };
    });
    const ok = rows.filter((x) => x.r.enough);
    return { rows, ok: ok.length, up: ok.filter((x) => x.r.score > 0).length, down: ok.filter((x) => x.r.score < 0).length };
  }, [c, step]);
  if (!v.rows.length) return <Note>Pick a candle size of 5 minutes or more.</Note>;
  const all = v.ok >= 2 && (v.up === v.ok || v.down === v.ok);
  return (
    <div className="space-y-3">
      {v.ok >= 2 && (
        <p className={`text-[13.5px] font-black ${all ? (v.up ? "text-emerald-300" : "text-red-300") : "text-amber-200"}`}>
          {all ? `${v.ok === 1 ? "Only this candle size can be read" : v.ok === 2 ? "Both candle sizes agree" : `All ${v.ok} candle sizes agree`}: ${v.up ? "rising" : "falling"}.` : `Mixed: ${v.up} rising, ${v.down} falling, of ${v.ok}.`}
        </p>
      )}
      <div>
        {v.rows.map((x) => (
          <Row key={x.s} l={<><b className="text-white">{NAME[x.s]}</b> <span className="text-emerald-200/50">{x.n} candles{x.r.enough && x.r.rsi != null ? ` · RSI ${x.r.rsi.toFixed(0)}` : ""}</span></>}>
            {x.r.enough ? <b className={tone(x.r.score)}>{x.r.verdict}</b> : <span className="text-emerald-200/50">needs 30</span>}
          </Row>
        ))}
      </div>
      <Note>Longer candles are joined from the chart&apos;s own: first open, highest high, lowest low, last close.</Note>
    </div>
  );
}

export function VolumeTool({ c }) {
  const v = useMemo(() => volumeSummary(c), [c]);
  if (!v) return <Need n={10} have={c.length} />;
  const max = Math.max(...v.vp.rows.map((r) => r.vol));
  const last = c.at(-1).close;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5">
        <Tile l="Busiest price" v={fp(v.vp.poc)} cls="text-amber-200" sub={`price is ${pc((last / v.vp.poc - 1) * 100)} from it`} />
        <Tile l="70% of trading was in" v={`${fp(v.lo)} – ${fp(v.hi)}`} sub={last > v.hi ? "price is above that zone" : last < v.lo ? "price is below that zone" : "price is inside it"} />
      </div>
      <div className="space-y-px">
        {v.vp.rows.map((r, i) => {
          const busy = v.vp.poc >= r.from && v.vp.poc <= r.to;
          const here = last >= r.from && last <= r.to;
          return (
            <div key={i} className="flex items-center gap-2" title={`${fp(r.from)} – ${fp(r.to)}: ${Math.round((r.vol / v.vp.total) * 100)}% of the volume`}>
              <span className={`w-[86px] shrink-0 text-right tabular-nums text-[11.5px] ${here ? "text-white font-black" : "text-emerald-200/55"}`}>{fp((r.from + r.to) / 2)}</span>
              <span className="relative flex-1 h-3 rounded-sm bg-emerald-950/40 overflow-hidden">
                <span className={`absolute inset-y-0 left-0 ${busy ? "bg-amber-400" : v.core.has(r) ? "bg-emerald-500/70" : "bg-emerald-800/60"}`} style={{ width: `${(r.vol / max) * 100}%` }} />
              </span>
              <span className="w-8 text-[11px] font-black text-white">{here ? "now" : ""}</span>
            </div>
          );
        })}
      </div>
      <Note>Each candle&apos;s volume is spread over the prices it covered. Yellow = the busiest price, bright green = the zone with 70% of the trading. Price often slows down at busy prices and runs through quiet ones.</Note>
    </div>
  );
}

const BIN = { 60: "1m", 300: "5m", 900: "15m", 3600: "1h", 14400: "4h", 86400: "1d" };
/** `bench` = the other coin's ticker on Binance. */
export function CompareTool({ c, sym, step, bench, setBench }) {
  const [got, setGot] = useState({});
  const [q, setQ] = useState("");
  const first = c[0]?.time;
  const end = c.at(-1)?.time;
  const key = `${bench}:${step}:${first}:${end}`;
  useEffect(() => {
    if (!first) return undefined;
    if (!BIN[step]) return setGot({ key, err: "This candle size can't be matched with another coin's candles. Pick 1 minute or more." });
    let off = false;
    (async () => {
      const out = [];
      let from = first * 1000;
      for (let page = 0; page < 6 && from <= end * 1000; page++) {
        const k = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(bench)}USDT&interval=${BIN[step]}&startTime=${from}&limit=1000`).catch(() => null);
        if (!Array.isArray(k) || !k.length) break;
        for (const r of k) out.push([Math.floor(Number(r[0]) / 1000), Number(r[4])]);
        from = Number(k.at(-1)[0]) + step * 1000;
        if (k.length < 1000) break;
      }
      if (!off) setGot(out.length ? { key, rows: new Map(out) } : { key, err: `Binance has no candles for ${bench} at these times.` });
    })();
    return () => {
      off = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // a new candle asks again; what is on screen stays until the answer is there
  const same = got.key?.split(":").slice(0, 3).join(":") === key.split(":").slice(0, 3).join(":");
  const v = useMemo(() => {
    if (!same || !got.rows) return null;
    const pairs = c.filter((b) => got.rows.has(b.time)).map((b) => [b.time, b.close, got.rows.get(b.time)]);
    const t = together(pairs);
    if (!t) return { few: pairs.length };
    const thin = Math.max(1, Math.floor(pairs.length / 400));
    const line = (k) => pairs.filter((_, i) => i % thin === 0 || i === pairs.length - 1).map((p) => ({ t: p[0] * 1000, v: (p[k] / pairs[0][k] - 1) * 100 }));
    return { ...t, series: [{ name: sym, points: line(1), color: "#5b8def" }, { name: bench, points: line(2), color: "#c98500" }] };
  }, [got, c, same, sym, bench]);
  const go = () => {
    const t = q.trim().toUpperCase().replace(/USDT$/, "");
    if (/^[A-Z0-9]{1,12}$/.test(t)) (setBench(t), setQ(""));
  };
  const usual = ["BTC", "ETH", "SOL", "BNB"].filter((b) => b !== sym);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={bench} options={[...usual, ...(usual.includes(bench) ? [] : [bench])].map((b) => [b, b])} onChange={setBench} label="Compare with" />
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            go();
          }}
        >
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Any ticker" aria-label="Compare with another coin's ticker" className={`${inputCls} !w-28 !py-1`} />
          <Btn onClick={go}>Compare</Btn>
        </form>
      </div>
      {same && got.err && <Note>{got.err}</Note>}
      {!v && !(same && got.err) && <Note>Loading {bench} candles…</Note>}
      {v?.few != null && <Note>Only {v.few} candles line up in time with {bench}. Try a longer candle size.</Note>}
      {v?.series && (
        <>
          <LineChart series={v.series} height={190} fmt={(x) => pc(x, 1)} fmtT={(t) => when(t / 1000, step)} zero label={`${sym} and ${bench}, both from 0% at the first shared candle`} />
          <div>
            <Row l={sym}><b className={tone(v.coin)}>{pc(v.coin, 2)}</b></Row>
            <Row l={bench}><b className={tone(v.other)}>{pc(v.other, 2)}</b></Row>
            <Row l="Moved the same way">{Math.round(v.same)}% of candles</Row>
            {v.corr != null && <Row l="Correlation" title="1 = always together, 0 = nothing in common, -1 = always opposite">{v.corr.toFixed(2)}</Row>}
            {v.beta != null && <Row l={`When ${bench} moves 1%, ${sym} moved`}>{Math.abs(v.beta).toFixed(2)}% {v.beta < 0 ? "the other way" : "with it"}</Row>}
          </div>
          <Note>From {v.n.toLocaleString()} candles at the same times ({bench} from Binance).</Note>
        </>
      )}
    </div>
  );
}
