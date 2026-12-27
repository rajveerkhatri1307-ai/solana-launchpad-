"use client";

// One coin's full report: Summary (verdict, tested outlook, the AI's write-up and follow-up questions), Plan (zones on
// the chart, position size, target checker), Big traders (scorecard, futures, mood, order flow) and History (similar
// days, every month of every year, signals). Every figure is worked out from real data; a part that didn't load isn't drawn.
import { useMemo, useState } from "react";
import { Brain, Loader2, MessageCircle, Send } from "lucide-react";
import MiniCandleChart from "../MiniCandleChart";
import AnalystSources from "../AnalystSources";
import TokenLogo from "../TokenLogo";
import { Markdown } from "../LaunchCopilot";
import { HeatGrid } from "../vizKit";
import { Panel, Move, Table, Td, Tr } from "../hub/ui";
import { monthName, usd } from "../aiAnalyst";
import Outlook from "./Outlook";
import Short from "./Short";
import Target from "./Target";
import { MoneySeg, dateOf, signed, useMoney, useOutlook } from "./common";
import { AlertBtn, LangSeg, Listen, SharePicture } from "./ReportTools";
import { outlookPicture } from "./card";
import { splitFollow } from "./ai";

const TABS = [["sum", "Summary"], ["plan", "Buy & sell plan"], ["big", "Big traders & mood"], ["past", "History"]];
const lean = (v) => (/bull/i.test(v) ? "text-emerald-400" : /bear/i.test(v) ? "text-red-400" : "text-amber-200");
const num = (n) => Number(n || 0).toLocaleString("en-US");
const when = (t) => (t ? new Date(t * 1000).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "never");
const cases = (x) => (x ? `${x.up.toFixed(0)}% higher, middle ${signed(x.median)} (${x.n} cases)` : "—");

function Tile({ label, value, sub, cls = "text-white" }) {
  return (
    <div className="min-w-0 rounded-xl bg-[#040a07] px-3 py-2">
      <p className="text-[11.5px] font-bold text-emerald-200/60 truncate">{label}</p>
      <p className={`text-[16px] font-black leading-tight tabular-nums truncate ${cls}`}>{value}</p>
      {sub && <p className="text-[11.5px] text-emerald-100/55 leading-snug">{sub}</p>}
    </div>
  );
}
const Tiles = ({ list, cols = "grid-cols-2 sm:grid-cols-3" }) => (
  <div className={`grid ${cols} gap-1.5`}>
    {list.filter(Boolean).map((x) => (
      <Tile key={x.label} {...x} />
    ))}
  </div>
);
/** Buyers against sellers (or bids against asks), in %. */
function Tug({ value, left, right }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div>
      <div className="flex justify-between gap-2 text-[12px] font-bold mb-1">
        <span className="text-emerald-300">{left}</span>
        <span className="text-red-300 text-right">{right}</span>
      </div>
      <div className="h-2 rounded-full bg-red-500/50 overflow-hidden">
        <div className="h-full bg-emerald-400 origin-left" style={{ transform: `scaleX(${v / 100})` }} />
      </div>
    </div>
  );
}
/** One scorecard pillar: a bar to the right (bullish) or left (bearish) of the centre. */
function Pillar({ p }) {
  const v = Math.max(-1, Math.min(1, p.score));
  const word = v >= 0.1 ? "Bullish" : v <= -0.1 ? "Bearish" : "Neutral";
  return (
    <div>
      <div className="flex justify-between gap-2 text-[13px] font-bold">
        <span className="text-white truncate">{p.label}</span>
        <span className={lean(word)}>{word}</span>
      </div>
      <div className="grid grid-cols-2 h-2 my-1.5 rounded-full bg-emerald-950 overflow-hidden">
        <div className="flex justify-end border-r border-emerald-700/60">
          <div className="h-full w-full bg-red-500 origin-right" style={{ transform: `scaleX(${v < 0 ? -v : 0})` }} />
        </div>
        <div>
          <div className="h-full w-full bg-emerald-400 origin-left" style={{ transform: `scaleX(${v > 0 ? v : 0})` }} />
        </div>
      </div>
      <p className="text-[12px] text-emerald-100/60 leading-snug">{p.note}</p>
    </div>
  );
}
function Spark({ values, color = "#0ea271", height = 40 }) {
  const v = (values || []).filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * 100).toFixed(2)},${(height - 3 - ((x - lo) / span) * (height - 6)).toFixed(2)}`).join(" ");
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function FollowUps({ rep, asking, ask, value, setValue, lang }) {
  const chat = rep.chat || [];
  const lastDone = [...chat].reverse().find((c) => c.state === "done");
  const fromAI = splitFollow(lastDone ? lastDone.a : rep.ai).sug;
  const defaults = [
    `Where could ${rep.sym} be in 24 hours?`,
    `Where could ${rep.sym} be in a year?`,
    `Is now a good time to buy ${rep.sym}?`,
    "Where should I put my stop-loss?",
    "What could go wrong?",
    lang === "hi" ? "Explain this in English" : "Explain this report in Hindi",
  ];
  // "Is now a good time to buy?" and "…to buy BTC?" are the same question
  const key = (q) => q.toLowerCase().split(rep.sym.toLowerCase()).join("").split(rep.name.toLowerCase()).join("").replace(/[^a-z\u0900-\u097f]/g, "");
  const asked = new Set(chat.map((c) => key(c.q)));
  const chips = [...fromAI, ...defaults].filter((q, i, all) => all.findIndex((x) => key(x) === key(q)) === i && !asked.has(key(q))).slice(0, 4);
  return (
    <div className="mt-4 pt-3 border-t border-emerald-900/60">
      <p className="flex items-center gap-1.5 text-[13px] font-black text-white mb-2">
        <MessageCircle className="w-4 h-4 text-emerald-400" /> Ask about {rep.name}
      </p>
      {chat.length > 0 && (
        <div className="space-y-3 mb-3">
          {chat.map((c, i) => (
            <div key={i} className="space-y-1.5">
              <div className="flex justify-end">
                <p className="max-w-[85%] bg-emerald-500/15 border border-emerald-600/40 text-white rounded-2xl rounded-br-md px-3 py-1.5 text-[13.5px]">{c.q}</p>
              </div>
              <div className="flex gap-2">
                <div className="w-6 h-6 shrink-0 rounded-lg bg-emerald-500 flex items-center justify-center">
                  <Brain className="w-3.5 h-3.5 text-black" />
                </div>
                <div className="min-w-0 flex-1 text-[13.5px] text-emerald-50/90 leading-relaxed">
                  {c.state === "loading" ? (
                    <p className="flex items-center gap-2 text-emerald-200/70">
                      <Loader2 className="w-4 h-4 animate-spin" /> Thinking it through with {rep.sym}&apos;s figures…
                    </p>
                  ) : (
                    <Markdown text={splitFollow(c.a).body} />
                  )}
                  {c.state === "streaming" && <span className="inline-block w-2 h-4 bg-emerald-400 align-middle animate-pulse" />}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {!asking && chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {chips.map((q) => (
            <button key={q} type="button" onClick={() => ask(q)} className="text-left px-3 py-1.5 rounded-xl text-[12.5px] font-bold bg-[#040a07] border border-emerald-800/60 text-emerald-200 hover:border-emerald-500 hover:text-white transition-colors">
              {q}
            </button>
          ))}
        </div>
      )}
      <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), ask(value))}>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={500} placeholder={`Ask anything about ${rep.sym}: levels, timing, risk…`} aria-label="Follow-up question" className="flex-1 min-w-0 bg-[#040a07] border border-emerald-800/70 rounded-xl px-3 py-2.5 text-[14px] text-white placeholder:text-emerald-100/35 outline-none focus:border-emerald-500" />
        <button type="submit" disabled={asking || !value.trim()} aria-label="Ask" className="shrink-0 flex items-center gap-1.5 px-4 rounded-xl bg-emerald-500 text-black font-black text-sm disabled:opacity-50">
          {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}

// The report in plain words: six figures a beginner can act on, each from the same real figures as the rest of the page
function Plain({ rep, onTab }) {
  const a = rep.a;
  const m = useMoney();
  const { data: o } = useOutlook(rep.id);
  const month = o?.horizons?.find((h) => h.h === 30);
  const held = o?.record?.h?.find((x) => x.h === 30)?.in8;
  const up = a.tfs.filter((t) => /bull/i.test(t.verdict)).length;
  const down = a.tfs.filter((t) => /bear/i.test(t.verdict)).length;
  const buy = a.buyZones[0];
  const sell = a.sellZones[0];
  const away = (v) => (a.price > 0 && v > 0 ? Math.abs((v / a.price - 1) * 100) : null);
  const f1 = (v) => (v == null ? "" : `${v.toFixed(v < 10 ? 1 : 0)}%`);
  const tiles = [
    { k: "read", label: "Today's read", value: a.bias, cls: lean(a.bias), sub: `${up} of ${a.tfs.length} timeframes up, ${down} down · ${a.confidence}% sure` },
    month && o?.close > 0 && {
      k: "month",
      label: "In a month, 8 in 10 cases",
      value: `${m.about(o.close * (1 + month.q[0] / 100))} to ${m.about(o.close * (1 + month.q[4] / 100))}`,
      sub: held ? `This range held ${held}% of the time in tests` : "From past cases like today",
    },
    buy && { k: "buy", label: "Nearest buy zone", value: m.about(buy.mid), cls: "text-emerald-400", sub: `${f1(away(buy.mid))} below${buy.tests?.tests ? ` · held ${buy.tests.held} of ${buy.tests.tests} times` : ""}`, tab: "plan" },
    sell && { k: "sell", label: "Nearest sell zone", value: m.about(sell.mid), cls: "text-red-400", sub: `${f1(away(sell.mid))} above${sell.tests?.tests ? ` · turned price ${sell.tests.held} of ${sell.tests.tests} times` : ""}`, tab: "plan" },
    a.stop > 0 && { k: "stop", label: "The read is wrong below", value: m.about(a.stop), cls: "text-amber-300", sub: `${f1(away(a.stop))} under today's price`, tab: "plan" },
  ].filter(Boolean);
  // the next 24 hours, from the short-term engine (second, beside today's read)
  const day = a.short?.list?.find((h) => h.id === "24h");
  const plan = a.plan;
  const leanTag = plan && plan.buy.act !== "either" && !plan.buy.sure ? "Leans: " : "";
  const buyWord = plan ? (plan.buy.act === "wait" ? `${leanTag}wait for ${m.about(plan.buy.at)}` : plan.buy.act === "now" ? `${leanTag}buy now` : "No edge: now or later") : null;
  if (day)
    tiles.splice(1, 0, {
      k: "day",
      label: plan ? "Buying in the next 24 hours?" : "Next 24 hours, 8 in 10 cases",
      value: plan ? buyWord.charAt(0).toUpperCase() + buyWord.slice(1) : `${m.about(day.q[0])} to ${m.about(day.q[4])}`,
      cls: plan && plan.buy.act !== "either" ? "text-emerald-300" : undefined,
      sub: plan
        ? `8 in 10 cases end between ${m.about(day.q[0])} and ${m.about(day.q[4])} · tested on ${plan.model?.coins || 30} coins, 3 years`
        : day.held != null
          ? `Held ${day.held.toFixed(0)}% on its later candles · moves about ${day.move.toFixed(1)}%`
          : `A typical day moves about ${day.move.toFixed(1)}%`,
      go: "short",
    });
  else if (a.atrPct > 0) tiles.push({ k: "swing", label: "A normal day's swing", value: `about ${a.atrPct.toFixed(1)}%`, sub: a.fromAth != null ? `${Math.abs(a.fromAth).toFixed(0)}% under its all-time high` : "Average daily high-low range", tab: "past" });
  if (tiles.length > 6) tiles.length = 6;
  const month0 = tiles.find((t) => t.k === "month");
  if (month0) month0.go = "long";
  const open = (t) => (t.tab ? onTab(t.tab) : t.go ? document.getElementById(`ai-${t.go}`)?.scrollIntoView({ behavior: "smooth", block: "start" }) : null);
  return (
    <Panel title={`${rep.name} in plain words`} note="The six figures that matter most, from the real data below. Tap one for the details.">
      <div className="grid gap-2 grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {tiles.map((t) => (
          <button key={t.k} type="button" onClick={t.tab || t.go ? () => open(t) : undefined} className={`text-left rounded-xl border border-emerald-900/60 bg-[#040a07] px-3 py-2.5 min-w-0 ${t.tab || t.go ? "hover:border-emerald-500/50" : "cursor-default"}`}>
            <span className="block text-[10.5px] font-black uppercase tracking-wide text-emerald-200/50 truncate">{t.label}</span>
            <span className={`block mt-1 text-[16px] sm:text-[17px] font-black leading-tight tabular-nums ${t.cls || "text-white"}`}>{t.value}</span>
            <span className="block mt-1 text-[11.5px] text-emerald-100/55 leading-snug">{t.sub}</span>
          </button>
        ))}
      </div>
    </Panel>
  );
}

function Summary({ rep, lang, setLang, followUps, onTab, onAddAlert }) {
  return (
    <>
      <Plain rep={rep} onTab={onTab} />
      {rep.a?.short && (
        <div id="ai-short" className="scroll-mt-24">
          <Short rep={rep} coin={{ id: rep.id || rep.sym, sym: rep.sym, name: rep.name, img: rep.img }} onAddAlert={rep.id ? onAddAlert : null} />
        </div>
      )}
      <div id="ai-long" className="scroll-mt-24">
        <Outlook id={rep.id} name={rep.name} sym={rep.sym} price={rep.a?.price} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-3">
        <Panel
          title="The AI's report"
          note={rep.provider ? `Written by ${rep.provider} from the figures on this page.` : "Written from the figures on this page."}
          right={
            <>
              <LangSeg lang={lang} onChange={setLang} />
              {rep.aiState === "done" && <Listen text={rep.ai} />}
            </>
          }
        >
          <div className="text-[14px] text-emerald-50/90 leading-relaxed max-w-3xl">
            {rep.ai ? <Markdown text={splitFollow(rep.ai).body} /> : null}
            {rep.aiState === "loading" && (
              <p className="flex items-center gap-2 text-emerald-200/70">
                <Loader2 className="w-4 h-4 animate-spin" /> Reading the news and writing the report…
              </p>
            )}
            {rep.aiState === "streaming" && <span className="inline-block w-2 h-4 bg-emerald-400 align-middle animate-pulse" />}
          </div>
          {rep.aiState === "done" && followUps}
        </Panel>
        <Panel title="Latest headlines">
          {rep.news == null ? (
            <p className="text-[13px] text-emerald-100/55">{rep.aiState === "off" ? "Headlines come with the AI report, which is unavailable right now." : "Loading…"}</p>
          ) : rep.news.length ? (
            <ul className="divide-y divide-emerald-900/40">
              {rep.news.slice(0, 7).map((n, i) => (
                <li key={i} className="py-2 first:pt-0 leading-snug">
                  <p className="text-[13px] text-white font-semibold">{n.title.replace(/\s+-\s+[^-]+$/, "")}</p>
                  <p className="text-[11.5px] text-emerald-100/50 mt-0.5">
                    {n.source || "News"}
                    {n.date ? `, ${new Date(n.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-emerald-100/55">No recent headlines found.</p>
          )}
        </Panel>
      </div>
    </>
  );
}

function ZoneList({ list, kind, coin, a, m, onAddAlert }) {
  const buy = kind === "buy";
  return (
    <div>
      <p className={`text-[13px] font-black mb-1 ${buy ? "text-emerald-300" : "text-red-300"}`}>{buy ? "Buy zones below" : "Sell zones above"}</p>
      {!list.length && <p className="text-[12.5px] text-emerald-100/55 mb-2">{buy ? "No strong support within 40% below the price." : "No strong resistance within 80% above the price."}</p>}
      <ul className="divide-y divide-emerald-900/40">
        {list.map((z, i) => (
          <li key={i} className="py-1.5 flex items-start gap-1">
            <div className="min-w-0 flex-1">
              <p className="flex justify-between gap-2 text-[13.5px] font-black tabular-nums">
                <span className="text-white">{m.about(z.lo)} – {m.about(z.hi)}</span>
                <span className="text-emerald-100/60">{signed(z.dist)}</span>
              </p>
              <p className="text-[12px] text-emerald-100/55 leading-snug">
                {z.reasons.slice(0, 3).join(" · ")}
                {z.tests?.tests > 0 && <b className="block text-emerald-100/80">{z.tests.side === "above" ? "Turned the price back" : "Held"} {z.tests.held} of {z.tests.tests} times, last {when(z.tests.lastT)}.</b>}
              </p>
            </div>
            <AlertBtn coin={coin} target={buy ? z.hi : z.lo} price={a.price} onAddAlert={onAddAlert} label={m.about(buy ? z.hi : z.lo)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Plan({ rep, coin, onAddAlert }) {
  const a = rep.a;
  const m = useMoney();
  const [account, setAccount] = useState("");
  const [risk, setRisk] = useState("1");
  const rupee = m.cur !== "usd"; // the visitor typed the account size in their own currency
  const first = a.buyZones[0];
  const acc = Number(account) || (rupee ? 50000 : 1000);
  const lines = useMemo(
    () => [
      ...a.buyZones.map((z, i) => ({ price: z.mid, color: "#0ecb81", title: `Buy ${i + 1}` })),
      ...a.sellZones.map((z, i) => ({ price: z.mid, color: "#f6465d", title: `Sell ${i + 1}` })),
      ...(a.stop ? [{ price: a.stop, color: "#f59e0b", title: "Exit", style: 0 }] : []),
    ],
    [a]
  );
  const size = useMemo(() => {
    const r = Number(risk);
    if (!first || !a.stop || first.mid <= a.stop || !(r > 0)) return null;
    const usdAcc = rupee ? acc / m.rate : acc;
    const lose = (usdAcc * r) / 100;
    const coins = lose / (first.mid - a.stop);
    return { lose, coins, value: coins * first.mid, part: ((coins * first.mid) / usdAcc) * 100 };
  }, [first, a, acc, risk, rupee, m.rate]);
  const field = "mt-1 block w-full rounded-lg border border-emerald-800/70 bg-[#040a07] px-3 py-2 text-[15px] font-bold text-white outline-none focus:border-emerald-400";
  const reach = <Target sym={rep.sym} name={rep.name} price={a.price} hist={a.hist} />;
  return (
    <>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-3 items-start">
        <div className="space-y-3 min-w-0">
          <Panel title={`${rep.sym} with its zones`} note={`${a.exName}'s real daily candles. Green lines are buy zones, red sell zones, orange the exit if the idea fails.`}>
            <MiniCandleChart candles={a.candles} height={440} lines={lines} spacing={5} />
          </Panel>
          <div className="hidden xl:block">{reach}</div>
        </div>
        <div className="space-y-3 min-w-0">
          <Panel title="Trade plan" note="Prices where this coin really turned or traded most. Tap a bell to be told when it gets there." right={<MoneySeg />}>
            <div className="space-y-3">
              <ZoneList list={a.buyZones} kind="buy" coin={coin} a={a} m={m} onAddAlert={onAddAlert} />
              <ZoneList list={a.sellZones} kind="sell" coin={coin} a={a} m={m} onAddAlert={onAddAlert} />
              {a.stop > 0 && (
                <div className="flex items-center gap-1 border-t border-emerald-900/50 pt-2">
                  <p className="flex-1 text-[13px] text-emerald-100/75 leading-snug">
                    Exit if it closes below <b className="text-amber-300">{m.about(a.stop)}</b>
                    {a.rr != null ? <>. Possible gain is <b className="text-white">{a.rr.toFixed(1)}x</b> the possible loss.</> : "."}
                  </p>
                  <AlertBtn coin={coin} target={a.stop} price={a.price} onAddAlert={onAddAlert} label={m.about(a.stop)} />
                </div>
              )}
            </div>
          </Panel>
          <Panel title="How much to buy" note="So one bad trade costs only a small part of your money.">
            <div className="grid grid-cols-2 gap-2 mb-3">
              <label className="text-[12px] font-bold text-emerald-200/65">
                Your money ({rupee ? "₹" : "$"})
                <input value={account} onChange={(e) => setAccount(e.target.value.replace(/[^0-9.]/g, "").slice(0, 12))} placeholder={rupee ? "50000" : "1000"} inputMode="decimal" className={field} />
              </label>
              <label className="text-[12px] font-bold text-emerald-200/65">
                Most you'd lose (%)
                <input value={risk} onChange={(e) => setRisk(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))} inputMode="decimal" className={field} />
              </label>
            </div>
            {size ? (
              <p className="text-[13.5px] text-emerald-100/80 leading-relaxed">
                Buy about <b className="text-white">{size.coins >= 1 ? size.coins.toLocaleString("en-US", { maximumFractionDigits: 2 }) : size.coins.toPrecision(3)} {rep.sym}</b> ({m.sum(size.value)}, {size.part.toFixed(0)}% of your money) near {m.about(first.mid)}. If it falls to {m.about(a.stop)}, you lose about <b className="text-white">{m.sum(size.lose)}</b>.
                {size.part > 100 ? " That is more than you have: use a smaller risk." : ""}
              </p>
            ) : (
              <p className="text-[13px] text-emerald-100/55">{first ? "Type how much you would risk." : `${rep.sym} has no strong buy zone near its price right now, so there is no exit price to size a trade with.`}</p>
            )}
          </Panel>
        </div>
        <div className="xl:hidden min-w-0">{reach}</div>
      </div>
    </>
  );
}

function BigTraders({ rep }) {
  const a = rep.a;
  const d = a.deriv;
  const c = a.coin;
  const m = useMoney();
  const fut = d && [
    d.topLongNow != null && { label: "Top traders long", value: `${d.topLongNow.toFixed(1)}%`, sub: d.topLong7d != null ? `7 days ago ${d.topLong7d.toFixed(1)}%` : "", cls: d.topLongNow >= 50 ? "text-emerald-400" : "text-red-400" },
    d.allLongNow != null && { label: "All accounts long", value: `${d.allLongNow.toFixed(1)}%`, sub: d.allLong7d != null ? `7 days ago ${d.allLong7d.toFixed(1)}%` : "" },
    d.fundingNow != null && { label: "Funding (per 8h)", value: `${d.fundingNow.toFixed(4)}%`, sub: d.fundingNow >= 0 ? "longs pay shorts" : "shorts pay longs", cls: d.fundingNow > 0.03 ? "text-amber-300" : "text-white" },
    d.oiUsd != null && { label: "Open interest", value: usd(d.oiUsd), sub: d.oi7d != null ? `${signed(d.oi7d)} in 7 days` : "" },
    d.takerRatio7d != null && { label: "Taker buy/sell (7d)", value: d.takerRatio7d.toFixed(2), sub: "above 1 = buyers in a hurry" },
    d.fundingPositive != null && { label: "Funding positive", value: `${d.fundingPositive.toFixed(0)}%`, sub: "of the last 30 days" },
  ].filter(Boolean);
  const mood = [
    a.fng?.now && { label: "Fear & Greed", value: `${a.fng.now.value}, ${a.fng.now.label}`, sub: a.fng.avg30 != null ? `30-day average ${a.fng.avg30.toFixed(0)}` : "", cls: a.fng.now.value <= 25 ? "text-red-400" : a.fng.now.value >= 75 ? "text-emerald-400" : "text-amber-200" },
    a.mkt?.btcDominance != null && { label: "Bitcoin dominance", value: `${a.mkt.btcDominance.toFixed(1)}%`, sub: a.mkt.totalMcapUsd ? `whole market ${usd(a.mkt.totalMcapUsd)}` : "" },
    c?.mcapUsd && { label: c.rank ? `Market cap, #${c.rank}` : "Market cap", value: usd(c.mcapUsd), sub: c.fdvUsd ? `fully diluted ${usd(c.fdvUsd)}` : "" },
    c?.circulating && { label: "Supply out", value: c.max ? `${((c.circulating / c.max) * 100).toFixed(1)}%` : Math.round(c.circulating).toLocaleString("en-US"), sub: c.max ? `of max ${Math.round(c.max).toLocaleString("en-US")}` : "coins" },
    c?.sentimentUpPct != null && { label: "Community votes", value: `${c.sentimentUpPct.toFixed(0)}% bullish`, sub: "CoinGecko visitors today" },
  ].filter(Boolean);
  const flow = [["24 hours", a.flow.taker24h], ["7 days", a.flow.taker7d], ["30 days", a.flow.taker30d]].filter(([, v]) => v != null);
  const span = a.whales && (a.whales.spanMin < 1 ? `${Math.max(1, Math.round(a.whales.spanMin * 60))} seconds` : `${a.whales.spanMin.toFixed(0)} minutes`);
  return (
    <>
      {a.pillars?.length > 0 && (
        <Panel title="Why the verdict leans this way" note="Each bar is worked out from the figures under it; the verdict is their weighted average. A source that didn't answer is left out." right={<span className={`text-[14px] font-black ${lean(a.bias)}`}>{a.bias}</span>}>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-4">
            {a.pillars.map((p) => <Pillar key={p.id} p={p} />)}
          </div>
        </Panel>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
        {fut?.length > 0 && (
          <Panel title="Futures traders on Binance" note="Top traders are Binance's largest futures accounts by position size.">
            <Tiles list={fut} />
            {d.topSeries?.length > 2 && (
              <div className="mt-3">
                <p className="text-[12px] font-bold text-emerald-200/60 mb-0.5">Top traders&apos; long share, last {d.topSeries.length} days ({Math.min(...d.topSeries).toFixed(0)}% to {Math.max(...d.topSeries).toFixed(0)}%)</p>
                <Spark values={d.topSeries} />
              </div>
            )}
          </Panel>
        )}
        {(flow.length > 0 || a.book) && (
          <Panel title="Buyers and sellers right now" note={`On ${a.exName}'s spot market.`}>
            <div className="space-y-3">
              {flow.map(([k, v]) => <Tug key={k} value={v} left={`Buyers ${v.toFixed(1)}%, ${k}`} right={`${(100 - v).toFixed(1)}% sellers`} />)}
              {a.book && (
                <>
                  <Tug value={(a.book.bid2 / (a.book.bid2 + a.book.ask2 || 1)) * 100} left={`Buy orders ${usd(a.book.bid2)} within 2%`} right={`Sell orders ${usd(a.book.ask2)}`} />
                  <p className="text-[12px] text-emerald-100/60 leading-snug">
                    Biggest buy walls: {a.book.bidWalls.map((w) => `${m.fmt(w.price)} (${usd(w.usd)})`).join(", ")}. Biggest sell walls: {a.book.askWalls.map((w) => `${m.fmt(w.price)} (${usd(w.usd)})`).join(", ")}.
                  </p>
                </>
              )}
              {a.whales && (
                <p className="text-[12.5px] text-emerald-100/80 leading-snug">
                  {a.whales.count > 0 ? (
                    <>In the last {span}: <b className="text-white">{a.whales.count} big trades</b> of {usd(a.whales.cut)} or more, bought <b className="text-emerald-400">{usd(a.whales.buyUsd)}</b>, sold <b className="text-red-400">{usd(a.whales.sellUsd)}</b>.</>
                  ) : (
                    <>No trade of {usd(a.whales.cut)} or more in the last {span}.</>
                  )}
                </p>
              )}
            </div>
          </Panel>
        )}
        {(mood.length > 0 || a.fng?.history?.length > 2) && (
          <Panel title="Mood and size">
            <Tiles list={mood} />
            {a.fng?.history?.length > 2 && (
              <div className="mt-3">
                <p className="text-[12px] font-bold text-emerald-200/60 mb-0.5">Fear &amp; Greed, last {a.fng.history.length} days (0 = extreme fear, 100 = extreme greed)</p>
                <Spark values={a.fng.history.map((h) => h.value)} color="#c98500" />
              </div>
            )}
            {c?.categories?.length > 0 && <p className="text-[12px] text-emerald-200/60 mt-2">{c.categories.join(" · ")}</p>}
          </Panel>
        )}
      </div>
      <AnalystSources a={a} />
    </>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function Past({ rep }) {
  const a = rep.a;
  const m = useMoney();
  const S = a.signals;
  const g = a.months;
  const signals = [
    ["50-day average crosses above the 200-day", "90 days later", S.golden.d90, when(S.golden.lastT)],
    ["50-day average crosses below the 200-day", "90 days later", S.death.d90, when(S.death.lastT)],
    ["Weekly RSI falls to 30 or less", "a year later", S.weeklyRsiLow.w52, when(S.weeklyRsiLow.lastT)],
    ["Weekly RSI rises to 70 or more", "12 weeks later", S.weeklyRsiHigh.w12, when(S.weeklyRsiHigh.lastT)],
    S.under200w && ["Falls below the 200-week average", "a year later", S.under200w.stats, S.under200w.now ? "below now" : "above now"],
  ].filter(Boolean);
  return (
    <>
      {g && (
        <Panel title={`Every month of ${rep.sym}'s life`} note={`The real move of each calendar month on ${a.exName}. ${MONTHS[new Date().getUTCMonth()]} ${g.years[0]} is still running.`}>
          <HeatGrid rows={g.years.map(String)} cols={MONTHS} value={(r, c) => g.v[r][c]} fmt={(v) => signed(v, 0)} diverge figures cellH={26} labelW={40} say={(r, c) => `${MONTHS[c]} ${g.years[r]}: ${g.v[r][c] == null ? "not traded the whole month" : signed(g.v[r][c])}`} />
          <p className="mt-2 text-[12.5px] text-emerald-100/75">
            {(() => {
              const ok = g.mid.map((x, i) => x && x.n >= 3 && { i, ...x }).filter(Boolean).sort((x, y) => y.up - x.up || y.median - x.median);
              if (ok.length < 6) return "Too few years to say which month was usually good or bad.";
              const [b, w] = [ok[0], ok.at(-1)];
              return `${monthName(b.i)} rose most often: ${Math.round((b.up * b.n) / 100)} of ${b.n} years, middle ${signed(b.median)}. ${monthName(w.i)} least often: ${Math.round((w.up * w.n) / 100)} of ${w.n}. A handful of years is weak evidence.`;
            })()}
          </p>
        </Panel>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
        <Panel
          title={`Days like today in ${rep.sym}'s own past`}
          note={a.analogs ? `RSI near ${a.analogs.now.rsi.toFixed(0)}, about ${signed(a.analogs.now.dist, 0)} from the 200-day average and ${signed(a.analogs.now.ret30, 0)} over 30 days: ${a.analogs.count} past days${a.analogs.since ? ` since ${new Date(a.analogs.since * 1000).getFullYear()}` : ""}${a.analogs.widened ? ", loosely matched" : ""}.` : undefined}
        >
          {a.analogs ? (
            <>
              <Tiles cols="grid-cols-3" list={[["1 week later", a.analogs.d7], ["1 month later", a.analogs.d30], ["3 months on", a.analogs.d90]].map(([k, x]) => ({ label: k, value: x ? `${x.up.toFixed(0)}%` : "—", sub: x ? `ended higher; middle ${signed(x.median)}, 8 in 10 from ${signed(x.p10, 0)} to ${signed(x.p90, 0)}` : "" }))} />
              {a.analogs.count < 8 && <p className="text-[12px] text-amber-200 mt-2">Few matches: weak evidence.</p>}
            </>
          ) : (
            <p className="text-[13px] text-emerald-100/55">Needs 230 days of history or more.</p>
          )}
          {a.drawdowns.length > 0 && (
            <p className="mt-3 text-[13px] text-emerald-100/80 leading-snug">
              Deepest falls from a high: {a.drawdowns.map((x) => `${x.dd.toFixed(0)}% (${x.recoverDays != null ? `back above it after ${num(x.recoverDays)} days` : "not back above it yet"})`).join(", ")}.
            </p>
          )}
        </Panel>
        <Panel title={a.rel ? "Against Bitcoin, and how wild it is" : "How wild it is"}>
          <Tiles
            list={[
              a.rel?.d30 && { label: "30 days against BTC", value: signed(a.rel.d30.coin - a.rel.d30.btc), sub: `${signed(a.rel.d30.coin)} and ${signed(a.rel.d30.btc)}`, cls: a.rel.d30.coin >= a.rel.d30.btc ? "text-emerald-400" : "text-red-400" },
              a.rel?.d90 && { label: "90 days against BTC", value: signed(a.rel.d90.coin - a.rel.d90.btc), sub: `${signed(a.rel.d90.coin)} and ${signed(a.rel.d90.btc)}`, cls: a.rel.d90.coin >= a.rel.d90.btc ? "text-emerald-400" : "text-red-400" },
              a.rel?.corr90 != null && { label: "Moves like Bitcoin", value: `${(a.rel.corr90 * 100).toFixed(0)}%`, sub: a.rel.beta90 != null ? `${a.rel.beta90.toFixed(1)}x the size of its moves` : "" },
              { label: "Usual day", value: a.atrPct != null ? `±${a.atrPct.toFixed(1)}%` : "—", sub: "from the day's low to its high" },
              { label: "Volatility now", value: a.volr ? `${a.volr.now.toFixed(0)}% a year` : "—", sub: a.volr ? `wilder than ${a.volr.pct.toFixed(0)}% of its past` : "" },
              { label: "Last 12 months", value: m.fmt(a.yearLo), sub: `to ${m.fmt(a.yearHi)}` },
            ]}
          />
        </Panel>
      </div>
      <Panel title={`How classic signals did on ${rep.sym}`} note="What really followed each signal on this coin. Few cases mean weak evidence.">
        <Table min={560} head={[["Signal"], ["What followed"], ["Last time", "r"]]}>
          {signals.map(([name, span, x, last]) => (
            <Tr key={name}>
              <Td><b className="text-white">{name}</b></Td>
              <Td>{x ? <>{span}: {cases(x)}</> : "never happened with enough time after it"}</Td>
              <Td r>{last}</Td>
            </Tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}

export default function Report({ rep, coin, asking, ask, followQ, setFollowQ, lang, setLang, onAddAlert, onChart }) {
  const [tab, setTab] = useState("sum");
  const [src, setSrc] = useState(false);
  const a = rep.a;
  const m = useMoney();
  const { data: o } = useOutlook(rep.id);
  const read = [
    `${num(a.stats.daily)} daily candles since ${dateOf(a.stats.since)}`,
    `${num(a.stats.weekly)} weekly, ${num(a.stats.h4)} four-hour and ${num(a.stats.h1)} hourly candles`,
    `${num(a.stats.book)} order-book levels and ${num(a.stats.trades)} latest trades on ${a.exName}`,
    a.deriv && `${num(a.deriv.points)} readings of Binance's futures traders`,
    a.fng && `${a.fng.history?.length || 0} days of the Fear & Greed index`,
    a.xr?.venues?.length > 1 && `futures on ${a.xr.venues.map((v) => v.venue).join(", ")}`,
    a.xr?.options && "Deribit's options book",
    (a.xr?.chain || a.xr?.stables) && "DefiLlama's money flows",
    a.coin && "CoinGecko's facts about the coin",
    rep.news?.length && `${rep.news.length} news headlines`,
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      <Panel>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <button type="button" onClick={() => onChart?.(coin)} title={`Open ${rep.name}'s page`} className="flex items-center gap-3 min-w-0 text-left">
            <TokenLogo src={rep.img} mint={rep.id || rep.sym} symbol={rep.sym} sizeClass="w-11 h-11" />
            <span className="min-w-0">
              <span className="block text-[19px] font-black text-white leading-tight truncate">{rep.name}</span>
              <span className="block text-[13px] text-emerald-100/65 tabular-nums">
                <b className="text-white">{m.fmt(a.price)}</b> <Move v={a.chg24} span="24 hours" /> today
              </span>
            </span>
          </button>
          <div>
            <p className={`text-[19px] font-black leading-tight ${lean(a.bias)}`}>{a.bias}</p>
            <p className="text-[12px] text-emerald-100/60">{a.confidence}% confidence</p>
          </div>
          <ul className="flex gap-3">
            {a.tfs.map((t) => (
              <li key={t.id} className="text-[12px] leading-tight">
                <span className="block text-emerald-200/55 font-bold">{{ "1W": "Week", "1D": "Day", "4H": "4 hours", "1H": "Hour" }[t.id]}</span>
                <span className={`block font-bold ${lean(t.verdict)}`}>{t.verdict}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            {o && <SharePicture name={`${rep.name} outlook`} make={() => outlookPicture({ o: { ...o, price: a.price }, fmt: m.about, bias: a.bias })} />}
          </div>
        </div>
        <div role="tablist" className="mt-3 -mx-3 sm:-mx-4 -mb-3 sm:-mb-4 px-3 sm:px-4 flex gap-5 overflow-x-auto no-scrollbar border-t border-emerald-900/50">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`py-2.5 text-[13.5px] font-bold whitespace-nowrap border-b-2 transition-colors ${tab === id ? "text-white border-emerald-400" : "text-emerald-200/60 border-transparent hover:text-white"}`}>
              {label}
            </button>
          ))}
        </div>
      </Panel>

      {tab === "sum" && <Summary rep={rep} lang={lang} setLang={setLang} onTab={setTab} onAddAlert={onAddAlert} followUps={<FollowUps rep={rep} asking={asking} ask={ask} value={followQ} setValue={setFollowQ} lang={lang} />} />}
      {tab === "plan" && <Plan rep={rep} coin={{ id: rep.id || rep.sym, sym: rep.sym, name: rep.name, img: rep.img }} onAddAlert={rep.id ? onAddAlert : null} />}
      {tab === "big" && <BigTraders rep={rep} />}
      {tab === "past" && <Past rep={rep} />}
      {tab !== "sum" && rep.aiState === "done" && (
        <Panel>
          <FollowUps rep={rep} asking={asking} ask={ask} value={followQ} setValue={setFollowQ} lang={lang} />
        </Panel>
      )}

      <p className="px-1 text-[12px] text-emerald-100/50 leading-relaxed">
        Read {num(a.stats.points)} real figures in {(a.stats.ms / 1000).toFixed(1)} seconds.{" "}
        <button type="button" onClick={() => setSrc(!src)} className="font-bold text-emerald-200/80 hover:text-white underline underline-offset-2">{src ? "Hide the list" : "What was read"}</button>
        {src && <span className="block mt-1">{read.join(" · ")}.</span>}{" "}
        Past results are no promise and this is not financial advice: never risk money you can&apos;t afford to lose.
      </p>
    </div>
  );
}
