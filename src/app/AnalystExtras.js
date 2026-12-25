"use client";

// AI Analyst: "Your past analyses", the analyses run in this browser (kept here only), each with the price at the time and the real
// move since, so visitors can see how a read played out. Nothing is estimated.
import { useEffect, useMemo, useState } from "react";
import { History, Trash2 } from "lucide-react";
import { binanceJson } from "./binance";
import { formatExactPrice } from "./chartHelpers";

const pct = (v, d = 1) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}%` : "—");
const tone = (v) => (v > 0 ? "text-emerald-400" : v < 0 ? "text-red-400" : "text-emerald-100");
const HIST_KEY = "pr_ai_hist_v1";
const labelCls = (s) => (s >= 0.15 ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : s <= -0.15 ? "bg-red-500/15 text-red-300 border-red-500/40" : "bg-amber-500/10 text-amber-200 border-amber-500/30");

export function readHistory() {
  try {
    const v = JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
// Called when an analysis finishes: price, bias and the first buy/sell zones at that moment
export function saveAnalysis(a, coin) {
  if (!coin?.sym || !(a?.price > 0)) return;
  const entry = { sym: coin.sym, id: coin.id || null, name: coin.name, at: Date.now(), price: a.price, bias: a.bias, score: a.score, confidence: a.confidence, buy: a.buyZones?.[0] ? { lo: a.buyZones[0].lo, hi: a.buyZones[0].hi } : null, sell: a.sellZones?.[0] ? { lo: a.sellZones[0].lo, hi: a.sellZones[0].hi } : null, stop: a.stop ?? null };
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
  // coins known by their id (any exchange), and older entries that only have a Binance ticker
  const syms = useMemo(() => [...new Set(list.filter((x) => !x.id).map((x) => x.sym))].join(","), [list]);
  const ids = useMemo(() => [...new Set(list.map((x) => x.id).filter(Boolean))].join(","), [list]);
  useEffect(() => {
    if (!syms && !ids) return;
    let off = false;
    const get = async () => {
      const q = encodeURIComponent(JSON.stringify(syms.split(",").map((s) => `${s}USDT`)));
      const [j, l] = await Promise.all([
        syms ? binanceJson(`/api/v3/ticker/price?symbols=${q}`).catch(() => null) : null,
        ids ? fetch(`/api/cex-live?bn=1&ids=${ids}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null) : null,
      ]);
      if (off) return;
      const bySym = Array.isArray(j) ? Object.fromEntries(j.map((t) => [t.symbol.replace(/USDT$/, ""), Number(t.price)])) : {};
      const byId = Object.fromEntries(Object.entries(l?.prices || {}).map(([id, x]) => [id, x.p]));
      setNow((o) => ({ ...o, ...bySym, ...byId }));
    };
    get();
    const id = setInterval(() => document.visibilityState === "visible" && get(), 30_000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [syms, ids]);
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
          const p = now[x.id || x.sym];
          const move = p > 0 ? (p / x.price - 1) * 100 : null;
          const right = move == null || Math.abs(x.score) < 0.1 ? null : Math.sign(move) === Math.sign(x.score);
          const inBuy = p > 0 && x.buy && p >= x.buy.lo && p <= x.buy.hi;
          const hitStop = p > 0 && x.stop && p < x.stop;
          return (
            <button key={`${x.sym}-${x.at}`} type="button" disabled={busy} onClick={() => onPick(x)} className="text-left bg-[#040a07] border border-emerald-900/60 hover:border-emerald-500/60 rounded-xl p-2.5 space-y-1 disabled:opacity-60">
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
