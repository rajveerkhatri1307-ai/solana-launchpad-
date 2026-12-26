"use client";

// Every big coin's outlook side by side: the range the price really covered in 8 of 10 past cases like today, how
// strong the coin ranks against the others, and its trend. From the market brain robot (~250 coins, every day).
import { useMemo, useState } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import { Panel, Seg, Move, Table, Td, Tr, Wait, Nothing } from "../hub/ui";
import { useBoard } from "../hub/useHub";
import TokenLogo from "../TokenLogo";
import { matches, signed, useMoney, MoneySeg } from "./common";

const SPANS = [["7", "1 week"], ["30", "1 month"], ["90", "3 months"]];
const SORTS = [["mcap", "Biggest"], ["strong", "Strongest"], ["weak", "Weakest"], ["calm", "Calmest"], ["wild", "Wildest"]];
// five checks on its daily candles: above the 20, 50 and 200-day averages, 50 above 200, higher than 30 days ago
const TREND = (n) => (n == null ? ["Too new", "text-emerald-100/50"] : n >= 4 ? ["Uptrend", "text-emerald-300"] : n <= 1 ? ["Downtrend", "text-red-300"] : ["Mixed", "text-amber-200"]);

export default function Board({ onPick, busy, onBrief, briefBusy }) {
  const { rows, loading, err } = useBoard();
  const [span, setSpan] = useState("30");
  const [sort, setSort] = useState("mcap");
  const [q, setQ] = useState("");
  const [n, setN] = useState(25);
  const m = useMoney();
  const i = { 7: 0, 30: 1, 90: 2 }[span];
  const list = useMemo(() => {
    const l = (q.trim() ? matches(rows, q) : [...(rows || [])]).filter((r) => r.o);
    const by = { mcap: (a, b) => (b.mcap || 0) - (a.mcap || 0), strong: (a, b) => a.rank[span] - b.rank[span], weak: (a, b) => b.rank[span] - a.rank[span], calm: (a, b) => a.o[i][2] - a.o[i][0] - (b.o[i][2] - b.o[i][0]), wild: (a, b) => b.o[i][2] - b.o[i][0] - (a.o[i][2] - a.o[i][0]) }[sort];
    return q.trim() ? l : l.sort(by);
  }, [rows, q, sort, span, i]);
  const shown = list.slice(0, n);
  // one common scale for the bars, so their lengths compare
  const scale = useMemo(() => {
    const lo = Math.min(-5, ...shown.map((r) => r.o[i][0]));
    const his = shown.map((r) => r.o[i][2]).sort((a, b) => a - b);
    return { lo, hi: Math.max(5, his[Math.floor(his.length * 0.9)] || 5) };
  }, [shown, i]);
  const x = (v) => ((Math.max(scale.lo, Math.min(scale.hi, v)) - scale.lo) / (scale.hi - scale.lo)) * 100;
  const total = rows?.filter((r) => r.o).length || 0;
  const Range = ({ r }) => {
    const [lo, mid, hi] = r.o[i];
    return (
      <span className="grid grid-cols-[42px_minmax(60px,1fr)_42px] items-center gap-1.5" title={`${m.about(r.p * (1 + lo / 100))} to ${m.about(r.p * (1 + hi / 100))}`}>
        <span className="text-right text-[12px] text-emerald-100/70">{signed(lo, 0)}</span>
        <span className="relative block h-2.5 rounded-full bg-emerald-950/80">
          <span className="absolute inset-y-0 rounded-full bg-sky-500/70" style={{ left: `${x(lo)}%`, right: `${100 - x(hi)}%` }} />
          <span className="absolute -inset-y-0.5 w-0.5 bg-white rounded" style={{ left: `${x(mid)}%` }} />
          <span className="absolute -inset-y-1 w-px bg-emerald-200/35" style={{ left: `${x(0)}%` }} />
        </span>
        <span className="text-[12px] text-emerald-100/70">{signed(hi, 0)}</span>
      </span>
    );
  };
  return (
    <Panel
      title="Every big coin's outlook"
      note="The bar is where the price ended in 8 of 10 past cases like today; the tick is the middle case. Strength ranks the coins against each other."
      right={
        <>
          {onBrief && (
            <button type="button" onClick={onBrief} disabled={briefBusy || !rows} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-[12.5px] font-black text-black hover:bg-emerald-400 disabled:opacity-50">
              <Sparkles className="w-3.5 h-3.5" /> Today&apos;s market in one minute
            </button>
          )}
          <MoneySeg />
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <Seg label="How far ahead" value={span} onChange={setSpan} options={SPANS} />
        <Seg label="Order" value={sort} onChange={(v) => (setSort(v), setN(25))} options={SORTS} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a coin" aria-label="Find a coin" className="w-36 rounded-lg border border-emerald-900/70 bg-[#040a07] px-2.5 py-1.5 text-[13px] text-white placeholder:text-emerald-100/35 outline-none focus:border-emerald-500" />
      </div>
      {!rows ? (
        err ? <Nothing>The outlook robot isn&apos;t answering right now. It tries again by itself.</Nothing> : <Wait h={320} />
      ) : !shown.length ? (
        <Nothing>No big coin with that name. Smaller coins don&apos;t have enough daily history for a tested outlook.</Nothing>
      ) : (
        <>
        <ul className="sm:hidden divide-y divide-emerald-900/40">
          {shown.map((r) => {
            const t = TREND(r.tr);
            return (
              <li key={r.id}>
                <button type="button" disabled={busy} onClick={() => onPick(r)} aria-label={`${r.name} report`} className="w-full py-2.5 text-left disabled:opacity-50">
                  <span className="flex items-center gap-2.5">
                    <TokenLogo src={r.img} mint={r.id} symbol={r.sym} sizeClass="w-8 h-8" />
                    <span className="min-w-0 flex-1">
                      <b className="block text-[14px] text-white leading-tight">{r.sym}</b>
                      <span className={`block text-[12px] font-bold ${t[1]}`}>{t[0]} · strength #{r.rank[span]}</span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block text-[14px] font-bold text-white leading-tight">{m.fmt(r.p)}</span>
                      <Move v={r.h24} className="text-[12px]" />
                    </span>
                    <ChevronRight className="w-4 h-4 text-emerald-200/40" />
                  </span>
                  <span className="block mt-1.5 tabular-nums"><Range r={r} /></span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="hidden sm:block">
        <Table min={760} head={[["Coin"], ["Price", "r"], ["24h", "r"], [`${SPANS[i][1]} range`], ["Middle", "r"], ["Strength", "r", "1 = strongest of all the coins here"], ["Trend"], [""]]}>
          {shown.map((r) => {
            const t = TREND(r.tr);
            const top = r.rank[span] / total;
            return (
              <Tr key={r.id} onClick={busy ? undefined : () => onPick(r)} label={`${r.name} report`}>
                <Td>
                  <span className="flex items-center gap-2 min-w-0">
                    <TokenLogo src={r.img} mint={r.id} symbol={r.sym} sizeClass="w-6 h-6" />
                    <span className="min-w-0">
                      <b className="block text-white leading-tight">{r.sym}</b>
                      <span className="block text-[11px] text-emerald-200/50 truncate max-w-[110px]">{r.name}</span>
                    </span>
                  </span>
                </Td>
                <Td r>{m.fmt(r.p)}</Td>
                <Td r><Move v={r.h24} /></Td>
                <Td className="min-w-[210px]"><Range r={r} /></Td>
                <Td r>{signed(r.o[i][1])}</Td>
                <Td r>
                  <span className={`font-bold ${top <= 0.2 ? "text-emerald-300" : top >= 0.8 ? "text-red-300" : "text-white"}`}>#{r.rank[span]}</span>
                </Td>
                <Td><span className={`text-[12px] font-bold ${t[1]}`}>{t[0]}</span></Td>
                <Td r>
                  <button type="button" tabIndex={-1} disabled={busy} onClick={(e) => { e.stopPropagation(); onPick(r); }} className="rounded-lg border border-emerald-600/60 px-2.5 py-1 text-[12px] font-bold text-emerald-200 hover:bg-emerald-500 hover:text-black disabled:opacity-50">
                    Report
                  </button>
                </Td>
              </Tr>
            );
          })}
        </Table>
        </div>
        </>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-emerald-100/50 max-w-2xl">In tests on past dates the strongest fifth beat the middle coin 55 to 57% of the time: a small edge, not a promise.{loading > 30 ? ` Still reading ${loading} coins.` : ""}</p>
        {n < list.length && (
          <button type="button" onClick={() => setN(n + 25)} className="rounded-lg border border-emerald-900/70 px-3 py-1.5 text-[12.5px] font-bold text-emerald-100 hover:border-emerald-500/60">
            Show more
          </button>
        )}
      </div>
    </Panel>
  );
}
