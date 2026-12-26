"use client";

// Coin against coin: 2 to 4 big coins on the same yardsticks (tested range, strength, calm, past falls, how alike they
// move), and the AI's plain answer from those figures only.
import { useEffect, useMemo, useState } from "react";
import { X, Sparkles, Loader2 } from "lucide-react";
import { LineChart, useInk } from "../vizKit";
import { Panel, Seg, Wait, Nothing } from "../hub/ui";
import { useBoard, useShared, readSaved, save } from "../hub/useHub";
import TokenLogo from "../TokenLogo";
import { Markdown } from "../LaunchCopilot";
import { about, BigCoinPicker, MoneySeg, SPAN, signed, useMoney, useOutlook } from "./common";
import { outlookLines } from "./math";
import { formatUsdPrice as formatExactPrice } from "../chartHelpers";
import { askAnalyst, splitFollow } from "./ai";
import { moneyShort } from "../currency";

const KEY = "pr_ai_vs_v1";
const best = (vals, high = true) => {
  const ok = vals.filter((v) => v != null && Number.isFinite(v));
  return ok.length < 2 ? null : high ? Math.max(...ok) : Math.min(...ok);
};

export default function Versus({ onPick, busy, lang }) {
  const { rows } = useBoard();
  const [ids, setIds] = useState(() => readSaved(KEY, ["bitcoin", "ethereum"]).filter((x) => typeof x === "string").slice(0, 4));
  const [days, setDays] = useState("30");
  const [say, setSay] = useState({ text: "", state: "" });
  const m = useMoney();
  const ink = useInk();
  useEffect(() => save(KEY, ids), [ids]);
  useEffect(() => setSay({ text: "", state: "" }), [ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  // always four slots, so hooks never change in number
  const a = useOutlook(ids[0]);
  const b = useOutlook(ids[1]);
  const c = useOutlook(ids[2]);
  const d = useOutlook(ids[3]);
  const got = [a, b, c, d].slice(0, ids.length).map((x, i) => ({ id: ids[i], o: x.data, err: x.err, row: rows?.find((r) => r.id === ids[i]) }));
  const { data: closes } = useShared(ids.length ? `/api/market-brain?closes=${ids.join(",")}&days=365` : null, 600000);
  const { data: corr } = useShared(ids.length > 1 ? `/api/market-brain?corr=${ids.join(",")}&days=90` : null, 600000);
  const ready = got.length > 1 && got.every((g) => g.o && g.row);
  const lines = useMemo(() => {
    if (!closes?.closes) return null;
    const l = ids.map((id) => closes.closes[id]).filter((x) => x?.length);
    if (l.length !== ids.length) return null;
    const from = Math.max(...l.map((x) => x[0][0]));
    return ids.map((id, i) => {
      const x = closes.closes[id].filter((p) => p[0] >= from);
      return { name: rows?.find((r) => r.id === id)?.sym || id, color: ink.series[i], points: x.map((p) => ({ t: p[0] * 1000, v: (p[1] / x[0][1] - 1) * 100 })) };
    });
  }, [closes, ids, rows, ink]);
  const h = (g) => g.o.horizons.find((x) => x.h === Number(days));
  const table = !ready
    ? []
    : [
        [`Range for ${SPAN[days]} (8 in 10)`, (g) => `${signed(h(g).q[0], 0)} to ${signed(h(g).q[4], 0)}`, null],
        ["Price range", (g) => `${m.about(g.o.close * (1 + h(g).q[0] / 100))} – ${m.about(g.o.close * (1 + h(g).q[4] / 100))}`, null],
        ["Middle past case", (g) => signed(h(g).q[2]), (g) => h(g).q[2]],
        ["Strength rank", (g) => (g.o.rank?.[days] ? `#${g.o.rank[days]} of ${g.o.rankOf}` : "—"), (g) => (g.o.rank?.[days] ? -g.o.rank[days] : null)],
        ["Usual size of a move", (g) => `±${h(g).usual}%`, (g) => -h(g).usual, "calmest"],
        ["Last 30 days", (g) => signed(g.row.m30), (g) => g.row.m30],
        ["Last year", (g) => signed(g.row.y1), (g) => g.row.y1],
        ["Below its high", (g) => signed(g.row.fall), (g) => g.row.fall],
        ["Its own past, 1 year later", (g) => { const x = g.o.own?.find((y) => y.h === 365); return x ? `${x.up}% higher` : "—"; }, (g) => g.o.own?.find((y) => y.h === 365)?.up],
        ["Market size", (g) => moneyShort(g.row.mcap || 0), null],
      ];
  const words = useMemo(() => {
    if (!ready) return [];
    const out = [];
    const calm = [...got].sort((x, y) => h(x).usual - h(y).usual);
    out.push(`${calm[0].row.sym} is the calmer one: its price usually moves ${h(calm[0]).usual}% in ${SPAN[days]}, against ${h(calm.at(-1)).usual}% for ${calm.at(-1).row.sym}.`);
    if (got.every((g) => g.o.rank?.[days])) {
      const s = [...got].sort((x, y) => x.o.rank[days] - y.o.rank[days]);
      out.push(`${s[0].row.sym} ranks stronger for ${SPAN[days]} (#${s[0].o.rank[days]} against #${s.at(-1).o.rank[days]} of ${s[0].o.rankOf}).`);
    }
    const v = corr?.m?.[0]?.[1];
    if (got.length === 2 && v != null) out.push(v > 0.75 ? `They move almost together (${v.toFixed(2)}): holding both spreads little risk.` : v > 0.45 ? `They often move together (${v.toFixed(2)} of 1).` : `They move fairly separately (${v.toFixed(2)} of 1), so holding both spreads the risk.`);
    return out;
  }, [ready, got, days, corr]); // eslint-disable-line react-hooks/exhaustive-deps
  const ask = async () => {
    setSay({ text: "", state: "loading" });
    const names = got.map((g) => g.row.name);
    const brief = [
      `COMPARISON of ${names.join(" and ")} for a visitor choosing between them.`,
      ...got.map((g) => `=== ${g.row.name} (${g.row.sym}) ===\nPrice ${formatExactPrice(g.row.p)}, 24h ${signed(g.row.h24, 2)}, 30 days ${signed(g.row.m30)}, 90 days ${signed(g.row.m90)}, 1 year ${signed(g.row.y1)}, ${signed(g.row.fall)} from its all-time high, market cap $${Math.round((g.row.mcap || 0) / 1e6).toLocaleString("en-US")}M, trend checks passed ${g.row.tr ?? "n/a"} of 5.\n${outlookLines(g.o, about)}`),
      corr?.m ? `Correlation of daily moves over 90 days: ${got.flatMap((g, i) => got.slice(i + 1).map((k, j) => `${g.row.sym} and ${k.row.sym} ${corr.m[i][i + 1 + j] ?? "n/a"}`)).join(", ")}.` : "",
    ].join("\n");
    const end = await askAnalyst({ kind: "compare", coin: names.join(" vs "), brief, lang, text: `Compare ${names.join(" and ")}: which one suits which kind of buyer?` }, (t) => setSay({ text: t, state: "writing" }));
    setSay((s) => ({ text: end.off || s.text || "No answer came back. Please try again.", state: "done" }));
  };
  return (
    <Panel title="Coin against coin" note="Up to four coins on the same yardsticks." right={<><Seg label="How far ahead" value={days} onChange={setDays} options={[["7", "1 week"], ["30", "1 month"], ["90", "3 months"]]} /><MoneySeg /></>}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {got.map((g, i) => (
          <span key={g.id} className="inline-flex items-center gap-2 rounded-xl border border-emerald-800/70 bg-[#040a07] pl-2 pr-1 py-1">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: ink.series[i] }} />
            <TokenLogo src={g.row?.img} mint={g.id} symbol={g.row?.sym} sizeClass="w-6 h-6" />
            <b className="text-white text-[13px]">{g.row?.sym || g.id}</b>
            <button type="button" aria-label={`Remove ${g.row?.sym || g.id}`} onClick={() => setIds(ids.filter((x) => x !== g.id))} className="p-1 text-emerald-200/50 hover:text-white"><X className="w-3.5 h-3.5" /></button>
          </span>
        ))}
        {ids.length < 4 && <div className="w-60 max-w-full flex"><BigCoinPicker skip={ids} onPick={(r) => setIds([...ids, r.id])} /></div>}
      </div>
      {ids.length < 2 ? (
        <Nothing>Add a second coin to compare.</Nothing>
      ) : !ready ? (
        got.some((g) => g.err && !g.o) ? <Nothing>One of these has no long price history yet. Remove it to go on.</Nothing> : <Wait h={280} />
      ) : (
        <>
          <ul className="mb-3 space-y-1 text-[14px] font-semibold text-white leading-snug">{words.map((w) => <li key={w}>{w}</li>)}</ul>
          <div className={got.length < 4 ? "grid gap-x-6 xl:grid-cols-2 items-start" : ""}>
          <div className="overflow-x-auto -mx-3 sm:-mx-4 px-3 sm:px-4 xl:mx-0 xl:px-0">
            <table className="w-full text-[13px]" style={{ minWidth: 100 + got.length * 98 }}>
              <thead>
                <tr className="border-b border-emerald-900/60">
                  <th />
                  {got.map((g) => (
                    <th key={g.id} className="py-2 px-2 text-right">
                      <button type="button" disabled={busy} onClick={() => onPick(g.row)} title="Open the full report" className="font-black text-white hover:text-emerald-300">{g.row.sym}</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {table.map(([name, text, val]) => {
                  const top = val ? best(got.map(val)) : null;
                  return (
                    <tr key={name} className="border-b border-emerald-900/35 last:border-0">
                      <td className="py-2 pr-2 text-emerald-200/65 sm:whitespace-nowrap">{name}</td>
                      {got.map((g) => (
                        <td key={g.id} className={`py-2 px-2 text-right sm:whitespace-nowrap ${top != null && val(g) === top ? "font-black text-emerald-300" : "text-white"}`}>{text(g)}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {lines && (
            <div className={got.length < 4 ? "mt-4 xl:mt-2" : "mt-4"}>
              <p className="text-[13px] font-bold text-white mb-1.5">The last year, all from 0%</p>
              <LineChart series={lines} height={got.length < 4 ? 290 : 230} fmt={(v) => signed(v, 0)} label="Move of each coin over the last year" />
            </div>
          )}
          </div>
          <div className="mt-4 border-t border-emerald-900/50 pt-3">
            {say.state !== "done" && say.state !== "writing" ? (
              <button type="button" onClick={ask} disabled={say.state === "loading"} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-[13px] font-black text-black hover:bg-emerald-400 disabled:opacity-60">
                {say.state === "loading" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Which one suits me? Ask the AI
              </button>
            ) : (
              <div className="text-[13.5px] text-emerald-50/90 leading-relaxed max-w-3xl"><Markdown text={splitFollow(say.text).body} /></div>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
