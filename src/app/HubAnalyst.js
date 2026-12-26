"use client";

// Pro Hub "AI Analyst". All coins: every big coin's tested price outlook. Report: one coin's whole history, live order
// book, latest trades, futures, mood and news, worked out in the browser (aiAnalyst.js) and written up by the site's AI.
// Compare, My portfolio and SIP tester use the same real daily histories. Nothing shown is a promise: past cases come
// with their number, and the outlook with how often it held in tests.
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, ShieldAlert, HelpCircle } from "lucide-react";
import { Panel } from "./hub/ui";
import { boardCoin, useBoard, save } from "./hub/useHub";
import { analyse, brief, collect } from "./aiAnalyst";
import { formatUsdPrice } from "./chartHelpers";
import { binanceJson } from "./binance";
import { PastAnalyses, saveAnalysis } from "./AnalystExtras";
import TokenLogo from "./TokenLogo";
import { MyAlerts } from "./PriceAlerts";
import Board from "./analyst/Board";
import Briefing from "./analyst/Briefing";
import Portfolio from "./analyst/Portfolio";
import Report from "./analyst/Report";
import Sip from "./analyst/Sip";
import Versus from "./analyst/Versus";
import { BigCoinPicker, about, matches } from "./analyst/common";
import { outlookLines } from "./analyst/math";
import { useLang } from "./analyst/ReportTools";
import { splitFollow, streamAI } from "./analyst/ai";

const MODES = [["coins", "All coins"], ["report", "Coin report"], ["vs", "Compare"], ["port", "My portfolio"], ["sip", "SIP tester"]];
const MODE_KEY = "pr_ai_mode";
const STEPS = [
  ["history", "Every daily and weekly candle"],
  ["intraday", "4-hour and hourly candles"],
  ["book", "Live order book and latest trades"],
  ["research", "Big traders, funding, mood and facts"],
  ["compute", "Levels, past setups and order flow"],
  ["ai", "The AI's report and the latest news"],
];
// the brief sent to the AI is in dollars, whatever the visitor's currency (its numbers must all be in one currency)
const fmt = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : formatUsdPrice(Number(n)));
const num = (n) => Number(n || 0).toLocaleString("en-US");

/** An exchange coin outside the board (Binance, OKX, KuCoin…), by its ticker or name. */
const lookUp = async (text) => {
  const q = text.trim().toLowerCase();
  const d = await fetch(`/api/cex-coins?q=${encodeURIComponent(text.trim())}`, { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).catch(() => null);
  const c = (d?.coins || []).find((x) => [x.baseToken?.symbol, x.baseToken?.name, `${x.baseToken?.symbol}usdt`].some((v) => String(v).toLowerCase() === q));
  return c ? { id: c.cgId, sym: c.baseToken.symbol, name: c.baseToken.name, img: c.info?.imageUrl || null, price: Number(c.priceUsd) || 0, binance: c.cex?.live === "binance" } : null;
};

// the last report stays while the visitor moves between the hub's tabs
let lastReport = null;

export default function HubAnalyst({ alerts, onAddAlert, onDeleteAlert, onChart }) {
  const { rows } = useBoard();
  const [lang, setLang] = useLang();
  const [mode, setModeState] = useState(() => {
    try {
      const m = new URLSearchParams(window.location.search).get("ai") || sessionStorage.getItem(MODE_KEY);
      if (MODES.some(([id]) => id === m) && (m !== "report" || lastReport)) return m;
    } catch {}
    return lastReport ? "report" : "coins";
  });
  const setMode = (m) => {
    setModeState(m);
    try {
      sessionStorage.setItem(MODE_KEY, m);
    } catch {}
  };
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState({});
  const [err, setErr] = useState("");
  const [briefing, setBriefing] = useState(false);
  const [sipStart, setSipStart] = useState(null);
  // coming back to the tab: anything that was still being written when the visitor left can't resume
  const [rep, setRep] = useState(() => {
    if (!lastReport) return null;
    const r = lastReport;
    const busyNow = r.aiState === "loading" || r.aiState === "streaming";
    return {
      ...r,
      aiState: busyNow ? (r.ai ? "done" : "off") : r.aiState,
      ai: busyNow && !r.ai ? "The write-up stopped when you left this tab. Run the report again for a fresh one." : r.ai,
      chat: (r.chat || []).filter((c) => c.state === "done" || c.state === "off"),
    };
  });
  const [followQ, setFollowQ] = useState("");
  const abortRef = useRef(null);
  const followAbort = useRef(null);
  const topRef = useRef(null);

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

  /** A board coin, a past analysis or typed words → the coin to read. */
  const find = (x) => {
    const row = typeof x === "string" ? matches(rows, x)[0] : rows?.find((r) => (x.id ? r.id === x.id : r.sym === x.sym));
    const said = typeof x === "string" ? x.toUpperCase().replace(/USDT$/, "").replace(/[^A-Z0-9]/g, "").slice(0, 12) : x.sym;
    // typed words only stand for a board coin when they are its ticker or name
    if (row && (typeof x !== "string" || row.sym === said || row.name.toLowerCase() === x.trim().toLowerCase())) return { id: row.id, sym: row.sym, name: row.name, img: row.img, price: row.p, binance: row.live === "binance" };
    return said ? { id: (typeof x === "object" && x.id) || null, sym: said, name: x.name || said, img: x.img || null, price: 0, binance: true } : null;
  };

  const run = async (x) => {
    let coin = find(x);
    if (!coin || busy) return;
    abortRef.current?.abort();
    followAbort.current?.abort();
    setMode("report");
    setBusy(true);
    setErr("");
    setSteps({});
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    try {
      if (!coin.id && typeof x === "string") coin = (await lookUp(x)) || coin;
      if (coin.binance) {
        const pair = `${coin.sym}USDT`;
        const [ok, info] = await Promise.all([binanceJson(`/api/v3/ticker/price?symbol=${pair}`, 8000), binanceJson(`/api/v3/exchangeInfo?symbol=${pair}`, 8000).catch(() => null)]);
        // Binance keeps answering with the last price of a pair it has stopped trading (status BREAK): never analyse stale data
        const status = info?.symbols?.[0]?.status;
        if (!ok?.price || (status && status !== "TRADING")) {
          if (!coin.id) throw new Error(ok?.price ? `Binance has stopped trading ${coin.sym}, so its candles are out of date. Try another coin.` : `No big exchange coin called ${coin.sym} was found. Try its ticker, for example BTC, SOL or KAS. Small DEX coins have too little history for this report: use Chart Lab for them.`);
          coin.binance = false; // its next biggest exchange
        } else coin.price = Number(ok.price);
      }
      const [data, o] = await Promise.all([collect(coin, step), coin.id ? fetch(`/api/market-brain?id=${encodeURIComponent(coin.id)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null]);
      step("compute", "Working out levels, past setups and order flow…");
      const a = analyse(data);
      step("compute", `Checked ${num(a.analogs?.count || 0)} similar past days and ${a.buyZones.length + a.sellZones.length} price zones`, true);
      const report = { ...coin, a, outlook: outlookLines(o, about), ai: "", aiState: "loading", provider: "", news: null, chat: [], at: Date.now() };
      setRep(report);
      saveAnalysis(a, coin);
      setBusy(false);
      writeUp(report, lang);
    } catch (e) {
      setErr(e?.message || "Couldn't reach the exchange. Check your internet and try again.");
      setBusy(false);
    }
  };

  // The AI writes up the computed figures (streamed). The figures stay complete without it.
  const writeUp = async (report, inLang) => {
    const ctrl = new AbortController();
    abortRef.current?.abort();
    abortRef.current = ctrl;
    const patch = (fn) => setRep((r) => (r && r.at === report.at && !ctrl.signal.aborted ? { ...r, ...fn(r) } : r));
    step("ai", "Reading the latest news and writing the report…");
    try {
      const out = await streamAI(
        {
          messages: [{ role: "user", text: `Write the full AI Analyst report for ${report.name} (${report.sym}).` }],
          context: { section: "hub", focus: `${report.name} (${report.sym}) in the Pro Hub AI Analyst` },
          analysis: brief(report.a, report.name, fmt, report.outlook),
          analysisCoin: report.name,
          analysisLang: inLang,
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
        step("ai", "The AI's report is unavailable; every figure is complete", true);
        return;
      }
      patch((r) => ({ aiState: r.aiState === "off" ? "off" : "done", ai: (r.ai || "").trim() }));
      step("ai", "Report written", true);
    } catch (e) {
      if (e?.name === "AbortError") return;
      patch((r) => ({ aiState: r.ai ? "done" : "off", ai: r.ai || "Connection lost while writing. Every figure on this page is complete." }));
      step("ai", "The AI's report was interrupted; every figure is complete", true);
    }
  };
  const inLanguage = (l) => {
    setLang(l);
    if (!rep || l === lang) return;
    const next = { ...rep, ai: "", aiState: "loading", provider: "" };
    setRep(next);
    writeUp(next, l);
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
          analysis: brief(rep.a, rep.name, fmt, rep.outlook),
          analysisCoin: rep.name,
          analysisFollowUp: true,
          analysisNews: (rep.news || []).slice(0, 8),
          // a question that names a language, or is typed in Hindi, is answered the way it asks
          analysisLang: /english|hindi|hinglish|[\u0900-\u097f]/i.test(q) ? "en" : lang,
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

  const quick = [...(rows || [])].filter((r) => r.o).sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).slice(0, 14);
  // ready-made questions: each opens the page that answers it
  const byId = (id) => rows?.find((r) => r.id === id);
  const asks = [
    byId("bitcoin") && ["Bitcoin in the next 24 hours?", () => run(byId("bitcoin"))],
    byId("ethereum") && ["Where could Ethereum be in a year?", () => run(byId("ethereum"))],
    byId("solana") && ["Is Solana near a buy zone?", () => run(byId("solana"))],
    ["Today's market in one minute", () => (setMode("coins"), setBriefing(true))],
    ["Bitcoin, Ethereum or Solana: which is stronger?", () => (save("pr_ai_vs_v1", ["bitcoin", "ethereum", "solana"]), setMode("vs"))],
    byId("ethereum") && ["₹2,000 a month in Ethereum for 3 years?", () => (setSipStart(byId("ethereum")), setMode("sip"))],
    ["How risky is what I hold?", () => setMode("port")],
  ].filter(Boolean);
  const row = rep?.id ? rows?.find((r) => r.id === rep.id) : null;
  const working = busy || (mode === "report" && rep && (rep.aiState === "loading" || rep.aiState === "streaming"));
  return (
    <div className="space-y-3" ref={topRef} style={{ scrollMarginTop: 76 }}>
      <section className="relative z-20 rounded-2xl border border-emerald-900/60 bg-[#08130e] p-3 sm:p-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-[19px] sm:text-[22px] font-black text-white leading-tight">Where could this coin go?</h2>
            <p className="text-[13px] text-emerald-100/65 leading-snug mt-0.5 max-w-2xl">Ranges from 1 day to 1 year, learned from hundreds of coins&apos; full history and checked on past dates, plus a plain report by the AI.</p>
          </div>
          <div className="w-full sm:w-[380px] flex">
            <BigCoinPicker onPick={run} onText={run} placeholder="Any big coin: Bitcoin, SOL, Kaspa…" label="Coin to analyse" />
          </div>
        </div>
        {quick.length > 0 && (
          <div className="mt-3 flex gap-1.5 overflow-x-auto no-scrollbar">
            {quick.map((r) => (
              <button key={r.id} type="button" disabled={busy} onClick={() => run(r)} title={`${r.name} report`} className={`inline-flex items-center gap-1.5 rounded-full border pl-1 pr-2.5 py-1 text-[12.5px] font-bold whitespace-nowrap transition-colors disabled:opacity-50 ${mode === "report" && rep?.id === r.id ? "border-emerald-400 bg-emerald-500/20 text-white" : "border-emerald-900/70 bg-[#040a07] text-emerald-100/80 hover:border-emerald-500/60 hover:text-white"}`}>
                <TokenLogo src={r.img} mint={r.id} symbol={r.sym} sizeClass="w-5 h-5" /> {r.sym}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-emerald-200/45 pr-1">
            <HelpCircle className="w-3.5 h-3.5" /> Ask
          </span>
          {asks.map(([q, go]) => (
            <button key={q} type="button" disabled={busy} onClick={go} className="shrink-0 rounded-lg border border-emerald-800/60 bg-emerald-500/[0.06] px-2.5 py-1 text-[12px] font-bold text-emerald-100/85 hover:border-emerald-400/70 hover:text-white disabled:opacity-50 whitespace-nowrap">
              {q}
            </button>
          ))}
        </div>
        <div role="tablist" className="mt-3 -mx-3 sm:-mx-4 -mb-3 sm:-mb-4 px-3 sm:px-4 flex gap-5 overflow-x-auto no-scrollbar border-t border-emerald-900/50">
          {MODES.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)} className={`py-2.5 text-[13.5px] font-bold whitespace-nowrap border-b-2 transition-colors ${mode === id ? "text-white border-emerald-400" : "text-emerald-200/60 border-transparent hover:text-white"}`}>
              {label}
            </button>
          ))}
        </div>
      </section>

      {mode === "coins" && (
        <>
          {briefing && rows && <Briefing rows={rows} lang={lang} setLang={setLang} onClose={() => setBriefing(false)} />}
          <Board onPick={run} busy={busy} onBrief={() => setBriefing(true)} briefBusy={briefing} />
          <MyAlerts alerts={alerts} onDelete={onDeleteAlert} />
          <PastAnalyses busy={busy} onPick={run} />
        </>
      )}
      {mode === "vs" && <Versus onPick={run} busy={busy} lang={lang} />}
      {mode === "port" && <Portfolio onPick={run} busy={busy} lang={lang} />}
      {mode === "sip" && <Sip key={sipStart?.id || "sip"} start={sipStart || row} />}

      {mode === "report" && (
        <>
          {err && (
            <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/40 rounded-xl p-3 text-red-200 text-[13px]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              {err}
            </div>
          )}
          {working && Object.keys(steps).length > 0 && (
            <Panel>
              <ol className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">
                {STEPS.map(([id, label]) => {
                  const st = steps[id];
                  return (
                    <li key={id} className="flex items-center gap-2 text-[13px]">
                      {st?.done ? <Check className="w-4 h-4 shrink-0 text-emerald-400" /> : st ? <Loader2 className="w-4 h-4 shrink-0 text-emerald-300 animate-spin" /> : <span className="w-4 h-4 shrink-0 rounded-full border border-emerald-800" />}
                      <span className={`truncate ${st ? "text-white" : "text-emerald-100/40"}`}>{st?.label || label}</span>
                    </li>
                  );
                })}
              </ol>
            </Panel>
          )}
          {rep?.a && !busy && <Report key={rep.at} rep={rep} coin={row ? boardCoin(row) : null} asking={asking} ask={ask} followQ={followQ} setFollowQ={setFollowQ} lang={lang} setLang={inLanguage} onAddAlert={onAddAlert} onChart={row ? onChart : null} />}
          {!rep && !busy && !err && (
            <Panel>
              <p className="py-8 text-center text-[14px] text-emerald-100/70">Search a coin above, or tap one of the big ones, for its full report.</p>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
