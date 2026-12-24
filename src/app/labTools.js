"use client";

// Extra Chart Lab tools. Every figure is computed only from real candles: the chart's own candles, plus (for Compare)
// the benchmark's real Binance candles at the same times. Aggregating candles into longer timeframes uses their real
// open/high/low/close/volume (first open, highest high, lowest low, last close, summed volume): nothing is invented.
import { useEffect, useMemo, useState } from "react";
import { binanceJson } from "./binance";
import { technicalRead, volumeProfile } from "./analyzerMath";
import { formatExactPrice } from "./chartHelpers";

const pct = (v, d = 2) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}%` : "—");
const fp = (v) => (Number.isFinite(v) && v > 0 ? formatExactPrice(v) : "—");
const row = "flex justify-between gap-2 py-1 border-b border-emerald-900/40 last:border-0";
const TF_SEC = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "1d": 86400 };
const BIN_INT = { 60: "1m", 300: "5m", 900: "15m", 1800: "30m", 3600: "1h", 7200: "2h", 14400: "4h", 86400: "1d" };

// The candle spacing actually on the chart (the loader can fall back to another timeframe)
export function stepOf(c) {
  const gaps = [];
  for (let i = 1; i < Math.min(c.length, 200); i++) gaps.push(c[i].time - c[i - 1].time);
  gaps.sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
}

function aggregate(c, sec) {
  const out = [];
  for (const b of c) {
    const t = Math.floor(b.time / sec) * sec;
    const last = out[out.length - 1];
    if (last && last.time === t) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else out.push({ time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
  }
  return out;
}

// ---------- Timeframes: the same read on longer timeframes built from the chart's own candles ----------
export function MtfTool({ clean }) {
  const view = useMemo(() => {
    const step = stepOf(clean);
    if (!step) return null;
    const targets = [300, 900, 3600, 14400, 86400].filter((s) => s >= step && s % step === 0);
    const rows = targets.slice(0, 4).map((s) => {
      const c = s === step ? clean : aggregate(clean, s);
      const r = technicalRead(c);
      const label = BIN_INT[s] || `${s / 60}m`;
      return { label, n: c.length, r };
    });
    const judged = rows.filter((r) => r.r.enough);
    const bull = judged.filter((r) => r.r.score > 0).length, bear = judged.filter((r) => r.r.score < 0).length;
    return { rows, judged: judged.length, bull, bear };
  }, [clean]);
  if (!view || !view.rows.length) return <p className="text-[11px] text-emerald-200/60">Not enough candles yet.</p>;
  const agree = view.judged >= 2 && (view.bull === view.judged || view.bear === view.judged);
  return (
    <div className="space-y-2 text-[11px]">
      <p className="text-[10px] uppercase font-black text-emerald-200/50">Same read on longer timeframes</p>
      {view.rows.map((x) => (
        <div key={x.label} className={row}>
          <span className="text-emerald-200/70 font-black">{x.label}</span>
          {x.r.enough ? (
            <span className="flex items-center gap-2">
              <span className="text-emerald-200/45 text-[10px]">{x.n} candles{x.r.rsi != null ? ` · RSI ${x.r.rsi.toFixed(0)}` : ""}</span>
              <span className={`font-black ${x.r.score > 0 ? "text-emerald-300" : x.r.score < 0 ? "text-red-300" : "text-amber-200"}`}>{x.r.verdict}</span>
            </span>
          ) : (
            <span className="text-emerald-200/40">needs 30 candles ({x.n})</span>
          )}
        </div>
      ))}
      {view.judged >= 2 && (
        <p className={`text-[11px] font-black ${agree ? (view.bull ? "text-emerald-300" : "text-red-300") : "text-amber-200"}`}>
          {agree ? `All ${view.judged} timeframes agree: ${view.bull ? "bullish" : "bearish"}.` : `Mixed: ${view.bull} bullish, ${view.bear} bearish of ${view.judged}.`}
        </p>
      )}
      <p className="text-[9px] text-emerald-200/40">Longer timeframes are built by joining the chart&apos;s real candles (first open, highest high, lowest low, last close). Load a shorter timeframe or more history to judge more of them.</p>
    </div>
  );
}

// ---------- Volume by price: where the most real volume traded on the chart ----------
export function VolumeTool({ clean }) {
  const vp = useMemo(() => (clean.length >= 10 ? volumeProfile(clean, 24) : null), [clean]);
  if (!vp) return <p className="text-[11px] text-emerald-200/60">Needs at least 10 real candles with volume.</p>;
  const max = Math.max(...vp.rows.map((r) => r.vol));
  // value area: the busiest prices holding 70% of the volume
  const sorted = [...vp.rows].sort((a, b) => b.vol - a.vol);
  let acc = 0;
  const va = new Set();
  for (const r of sorted) {
    if (acc >= vp.total * 0.7) break;
    acc += r.vol;
    va.add(r);
  }
  const vaRows = vp.rows.filter((r) => va.has(r));
  const vaHigh = Math.max(...vaRows.map((r) => r.to)), vaLow = Math.min(...vaRows.map((r) => r.from));
  const last = clean.at(-1).close;
  return (
    <div className="space-y-2 text-[11px]">
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="bg-black/30 rounded-lg py-1">
          <p className="text-[9px] text-emerald-200/50">Busiest price</p>
          <p className="font-mono font-black text-amber-200">{fp(vp.poc)}</p>
        </div>
        <div className="bg-black/30 rounded-lg py-1">
          <p className="text-[9px] text-emerald-200/50">70% of volume</p>
          <p className="font-mono text-white text-[10px]">
            {fp(vaLow)}–{fp(vaHigh)}
          </p>
        </div>
        <div className="bg-black/30 rounded-lg py-1">
          <p className="text-[9px] text-emerald-200/50">Price now</p>
          <p className={`font-mono font-black ${last >= vp.poc ? "text-emerald-300" : "text-red-300"}`}>{pct(((last - vp.poc) / vp.poc) * 100, 1)}</p>
        </div>
      </div>
      <div className="space-y-px">
        {vp.rows.map((r, i) => {
          const isPoc = vp.poc >= r.from && vp.poc <= r.to;
          const here = last >= r.from && last <= r.to;
          return (
            <div key={i} className="flex items-center gap-1.5" title={`${fp(r.from)} – ${fp(r.to)}: ${Math.round((r.vol / vp.total) * 100)}% of volume`}>
              <span className={`w-20 shrink-0 text-right font-mono text-[9.5px] ${here ? "text-white font-black" : "text-emerald-200/50"}`}>{fp((r.from + r.to) / 2)}</span>
              <span className="relative flex-1 h-2.5 bg-emerald-950/40 rounded-sm overflow-hidden">
                <span className={`absolute inset-y-0 left-0 ${isPoc ? "bg-amber-400" : va.has(r) ? "bg-emerald-500/70" : "bg-emerald-800/60"}`} style={{ width: `${(r.vol / max) * 100}%` }} />
                <span className="absolute inset-y-0 left-0 bg-white/15" style={{ width: `${(r.buy / max) * 100}%` }} />
              </span>
              {here && <span className="text-[9px] font-black text-white">◀ now</span>}
            </div>
          );
        })}
      </div>
      <p className="text-[9px] text-emerald-200/40">
        Each candle&apos;s real volume is spread over its price range. Gold = the busiest price; green = the zone holding 70% of the volume; the lighter part of a bar is volume from green candles. Busy prices often act as support or
        resistance.
      </p>
    </div>
  );
}

// ---------- Compare: the coin against BTC, ETH or SOL over the same real candles ----------
function corr(a, b) {
  const n = a.length;
  if (n < 10) return null;
  const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) (ab += (a[i] - ma) * (b[i] - mb)), (aa += (a[i] - ma) ** 2), (bb += (b[i] - mb) ** 2);
  return aa > 0 && bb > 0 ? { r: ab / Math.sqrt(aa * bb), beta: ab / bb } : null;
}

export function CompareTool({ clean, sym }) {
  const [bench, setBench] = useState(String(sym || "").toUpperCase() === "BTC" ? "ETH" : "BTC");
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const step = useMemo(() => stepOf(clean), [clean]);
  const first = clean[0]?.time, lastT = clean.at(-1)?.time;

  useEffect(() => {
    let off = false;
    setRows(null);
    setErr("");
    const interval = BIN_INT[step];
    if (!interval || !first) {
      setErr("This chart's candle size can't be matched with Binance candles.");
      return;
    }
    (async () => {
      const out = [];
      let start = first * 1000;
      for (let page = 0; page < 6 && start <= lastT * 1000; page++) {
        const k = await binanceJson(`/api/v3/klines?symbol=${bench}USDT&interval=${interval}&startTime=${start}&limit=1000`).catch(() => null);
        if (!Array.isArray(k) || !k.length) break;
        for (const r of k) out.push([Math.floor(Number(r[0]) / 1000), Number(r[4])]);
        start = Number(k.at(-1)[0]) + step * 1000;
        if (k.length < 1000) break;
      }
      if (off) return;
      if (!out.length) setErr(`Binance didn't return ${bench} candles.`);
      else setRows(out);
    })();
    return () => {
      off = true;
    };
  }, [bench, step, first, lastT]);

  const view = useMemo(() => {
    if (!rows) return null;
    const bm = new Map(rows);
    const pairs = clean.filter((b) => bm.has(b.time)).map((b) => [b.time, b.close, bm.get(b.time)]);
    if (pairs.length < 10) return { few: pairs.length };
    const a0 = pairs[0][1], b0 = pairs[0][2];
    const ca = [], cb = [];
    for (let i = 1; i < pairs.length; i++) (ca.push(pairs[i][1] / pairs[i - 1][1] - 1), cb.push(pairs[i][2] / pairs[i - 1][2] - 1));
    const c = corr(ca, cb);
    return {
      n: pairs.length,
      coin: pairs.map((p) => (p[1] / a0 - 1) * 100),
      bench: pairs.map((p) => (p[2] / b0 - 1) * 100),
      coinMove: (pairs.at(-1)[1] / a0 - 1) * 100,
      benchMove: (pairs.at(-1)[2] / b0 - 1) * 100,
      corr: c?.r ?? null,
      beta: c?.beta ?? null,
    };
  }, [rows, clean]);

  const W = 300, H = 110;
  const line = (vals, lo, hi) => vals.map((v, i) => `${(i / Math.max(1, vals.length - 1)) * W},${H - ((v - lo) / (hi - lo || 1)) * H}`).join(" ");
  const lo = view?.coin ? Math.min(...view.coin, ...view.bench) : 0, hi = view?.coin ? Math.max(...view.coin, ...view.bench) : 1;

  return (
    <div className="space-y-2 text-[11px]">
      <div className="flex items-center gap-1">
        <span className="text-[10px] text-emerald-200/55 font-black mr-1">Against</span>
        {["BTC", "ETH", "SOL", "BNB"].filter((b) => b !== String(sym || "").toUpperCase()).map((b) => (
          <button key={b} type="button" onClick={() => setBench(b)} className={`px-2 py-0.5 rounded-md text-[10px] font-black ${bench === b ? "bg-emerald-500 text-black" : "border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
            {b}
          </button>
        ))}
      </div>
      {err && <p className="text-emerald-200/60">{err}</p>}
      {!err && !view && <p className="text-emerald-200/50">Loading {bench} candles…</p>}
      {view?.few != null && <p className="text-emerald-200/60">Only {view.few} candles line up in time with {bench}. Try a longer timeframe.</p>}
      {view?.coin && (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-28 bg-black/30 rounded-lg" preserveAspectRatio="none" aria-label={`${sym} vs ${bench}`}>
            {lo < 0 && hi > 0 && <line x1="0" x2={W} y1={H - ((0 - lo) / (hi - lo)) * H} y2={H - ((0 - lo) / (hi - lo)) * H} stroke="rgba(255,255,255,0.15)" strokeDasharray="3 3" />}
            <polyline points={line(view.bench, lo, hi)} fill="none" stroke="#f59e0b" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            <polyline points={line(view.coin, lo, hi)} fill="none" stroke="#34d399" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="flex gap-3 text-[10px] font-black">
            <span className="text-emerald-300">━ {sym}</span>
            <span className="text-amber-300">━ {bench}</span>
            <span className="text-emerald-200/40 font-bold">% from the first shared candle</span>
          </div>
          <div>
            <div className={row}><span className="text-emerald-200/60">{sym} move</span><span className={`font-mono font-black ${view.coinMove >= 0 ? "text-emerald-300" : "text-red-300"}`}>{pct(view.coinMove)}</span></div>
            <div className={row}><span className="text-emerald-200/60">{bench} move</span><span className={`font-mono font-black ${view.benchMove >= 0 ? "text-emerald-300" : "text-red-300"}`}>{pct(view.benchMove)}</span></div>
            <div className={row}><span className="text-emerald-200/60">{sym} vs {bench}</span><span className={`font-mono font-black ${view.coinMove - view.benchMove >= 0 ? "text-emerald-300" : "text-red-300"}`}>{view.coinMove - view.benchMove >= 0 ? "Stronger" : "Weaker"} by {Math.abs(view.coinMove - view.benchMove).toFixed(2)} pts</span></div>
            {view.corr != null && <div className={row}><span className="text-emerald-200/60">Correlation</span><span className="font-mono text-white">{view.corr.toFixed(2)}</span></div>}
            {view.beta != null && <div className={row}><span className="text-emerald-200/60">Beta to {bench}</span><span className="font-mono text-white">{view.beta.toFixed(2)}</span></div>}
          </div>
          <p className="text-[9px] text-emerald-200/40">From {view.n} candles at the same times ({bench} from Binance). Correlation 1 = always moves with {bench}; beta 2 = about twice {bench}&apos;s moves. Past behaviour only.</p>
        </>
      )}
    </div>
  );
}
