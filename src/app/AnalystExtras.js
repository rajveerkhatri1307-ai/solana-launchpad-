"use client";

// AI Analyst extras.
// MarketScan: a quick read of the major coins at once from Binance's real daily and 4-hour candles (trend score on
// both, RSI, distance from the 200-day average, 7- and 30-day moves, distance from the 1-year high), ranked strongest
// to weakest; tapping a coin runs the full deep analysis.
// PastAnalyses: the analyses run in this browser (kept here only), each with the price at the time and the real
// move since, so visitors can see how a read played out. Nothing is estimated.
import { useEffect, useMemo, useState } from "react";
import { Radar, History, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { binanceJson } from "./binance";
import { technicalRead, sma, rsi } from "./analyzerMath";
import { formatExactPrice } from "./chartHelpers";

const pct = (v, d = 1) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}%` : "—");
const tone = (v) => (v > 0 ? "text-emerald-400" : v < 0 ? "text-red-400" : "text-emerald-100");
const HIST_KEY = "pr_ai_hist_v1";
let scanCache = null; // { at, rows }

const candles = (k) => (Array.isArray(k) ? k.map((r) => ({ time: Math.floor(Number(r[0]) / 1000), open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] })).filter((c) => c.close > 0) : []);

async function readCoin(sym) {
  const [d, h4] = await Promise.all([binanceJson(`/api/v3/klines?symbol=${sym}USDT&interval=1d&limit=365`), binanceJson(`/api/v3/klines?symbol=${sym}USDT&interval=4h&limit=200`)]);
  const daily = candles(d), four = candles(h4);
  if (daily.length < 60 || four.length < 30) return null;
  if (Date.now() - four.at(-1).time * 1000 > 86400_000) return null; // Binance no longer trades this pair
  const closes = daily.map((c) => c.close);
  const last = four.at(-1).close;
  const rd = technicalRead(daily.slice(-250)), r4 = technicalRead(four);
  const m200 = closes.length >= 200 ? sma(closes, 200).at(-1) : null;
  const yearHi = Math.max(...daily.map((c) => c.high));
  const back = (n) => (closes.length > n ? (last / closes[closes.length - 1 - n] - 1) * 100 : null);
  const score = (rd.enough ? (rd.score / rd.max) * 0.6 : 0) + (r4.enough ? (r4.score / r4.max) * 0.4 : 0);
  return { sym, last, score, daily: rd, h4: r4, rsi: rsi(closes).at(-1), dist200: m200 ? (last / m200 - 1) * 100 : null, d7: back(7), d30: back(30), fromHi: (last / yearHi - 1) * 100 };
}

const label = (s) => (s >= 0.45 ? "Strong bullish" : s >= 0.15 ? "Bullish" : s <= -0.45 ? "Strong bearish" : s <= -0.15 ? "Bearish" : "Neutral");
const labelCls = (s) => (s >= 0.15 ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : s <= -0.15 ? "bg-red-500/15 text-red-300 border-red-500/40" : "bg-amber-500/10 text-amber-200 border-amber-500/30");

export function MarketScan({ coins, onPick, busy }) {
  const [rows, setRows] = useState(scanCache?.rows || null);
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState("score");
  const [tmScan, setTmScan] = useState(null); // Token Metrics' trader grade per coin, when the site has a key
  useEffect(() => {
    fetch("/api/token-metrics?scan=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => j?.enabled && j.coins && Object.keys(j.coins).length && setTmScan(j.coins))
      .catch(() => {});
  }, []);

  const scan = async (force = false) => {
    if (!force && scanCache && Date.now() - scanCache.at < 10 * 60_000) return setRows(scanCache.rows);
    setLoading(true);
    const out = [];
    // a few at a time, so Binance's per-minute limit is never touched
    for (let i = 0; i < coins.length; i += 5) {
      const part = await Promise.all(coins.slice(i, i + 5).map(([s]) => readCoin(s).catch(() => null)));
      out.push(...part.filter(Boolean));
      setRows([...out]);
    }
    scanCache = { at: Date.now(), rows: out };
    setLoading(false);
  };
  useEffect(() => {
    scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sorted = useMemo(() => {
    const r = [...(rows || [])];
    const k = { score: (x) => x.score, d7: (x) => x.d7 ?? -1e9, d30: (x) => x.d30 ?? -1e9, rsi: (x) => x.rsi ?? -1e9, dist200: (x) => x.dist200 ?? -1e9 }[sort];
    return r.sort((a, b) => k(b) - k(a));
  }, [rows, sort]);
  const bull = (rows || []).filter((r) => r.score >= 0.15).length, bear = (rows || []).filter((r) => r.score <= -0.15).length;

  return (
    <section className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 sm:p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-black text-white text-sm sm:text-base">
          <Radar className="w-4 h-4 text-cyan-300" /> Market scan
          <span className="text-[10.5px] font-bold text-emerald-200/50">{coins.length} major coins · daily + 4h trend · Binance</span>
        </h3>
        <div className="flex items-center gap-1.5">
          {rows?.length > 0 && (
            <span className="text-[11px] font-black text-emerald-200/60">
              <span className="text-emerald-400">{bull} bullish</span> · <span className="text-red-400">{bear} bearish</span>
            </span>
          )}
          <button type="button" onClick={() => scan(true)} disabled={loading} className="p-1.5 rounded-lg border border-emerald-900/70 text-emerald-200 hover:text-white disabled:opacity-50" aria-label="Scan again">
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
      {!rows?.length && <p className="text-xs text-emerald-200/50 text-center py-6">{loading ? "Reading Binance candles…" : "Binance didn't answer. Tap refresh to try again."}</p>}
      {rows?.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[640px]">
            <thead>
              <tr className="text-emerald-200/50 text-left">
                <th className="py-1.5 px-2">Coin</th>
                <th className="py-1.5 px-2 text-right">Price</th>
                {[
                  ["score", "Trend"],
                  ["d7", "7 days"],
                  ["d30", "30 days"],
                  ["rsi", "RSI (1D)"],
                  ["dist200", "vs 200D avg"],
                ].map(([k, l]) => (
                  <th key={k} className="py-1.5 px-2 text-right">
                    <button type="button" onClick={() => setSort(k)} className={`font-black ${sort === k ? "text-white underline" : "hover:text-white"}`}>
                      {l}
                    </button>
                  </th>
                ))}
                <th className="py-1.5 px-2 text-right">From 1y high</th>
                {tmScan && (
                  <th className="py-1.5 px-2 text-right" title="Token Metrics' AI Trader Grade (0-100) and their AI signal">
                    TM grade
                  </th>
                )}
                <th className="py-1.5 px-2" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.sym} className="border-t border-emerald-900/40">
                  <td className="py-1.5 px-2 font-black text-white">{r.sym}</td>
                  <td className="py-1.5 px-2 text-right font-mono text-white/85">{formatExactPrice(r.last)}</td>
                  <td className="py-1.5 px-2 text-right">
                    <span className={`inline-block px-1.5 py-0.5 rounded border text-[10.5px] font-black ${labelCls(r.score)}`} title={`Daily: ${r.daily.verdict || "—"} · 4h: ${r.h4.verdict || "—"}`}>
                      {label(r.score)}
                    </span>
                  </td>
                  <td className={`py-1.5 px-2 text-right font-black ${tone(r.d7)}`}>{pct(r.d7)}</td>
                  <td className={`py-1.5 px-2 text-right font-black ${tone(r.d30)}`}>{pct(r.d30)}</td>
                  <td className={`py-1.5 px-2 text-right font-mono ${r.rsi >= 70 ? "text-red-300" : r.rsi <= 30 ? "text-emerald-300" : "text-white/85"}`}>{r.rsi != null ? r.rsi.toFixed(0) : "—"}</td>
                  <td className={`py-1.5 px-2 text-right font-black ${tone(r.dist200)}`}>{pct(r.dist200)}</td>
                  <td className="py-1.5 px-2 text-right text-red-300/90">{pct(r.fromHi)}</td>
                  {tmScan && (
                    <td className="py-1.5 px-2 text-right font-mono text-sky-200">
                      {tmScan[r.sym]?.trader != null ? tmScan[r.sym].trader.toFixed(0) : "—"}
                      {tmScan[r.sym]?.signal === 1 ? <span className="text-emerald-400"> ▲</span> : tmScan[r.sym]?.signal === -1 ? <span className="text-red-400"> ▼</span> : null}
                    </td>
                  )}
                  <td className="py-1.5 px-2 text-right">
                    <button type="button" disabled={busy} onClick={() => onPick(r.sym)} className="px-2 py-1 rounded-md bg-emerald-500 text-black text-[10.5px] font-black disabled:opacity-50">
                      Deep analysis
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[10px] text-emerald-200/40">Trend = the auto read (EMAs, RSI, MACD, momentum, volume) on the daily candles (60%) and 4-hour candles (40%). Computed from Binance&apos;s real candles; past behaviour, not a forecast.{tmScan ? " TM grade = Token Metrics' own AI Trader Grade (0-100) with their AI signal (▲ bullish, ▼ bearish), shown as theirs." : ""}</p>
    </section>
  );
}

export function readHistory() {
  try {
    const v = JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
// Called when an analysis finishes: price, bias and the first buy/sell zones at that moment
export function saveAnalysis(a, name) {
  if (!a?.sym || !(a.price > 0)) return;
  const entry = { sym: a.sym.replace(/USDT$/, ""), name, at: Date.now(), price: a.price, bias: a.bias, score: a.score, confidence: a.confidence, buy: a.buyZones?.[0] ? { lo: a.buyZones[0].lo, hi: a.buyZones[0].hi } : null, sell: a.sellZones?.[0] ? { lo: a.sellZones[0].lo, hi: a.sellZones[0].hi } : null, stop: a.stop ?? null };
  try {
    const list = readHistory().filter((x) => !(x.sym === entry.sym && entry.at - x.at < 3600_000)); // one per coin per hour
    localStorage.setItem(HIST_KEY, JSON.stringify([entry, ...list].slice(0, 30)));
    window.dispatchEvent(new Event("pr:ai-hist"));
  } catch {}
}

const ago = (ms) => {
  const s = Math.floor((Date.now() - ms) / 1000);
  return s < 3600 ? `${Math.max(1, Math.floor(s / 60))}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};

export function PastAnalyses({ onPick, busy }) {
  const [list, setList] = useState([]);
  const [now, setNow] = useState({});
  useEffect(() => {
    const read = () => setList(readHistory());
    read();
    window.addEventListener("pr:ai-hist", read);
    return () => window.removeEventListener("pr:ai-hist", read);
  }, []);
  const syms = useMemo(() => [...new Set(list.map((x) => x.sym))].join(","), [list]);
  useEffect(() => {
    if (!syms) return;
    let off = false;
    const get = async () => {
      const q = encodeURIComponent(JSON.stringify(syms.split(",").map((s) => `${s}USDT`)));
      const j = await binanceJson(`/api/v3/ticker/price?symbols=${q}`).catch(() => null);
      if (!off && Array.isArray(j)) setNow(Object.fromEntries(j.map((t) => [t.symbol.replace(/USDT$/, ""), Number(t.price)])));
    };
    get();
    const id = setInterval(() => document.visibilityState === "visible" && get(), 30_000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [syms]);
  if (!list.length) return null;
  const clear = () => {
    try {
      localStorage.removeItem(HIST_KEY);
    } catch {}
    setList([]);
  };
  return (
    <section className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 sm:p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-black text-white text-sm sm:text-base">
          <History className="w-4 h-4 text-amber-300" /> Your past analyses
          <span className="text-[10.5px] font-bold text-emerald-200/50">how each read played out · this browser only</span>
        </h3>
        <button type="button" onClick={clear} className="p-1.5 rounded-lg border border-emerald-900/70 text-emerald-200/60 hover:text-white" aria-label="Clear history" title="Clear history">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
        {list.map((x) => {
          const p = now[x.sym];
          const move = p > 0 ? (p / x.price - 1) * 100 : null;
          const right = move == null || Math.abs(x.score) < 0.1 ? null : Math.sign(move) === Math.sign(x.score);
          const inBuy = p > 0 && x.buy && p >= x.buy.lo && p <= x.buy.hi;
          const hitStop = p > 0 && x.stop && p < x.stop;
          return (
            <button key={`${x.sym}-${x.at}`} type="button" disabled={busy} onClick={() => onPick(x.sym)} className="text-left bg-[#040a07] border border-emerald-900/60 hover:border-emerald-500/60 rounded-xl p-2.5 space-y-1 disabled:opacity-60">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-white text-sm">{x.sym}</span>
                <span className="text-[10.5px] text-emerald-200/50">{ago(x.at)} ago</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                <span className={`px-1.5 py-0.5 rounded border font-black ${labelCls(x.score)}`}>{x.bias}</span>
                <span className="text-emerald-200/50">{x.confidence}% confidence</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-emerald-200/60">
                  {formatExactPrice(x.price)} → <span className="text-white font-mono">{p > 0 ? formatExactPrice(p) : "…"}</span>
                </span>
                <span className={`font-black ${tone(move)}`}>{pct(move, 2)}</span>
              </div>
              <p className="text-[10.5px] text-emerald-200/55">
                {hitStop ? "Price is below the invalidation level." : inBuy ? "Price is inside the buy zone now." : right == null ? "Too early or a neutral read." : right ? "Moving the way the read leaned so far." : "Moving against the read so far."}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
