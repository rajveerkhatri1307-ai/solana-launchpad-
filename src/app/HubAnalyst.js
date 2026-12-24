"use client";

// Pro Hub "AI Analyst": pick a major coin, the browser reads its full Binance history, live order
// book and latest trades (aiAnalyst.js), computes real levels and past outcomes, and the site's AI
// writes them up. Every number shown is computed from that real data; history is shown as past
// outcomes with sample sizes, never as a promise.
import { useEffect, useMemo, useRef, useState } from "react";
import { Brain, Search, Loader2, Check, Sparkles, ShieldAlert, Target, History, Activity, Newspaper, Calculator, Database, TrendingUp, TrendingDown, Minus, MessageCircle, Send, Scale, Users, Gauge, Layers, Bitcoin } from "lucide-react";
import MiniCandleChart from "./MiniCandleChart";
import { Markdown } from "./LaunchCopilot";
import AnalystSources from "./AnalystSources";
import { collect, analyse, brief, usd, monthName } from "./aiAnalyst";
import { formatExactPrice } from "./chartHelpers";
import { binanceJson } from "./binance";
import { MarketScan, PastAnalyses, saveAnalysis } from "./AnalystExtras";

const COINS = [
  ["BTC", "Bitcoin"],
  ["ETH", "Ethereum"],
  ["SOL", "Solana"],
  ["BNB", "BNB"],
  ["XRP", "XRP"],
  ["DOGE", "Dogecoin"],
  ["ADA", "Cardano"],
  ["TRX", "TRON"],
  ["AVAX", "Avalanche"],
  ["LINK", "Chainlink"],
  ["BCH", "Bitcoin Cash"],
  ["SUI", "Sui"],
  ["DOT", "Polkadot"],
  ["LTC", "Litecoin"],
  ["NEAR", "NEAR"],
  ["PEPE", "Pepe"],
  ["SHIB", "Shiba Inu"],
  ["BONK", "Bonk"],
  ["WIF", "dogwifhat"],
  ["JUP", "Jupiter"],
];
const NAME = Object.fromEntries(COINS);

const STEPS = [
  ["history", "Full daily and weekly history"],
  ["intraday", "4-hour and 1-hour candles"],
  ["book", "Live order book and latest trades"],
  ["research", "Big traders, funding, sentiment and fundamentals"],
  ["compute", "Levels, past setups, seasonality and order flow"],
  ["ai", "AI write-up and latest news"],
];

const fmt = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : formatExactPrice(Number(n)));
const sgn = (x, d = 1) => (x == null || !Number.isFinite(x) ? "—" : `${x >= 0 ? "+" : ""}${x.toFixed(d)}%`);
const tone = (v) => (/bull/i.test(v) ? "text-emerald-400" : /bear/i.test(v) ? "text-red-400" : "text-yellow-300");
const num = (n) => Number(n || 0).toLocaleString("en-US");

const when = (t) => (t ? new Date(t * 1000).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "never");
const stat = (x) => (x ? `${x.up.toFixed(0)}% higher · median ${sgn(x.median)} · ${x.n} cases` : "—");

// one scorecard pillar: a bar to the right (bullish, green) or left (bearish, red) of the centre
function Pillar({ p }) {
  const v = Math.max(-1, Math.min(1, p.score));
  return (
    <div>
      <div className="flex justify-between gap-2 text-[11.5px] font-black">
        <span className="text-white truncate">{p.label}</span>
        <span className={v >= 0.1 ? "text-emerald-400" : v <= -0.1 ? "text-red-400" : "text-yellow-300"}>{v >= 0.1 ? "Bullish" : v <= -0.1 ? "Bearish" : "Neutral"} {v >= 0 ? "+" : ""}{v.toFixed(2)}</span>
      </div>
      <div className="grid grid-cols-2 h-2 my-1 rounded-full bg-emerald-950 overflow-hidden">
        <div className="flex justify-end border-r border-emerald-700/60">
          <div className="h-full w-full bg-red-500 origin-right" style={{ transform: `scaleX(${v < 0 ? -v : 0})` }} />
        </div>
        <div>
          <div className="h-full w-full bg-emerald-400 origin-left" style={{ transform: `scaleX(${v > 0 ? v : 0})` }} />
        </div>
      </div>
      <p className="text-[10.5px] text-emerald-100/50 leading-snug">{p.note}</p>
    </div>
  );
}

// a small line of real values (e.g. top traders' long share, one point per day)
function Spark({ values, color = "#34d399", height = 34 }) {
  const v = (values || []).filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * 100).toFixed(2)},${(height - 3 - ((x - lo) / span) * (height - 6)).toFixed(2)}`).join(" ");
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// the last report stays while the visitor moves between hub tabs
let lastReport = null;

// The AI ends its answers with ">> q1 | q2 | q3": shown as tappable follow-up questions, not as text
function splitFollow(text) {
  const sug = [];
  const body = String(text || "")
    .split("\n")
    .filter((l) => {
      const t = l.trim();
      if (t === ">" || t.startsWith(">>")) {
        sug.push(...t.replace(/^>+\s*/, "").split("|").map((x) => x.trim()).filter((x) => x.length > 2 && x.length < 120));
        return false;
      }
      return true;
    })
    .join("\n")
    .trim();
  return { body, sug: sug.slice(0, 3) };
}

// POST to the site's AI and hand each streamed event to `on`; { off } when the AI can't answer
async function streamAI(body, signal, on) {
  const res = await fetch("/api/ai-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("ndjson")) {
    const j = await res.json().catch(() => ({}));
    return { off: j.limited ? j.reply : j.nokey ? "The AI writer isn't switched on for this site yet." : "The AI writer is unavailable right now." };
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        on(JSON.parse(line));
      } catch {}
    }
  }
  return {};
}

function Card({ icon: Icon, title, right, children, className = "" }) {
  return (
    <section className={`bg-[#07110c] border border-emerald-900/60 rounded-2xl p-3 sm:p-4 ${className}`}>
      <div className="flex items-center gap-2 mb-2.5">
        {Icon && <Icon className="w-4 h-4 text-emerald-400 shrink-0" />}
        <h3 className="font-black text-white text-[13px] sm:text-sm flex-1 min-w-0 truncate">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function Bar({ value, left, right }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div>
      <div className="flex justify-between text-[10.5px] font-bold mb-1">
        <span className="text-emerald-300">{left}</span>
        <span className="text-red-300">{right}</span>
      </div>
      <div className="h-2 rounded-full bg-red-500/50 overflow-hidden">
        <div className="h-full bg-emerald-400 origin-left" style={{ transform: `scaleX(${v / 100})` }} />
      </div>
    </div>
  );
}

function Stat({ label, value, sub, cls = "text-white" }) {
  return (
    <div className="bg-black/25 border border-emerald-900/40 rounded-xl px-2.5 py-2 min-w-0">
      <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-200/50 truncate">{label}</p>
      <p className={`font-black text-sm sm:text-base truncate ${cls}`}>{value}</p>
      {sub && <p className="text-[10.5px] text-emerald-100/50 truncate">{sub}</p>}
    </div>
  );
}

function FollowUps({ rep, asking, ask, value, setValue }) {
  const chat = rep.chat || [];
  const lastDone = [...chat].reverse().find((c) => c.state === "done");
  const fromAI = splitFollow(lastDone ? lastDone.a : rep.ai).sug;
  const defaults = [
    `Is now a good time to buy ${rep.sym}?`,
    rep.a.stop ? `What if ${rep.sym} falls below ${fmt(rep.a.stop)}?` : null,
    "Explain the history numbers simply",
    "Explain this report in Hindi",
  ].filter(Boolean);
  // "Is now a good time to buy?" and "…to buy BTC?" are the same question
  const key = (q) => q.toLowerCase().split(rep.sym.toLowerCase()).join("").split(rep.name.toLowerCase()).join("").replace(/[^a-z\u0900-\u097f]/g, "");
  const asked = new Set(chat.map((c) => key(c.q)));
  const chips = [...fromAI, ...defaults].filter((q, i, all) => all.findIndex((x) => key(x) === key(q)) === i && !asked.has(key(q))).slice(0, 4);
  return (
    <div className="mt-4 pt-3 border-t border-emerald-900/60">
      <p className="flex items-center gap-1.5 text-[11px] font-black text-emerald-300 uppercase tracking-wide mb-2">
        <MessageCircle className="w-3.5 h-3.5" /> Ask the analyst about {rep.name}
      </p>

      {chat.length > 0 && (
        <div className="space-y-3 mb-3">
          {chat.map((c, i) => (
            <div key={i} className="space-y-1.5">
              <div className="flex justify-end">
                <p className="max-w-[85%] bg-emerald-500/15 border border-emerald-600/40 text-white rounded-2xl rounded-br-md px-3 py-1.5 text-[12.5px]">{c.q}</p>
              </div>
              <div className="flex gap-2">
                <div className="w-6 h-6 shrink-0 rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center">
                  <Brain className="w-3.5 h-3.5 text-black" />
                </div>
                <div className="min-w-0 flex-1 text-[12.5px] sm:text-[13px] text-emerald-50/90 leading-relaxed">
                  {c.state === "loading" ? (
                    <p className="flex items-center gap-2 text-emerald-200/70">
                      <Loader2 className="w-4 h-4 animate-spin" /> Thinking it through with {rep.sym}'s figures…
                    </p>
                  ) : (
                    <Markdown text={splitFollow(c.a).body} />
                  )}
                  {c.state === "streaming" && <span className="inline-block w-2 h-4 bg-emerald-400 align-middle animate-pulse" />}
                  {c.provider && c.state === "done" && <p className="text-[10px] text-emerald-100/35 mt-1">answered by {c.provider}</p>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!asking && chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {chips.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => ask(q)}
              className="text-left px-2.5 py-1.5 rounded-xl text-[11.5px] font-bold bg-black/30 border border-emerald-800/60 text-emerald-200 hover:border-emerald-500 hover:text-white transition"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(value);
        }}
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={500}
          placeholder={`Ask anything about ${rep.sym}: levels, timing, risk…`}
          aria-label="Follow-up question"
          className="flex-1 min-w-0 bg-black/40 border border-emerald-800/70 rounded-xl px-3 py-2.5 text-[13px] text-white placeholder:text-emerald-100/35 outline-none focus:border-emerald-500"
        />
        <button type="submit" disabled={asking || !value.trim()} aria-label="Ask" className="shrink-0 flex items-center gap-1.5 px-3.5 rounded-xl bg-emerald-500 text-black font-black text-sm disabled:opacity-50">
          {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}

export default function HubAnalyst() {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState({});
  const [err, setErr] = useState("");
  // coming back to the tab: anything that was still being written when the visitor left can't resume
  const [rep, setRep] = useState(() => {
    if (!lastReport) return null;
    const r = lastReport;
    const busyNow = r.aiState === "loading" || r.aiState === "streaming";
    return {
      ...r,
      aiState: busyNow ? (r.ai ? "done" : "off") : r.aiState,
      ai: busyNow && !r.ai ? "The write-up stopped when you left this tab. Run the analysis again for a fresh report." : r.ai,
      chat: (r.chat || []).filter((c) => c.state === "done" || c.state === "off"),
    };
  });
  const [account, setAccount] = useState("1000");
  const [riskPct, setRiskPct] = useState("1");
  const abortRef = useRef(null);
  const followAbort = useRef(null);
  const [followQ, setFollowQ] = useState("");

  useEffect(() => {
    lastReport = rep;
  }, [rep]);
  useEffect(
    () => () => {
      abortRef.current?.abort();
      followAbort.current?.abort();
    },
    []
  );

  const step = (id, label, done) => setSteps((s) => ({ ...s, [id]: { label, done: !!done } }));

  const run = async (raw) => {
    const sym = String(raw || "").toUpperCase().replace(/USDT$/, "").replace(/[^A-Z0-9]/g, "").slice(0, 12);
    if (!sym || busy) return;
    abortRef.current?.abort();
    followAbort.current?.abort();
    setBusy(true);
    setErr("");
    setSteps({});
    try {
      const pair = `${sym}USDT`;
      const [ok, info] = await Promise.all([binanceJson(`/api/v3/ticker/price?symbol=${pair}`, 8000), binanceJson(`/api/v3/exchangeInfo?symbol=${pair}`, 8000).catch(() => null)]);
      // Binance keeps answering with the last price of a pair it has stopped trading (status BREAK): never analyse stale data
      const status = info?.symbols?.[0]?.status;
      if (ok?.price && status && status !== "TRADING") throw new Error(`Binance isn't trading ${sym}/USDT right now (status: ${status}), so its candles are out of date. Try another coin.`);
      if (!ok?.price) throw new Error(`${sym} isn't traded against USDT on Binance, so there's no deep history to analyse. Try BTC, ETH, SOL or another major coin.`);
      const data = await collect(pair, step);
      step("compute", "Working out levels, past setups and order flow…");
      const a = analyse(data);
      const name = NAME[sym] || sym;
      step("compute", `Checked ${num(a.analogs?.count || 0)} similar past setups, ${a.buyZones.length + a.sellZones.length} price zones`, true);
      const report = { sym, name, a, ai: "", aiState: "loading", provider: "", news: null, chat: [], at: Date.now() };
      setRep(report);
      saveAnalysis(a, NAME[sym.replace(/USDT$/, "")]);
      setBusy(false);
      writeUp(report);
    } catch (e) {
      setErr(e?.message || "Couldn't reach Binance. Check your internet and try again.");
      setBusy(false);
    }
  };

  // The AI writes up the computed figures (streamed). The figures above stay complete without it.
  const writeUp = async (report) => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (fn) => setRep((r) => (r && r.at === report.at ? { ...r, ...fn(r) } : r));
    step("ai", "Reading the latest news and writing the report…");
    try {
      const out = await streamAI(
        {
          messages: [{ role: "user", text: `Write the full AI Analyst report for ${report.name} (${report.sym}).` }],
          context: { section: "hub", focus: `${report.name} (${report.sym}) in the Pro Hub AI Analyst` },
          analysis: brief(report.a, report.name, fmt),
          analysisCoin: report.name,
        },
        ctrl.signal,
        (ev) => {
          if (ev.t === "d") patch((r) => ({ ai: r.ai + ev.v, aiState: "streaming" }));
          else if (ev.t === "p") patch(() => ({ provider: ev.v }));
          else if (ev.t === "n") {
            patch(() => ({ news: Array.isArray(ev.items) ? ev.items : [] }));
            step("ai", `Read ${ev.items?.length || 0} latest headlines; writing the report…`);
          } else if (ev.t === "e") patch((r) => ({ aiState: r.ai ? "done" : "off", ai: r.ai ? r.ai + `\n\n${ev.v}` : ev.v }));
        }
      );
      if (out.off) {
        patch(() => ({ aiState: "off", ai: out.off }));
        step("ai", "AI write-up unavailable; every figure above is complete", true);
        return;
      }
      patch((r) => ({ aiState: r.aiState === "off" ? "off" : "done", ai: (r.ai || "").trim() }));
      step("ai", "Report written", true);
    } catch (e) {
      if (e?.name === "AbortError") return;
      patch((r) => ({ aiState: r.ai ? "done" : "off", ai: r.ai || "Connection lost while writing. Every figure above is complete." }));
      step("ai", "AI write-up interrupted; every figure above is complete", true);
    }
  };

  // Follow-up questions on the report: the AI answers from the same brief, headlines and its report
  const asking = !!rep?.chat?.some((c) => c.state === "loading" || c.state === "streaming");
  const ask = async (raw) => {
    const q = String(raw || "").trim().slice(0, 500);
    if (!q || !rep || rep.aiState !== "done" || asking) return;
    const at = rep.at;
    const idx = (rep.chat || []).length;
    const history = [
      { role: "user", text: `Write the full AI Analyst report for ${rep.name} (${rep.sym}).` },
      { role: "assistant", text: splitFollow(rep.ai).body },
      ...(rep.chat || [])
        .filter((c) => c.state === "done" && c.a)
        .slice(-4)
        .flatMap((c) => [
          { role: "user", text: c.q },
          { role: "assistant", text: splitFollow(c.a).body },
        ]),
      { role: "user", text: q },
    ];
    setFollowQ("");
    setRep((r) => (r && r.at === at ? { ...r, chat: [...(r.chat || []), { q, a: "", state: "loading", provider: "" }] } : r));
    const patchItem = (fn) => setRep((r) => (r && r.at === at ? { ...r, chat: r.chat.map((c, i) => (i === idx ? { ...c, ...fn(c) } : c)) } : r));
    const ctrl = new AbortController();
    followAbort.current = ctrl;
    try {
      const out = await streamAI(
        {
          messages: history,
          context: { section: "hub", focus: `${rep.name} (${rep.sym}) in the Pro Hub AI Analyst` },
          analysis: brief(rep.a, rep.name, fmt),
          analysisCoin: rep.name,
          analysisFollowUp: true,
          analysisNews: (rep.news || []).slice(0, 8),
        },
        ctrl.signal,
        (ev) => {
          if (ev.t === "d") patchItem((c) => ({ a: c.a + ev.v, state: "streaming" }));
          else if (ev.t === "p") patchItem(() => ({ provider: ev.v }));
          else if (ev.t === "e") patchItem((c) => ({ a: c.a ? c.a + `\n\n${ev.v}` : ev.v, state: c.a ? "done" : "off" }));
        }
      );
      if (out.off) patchItem(() => ({ a: out.off, state: "off" }));
      else patchItem((c) => ({ state: c.state === "off" ? "off" : "done", a: (c.a || "").trim() || "No answer came back. Please ask again." }));
    } catch (e) {
      if (e?.name === "AbortError") return;
      patchItem((c) => ({ state: c.a ? "done" : "off", a: c.a || "Connection lost. Please ask again." }));
    }
  };

  const a = rep?.a;
  const zoneLines = useMemo(() => {
    if (!a) return null;
    const out = [];
    a.buyZones.forEach((z, i) => out.push({ price: z.mid, color: "#0ecb81", title: `Buy ${i + 1}` }));
    a.sellZones.forEach((z, i) => out.push({ price: z.mid, color: "#f6465d", title: `Sell ${i + 1}` }));
    if (a.stop) out.push({ price: a.stop, color: "#f59e0b", title: "Invalidation", style: 0 });
    return out;
  }, [a]);

  const first = a?.buyZones?.[0];
  const sizing = useMemo(() => {
    const acc = Number(account), r = Number(riskPct);
    if (!first || !a?.stop || !(acc > 0) || !(r > 0) || first.mid <= a.stop) return null;
    const riskUsd = (acc * r) / 100;
    const perCoin = first.mid - a.stop;
    const coins = riskUsd / perCoin;
    return { riskUsd, coins, value: coins * first.mid, pctOfAcc: ((coins * first.mid) / acc) * 100 };
  }, [account, riskPct, first, a]);

  const BiasIcon = a ? (/bull/i.test(a.bias) ? TrendingUp : /bear/i.test(a.bias) ? TrendingDown : Minus) : Minus;

  return (
    <div className="space-y-3">
      {/* Hero */}
      <section className="relative overflow-clip rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#04140c] via-[#061a12] to-[#020806] p-4 sm:p-6">
        <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl ai-orb" />
        <div className="relative flex items-start gap-3 sm:gap-4">
          <div className="relative shrink-0">
            <div className="absolute inset-0 rounded-2xl bg-emerald-400/40 blur-md ai-orb" />
            <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shadow-lg">
              <Brain className="w-7 h-7 sm:w-8 sm:h-8 text-black" />
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-[10.5px] font-black tracking-[0.2em] text-emerald-300/80 uppercase">CreateCrypto AI Analyst</p>
            <h2 className="text-lg sm:text-2xl font-black text-white leading-tight">Years of real market data, read in seconds</h2>
            <p className="text-[11.5px] sm:text-[13px] text-emerald-100/70 mt-1 max-w-3xl">
              Pick a coin. The analyst reads every daily and weekly candle Binance has, plus 4h and 1h candles, the live order book and the latest trades. It finds where price really turned and traded most,
              checks what followed similar setups in the past, and the AI writes a buy/sell plan with zones, an invalidation price and the latest news.
            </p>
          </div>
        </div>

        <form
          className="relative mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(input);
          }}
        >
          <div className="flex-1 min-w-0 flex items-center gap-2 bg-black/40 border border-emerald-800/70 rounded-xl px-3">
            <Search className="w-4 h-4 text-emerald-400/70 shrink-0" />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Any Binance coin: BTC, ETH, SOL, XRP…"
              className="flex-1 min-w-0 bg-transparent py-2.5 text-sm text-white placeholder:text-emerald-100/35 outline-none"
              aria-label="Coin ticker"
            />
          </div>
          <button type="submit" disabled={busy || !input.trim()} className="shrink-0 flex items-center gap-1.5 px-4 sm:px-5 rounded-xl bg-emerald-500 text-black font-black text-sm disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Analyse
          </button>
        </form>
        <div className="relative mt-2.5 flex flex-wrap gap-1.5">
          {COINS.map(([s, n]) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => {
                setInput(s);
                run(s);
              }}
              title={n}
              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-black border transition disabled:opacity-50 ${rep?.sym === s ? "bg-emerald-500 text-black border-emerald-400" : "bg-black/30 text-emerald-200 border-emerald-800/60 hover:border-emerald-500"}`}
            >
              {s}
            </button>
          ))}
        </div>
      </section>

      {err && (
        <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/40 rounded-xl p-3 text-red-200 text-[12.5px]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          {err}
        </div>
      )}

      {/* Progress */}
      {(busy || (rep && rep.aiState !== "done" && rep.aiState !== "off")) && Object.keys(steps).length > 0 && (
        <Card icon={Database} title="Working">
          <ol className="space-y-1.5">
            {STEPS.map(([id, label]) => {
              const st = steps[id];
              return (
                <li key={id} className="flex items-center gap-2 text-[12px]">
                  {st?.done ? <Check className="w-4 h-4 text-emerald-400" /> : st ? <Loader2 className="w-4 h-4 text-emerald-300 animate-spin" /> : <span className="w-4 h-4 rounded-full border border-emerald-800" />}
                  <span className={st ? "text-white" : "text-emerald-100/40"}>{st?.label || label}</span>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {!rep && !busy && !err && (
        <div className="text-center text-emerald-100/50 text-[12.5px] py-8 border border-dashed border-emerald-900/60 rounded-2xl">Pick a coin above to start. A full analysis takes a few seconds.</div>
      )}

      {a && (
        <>
          {/* Verdict row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <Card icon={BiasIcon} title={`${rep.name} · verdict`} right={<span className="text-[10.5px] text-emerald-100/45 font-bold">{new Date(rep.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}>
              <p className={`text-2xl sm:text-3xl font-black ${tone(a.bias)}`}>{a.bias}</p>
              <div className="mt-2">
                <div className="flex justify-between text-[11px] font-bold text-emerald-100/60 mb-1">
                  <span>Confidence</span>
                  <span className="text-white">{a.confidence}%</span>
                </div>
                <div className="h-2 rounded-full bg-emerald-950 overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 origin-left" style={{ transform: `scaleX(${a.confidence / 100})` }} />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5 mt-3">
                {a.tfs.map((t) => (
                  <div key={t.id} className="bg-black/25 border border-emerald-900/40 rounded-lg px-1.5 py-1.5 text-center">
                    <p className="text-[10px] font-black text-emerald-200/60">{t.id}</p>
                    <p className={`text-[10.5px] font-black leading-tight ${tone(t.verdict)}`}>{t.verdict.replace("Strong ", "Strong\u00a0")}</p>
                    <p className="text-[9.5px] text-emerald-100/45">RSI {t.rsi != null ? t.rsi.toFixed(0) : "—"}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card icon={Activity} title="Price">
              <div className="grid grid-cols-2 gap-1.5">
                <Stat label="Now" value={fmt(a.price)} sub={`24h ${sgn(a.chg24, 2)}`} cls={a.chg24 >= 0 ? "text-emerald-400" : "text-red-400"} />
                <Stat label="From all-time high" value={sgn(a.fromAth)} sub={`ATH ${fmt(a.ath)} · ${new Date(a.athTime * 1000).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`} />
                <Stat label="1-year range" value={`${fmt(a.yearLo)}`} sub={`to ${fmt(a.yearHi)}`} />
                <Stat label="Daily move (ATR)" value={a.atrPct != null ? `${a.atrPct.toFixed(2)}%` : "—"} sub={a.vol30 != null ? `${a.vol30.toFixed(0)}% yearly volatility` : ""} />
              </div>
            </Card>

            <Card icon={Database} title="Data read for this report">
              <p className="text-2xl sm:text-3xl font-black text-white">{num(a.stats.points)}</p>
              <p className="text-[11px] text-emerald-100/55 mb-2">real data points in {(a.stats.ms / 1000).toFixed(1)} s</p>
              <ul className="text-[11.5px] text-emerald-100/75 space-y-0.5">
                <li>
                  {num(a.stats.daily)} daily candles since {new Date(a.stats.since * 1000).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
                </li>
                <li>
                  {num(a.stats.weekly)} weekly · {num(a.stats.h4)} 4-hour · {num(a.stats.h1)} 1-hour candles
                </li>
                <li>
                  {num(a.stats.book)} order-book levels · {num(a.stats.trades)} latest trades
                </li>
                {a.deriv && <li>{num(a.deriv.points)} Binance futures readings (funding, open interest, top traders)</li>}
                {a.fng && <li>{a.fng.history?.length || 0} days of the Fear &amp; Greed index</li>}
                {a.rel && <li>{num(a.stats.research.btc)} Bitcoin daily candles for comparison</li>}
                {a.coin && <li>CoinGecko fundamentals and the whole market</li>}
                {a.xr?.venues?.length > 1 && <li>Futures on {a.xr.venues.map((v) => v.venue).join(", ")}</li>}
                {a.xr?.options && <li>Deribit options book{a.xr.options.dvol ? ` + ${a.xr.options.dvol.days} days of DVOL` : ""}</li>}
                {a.xr?.coinbase && <li>Coinbase vs Binance price (US demand)</li>}
                {(a.xr?.chain || a.xr?.stables) && <li>DefiLlama {a.xr.chain ? `${a.xr.chain.name} network and ` : ""}stablecoin supply</li>}
                {a.xr?.polymarket?.length > 0 && <li>{a.xr.polymarket.length} open Polymarket markets</li>}
                <li>{rep.news ? `${rep.news.length} news headlines` : rep.aiState === "off" ? "News: unavailable" : "News: loading…"}</li>
              </ul>
            </Card>
          </div>

          {/* Research scorecard */}
          {a.pillars?.length > 0 && (
            <Card icon={Scale} title="Research scorecard" right={<span className={`text-[11px] font-black ${tone(a.bias)}`}>{a.bias} · score {a.score >= 0 ? "+" : ""}{a.score.toFixed(2)}</span>}>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-5 gap-y-3">
                {a.pillars.map((p) => (
                  <Pillar key={p.id} p={p} />
                ))}
              </div>
              <p className="text-[10.5px] text-emerald-100/40 mt-2.5">
                Each pillar is worked out from the real figures shown under it; the verdict is their weighted average (trend 30%, big traders 20%, history 15%, vs Bitcoin 15%, spot flow 10%, mood 10%, options & US demand 10%; a missing source is left out, and the weights of the rest scale up).
              </p>
            </Card>
          )}

          {/* Chart + plan */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-3">
            <Card icon={TrendingUp} title={`${rep.sym}/USDT daily chart with zones`}>
              <MiniCandleChart candles={a.candles} height={360} lines={zoneLines} spacing={5} />
              <p className="text-[10.5px] text-emerald-100/45 mt-1.5">Binance's real daily candles. Green lines: buy zones · red: sell zones · orange: invalidation.</p>
            </Card>

            <Card icon={Target} title="Trade plan">
              <p className="text-[10.5px] font-black text-emerald-300 uppercase tracking-wide mb-1">Buy zones below</p>
              {a.buyZones.length ? (
                <ul className="space-y-1.5 mb-2.5">
                  {a.buyZones.map((z, i) => (
                    <li key={i} className="bg-emerald-500/5 border border-emerald-800/50 rounded-lg px-2.5 py-1.5">
                      <div className="flex justify-between gap-2 text-[12px] font-black">
                        <span className="text-emerald-300">
                          {i + 1}. {fmt(z.lo)} – {fmt(z.hi)}
                        </span>
                        <span className="text-emerald-100/55">{sgn(z.dist)}</span>
                      </div>
                      <p className="text-[10.5px] text-emerald-100/55 leading-snug">{z.reasons.slice(0, 3).join(" · ")}</p>
                      {z.tests?.tests > 0 && (
                        <p className="text-[10.5px] font-bold text-emerald-100/75 mt-0.5">
                          {z.tests.held} of {z.tests.tests} past tests {z.tests.side === "above" ? "rejected the price" : "held"} · last {when(z.tests.lastT)}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11.5px] text-emerald-100/50 mb-2.5">No strong support found within 40% below the price.</p>
              )}
              <p className="text-[10.5px] font-black text-red-300 uppercase tracking-wide mb-1">Sell / take-profit zones above</p>
              {a.sellZones.length ? (
                <ul className="space-y-1.5 mb-2.5">
                  {a.sellZones.map((z, i) => (
                    <li key={i} className="bg-red-500/5 border border-red-900/50 rounded-lg px-2.5 py-1.5">
                      <div className="flex justify-between gap-2 text-[12px] font-black">
                        <span className="text-red-300">
                          {i + 1}. {fmt(z.lo)} – {fmt(z.hi)}
                        </span>
                        <span className="text-emerald-100/55">{sgn(z.dist)}</span>
                      </div>
                      <p className="text-[10.5px] text-emerald-100/55 leading-snug">{z.reasons.slice(0, 3).join(" · ")}</p>
                      {z.tests?.tests > 0 && (
                        <p className="text-[10.5px] font-bold text-emerald-100/75 mt-0.5">
                          {z.tests.held} of {z.tests.tests} past tests {z.tests.side === "above" ? "rejected the price" : "held"} · last {when(z.tests.lastT)}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11.5px] text-emerald-100/50 mb-2.5">No strong resistance found within 80% above the price.</p>
              )}
              <div className="grid grid-cols-2 gap-1.5">
                <Stat label="Invalidation" value={fmt(a.stop)} sub="Below buy zone 1 by 1 daily ATR" cls="text-amber-300" />
                <Stat label="Reward / risk" value={a.rr != null ? `${a.rr.toFixed(2)} : 1` : "—"} sub="Zone 1 to first sell zone" />
              </div>
            </Card>
          </div>

          {/* AI write-up + news */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-3">
            <Card
              icon={Sparkles}
              title="AI analyst report"
              right={rep.provider ? <span className="text-[10px] font-bold text-emerald-100/45">written by {rep.provider}</span> : null}
            >
              <div className="text-[12.5px] sm:text-[13px] text-emerald-50/90 leading-relaxed">
                {rep.ai ? <Markdown text={splitFollow(rep.ai).body} /> : null}
                {rep.aiState === "loading" && (
                  <p className="flex items-center gap-2 text-emerald-200/70">
                    <Loader2 className="w-4 h-4 animate-spin" /> Writing the report from the figures above…
                  </p>
                )}
                {rep.aiState === "streaming" && <span className="inline-block w-2 h-4 bg-emerald-400 align-middle animate-pulse" />}
              </div>

              {rep.aiState === "done" && (
                <FollowUps rep={rep} asking={asking} ask={ask} value={followQ} setValue={setFollowQ} />
              )}
            </Card>

            <div className="space-y-3">
              <Card icon={Newspaper} title="Latest headlines">
                {rep.news == null && rep.aiState === "off" ? (
                  <p className="text-[11.5px] text-emerald-100/50">Headlines come with the AI report, which is unavailable right now.</p>
                ) : rep.news == null ? (
                  <p className="text-[11.5px] text-emerald-100/50 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…
                  </p>
                ) : rep.news.length ? (
                  <ul className="space-y-2">
                    {rep.news.slice(0, 6).map((n, i) => (
                      <li key={i} className="text-[11.5px] leading-snug">
                        <p className="text-white font-bold">{n.title}</p>
                        <p className="text-emerald-100/45 text-[10.5px]">
                          {n.source || "News"}
                          {n.date ? ` · ${new Date(n.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11.5px] text-emerald-100/50">No recent headlines found.</p>
                )}
              </Card>

              <Card icon={Calculator} title="Position size for buy zone 1">
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <label className="text-[10.5px] font-bold text-emerald-200/60">
                    Account ($)
                    <input value={account} onChange={(e) => setAccount(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="mt-0.5 w-full bg-black/40 border border-emerald-800/60 rounded-lg px-2 py-1.5 text-white text-sm outline-none" />
                  </label>
                  <label className="text-[10.5px] font-bold text-emerald-200/60">
                    Risk per trade (%)
                    <input value={riskPct} onChange={(e) => setRiskPct(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="mt-0.5 w-full bg-black/40 border border-emerald-800/60 rounded-lg px-2 py-1.5 text-white text-sm outline-none" />
                  </label>
                </div>
                {sizing ? (
                  <p className="text-[11.5px] text-emerald-100/75 leading-relaxed">
                    Buy about <b className="text-white">{sizing.coins >= 1 ? sizing.coins.toLocaleString("en-US", { maximumFractionDigits: 2 }) : sizing.coins.toPrecision(3)} {rep.sym}</b> (
                    <b className="text-white">{usd(sizing.value)}</b>, {sizing.pctOfAcc.toFixed(0)}% of the account) near {fmt(first.mid)}. A fall to the invalidation at {fmt(a.stop)} would cost about{" "}
                    <b className="text-white">{usd(sizing.riskUsd)}</b>.{sizing.pctOfAcc > 100 ? " That's more than the account: use a smaller risk or a closer stop." : ""}
                  </p>
                ) : (
                  <p className="text-[11.5px] text-emerald-100/50">Needs a buy zone and an invalidation price.</p>
                )}
              </Card>
            </div>
          </div>

          {/* Big traders + sentiment: only figures that really loaded are shown */}
          {(() => {
            const d = a.deriv;
            const fut = d
              ? [
                  d.topLongNow != null && { label: "Top traders long", value: `${d.topLongNow.toFixed(1)}%`, sub: d.topLong7d != null ? `7 days ago ${d.topLong7d.toFixed(1)}%` : "", cls: d.topLongNow >= 50 ? "text-emerald-400" : "text-red-400" },
                  d.allLongNow != null && { label: "All accounts long", value: `${d.allLongNow.toFixed(1)}%`, sub: d.allLong7d != null ? `7 days ago ${d.allLong7d.toFixed(1)}%` : "" },
                  d.fundingNow != null && { label: "Funding (per 8h)", value: `${d.fundingNow.toFixed(4)}%`, sub: `${d.funding7d != null ? `7-day avg ${d.funding7d.toFixed(4)}% · ` : ""}${d.fundingNow >= 0 ? "longs pay" : "shorts pay"}`, cls: d.fundingNow > 0.03 ? "text-amber-300" : "text-white" },
                  d.oiUsd != null && { label: "Open interest", value: usd(d.oiUsd), sub: d.oi7d != null ? `${sgn(d.oi7d)} in 7 days${d.oi30d != null ? ` · ${sgn(d.oi30d)} in 30` : ""}` : "" },
                  d.takerRatio7d != null && { label: "Taker buy/sell (7d)", value: d.takerRatio7d.toFixed(2), sub: "above 1 = buyers more aggressive" },
                  d.fundingPositive != null && { label: "Funding positive", value: `${d.fundingPositive.toFixed(0)}%`, sub: "of the last 30 days" },
                ].filter(Boolean)
              : [];
            const c = a.coin;
            const sent = [
              a.fng?.now && { label: "Fear & Greed", value: `${a.fng.now.value} · ${a.fng.now.label}`, sub: a.fng.avg30 != null ? `30-day avg ${a.fng.avg30.toFixed(0)}` : "", cls: a.fng.now.value <= 25 ? "text-red-400" : a.fng.now.value >= 75 ? "text-emerald-400" : "text-yellow-300" },
              a.mkt?.btcDominance != null && { label: "Bitcoin dominance", value: `${a.mkt.btcDominance.toFixed(1)}%`, sub: a.mkt.totalMcapUsd ? `market ${usd(a.mkt.totalMcapUsd)}${a.mkt.mcapChange24h != null ? ` · ${sgn(a.mkt.mcapChange24h)} 24h` : ""}` : "" },
              c?.rank && { label: "Market-cap rank", value: `#${c.rank}`, sub: c.mcapUsd ? `cap ${usd(c.mcapUsd)}` : "" },
              c?.fdvUsd && { label: "Fully diluted", value: usd(c.fdvUsd), sub: c.mcapUsd ? `${((c.mcapUsd / c.fdvUsd) * 100).toFixed(0)}% of it trading` : "" },
              c?.circulating && c?.max && { label: "Supply issued", value: `${((c.circulating / c.max) * 100).toFixed(1)}%`, sub: `of max ${Math.round(c.max).toLocaleString("en-US")}` },
              c?.circulating && !c?.max && { label: "Supply issued", value: Math.round(c.circulating).toLocaleString("en-US"), sub: "no max supply" },
              c?.sentimentUpPct != null && { label: "Community votes", value: `${c.sentimentUpPct.toFixed(0)}% bullish`, sub: "CoinGecko visitors today" },
            ].filter(Boolean);
            const showFut = fut.length > 0;
            const showSent = sent.length > 0 || a.fng?.history?.length > 2 || c?.categories?.length > 0;
            if (!showFut && !showSent) return null;
            return (
              <div className={`grid grid-cols-1 ${showFut && showSent ? "lg:grid-cols-2" : ""} gap-3`}>
                {showFut && (
                  <Card icon={Users} title="Big traders & futures (Binance)" right={<span className="text-[10px] font-bold text-emerald-100/45">{d.symbol}</span>}>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {fut.map((x) => (
                        <Stat key={x.label} label={x.label} value={x.value} sub={x.sub} cls={x.cls} />
                      ))}
                    </div>
                    {d.topSeries?.length > 2 && (
                      <div className="mt-2.5">
                        <p className="text-[10.5px] font-bold text-emerald-200/55 mb-0.5">Top traders' long share, last {d.topSeries.length} days</p>
                        <Spark values={d.topSeries} />
                      </div>
                    )}
                    <p className="text-[10.5px] text-emerald-100/40 mt-1.5">Binance's top traders = its largest futures accounts by position size. Funding above ~0.03% per 8h means longs are crowded.</p>
                  </Card>
                )}
                {showSent && (
                  <Card icon={Gauge} title="Sentiment & fundamentals">
                    {sent.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {sent.map((x) => (
                          <Stat key={x.label} label={x.label} value={x.value} sub={x.sub} cls={x.cls} />
                        ))}
                      </div>
                    )}
                    {a.fng?.history?.length > 2 && (
                      <div className="mt-2.5">
                        <p className="text-[10.5px] font-bold text-emerald-200/55 mb-0.5">Fear &amp; Greed, last {a.fng.history.length} days (0 = extreme fear, 100 = extreme greed)</p>
                        <Spark values={a.fng.history.map((h) => h.value)} color="#facc15" />
                      </div>
                    )}
                    {c?.categories?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {c.categories.map((cat) => (
                          <span key={cat} className="px-2 py-0.5 rounded-md bg-black/30 border border-emerald-900/50 text-[10px] font-bold text-emerald-200/70">
                            {cat}
                          </span>
                        ))}
                      </div>
                    )}
                  </Card>
                )}
              </div>
            );
          })()}

          <AnalystSources a={a} />

          {/* Signal record + vs Bitcoin and ranges */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Card icon={Layers} title={`Signal track record on ${rep.sym}'s own history`}>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-emerald-200/50 text-left">
                      <th className="font-bold pb-1 pr-2">Signal</th>
                      <th className="font-bold pb-1 pr-2">What followed</th>
                      <th className="font-bold pb-1">Last</th>
                    </tr>
                  </thead>
                  <tbody className="text-emerald-50/85 align-top">
                    <tr className="border-t border-emerald-900/40">
                      <td className="py-1.5 pr-2 font-bold">Golden cross (50D above 200D)</td>
                      <td className="py-1.5 pr-2">90 days later: {stat(a.signals.golden.d90)}</td>
                      <td className="py-1.5 whitespace-nowrap">{when(a.signals.golden.lastT)}</td>
                    </tr>
                    <tr className="border-t border-emerald-900/40">
                      <td className="py-1.5 pr-2 font-bold">Death cross (50D below 200D)</td>
                      <td className="py-1.5 pr-2">90 days later: {stat(a.signals.death.d90)}</td>
                      <td className="py-1.5 whitespace-nowrap">{when(a.signals.death.lastT)}</td>
                    </tr>
                    <tr className="border-t border-emerald-900/40">
                      <td className="py-1.5 pr-2 font-bold">Weekly RSI 30 or less</td>
                      <td className="py-1.5 pr-2">52 weeks later: {stat(a.signals.weeklyRsiLow.w52)}</td>
                      <td className="py-1.5 whitespace-nowrap">{when(a.signals.weeklyRsiLow.lastT)}</td>
                    </tr>
                    <tr className="border-t border-emerald-900/40">
                      <td className="py-1.5 pr-2 font-bold">Weekly RSI 70 or more</td>
                      <td className="py-1.5 pr-2">12 weeks later: {stat(a.signals.weeklyRsiHigh.w12)}</td>
                      <td className="py-1.5 whitespace-nowrap">{when(a.signals.weeklyRsiHigh.lastT)}</td>
                    </tr>
                    {a.signals.under200w && (
                      <tr className="border-t border-emerald-900/40">
                        <td className="py-1.5 pr-2 font-bold">Fell below the 200-week average</td>
                        <td className="py-1.5 pr-2">52 weeks later: {stat(a.signals.under200w.stats)}</td>
                        <td className="py-1.5 whitespace-nowrap">{a.signals.under200w.now ? "below now" : "above now"}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="text-[10.5px] text-emerald-100/50 mt-1.5">
                Now: {a.signals.trendNow === "golden" ? "50-day average above the 200-day (golden-cross state)" : a.signals.trendNow === "death" ? "50-day average below the 200-day (death-cross state)" : "—"} · weekly RSI{" "}
                {a.signals.weeklyRsiNow != null ? a.signals.weeklyRsiNow.toFixed(0) : "—"}. Few cases = weak evidence.
              </p>
            </Card>

            <Card icon={Bitcoin} title={a.rel ? "Versus Bitcoin, ranges & volatility" : "Ranges & volatility"}>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {a.rel && (
                  <>
                    <Stat label="30 days vs BTC" value={sgn(a.rel.d30 ? a.rel.d30.coin - a.rel.d30.btc : null)} sub={a.rel.d30 ? `${sgn(a.rel.d30.coin)} vs BTC ${sgn(a.rel.d30.btc)}` : ""} cls={a.rel.d30 && a.rel.d30.coin >= a.rel.d30.btc ? "text-emerald-400" : "text-red-400"} />
                    <Stat label="90 days vs BTC" value={sgn(a.rel.d90 ? a.rel.d90.coin - a.rel.d90.btc : null)} sub={a.rel.d90 ? `${sgn(a.rel.d90.coin)} vs BTC ${sgn(a.rel.d90.btc)}` : ""} cls={a.rel.d90 && a.rel.d90.coin >= a.rel.d90.btc ? "text-emerald-400" : "text-red-400"} />
                    <Stat label="Moves with BTC" value={a.rel.corr90 != null ? `${(a.rel.corr90 * 100).toFixed(0)}%` : "—"} sub={a.rel.beta90 != null ? `beta ${a.rel.beta90.toFixed(2)}× BTC's moves` : ""} />
                  </>
                )}
                <Stat label="Typical 7 days" value={a.range?.d7 ? `${sgn(a.range.d7.lo, 0)} to ${sgn(a.range.d7.hi, 0)}` : "—"} sub={a.range?.d7 ? `${fmt(a.range.d7.priceLo)} – ${fmt(a.range.d7.priceHi)}` : ""} />
                <Stat label="Typical 30 days" value={a.range?.d30 ? `${sgn(a.range.d30.lo, 0)} to ${sgn(a.range.d30.hi, 0)}` : "—"} sub={a.range?.d30 ? `${fmt(a.range.d30.priceLo)} – ${fmt(a.range.d30.priceHi)}` : ""} />
                <Stat label="Volatility now" value={a.volr ? `${a.volr.now.toFixed(0)}% a year` : "—"} sub={a.volr ? `higher than ${a.volr.pct.toFixed(0)}% of its history` : ""} />
              </div>
              <p className="text-[10.5px] text-emerald-100/40 mt-1.5">Typical = the middle 80% of all 7- and 30-day moves in the last two years, applied to today's price. Not a forecast.</p>
            </Card>
          </div>

          {/* History + order flow */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Card icon={History} title="What history says">
              {a.analogs ? (
                <>
                  <p className="text-[11.5px] text-emerald-100/70 mb-2">
                    Days that looked like today (RSI {a.analogs.now.rsi.toFixed(0)}, {sgn(a.analogs.now.dist)} from the 200-day average, {sgn(a.analogs.now.ret30)} over 30 days):{" "}
                    <b className="text-white">{a.analogs.count} matches</b>
                    {a.analogs.since ? ` since ${new Date(a.analogs.since * 1000).getFullYear()}` : ""}
                    {a.analogs.widened ? " (wider match)" : ""}. What really happened next:
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      ["7 days", a.analogs.d7],
                      ["30 days", a.analogs.d30],
                      ["90 days", a.analogs.d90],
                    ].map(([k, x]) => (
                      <div key={k} className="bg-black/25 border border-emerald-900/40 rounded-xl p-2 text-center">
                        <p className="text-[10px] font-black text-emerald-200/55 uppercase">{k} later</p>
                        {x ? (
                          <>
                            <p className={`text-lg font-black ${x.up >= 50 ? "text-emerald-400" : "text-red-400"}`}>{x.up.toFixed(0)}%</p>
                            <p className="text-[10px] text-emerald-100/55">higher · median {sgn(x.median)}</p>
                            <p className="text-[9.5px] text-emerald-100/40">
                              {sgn(x.p10, 0)} to {sgn(x.p90, 0)} · {x.n} cases
                            </p>
                          </>
                        ) : (
                          <p className="text-[11px] text-emerald-100/40 py-2">—</p>
                        )}
                      </div>
                    ))}
                  </div>
                  {a.analogs.count < 8 && <p className="text-[10.5px] text-amber-300/80 mt-1.5">Few matches: treat these as weak evidence.</p>}
                </>
              ) : (
                <p className="text-[11.5px] text-emerald-100/50">Not enough history for similar-setup matching (needs 230+ days).</p>
              )}
              <div className="grid grid-cols-2 gap-1.5 mt-2.5">
                <Stat
                  label={a.season ? `${monthName(a.season.month)} in past years` : "This month in past years"}
                  value={a.season ? `${a.season.up.toFixed(0)}% up` : "—"}
                  sub={a.season ? `median ${sgn(a.season.median)} · ${a.season.years} years` : "not enough years"}
                  cls={a.season && a.season.up >= 50 ? "text-emerald-400" : "text-red-400"}
                />
                <Stat
                  label="Deepest past falls"
                  value={a.drawdowns.length ? a.drawdowns.map((d) => `${d.dd.toFixed(0)}%`).join(" · ") : "—"}
                  sub={a.drawdowns.length ? `back above the old high in ${a.drawdowns.map((d) => (d.recoverDays != null ? `${d.recoverDays}d` : "not yet")).join(" · ")}` : "from a previous high"}
                  cls="text-red-400"
                />
              </div>
            </Card>

            <Card icon={Activity} title="Buyers vs sellers right now">
              <div className="space-y-2.5">
                {[
                  ["24 hours", a.flow.taker24h],
                  ["7 days", a.flow.taker7d],
                  ["30 days", a.flow.taker30d],
                ].map(([k, v]) =>
                  v == null ? null : <Bar key={k} value={v} left={`Aggressive buyers ${v.toFixed(1)}% · ${k}`} right={`${(100 - v).toFixed(1)}% sellers`} />
                )}
                {a.book && (
                  <>
                    <Bar value={(a.book.bid2 / (a.book.bid2 + a.book.ask2 || 1)) * 100} left={`Bids ${usd(a.book.bid2)} within 2%`} right={`Asks ${usd(a.book.ask2)}`} />
                    <p className="text-[10.5px] text-emerald-100/55">
                      Biggest bid walls: {a.book.bidWalls.map((w) => `${fmt(w.price)} (${usd(w.usd)})`).join(" · ")}
                      <br />
                      Biggest ask walls: {a.book.askWalls.map((w) => `${fmt(w.price)} (${usd(w.usd)})`).join(" · ")}
                    </p>
                  </>
                )}
                {a.whales && a.whales.count === 0 && (
                  <p className="text-[11.5px] text-emerald-100/75">
                    No trades of {usd(a.whales.cut)}+ in the last {a.whales.spanMin < 1 ? `${Math.max(1, Math.round(a.whales.spanMin * 60))} s` : `${a.whales.spanMin.toFixed(0)} min`} ({num(a.stats.trades)} trades read).
                  </p>
                )}
                {a.whales && a.whales.count > 0 && (
                  <p className="text-[11.5px] text-emerald-100/75">
                    Large trades (≥ {usd(a.whales.cut)}) in the last {a.whales.spanMin < 1 ? `${Math.max(1, Math.round(a.whales.spanMin * 60))} s` : `${a.whales.spanMin.toFixed(0)} min`}:{" "}
                    <b className="text-white">{a.whales.count}</b>, bought <b className="text-emerald-400">{usd(a.whales.buyUsd)}</b> vs sold <b className="text-red-400">{usd(a.whales.sellUsd)}</b>.
                  </p>
                )}
              </div>
            </Card>
          </div>

          <p className="text-[10.5px] text-emerald-100/45 leading-relaxed px-1">
            Every figure comes from Binance's real data at the time shown; the AI only writes them up. "What history says" counts what really followed similar setups in the past: it isn't a forecast. Not financial
            advice. Crypto can fall fast; never risk money you can't afford to lose.
          </p>
        </>
      )}

      {!busy && (
        <>
          <MarketScan coins={COINS} busy={busy} onPick={(s) => (setInput(s), run(s), window.scrollTo({ top: 0, behavior: "smooth" }))} />
          <PastAnalyses busy={busy} onPick={(s) => (setInput(s), run(s), window.scrollTo({ top: 0, behavior: "smooth" }))} />
        </>
      )}
    </div>
  );
}
