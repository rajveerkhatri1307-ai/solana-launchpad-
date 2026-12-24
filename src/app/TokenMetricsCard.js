"use client";

// Token Metrics data in the AI Analyst (from /api/token-metrics, which keeps the API key on the server).
// Their own AI grades and signals, credited to Token Metrics and kept apart from CreateCrypto's own read.
import { useState } from "react";
import { BadgeCheck, ChevronDown } from "lucide-react";

export async function loadTokenMetrics(sym, ms = 6000) {
  try {
    const r = await fetch(`/api/token-metrics?sym=${encodeURIComponent(sym)}`, { cache: "no-store", signal: AbortSignal.timeout(ms) });
    const j = await r.json();
    return j?.enabled ? j : null;
  } catch {
    return null;
  }
}

const sigTxt = (v) => (v === 1 ? "Bullish" : v === -1 ? "Bearish" : v === 0 ? "No signal" : null);
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "");
const gradeCls = (v) => (v == null ? "text-emerald-100/50" : v >= 65 ? "text-emerald-300" : v >= 50 ? "text-amber-200" : "text-red-300");
const pctTxt = (v) => (v == null ? null : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`);

// Lines for the AI's brief: third-party figures, named as such
export function tmBrief(tm) {
  if (!tm) return "";
  const out = [];
  const g = tm.grade, s = tm.signal, i = tm.investor;
  if (g?.trader != null) out.push(`Token Metrics AI Trader Grade (0-100, short-term, their model): ${g.trader.toFixed(1)}${g.traderChange24h != null ? ` (24h change ${pctTxt(g.traderChange24h)})` : ""}${g.ta != null ? `, TA grade ${g.ta.toFixed(1)}` : ""}${g.quant != null ? `, quant grade ${g.quant.toFixed(1)}` : ""}, as of ${day(g.date)}.`);
  if (s?.signal != null) out.push(`Token Metrics AI trading signal: ${sigTxt(s.signal)} since ${day(s.since)}${s.signalReturns != null ? `; their signal's past returns ${pctTxt(s.signalReturns)}` : ""}${s.holdingReturns != null ? ` vs holding ${pctTxt(s.holdingReturns)}` : ""}.`);
  if (i?.investor != null) out.push(`Token Metrics Investor Grade (long-term): ${i.investor.toFixed(1)}${i.fundamental != null ? `, fundamental ${i.fundamental.toFixed(1)}` : ""}${i.technology != null ? `, technology ${i.technology.toFixed(1)}` : ""}.`);
  if (!out.length) return "";
  return `\nThird-party view (Token Metrics, an AI crypto research firm; their model, not computed from this brief; mention it as theirs and compare it with our own read):\n${out.join("\n")}`;
}

function Grade({ label, v, sub }) {
  return (
    <div className="bg-black/30 border border-emerald-900/50 rounded-xl px-2.5 py-2">
      <p className="text-[10px] font-bold text-emerald-100/50">{label}</p>
      <p className={`font-black text-xl leading-tight ${gradeCls(v)}`}>
        {v != null ? v.toFixed(1) : "—"}
        <span className="text-[10px] text-emerald-100/40 font-bold"> /100</span>
      </p>
      {v != null && (
        <span className="block mt-1 h-1 rounded-full bg-emerald-950 overflow-hidden">
          <span className={`block h-full ${v >= 65 ? "bg-emerald-400" : v >= 50 ? "bg-amber-300" : "bg-red-400"}`} style={{ width: `${Math.min(100, v)}%` }} />
        </span>
      )}
      {sub && <p className="text-[10px] text-emerald-100/45 mt-0.5">{sub}</p>}
    </div>
  );
}

export default function TokenMetricsCard({ tm }) {
  const [open, setOpen] = useState("");
  if (!tm) return null;
  const g = tm.grade, s = tm.signal, i = tm.investor, r = tm.report;
  if (!g && !s && !i && !r) return null;
  const sig = sigTxt(s?.signal);
  const hist = g?.history || [];
  const W = 200, H = 34;
  const line = hist.length > 1 ? hist.map(([, v], k) => `${(k / (hist.length - 1)) * W},${H - (v / 100) * H}`).join(" ") : null;

  return (
    <section className="bg-[#07110c] border border-sky-500/30 rounded-2xl p-3 sm:p-4">
      <div className="flex items-center gap-2 mb-2.5">
        <BadgeCheck className="w-4 h-4 text-sky-300 shrink-0" />
        <h3 className="font-black text-white text-[13px] sm:text-sm flex-1 min-w-0 truncate">Token Metrics AI view</h3>
        <span className="text-[10px] font-bold text-emerald-100/45">{g?.date ? `as of ${day(g.date)}` : ""}</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {g?.trader != null && <Grade label="Trader Grade (short-term)" v={g.trader} sub={g.traderChange24h != null ? `24h ${pctTxt(g.traderChange24h)}` : null} />}
        {i?.investor != null && <Grade label="Investor Grade (long-term)" v={i.investor} sub={i.change7d != null ? `7d ${pctTxt(i.change7d)}` : null} />}
        {g?.ta != null && <Grade label="Technical grade" v={g.ta} />}
        {g?.quant != null && <Grade label="Quant grade" v={g.quant} />}
        {i?.fundamental != null && <Grade label="Fundamental grade" v={i.fundamental} />}
        {i?.technology != null && <Grade label="Technology grade" v={i.technology} />}
        {sig && (
          <div className="bg-black/30 border border-emerald-900/50 rounded-xl px-2.5 py-2">
            <p className="text-[10px] font-bold text-emerald-100/50">AI trading signal</p>
            <p className={`font-black text-xl leading-tight ${s.signal === 1 ? "text-emerald-300" : s.signal === -1 ? "text-red-300" : "text-amber-200"}`}>{sig}</p>
            {s.since && <p className="text-[10px] text-emerald-100/45">since {day(s.since)}</p>}
            {(s.signalReturns != null || s.holdingReturns != null) && (
              <p className="text-[10px] text-emerald-100/55">
                Signal {pctTxt(s.signalReturns) ?? "—"} · holding {pctTxt(s.holdingReturns) ?? "—"}
              </p>
            )}
          </div>
        )}
      </div>
      {line && (
        <div className="mt-2">
          <p className="text-[10px] font-bold text-emerald-100/45">Trader Grade, last {hist.length} readings</p>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-9" preserveAspectRatio="none" aria-hidden>
            <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
            <polyline points={line} fill="none" stroke="#38bdf8" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      )}
      {r && (
        <div className="mt-2 space-y-1">
          {[
            ["trader", "Their trader report"],
            ["fundamental", "Their fundamental report"],
            ["technology", "Their technology report"],
          ]
            .filter(([k]) => r[k])
            .map(([k, label]) => (
              <div key={k} className="border border-emerald-900/50 rounded-lg">
                <button type="button" onClick={() => setOpen(open === k ? "" : k)} className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11.5px] font-black text-emerald-100/80 hover:text-white">
                  {label}
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open === k ? "rotate-180" : ""}`} />
                </button>
                {open === k && <p className="px-2.5 pb-2 text-[11.5px] text-emerald-100/70 whitespace-pre-line leading-relaxed max-h-72 overflow-y-auto">{r[k]}</p>}
              </div>
            ))}
        </div>
      )}
      <p className="text-[10px] text-emerald-100/40 mt-2 leading-snug">
        Data from Token Metrics&apos; AI models (their grades go from 0 to 100; higher is better). It is their view, shown next to ours, not part of CreateCrypto&apos;s score. Not financial advice.
        {tm.stale ? " Showing their last answer." : ""}
      </p>
    </section>
  );
}
