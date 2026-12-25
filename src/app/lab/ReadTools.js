"use client";

// Chart Lab, "Understand" tools: the chart told in plain words, and the quick read (the others: ChartTools.js).
import React, { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, Sparkles } from "lucide-react";
import { atr, technicalRead } from "../analyzerMath";
import { Btn } from "../hub/ui";
import { LangSeg, Listen } from "../analyst/ReportTools";
import { story } from "./engine";
import { nowFacts } from "./patterns";
import { fp, Head, Need, Note, pc, Row, tone, when } from "./parts";

const Dir = ({ up }) => (up > 0 ? <ArrowUpRight className="w-4 h-4 text-emerald-400 shrink-0" /> : up < 0 ? <ArrowDownRight className="w-4 h-4 text-red-400 shrink-0" /> : <Minus className="w-4 h-4 text-emerald-200/40 shrink-0" />);

/** The chart's story: its biggest legs, and what matters right now. Tapping a line shows it on the chart. */
export function StoryTool({ c, step, jump, show, ask, lang, setLang }) {
  const w = (t) => when(t, step);
  const s = useMemo(() => story(c, { when: w, price: fp }), [c, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = useMemo(() => nowFacts(c, { step, price: fp, when: w }), [c, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(-1);
  if (!s) return <Need n={40} have={c.length} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <Btn strong onClick={() => ask("Explain this chart to me: what happened, and what matters now")} title="The AI explains it in your language">
          <Sparkles className="w-3.5 h-3.5" /> Explain with AI
        </Btn>
        <Listen text={[...s.lines.map((l) => l.text), ...now.map((l) => l.text)].join(" ")} />
        <LangSeg lang={lang} onChange={setLang} />
      </div>
      <div>
        <Head right="tap one to see it">What happened</Head>
        <ol className="mt-1">
          {s.lines.map((l, i) => (
            <li key={l.t0}>
              <button
                type="button"
                onClick={() => (setOpen(i), jump(l.t0, l.t1, true))}
                className={`w-full flex items-start gap-2 py-1.5 px-1 rounded-lg text-left text-[12.5px] leading-snug ${open === i ? "bg-emerald-500/15 text-white" : "text-emerald-100/85 hover:bg-emerald-500/[0.06]"}`}
              >
                <Dir up={l.still ? 0 : l.up ? 1 : -1} />
                {l.text}
              </button>
            </li>
          ))}
        </ol>
      </div>
      {now.length > 0 && (
        <div>
          <Head right="tap one to see it">What matters now</Head>
          <ul className="mt-1">
            {now.map((l) => (
              <li key={l.text}>
                <button type="button" onClick={() => show(l)} className="w-full flex items-start gap-2 py-1.5 px-1 rounded-lg text-left text-[12.5px] leading-snug text-emerald-100/85 hover:bg-emerald-500/[0.06]">
                  <Dir up={l.up} />
                  {l.text}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Note>Every sentence is worked out from the real candles on this chart. It says what happened, not what will happen.</Note>
    </div>
  );
}

export function ReadTool({ c }) {
  const read = useMemo(() => technicalRead(c), [c]);
  const s = useMemo(() => {
    const cl = c.map((b) => b.close);
    const last = cl.at(-1);
    const back = (k) => (cl.length > k ? (last / cl[cl.length - 1 - k] - 1) * 100 : null);
    const hi = Math.max(...c.map((b) => b.high));
    const lo = Math.min(...c.map((b) => b.low));
    const a = atr(c).at(-1);
    return { hi, lo, r1: back(1), r5: back(5), r20: back(20), all: (last / c[0].open - 1) * 100, fromHi: (last / hi - 1) * 100, fromLo: (last / lo - 1) * 100, atr: a != null ? (a / last) * 100 : null, up: (c.filter((b) => b.close >= b.open).length / c.length) * 100 };
  }, [c]);
  if (!read?.enough) return <Need n={30} have={c.length} />;
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <h4 className="text-[12.5px] font-black text-white">Read of the last {read.bars} candles</h4>
          <span className={`text-[15px] font-black ${tone(read.score)}`}>{read.verdict}</span>
        </div>
        {read.factors.map((f) => (
          <Row key={f.label} l={f.label}>
            <span className={tone(f.s)}>{f.value}</span>
          </Row>
        ))}
      </div>
      <div>
        <Head>Figures</Head>
        {[["Last candle", s.r1], ["Last 5 candles", s.r5], ["Last 20 candles", s.r20], ["Whole chart", s.all]].map(([k, v]) => (
          <Row key={k} l={k}>
            <span className={tone(v)}>{pc(v, 2)}</span>
          </Row>
        ))}
        <Row l="High / low">{fp(s.hi)} / {fp(s.lo)}</Row>
        <Row l="From the high / low">{pc(s.fromHi)} / {pc(s.fromLo)}</Row>
        <Row l="A usual candle moves">{s.atr != null ? `±${s.atr.toFixed(2)}%` : "—"}</Row>
        <Row l="Green candles">{Math.round(s.up)}%</Row>
      </div>
      <Note>A description of the candles shown, not a forecast. In our tests on hundreds of coins, such reads were right about as often as a coin toss: use them to understand a chart, not to bet on one.</Note>
    </div>
  );
}
