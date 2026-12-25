"use client";

// Pro Hub → Charts: up to six coins on one chart, as moves from the same moment, and what those moves meant in
// money. The coins are the visitor's (search box, or "+ Compare" anywhere in the hub). Below: how closely big coins
// move together, from their daily candles.
import React, { useEffect, useMemo, useState } from "react";
import { X, RotateCcw } from "lucide-react";
import { LineChart, HeatGrid, useInk } from "../vizKit";
import CoinPicker from "./CoinPicker";
import { candlesOnce } from "./candles";
import { useBasket, useShared, useBoard, boardCoin, readSaved, save, MAJORS } from "./useHub";
import { Panel, Seg, Btn, Coin, Move, Table, Tr, Td, Wait, usd, inr, Source } from "./ui";
import { keyOf } from "../useCoinSearch";
import { fmtPct } from "../pctFormat";
import { num } from "../hubPick";

const SPANS = { "1d": ["1 day", "5m", 86400], "7d": ["7 days", "1h", 7 * 86400], "30d": ["30 days", "4h", 30 * 86400], "90d": ["90 days", "1d", 90 * 86400], "1y": ["1 year", "1d", 365 * 86400] };
// the candle at a moment or the last one before it (never a value made up between two)
const upTo = (c, t) => {
  let a = 0;
  let b = c.length - 1;
  if (b < 0 || c[0].time > t) return null;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (c[m].time <= t) a = m;
    else b = m - 1;
  }
  return c[a];
};
const DAY = (t) => new Date(t * 1000).toLocaleDateString([], { day: "numeric", month: "short" });
const HOUR = (t) => new Date(t * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function ComparePanel({ coins, onChart }) {
  const { list, add, remove, set, full, inIt } = useBasket();
  const ink = useInk();
  const [span, setSpan] = useState("30d");
  const [against, setAgainst] = useState("");
  const [data, setData] = useState({}); // coin + span -> candles
  const [, tf, secs] = SPANS[span];
  useEffect(() => {
    let off = false;
    const load = () =>
      list.forEach((c) =>
        candlesOnce(c, tf, tf === "1d" ? 400 : 500).then((rows) => {
          if (!off) setData((d) => ({ ...d, [`${keyOf(c)}:${tf}`]: rows.length || !d[`${keyOf(c)}:${tf}`]?.length ? rows : d[`${keyOf(c)}:${tf}`] }));
        })
      );
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 60000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [list, tf]);

  const out = useMemo(() => {
    const got = list.map((c) => ({ c, rows: data[`${keyOf(c)}:${tf}`] }));
    const ok = got.filter((x) => x.rows?.length > 2);
    if (!ok.length) return { got, waiting: got.some((x) => !x.rows) };
    const end = Math.max(...ok.map((x) => x.rows[x.rows.length - 1].time));
    const want = end - secs;
    // every line starts at the same moment: the youngest coin decides how far back that is
    const start = Math.max(want, ...ok.map((x) => x.rows[0].time));
    const late = ok.filter((x) => x.rows[0].time > want + secs * 0.08).map((x) => x.c.baseToken.symbol);
    const ref = ok.find((x) => keyOf(x.c) === against);
    const ref0 = ref && upTo(ref.rows, start);
    const lines = ok.map((x) => {
      const first = upTo(x.rows, start) || x.rows[0];
      const rows = x.rows.filter((r) => r.time >= first.time);
      const pts = [];
      for (const r of rows) {
        let v = r.close / first.close;
        if (ref && ref !== x) {
          const q = upTo(ref.rows, r.time);
          if (!q || !ref0) continue;
          v /= q.close / ref0.close;
        } else if (ref === x) v = 1;
        pts.push({ t: Math.max(r.time, start), v: (v - 1) * 100 });
      }
      let peak = 0;
      let fall = 0;
      let sq = 0;
      let n = 0;
      rows.forEach((r, i) => {
        peak = Math.max(peak, r.high);
        fall = Math.min(fall, (r.low / peak - 1) * 100);
        if (i) {
          sq += Math.log(r.close / rows[i - 1].close) ** 2;
          n++;
        }
      });
      const per = 86400 / (rows.length > 1 ? (rows[rows.length - 1].time - rows[0].time) / (rows.length - 1) : 86400);
      return { c: x.c, pts, rows, move: (rows[rows.length - 1].close / first.close - 1) * 100, fall, daily: n > 5 ? Math.sqrt((sq / n) * per) * 100 : null };
    });
    // how closely each moved with the first coin of the list
    const base = lines[0];
    for (const l of lines.slice(1)) {
      const a = [];
      const b = [];
      for (let i = 1; i < l.rows.length; i++) {
        const p = upTo(base.rows, l.rows[i].time);
        const q = upTo(base.rows, l.rows[i - 1].time);
        if (!p || !q || p === q) continue;
        a.push(Math.log(l.rows[i].close / l.rows[i - 1].close));
        b.push(Math.log(p.close / q.close));
      }
      if (a.length >= 20) {
        const ma = a.reduce((s, v) => s + v, 0) / a.length;
        const mb = b.reduce((s, v) => s + v, 0) / b.length;
        let ab = 0;
        let aa = 0;
        let bb = 0;
        a.forEach((v, i) => {
          ab += (v - ma) * (b[i] - mb);
          aa += (v - ma) ** 2;
          bb += (b[i] - mb) ** 2;
        });
        l.corr = aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : null;
      }
    }
    return { got, lines, late, start, ref: ref?.c, base: base.c };
  }, [list, data, tf, secs, against]);

  const colour = (c) => ink.series[c.slot ?? 0];
  const rowOf = (c) => coins.find((x) => keyOf(x) === keyOf(c)) || c;
  const missing = out.got.filter((x) => x.rows && x.rows.length <= 2).map((x) => x.c.baseToken.symbol);
  return (
    <Panel
      title="Compare coins"
      note="Every line starts at 0% at the same moment, so you see at once which coin did better. Add any coin on any chain or exchange, up to six."
      right={<Seg label="Period" value={span} options={Object.entries(SPANS).map(([id, x]) => [id, x[0]])} onChange={setSpan} />}
    >
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {list.map((c) => (
          <span key={keyOf(c)} data-cmp={c.baseToken.symbol} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/70 bg-[#040a07] pl-2 pr-1 py-1 text-[12.5px] font-black text-white">
            <span className="w-3 h-[3px] rounded" style={{ background: colour(c) }} />
            {c.baseToken.symbol}
            <button type="button" aria-label={`Remove ${c.baseToken.symbol}`} onClick={() => remove(c)} disabled={list.length < 2} className="p-0.5 rounded text-emerald-200/50 hover:text-white disabled:opacity-30">
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        ))}
        {!full && (
          <div className="w-64 max-w-full">
            <CoinPicker coins={coins} taken={inIt} placeholder="Add a coin to compare" onPick={add} />
          </div>
        )}
        <Btn title="Back to Bitcoin, Ethereum and Solana" onClick={() => (setAgainst(""), set(MAJORS.slice(0, 3)))}>
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </Btn>
        {list.length > 1 && (
          <label className="ml-auto flex items-center gap-1.5 text-[12px] text-emerald-200/70">
            Measured against
            <select value={against} onChange={(e) => setAgainst(e.target.value)} className="h-8 rounded-lg border border-emerald-900/70 bg-[#040a07] px-2 text-[12.5px] font-bold text-white outline-none focus:border-emerald-400">
              <option value="">the dollar</option>
              {list.map((c) => (
                <option key={keyOf(c)} value={keyOf(c)}>
                  {c.baseToken.symbol}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {out.lines ? (
        <>
          <LineChart
            label={`Moves of ${out.lines.map((l) => l.c.baseToken.symbol).join(", ")} over ${SPANS[span][0]}`}
            series={out.lines.map((l) => ({ name: l.c.baseToken.symbol, points: l.pts, color: colour(l.c) }))}
            refs={[{ v: 0, name: "" }]}
            height={300}
            fmt={(v) => fmtPct(v)}
            fmtT={secs <= 7 * 86400 ? HOUR : DAY}
          />
          {out.late.length > 0 && (
            <p className="mt-2 text-[12px] text-amber-200/80">
              {out.late.join(", ")} {out.late.length > 1 ? "have" : "has"} no candles further back, so every line starts on {HOUR(out.start)}.
            </p>
          )}
          <div className="mt-3">
            <Table min={620} head={[["Coin"], [`Move, ${SPANS[span][0]}`, "r"], ["₹10,000 became", "r"], ["Deepest fall", "r", "From a high to the lowest point after it"], ["Usual day", "r", "How far it typically moves in a day"], [`Moves with ${out.base.baseToken.symbol}`, "r", "1 = always together, 0 = no link"], ["Market cap", "r"]]}>
              {[...out.lines].sort((a, b) => b.move - a.move).map((l) => (
                <Tr key={keyOf(l.c)}>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span className="w-3 h-[3px] rounded shrink-0" style={{ background: colour(l.c) }} />
                      <Coin c={rowOf(l.c)} onOpen={onChart} sub={null} size="w-5 h-5" />
                    </span>
                  </Td>
                  <Td r><Move v={l.move} span={SPANS[span][0]} /></Td>
                  <Td r className="text-white font-bold">{inr(10000 * (1 + l.move / 100))}</Td>
                  <Td r className="text-emerald-100/80">{fmtPct(l.fall)}</Td>
                  <Td r className="text-emerald-100/80">{l.daily == null ? "—" : `±${l.daily.toFixed(1)}%`}</Td>
                  <Td r className="text-emerald-100/80">{l.c === out.base ? "—" : l.corr == null ? "—" : l.corr.toFixed(2)}</Td>
                  <Td r className="text-emerald-100/80">{usd(num(rowOf(l.c).marketCap))}</Td>
                </Tr>
              ))}
            </Table>
          </div>
          <p className="mt-2 text-[11px] text-emerald-200/45">
            {out.ref ? `Lines show each coin's move against ${out.ref.baseToken.symbol}: above 0% = it did better. The table is in dollars. ` : ""}₹10,000 before fees, from the closing price at the start to now.
          </p>
        </>
      ) : (
        <Wait h={300} text={out.waiting ? "Loading real candles…" : "No candles for these coins right now."} />
      )}
      {missing.length > 0 && <p className="mt-2 text-[12px] text-amber-200/80">No candles for {missing.join(", ")} over this period.</p>}
    </Panel>
  );
}

const CORR_KEY = "pr_hub_corr_v1";
const CORR_FIRST = ["bitcoin", "ethereum", "solana", "ripple", "binancecoin", "dogecoin", "cardano", "chainlink", "tron", "zcash"];
export function Correlation({ coins }) {
  const { rows } = useBoard();
  const [ids, setIds] = useState(CORR_FIRST);
  const [days, setDays] = useState("90");
  useEffect(() => {
    const v = readSaved(CORR_KEY, null);
    if (Array.isArray(v) && v.length > 1) setIds(v.slice(0, 12));
  }, []);
  const change = (v) => {
    setIds(v);
    save(CORR_KEY, v);
  };
  const { data } = useShared(`/api/market-brain?corr=${ids.join(",")}&days=${days}`, 600000);
  const sym = (id) => rows?.find((r) => r.id === id)?.sym || id.slice(0, 6);
  const M = data?.m || [];
  const pairs = [];
  for (let a = 0; a < M.length; a++) for (let b = a + 1; b < M.length; b++) if (M[a]?.[b] != null) pairs.push([data.ids[a], data.ids[b], M[a][b]]);
  pairs.sort((a, b) => a[2] - b[2]);
  return (
    <Panel
      title="Do these coins move together?"
      note="1.00 = they rise and fall on the same days, 0 = no link. Two coins near 1 are nearly the same bet; mixing coins with low figures spreads risk."
      right={<Seg label="Period" value={days} options={[["30", "30 days"], ["90", "90 days"], ["365", "1 year"]]} onChange={setDays} />}
    >
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {ids.map((id) => (
          <span key={id} className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/70 bg-[#040a07] pl-2 pr-1 py-0.5 text-[12px] font-bold text-white">
            {sym(id)}
            <button type="button" aria-label={`Remove ${sym(id)}`} disabled={ids.length < 3} onClick={() => change(ids.filter((x) => x !== id))} className="p-0.5 text-emerald-200/50 hover:text-white disabled:opacity-30">
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        {ids.length < 12 && rows && (
          <div className="w-56 max-w-full">
            <CoinPicker coins={rows.map(boardCoin)} exchangeOnly taken={(c) => ids.includes(c.cgId || c.baseToken.address)} placeholder="Add a big coin" onPick={(c) => change([...ids, c.cgId || c.baseToken.address])} />
          </div>
        )}
      </div>
      {pairs.length ? (
        <>
          <HeatGrid rows={data.ids.map(sym)} cols={data.ids.map(sym)} value={(r, c) => (r === c ? null : M[r][c])} fmt={(v) => v.toFixed(2)} cellH={26} labelW={46} figures say={(r, c) => (r === c ? sym(data.ids[r]) : `${sym(data.ids[r])} and ${sym(data.ids[c])}: ${M[r][c] == null ? "not enough days" : `${M[r][c].toFixed(2)} over ${days} days`}`)} />
          <p className="mt-1.5 text-[12.5px] text-emerald-100/80">
            Closest pair: <b className="text-white">{sym(pairs.at(-1)[0])} and {sym(pairs.at(-1)[1])}</b> ({pairs.at(-1)[2].toFixed(2)}). Most independent: <b className="text-white">{sym(pairs[0][0])} and {sym(pairs[0][1])}</b> ({pairs[0][2].toFixed(2)}).
          </p>
          {data.missing?.length > 0 && <p className="mt-1 text-[12px] text-amber-200/80">Not enough daily history yet for {data.missing.map(sym).join(", ")}.</p>}
          <Source>Daily closes from the coins' own exchanges</Source>
        </>
      ) : (
        <Wait h={220} text={data ? "Not enough daily history for these coins yet." : "Loading daily candles…"} />
      )}
    </Panel>
  );
}
