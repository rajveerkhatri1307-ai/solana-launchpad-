"use client";

// Chart Lab, "Plan" tools: how much to buy for the risk you choose, private notes, and saved layouts with the chart's
// candles as a file. Everything here stays in this browser.
import React, { useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { Btn } from "../hub/ui";
import { toCsv } from "./engine";
import { Head, inputCls, Note, pc, Row, Tile, when } from "./parts";

const usd = (v) => (!Number.isFinite(v) ? "—" : `$${Math.abs(v) >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : v.toFixed(2)}`);

/** Size of a trade from the account, the share of it to risk, and the stop. */
export function sizeOf(r) {
  const [A, R, E, S, T] = [r.acct, r.risk, r.entry, r.stop, r.target].map(Number);
  if (!(A > 0 && R > 0 && E > 0 && S > 0) || S === E) return null;
  const long = S < E;
  const per = Math.abs(E - S);
  const lose = (A * R) / 100;
  const n = lose / per;
  const win = T > 0 ? (long ? T - E : E - T) : null;
  return { long, lose, n, size: n * E, lev: (n * E) / A, rr: win != null ? win / per : null, gain: win != null ? win * n : null, stopPct: (S / E - 1) * 100, targetPct: T > 0 ? (T / E - 1) * 100 : null };
}
export function RiskTool({ r, set, fill, sym, draw, onAlert }) {
  const k = sizeOf(r);
  const F = ({ id, label }) => (
    <label className="text-[11.5px] text-emerald-200/60">
      {label}
      <input value={r[id]} inputMode="decimal" onChange={(e) => set({ [id]: e.target.value.replace(/[^0-9.]/g, "") })} className={`${inputCls} mt-0.5 tabular-nums`} />
    </label>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {F({ id: "acct", label: "Your account, $" })}
        {F({ id: "risk", label: "Risk on this trade, %" })}
        {F({ id: "entry", label: "Entry price" })}
        {F({ id: "stop", label: "Stop price" })}
        {F({ id: "target", label: "Target price" })}
        <div className="flex items-end"><Btn onClick={fill}>Fill from the chart</Btn></div>
      </div>
      {!k ? (
        <Note>Enter an account, a risk, an entry and a different stop.</Note>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <Tile l={k.long ? "Buy (long)" : "Sell (short)"} v={usd(k.size)} sub={`${Number(k.n.toPrecision(5)).toLocaleString()} ${sym}`} />
            <Tile l="If the stop is hit" v={`-${usd(k.lose)}`} cls="text-red-300" sub={`price moves ${pc(k.stopPct)}`} />
            <Tile l="If the target is hit" v={k.gain > 0 ? `+${usd(k.gain)}` : "—"} cls="text-emerald-300" sub={k.targetPct != null ? `price moves ${pc(k.targetPct)}` : "no target"} />
            <Tile l="Reward for each $1 at risk" v={k.rr > 0 ? `$${k.rr.toFixed(2)}` : "—"} sub={k.rr > 0 ? `break even at ${Math.round(100 / (1 + k.rr))}% wins` : k.rr != null ? "the target is on the wrong side" : ""} />
          </div>
          {k.lev > 1 && <p className="text-[12.5px] text-amber-200">This position is {k.lev.toFixed(1)}× your account. Widen the stop or lower the risk to trade without borrowing.</p>}
          <div className="flex flex-wrap gap-1.5">
            <Btn onClick={() => draw(k.long ? "long" : "short", Number(r.entry), Number(r.stop), Number(r.target))} title="Puts the trade on the chart as a drawing you can drag">Put it on the chart</Btn>
            {onAlert && Number(r.stop) > 0 && <Btn onClick={() => [r.stop, r.target].forEach((p) => Number(p) > 0 && onAlert(Number(p)))}>Alert me at the stop{Number(r.target) > 0 ? " and target" : ""}</Btn>}
          </div>
        </>
      )}
      <Note>&ldquo;Fill from the chart&rdquo; uses the last price, the nearest support or resistance at least half a usual candle away, else 2 and 3 usual candles. Fees and slippage come on top.</Note>
    </div>
  );
}

export function NotesTool({ storageKey, sym }) {
  const [note, setNote] = useState("");
  useEffect(() => {
    try {
      setNote((storageKey && localStorage.getItem(storageKey)) || "");
    } catch {
      setNote("");
    }
  }, [storageKey]);
  const save = (v) => {
    setNote(v);
    try {
      if (storageKey) v ? localStorage.setItem(storageKey, v.slice(0, 5000)) : localStorage.removeItem(storageKey);
    } catch {}
  };
  return (
    <div className="space-y-2">
      <textarea value={note} onChange={(e) => save(e.target.value)} rows={10} placeholder={`Your notes on ${sym}: the plan, the levels to watch, why you'd buy or sell…`} className={`${inputCls} resize-y leading-relaxed`} aria-label={`Notes on ${sym}`} />
      <Note>Kept in this browser only, separately for each coin.</Note>
    </div>
  );
}

export function saveCsv(c, sym, tf) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([toCsv(c)], { type: "text/csv" }));
  a.download = `${sym}-${tf}-candles.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}

const LKEY = "pr_lab_layouts_v1";
const readLayouts = () => {
  try {
    const l = JSON.parse(localStorage.getItem(LKEY) || "[]");
    return Array.isArray(l) ? l.filter((x) => x?.name).slice(0, 12) : [];
  } catch {
    return [];
  }
};
/** `get()` → the look of the chart now; `apply(look)` puts one back. Never applied by itself: a refresh starts clean. */
export function LayoutsTool({ get, apply, c, step, sym, tf, picture }) {
  const [list, setList] = useState([]);
  const [name, setName] = useState("");
  useEffect(() => setList(readLayouts()), []);
  const save = (l) => {
    setList(l);
    try {
      localStorage.setItem(LKEY, JSON.stringify(l.slice(0, 12)));
    } catch {}
  };
  return (
    <div className="space-y-4">
      <div>
        <Head>Saved layouts</Head>
        <p className="mt-1 text-[12.5px] leading-snug text-emerald-100/80">Keeps the candle size, chart type, indicators and automatic drawings, so your favourite set-up is one tap away on any coin.</p>
        <div className="mt-2 flex gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} placeholder="Name, like “My 4h set-up”" aria-label="Name for this layout" className={inputCls} />
          <Btn strong disabled={!name.trim()} onClick={() => (save([{ name: name.trim(), look: get() }, ...list.filter((x) => x.name !== name.trim())]), setName(""))}>Save</Btn>
        </div>
        <div className="mt-2">
          {list.map((x) => (
            <Row key={x.name} l={<b className="text-white">{x.name}</b>}>
              <span className="text-emerald-200/50 mr-2">{x.look?.tf}</span>
              <Btn onClick={() => apply(x.look)}>Use</Btn>
              <button type="button" onClick={() => save(list.filter((y) => y !== x))} aria-label={`Delete ${x.name}`} className="ml-2 align-middle text-emerald-200/45 hover:text-red-300"><Trash2 className="w-4 h-4 inline" /></button>
            </Row>
          ))}
          {!list.length && <Note>None yet.</Note>}
        </div>
      </div>
      <div>
        <Head>Take it with you</Head>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Btn onClick={() => saveCsv(c, sym, tf)} disabled={!c.length}><Download className="w-3.5 h-3.5" /> Candles for Excel</Btn>
          <Btn onClick={picture}><Download className="w-3.5 h-3.5" /> Chart as a picture</Btn>
        </div>
        {c.length > 0 && <div className="mt-2"><Note>{c.length.toLocaleString()} real candles, {when(c[0].time, step)} to {when(c.at(-1).time, step)}. The picture has everything drawn on the chart.</Note></div>}
      </div>
      <Note>Layouts are kept in this browser. Opening the page again always starts with a clean chart.</Note>
    </div>
  );
}
