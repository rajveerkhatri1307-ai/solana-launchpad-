"use client";

// Extra Chart Lab tools. Every figure is computed only from real candles: the chart's own candles, plus (for Compare)
// the benchmark's real Binance candles at the same times. Aggregating candles into longer timeframes uses their real
// open/high/low/close/volume (first open, highest high, lowest low, last close, summed volume): nothing is invented.
import { useEffect, useMemo, useState } from "react";
import { binanceJson } from "./binance";
import { technicalRead, volumeProfile, rsi, macd, ema, atr, bollinger } from "./analyzerMath";
import { formatExactPrice } from "./chartHelpers";

const pct = (v, d = 2) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}%` : "—");
const fp = (v) => (Number.isFinite(v) && v > 0 ? formatExactPrice(v) : "—");
const row = "flex justify-between gap-2 py-1 border-b border-emerald-900/40 last:border-0";
const TF_SEC = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "1d": 86400 };
const BIN_INT = { 60: "1m", 300: "5m", 900: "15m", 1800: "30m", 3600: "1h", 7200: "2h", 14400: "4h", 86400: "1d" };

// Volume by price with its 70% value area (shared by the Volume tool and its lines on the chart)
export function volumeSummary(clean) {
  if (clean.length < 10) return null;
  const vp = volumeProfile(clean, 24);
  if (!vp || !(vp.total > 0)) return null;
  const sorted = [...vp.rows].sort((a, b) => b.vol - a.vol);
  let acc = 0;
  const va = new Set();
  for (const r of sorted) {
    if (acc >= vp.total * 0.7) break;
    acc += r.vol;
    va.add(r);
  }
  const vaRows = vp.rows.filter((r) => va.has(r));
  return { vp, va, vaHigh: Math.max(...vaRows.map((r) => r.to)), vaLow: Math.min(...vaRows.map((r) => r.from)) };
}

// ---------- Signals: classic indicator signals on this coin's own candles, and what price really did after them ----------
export const SIGNALS = {
  rsiUp: { name: "RSI back above 30", bias: 1, short: "RSI" },
  rsiDown: { name: "RSI back below 70", bias: -1, short: "RSI" },
  macdUp: { name: "MACD crosses up", bias: 1, short: "MACD" },
  macdDown: { name: "MACD crosses down", bias: -1, short: "MACD" },
  emaUp: { name: "EMA 9 crosses above 21", bias: 1, short: "EMA" },
  emaDown: { name: "EMA 9 crosses below 21", bias: -1, short: "EMA" },
  brkUp: { name: "Close above 20-candle high", bias: 1, short: "BRK" },
  brkDown: { name: "Close below 20-candle low", bias: -1, short: "BRK" },
  volUp: { name: "Volume 3× average, green candle", bias: 1, short: "VOL" },
  volDown: { name: "Volume 3× average, red candle", bias: -1, short: "VOL" },
};
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export function signalScan(c) {
  if (c.length < 40) return null;
  const closes = c.map((b) => b.close);
  const r = rsi(closes), md = macd(closes), e9 = ema(closes, 9), e21 = ema(closes, 21);
  const hits = [];
  const crossUp = (a, b, i) => a[i] != null && b[i] != null && a[i - 1] != null && b[i - 1] != null && a[i] > b[i] && a[i - 1] <= b[i - 1];
  for (let i = 21; i < c.length; i++) {
    const found = [];
    if (r[i] != null && r[i - 1] != null && r[i] > 30 && r[i - 1] <= 30) found.push("rsiUp");
    if (r[i] != null && r[i - 1] != null && r[i] < 70 && r[i - 1] >= 70) found.push("rsiDown");
    if (crossUp(md.line, md.signal, i)) found.push("macdUp");
    if (crossUp(md.signal, md.line, i)) found.push("macdDown");
    if (crossUp(e9, e21, i)) found.push("emaUp");
    if (crossUp(e21, e9, i)) found.push("emaDown");
    let hi = -Infinity, lo = Infinity, vs = 0, vn = 0;
    for (let k = i - 20; k < i; k++) {
      hi = Math.max(hi, c[k].high);
      lo = Math.min(lo, c[k].low);
      if (c[k].volume > 0) (vs += c[k].volume), vn++;
    }
    if (c[i].close > hi && c[i - 1].close <= hi) found.push("brkUp");
    if (c[i].close < lo && c[i - 1].close >= lo) found.push("brkDown");
    if (vn >= 15 && c[i].volume > 3 * (vs / vn)) found.push(c[i].close >= c[i].open ? "volUp" : "volDown");
    for (const k of found) {
      const a5 = c[i + 5], a10 = c[i + 10];
      hits.push({ k, i, time: c[i].time, price: c[i].close, r5: a5 ? (a5.close / c[i].close - 1) * 100 : null, r10: a10 ? (a10.close / c[i].close - 1) * 100 : null });
    }
  }
  const stats = Object.keys(SIGNALS).map((k) => {
    const all = hits.filter((h) => h.k === k);
    const d5 = all.filter((h) => h.r5 != null).map((h) => h.r5);
    const d10 = all.filter((h) => h.r10 != null).map((h) => h.r10);
    const bias = SIGNALS[k].bias;
    const lastHit = all.at(-1);
    return {
      k,
      n: all.length,
      done: d5.length,
      worked: d5.length ? (d5.filter((v) => (bias > 0 ? v > 0 : v < 0)).length / d5.length) * 100 : null,
      med5: median(d5),
      med10: median(d10),
      ago: lastHit ? c.length - 1 - lastHit.i : null,
    };
  });
  return { hits, stats };
}
export function SignalsTool({ scan, pick, setPick }) {
  if (!scan) return <p className="text-[11px] text-emerald-200/60">Needs at least 40 real candles. Try a shorter timeframe.</p>;
  const fresh = scan.stats.filter((s) => s.ago != null && s.ago <= 3);
  return (
    <div className="space-y-2 text-[11px]">
      {fresh.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {fresh.map((s) => (
            <span key={s.k} className={`px-1.5 py-0.5 rounded-md text-[10px] font-black border ${SIGNALS[s.k].bias > 0 ? "border-emerald-500/50 text-emerald-200 bg-emerald-500/10" : "border-red-500/50 text-red-200 bg-red-500/10"}`}>
              Just now: {SIGNALS[s.k].name}
              {s.ago ? ` (${s.ago} ago)` : ""}
            </span>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-[9px] uppercase text-emerald-200/50">
              <th className="text-left font-black py-1">Signal (tap to mark)</th>
              <th className="text-right font-black">Times</th>
              <th className="text-right font-black">Went right</th>
              <th className="text-right font-black">Median 5 / 10</th>
            </tr>
          </thead>
          <tbody>
            {scan.stats.map((s) => (
              <tr key={s.k} onClick={() => setPick(pick === s.k ? "" : s.k)} className={`cursor-pointer border-t border-emerald-900/40 ${pick === s.k ? "bg-emerald-500/15" : "hover:bg-emerald-500/5"}`}>
                <td className="py-1 pr-1">
                  <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1 ${SIGNALS[s.k].bias > 0 ? "bg-emerald-400" : "bg-red-400"}`} />
                  <span className={pick === s.k ? "text-white font-black" : "text-emerald-100/85"}>{SIGNALS[s.k].name}</span>
                </td>
                <td className="text-right font-mono text-emerald-100/80">{s.n}</td>
                <td className={`text-right font-mono ${s.worked == null ? "text-emerald-200/40" : s.worked >= 55 ? "text-emerald-300" : s.worked <= 45 ? "text-red-300" : "text-emerald-100"}`}>{s.worked == null ? "—" : `${Math.round(s.worked)}%`}</td>
                <td className="text-right font-mono text-[10px]">
                  <span className={s.med5 > 0 ? "text-emerald-300" : s.med5 < 0 ? "text-red-300" : "text-emerald-200/40"}>{pct(s.med5, 1)}</span>
                  <span className="text-emerald-200/30"> / </span>
                  <span className={s.med10 > 0 ? "text-emerald-300" : s.med10 < 0 ? "text-red-300" : "text-emerald-200/40"}>{pct(s.med10, 1)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[9px] text-emerald-200/40">
        Every time each signal fired on the candles shown, and how price really moved 5 and 10 candles later. &quot;Went right&quot; = moved the signal&apos;s way after 5 candles. Tap a signal to mark each time on the chart. Past
        results on this coin only; few times = weak evidence.
      </p>
    </div>
  );
}

// ---------- Volatility: how wild the coin is now compared with its own past (shown candles) ----------
const pctRank = (arr, v) => {
  const a = arr.filter((x) => x != null && Number.isFinite(x));
  return a.length ? Math.round((a.filter((x) => x <= v).length / a.length) * 100) : null;
};
export function volatilityStats(c) {
  if (c.length < 30) return null;
  const closes = c.map((b) => b.close);
  const a = atr(c);
  const atrPct = a.map((v, i) => (v != null && closes[i] ? (v / closes[i]) * 100 : null));
  const bb = bollinger(closes);
  const bw = bb.mid.map((m, i) => (m && bb.upper[i] != null ? ((bb.upper[i] - bb.lower[i]) / m) * 100 : null));
  const ranges = c.map((b) => (b.open > 0 ? ((b.high - b.low) / b.open) * 100 : null)).filter((v) => v != null);
  const moves = c.slice(1).map((b, i) => (closes[i] ? (b.close / closes[i] - 1) * 100 : null)).filter((v) => v != null);
  let peak = closes[0], dd = 0, up = 0, down = 0, bestUp = 0, bestDown = 0;
  for (let i = 0; i < closes.length; i++) {
    peak = Math.max(peak, closes[i]);
    dd = Math.max(dd, (1 - closes[i] / peak) * 100);
    if (i) {
      if (closes[i] > closes[i - 1]) (up++, (down = 0));
      else if (closes[i] < closes[i - 1]) (down++, (up = 0));
      bestUp = Math.max(bestUp, up);
      bestDown = Math.max(bestDown, down);
    }
  }
  const nowAtr = atrPct.at(-1), nowBw = bw.at(-1);
  const sd = (xs) => {
    if (xs.length < 2) return null;
    const m = xs.reduce((t, v) => t + v, 0) / xs.length;
    return Math.sqrt(xs.reduce((t, v) => t + (v - m) ** 2, 0) / (xs.length - 1));
  };
  return {
    atrAbs: a.at(-1),
    atrPct: nowAtr,
    atrRank: nowAtr != null ? pctRank(atrPct, nowAtr) : null,
    bw: nowBw,
    bwRank: nowBw != null ? pctRank(bw, nowBw) : null,
    medRange: median(ranges),
    sd20: sd(moves.slice(-20)),
    sdAll: sd(moves),
    bigUp: moves.length ? Math.max(...moves) : null,
    bigDown: moves.length ? Math.min(...moves) : null,
    maxDd: dd,
    streakUp: bestUp,
    streakDown: bestDown,
    last: closes.at(-1),
  };
}
export function VolatilityTool({ v }) {
  if (!v) return <p className="text-[11px] text-emerald-200/60">Needs at least 30 real candles.</p>;
  const squeeze = v.bwRank != null && v.bwRank <= 15;
  const wild = v.atrRank != null && v.atrRank >= 85;
  const calm = !squeeze && v.atrRank != null && v.atrRank <= 25;
  const Tile = ({ l, val, sub, cls = "text-white", wide = false }) => (
    <div className={`bg-black/30 rounded-lg px-2 py-1.5 min-w-0 ${wide ? "col-span-2" : ""}`}>
      <p className="text-[9px] text-emerald-200/50 truncate">{l}</p>
      <p className={`font-mono font-black text-[12px] truncate ${cls}`}>{val}</p>
      {sub && <p className="text-[9px] text-emerald-200/45 truncate">{sub}</p>}
    </div>
  );
  return (
    <div className="space-y-2 text-[11px]">
      <div className={`rounded-lg px-2 py-1.5 text-[11px] font-black border ${squeeze ? "border-amber-400/50 bg-amber-500/10 text-amber-100" : wild ? "border-red-500/50 bg-red-500/10 text-red-100" : "border-emerald-800/60 bg-black/30 text-emerald-100"}`}>
        {squeeze
          ? `Squeeze: the Bollinger bands are tighter than ${100 - v.bwRank}% of the candles shown. Quiet stretches like this often end in a big move (either way).`
          : wild
          ? `Wild: candles are swinging more than ${v.atrRank}% of the time shown. Use wider stops or a smaller size.`
          : calm
          ? `Calm: candles are moving less than ${100 - v.atrRank}% of the time shown. Quiet periods tend to be followed by bigger moves.`
          : `Normal: volatility is around its usual level for this coin (busier than ${v.atrRank ?? "—"}% of the candles shown).`}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Tile l="Typical candle move (ATR 14)" val={`${fp(v.atrAbs)} · ${v.atrPct?.toFixed(2)}%`} sub={`busier than ${v.atrRank ?? "—"}% of the time`} />
        <Tile l="Band width (Bollinger 20)" val={`${v.bw?.toFixed(2)}%`} sub={`wider than ${v.bwRank ?? "—"}% of the time`} />
        <Tile wide l="Next candle, ±1 ATR (typical range, not a forecast)" val={`${fp(v.last - v.atrAbs)} – ${fp(v.last + v.atrAbs)}`} />
        <Tile l="Median high-low range" val={`${v.medRange?.toFixed(2)}%`} sub="per candle" />
        <Tile l="Swing per candle" val={`${v.sd20?.toFixed(2)}% now`} sub={`${v.sdAll?.toFixed(2)}% over all shown`} cls={v.sd20 > v.sdAll * 1.3 ? "text-red-300" : v.sd20 < v.sdAll * 0.7 ? "text-amber-200" : "text-white"} />
        <Tile l="Deepest drop from a high" val={`-${v.maxDd.toFixed(1)}%`} cls="text-red-300" />
        <Tile l="Biggest candle up / down" val={`${pct(v.bigUp, 1)} / ${pct(v.bigDown, 1)}`} />
        <Tile l="Longest run up / down" val={`${v.streakUp} / ${v.streakDown} candles`} />
      </div>
      <p className="text-[9px] text-emerald-200/40">All measured on the real candles shown. The chart marks ±1 ATR around the last price.</p>
    </div>
  );
}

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
  const vs = useMemo(() => volumeSummary(clean), [clean]);
  if (!vs) return <p className="text-[11px] text-emerald-200/60">Needs at least 10 real candles with volume.</p>;
  const { vp, va, vaHigh, vaLow } = vs;
  const max = Math.max(...vp.rows.map((r) => r.vol));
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
