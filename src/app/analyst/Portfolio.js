"use client";

// "Is my basket balanced?": the visitor's holdings (typed in, kept in this browser only) against the coins' own
// history: what the same mix did before, which coin carries the risk, and how much the coins really differ.
import { useEffect, useMemo, useState } from "react";
import { X, Sparkles, Loader2, Wallet } from "lucide-react";
import { BarList } from "../vizKit";
import { Panel, Seg, Stat, Wait, Nothing, inr, usd, has } from "../hub/ui";
import { useBoard, useShared, readSaved, save } from "../hub/useHub";
import TokenLogo from "../TokenLogo";
import { Markdown } from "../LaunchCopilot";
import { BigCoinPicker, MoneySeg, SPAN, signed, dateOf, useMoney } from "./common";
import { basketPast, basketRisk } from "./math";
import { askAnalyst, splitFollow } from "./ai";

const KEY = "pr_ai_port_v1";
const EXAMPLE = [["bitcoin", 0.01], ["ethereum", 0.2], ["solana", 3]];
const clean = (l) => (Array.isArray(l) ? l.filter((x) => typeof x?.id === "string" && x.amount !== undefined).slice(0, 12) : []);

export default function Portfolio({ onPick, busy, lang }) {
  const { rows, err } = useBoard();
  const [list, setList] = useState(() => clean(readSaved(KEY, [])));
  const [days, setDays] = useState("90");
  const [say, setSay] = useState({ text: "", state: "" });
  const m = useMoney();
  useEffect(() => save(KEY, list), [list]);
  const key = list.map((x) => `${x.id}:${x.amount}`).join();
  useEffect(() => setSay({ text: "", state: "" }), [key]);
  const held = useMemo(() => list.map((x) => ({ ...x, row: rows?.find((r) => r.id === x.id), n: Number(x.amount) || 0 })), [list, rows]);
  const live = held.filter((x) => x.row && x.n > 0).map((x) => ({ ...x, value: x.n * x.row.p }));
  const total = live.reduce((s, x) => s + x.value, 0);
  const day = total > 0 ? live.reduce((s, x) => s + (has(x.row.h24) ? x.value - x.value / (1 + x.row.h24 / 100) : 0), 0) : 0;
  const ids = live.map((x) => x.id).sort().join(",");
  const want = ids ? [...new Set([...ids.split(","), "bitcoin"])].join(",") : "";
  const { data: c } = useShared(want ? `/api/market-brain?closes=${want}&days=2500` : null, 600000);
  const { past, risk } = useMemo(() => {
    if (!c?.closes || !live.length) return {};
    const w = Object.fromEntries(live.map((x) => [x.id, x.value]));
    return { past: basketPast(c.closes, w, Number(days), c.closes.bitcoin), risk: basketRisk(c.closes, w) };
  }, [c, ids, total, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (id) => rows?.find((r) => r.id === id)?.sym || id;
  const money = m.sum;
  const top = risk ? Object.entries(risk.share).sort((a, b) => b[1] - a[1])[0] : null;
  const words = [];
  if (risk && live.length > 1) {
    if (top[1] >= 40 && top[1] > risk.weight[top[0]] * 1.15) words.push(`${name(top[0])} is ${Math.round(risk.weight[top[0]])}% of the money but ${Math.round(top[1])}% of the ups and downs.`);
    else if (top[1] >= 60) words.push(`${name(top[0])} decides most of what happens: ${Math.round(top[1])}% of the ups and downs come from it.`);
    if (risk.alike != null) words.push(risk.alike > 0.7 ? `These coins move almost together (${risk.alike.toFixed(2)} of 1), so holding several protects very little.` : risk.alike > 0.45 ? `These coins often move together (${risk.alike.toFixed(2)} of 1).` : `These coins move fairly separately (${risk.alike.toFixed(2)} of 1), which softens bad days.`);
  }
  if (past?.btcDown) words.push(`When Bitcoin fell 15 to 30% in ${SPAN[days]}, this mix ended at ${signed(past.btcDown.mid)} in the middle case.`);

  const ask = async () => {
    setSay({ text: "", state: "loading" });
    const brief = [
      `A VISITOR'S BASKET, worth ${usd(total)} now (${signed(total > day ? (day / (total - day)) * 100 : 0, 2)} in 24h):`,
      ...live.map((x) => `- ${x.row.name} (${x.row.sym}): ${((x.value / total) * 100).toFixed(1)}% of the money${risk ? `, ${risk.share[x.id]?.toFixed(1)}% of the basket's ups and downs` : ""}; 30 days ${signed(x.row.m30)}, 1 year ${signed(x.row.y1)}, ${signed(x.row.fall)} from its high, strength for the next month #${x.row.rank?.[30] ?? "n/a"} of ${rows.filter((r) => r.o).length} (1 = strongest), 8-in-10 range for the next month ${signed(x.row.o?.[1]?.[0])} to ${signed(x.row.o?.[1]?.[2])}`),
      risk ? `Ups and downs of the whole basket: about ${risk.year.toFixed(0)}% a year. Average likeness of the coins' daily moves: ${risk.alike == null ? "one coin only" : risk.alike.toFixed(2)} (1 = the same).${risk.most ? ` Most alike: ${name(risk.most.a)} and ${name(risk.most.b)} (${risk.most.c.toFixed(2)}).` : ""}` : "",
      past ? `The same mix over every past ${SPAN[days]} since ${dateOf(past.since)} (${past.n} stretches): ended higher ${past.up.toFixed(0)}% of the time; 8 in 10 between ${signed(past.q[0])} and ${signed(past.q[4])}, middle ${signed(past.q[2])}; worst ${signed(past.worst.r)} (from ${dateOf(past.worst.t)}), best ${signed(past.best.r)}.${past.btcDown ? ` When Bitcoin fell 15-30%: middle ${signed(past.btcDown.mid)}, bad case ${signed(past.btcDown.bad)}.` : ""}${past.btcUp ? ` When Bitcoin rose 15-30%: middle ${signed(past.btcUp.mid)}.` : ""}` : "",
    ].filter(Boolean).join("\n");
    const end = await askAnalyst({ kind: "basket", coin: live.map((x) => x.row.sym).join(" "), brief, lang, text: "What are the strong and weak points of my basket, and what should I watch?" }, (t) => setSay({ text: t, state: "writing" }));
    setSay((s) => ({ text: end.off || s.text || "No answer came back. Please try again.", state: "done" }));
  };
  const set = (id, amount) => setList(list.map((x) => (x.id === id ? { ...x, amount: amount.replace(/[^0-9.]/g, "").slice(0, 16) } : x)));
  return (
    <Panel title="Check my portfolio" note="Type what you hold. It stays in this browser; nothing is sent or saved on our side." right={<MoneySeg />}>
      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div>
          {held.map((x) => (
            <div key={x.id} className="flex items-center gap-2 py-1.5 border-b border-emerald-900/40">
              <TokenLogo src={x.row?.img} mint={x.id} symbol={x.row?.sym} sizeClass="w-7 h-7" />
              <button type="button" disabled={busy || !x.row} onClick={() => onPick(x.row)} title="Open the full report" className="min-w-0 flex-1 text-left">
                <b className="block text-white text-[13px] leading-tight hover:text-emerald-300">{x.row?.sym || x.id}</b>
                <span className="block text-[11.5px] text-emerald-200/55 tabular-nums">{x.row && x.n > 0 ? money(x.n * x.row.p) : x.row ? m.fmt(x.row.p) : ""}</span>
              </button>
              <input value={x.amount} onChange={(e) => set(x.id, e.target.value)} inputMode="decimal" placeholder="Amount" aria-label={`Amount of ${x.row?.sym || x.id}`} className="w-28 rounded-lg border border-emerald-900/70 bg-[#040a07] px-2 py-1.5 text-right text-[14px] font-bold text-white outline-none focus:border-emerald-500" />
              <button type="button" aria-label={`Remove ${x.row?.sym || x.id}`} onClick={() => setList(list.filter((y) => y.id !== x.id))} className="p-1 text-emerald-200/50 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
          ))}
          <div className="mt-2 flex"><BigCoinPicker placeholder="Add a coin you hold" skip={list.map((x) => x.id)} onPick={(r) => setList([...list, { id: r.id, amount: "" }].slice(0, 12))} /></div>
          {!list.length && (
            <button type="button" onClick={() => setList(EXAMPLE.map(([id, amount]) => ({ id, amount: String(amount) })))} className="mt-2 text-[12.5px] font-bold text-emerald-300 hover:text-white underline underline-offset-2">
              Try it with an example basket
            </button>
          )}
        </div>
        <div className="min-w-0">
          {!rows ? (
            err ? <Nothing>The market robot isn&apos;t answering right now. It tries again by itself.</Nothing> : <Wait h={220} />
          ) : !live.length ? (
            <div className="flex flex-col items-center justify-center text-center rounded-xl bg-[#040a07] px-4 py-10">
              <Wallet className="w-8 h-8 text-emerald-500/70 mb-2" />
              <p className="text-[13.5px] font-bold text-white">Add your coins and how many you hold</p>
              <p className="text-[12.5px] text-emerald-200/60 mt-1 max-w-sm">You get what the same mix did in the past, which coin carries the risk, and what usually happens when Bitcoin falls.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 -mx-3 divide-x divide-emerald-900/40">
                <Stat label="Worth now" value={money(total)} sub={`${signed((day / Math.max(1e-9, total - day)) * 100, 2)} in 24 hours`} />
                <Stat label={`${SPAN[days]}, 8 in 10 times`} value={past ? `${signed(past.q[0], 0)} to ${signed(past.q[4], 0)}` : "—"} sub={past ? `${money(total * (1 + past.q[0] / 100))} to ${money(total * (1 + past.q[4] / 100))}` : c ? "needs coins with longer history" : "reading…"} />
                <Stat label="Ended higher" value={past ? `${Math.round(past.up)}%` : "—"} sub={past ? `of ${past.n.toLocaleString("en-US")} past stretches` : ""} />
                <Stat label="Worst stretch" value={past ? signed(past.worst.r, 0) : "—"} sub={past ? `from ${dateOf(past.worst.t)}` : ""} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-bold text-emerald-200/60">Look at stretches of</span>
                <Seg label="Length of the past stretches" value={days} onChange={setDays} options={[["7", "1 week"], ["30", "1 month"], ["90", "3 months"], ["365", "1 year"]]} />
              </div>
              {words.length > 0 && <ul className="mt-3 space-y-1 text-[14px] font-semibold text-white leading-snug">{words.map((w) => <li key={w}>{w}</li>)}</ul>}
              {risk && live.length > 1 && (
                <div className="mt-4">
                  <p className="text-[13px] font-bold text-white mb-1.5">Where the ups and downs come from <span className="font-medium text-emerald-200/55">(share of the money in brackets)</span></p>
                  <BarList items={Object.entries(risk.share).sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ key: id, name: name(id), v, note: `(${Math.round(risk.weight[id])}%)`, logo: <TokenLogo src={rows.find((r) => r.id === id)?.img} mint={id} symbol={name(id)} sizeClass="w-5 h-5" /> }))} fmt={(v) => `${Math.round(v)}%`} max={100} />
                </div>
              )}
              <div className="mt-4 border-t border-emerald-900/50 pt-3">
                {say.state !== "done" && say.state !== "writing" ? (
                  <button type="button" onClick={ask} disabled={say.state === "loading" || !past} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-[13px] font-black text-black hover:bg-emerald-400 disabled:opacity-60">
                    {say.state === "loading" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Ask the AI about this basket
                  </button>
                ) : (
                  <div className="text-[13.5px] text-emerald-50/90 leading-relaxed max-w-3xl"><Markdown text={splitFollow(say.text).body} /></div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <p className="text-[12px] text-emerald-100/50 mt-3">Past stretches of today&apos;s mix, bought and left alone. They overlap and the future can differ: this shows the size of the risk, not a forecast.</p>
    </Panel>
  );
}
