"use client";

// Market → India, second part: Bitcoin and the dollar in rupees since 2010 (European Central Bank rates), what
// ₹1 lakh would have become, Diwali to Diwali, and what trades most in rupees.
import React, { useMemo, useState } from "react";
import { LineChart, BarList } from "../../vizKit";
import { useShared, boardCoin, useBoard } from "../useHub";
import { useUsdInr } from "../../fx";
import { useKind, useBtc, useCloses, useCoinPick, CoinBar, Need, Seg, Say, B, Foot, Facts, Hero, Table, Tr, Td, Up, Coin, signed, usd, dayT, monthT, dayText, DAY, today } from "./kit";
import { diwali } from "./Seasons";

const rs = (v) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} crore` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} lakh` : `₹${Math.round(v).toLocaleString("en-IN")}`);
const short = (v) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(v < 1e6 ? 1 : 0)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(0)}K` : `₹${v.toFixed(v < 100 ? 1 : 0)}`);
/** The dollar in rupees on any day (weekends keep Friday's rate, as banks do). */
function useRate() {
  const q = useKind("fx");
  const now = useUsdInr();
  const f = useMemo(() => {
    if (!q.d) return null;
    const l = q.d.inr;
    return (d) => {
      let a = 0;
      let b = l.length - 1;
      if (d < l[0][0]) return null;
      while (a < b) {
        const m = (a + b + 1) >> 1;
        if (l[m][0] <= d) a = m;
        else b = m - 1;
      }
      return a === l.length - 1 && now > 0 && d >= today() - 1 ? now : l[a][1];
    };
  }, [q.d, now]);
  return { d: f && { f, l: q.d.inr }, err: q.err };
}
const useBoth = () => {
  const r = useRate();
  const b = useBtc();
  return { d: r.d && b.d ? { ...r.d, s: b.d } : null, err: r.err || b.err };
};
const pts = (s, f, n, get) => {
  const end = s.from + s.c.length - 1;
  const from = Math.max(s.from, end - n);
  const step = Math.max(1, Math.ceil((end - from) / 420));
  const out = [];
  for (let d = end; d >= from; d -= step) if (s.c[d - s.from] > 0) out.push({ t: d * DAY, v: get(d) });
  return out.reverse();
};
const SP = [[365, "1 year"], [1826, "5 years"], [9999, "Since 2010"]];
function BtcInr() {
  const q = useBoth();
  const [n, set] = useState(1826);
  return (
    <Need q={q}>
      {({ f, s }) => {
        const T = s.from + s.c.length - 1;
        const v = (d) => s.c[d - s.from] * f(d);
        let hi = 0;
        let hd = 0;
        for (let d = s.from; d <= T; d++) if (v(d) > hi) ((hi = v(d)), (hd = d));
        return (
          <>
            <Hero value={rs(v(T))} sub={<>for one bitcoin at the bank rate, {signed((v(T) / v(T - 365) - 1) * 100, 0)} in a year. The highest close was {rs(hi)} on {dayText(hd)}.</>} />
            <div className="mb-2"><Seg label="Period" value={n} options={SP} onChange={set} /></div>
            <LineChart series={[{ name: "One bitcoin in rupees", points: pts(s, f, n, v) }]} log={n > 2000} fmt={short} fmtT={n > 400 ? monthT : dayT} height={200} />
            <Foot>World price times that day&apos;s official rate; Indian exchanges usually cost a little more (see the table above). {n > 2000 ? "Log scale." : ""}</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Dollar() {
  const q = useRate();
  const [n, set] = useState(9999);
  return (
    <Need q={q}>
      {({ f, l }) => {
        const v = f(today());
        const y = f(today() - 365);
        const all = (today() - l[0][0]) / 365.25;
        return (
          <>
            <Hero value={`₹${v.toFixed(2)}`} sub={<>for one dollar, {signed((v / y - 1) * 100)} in a year. Since 2010 the dollar has risen {(((v / l[0][1]) ** (1 / all) - 1) * 100).toFixed(1)}% a year against the rupee.</>} />
            <div className="mb-2"><Seg label="Period" value={n} options={SP} onChange={set} /></div>
            <LineChart series={[{ name: "One dollar in rupees", points: l.filter((x) => x[0] >= today() - n).filter((_, i, a) => a.length < 450 || (a.length - 1 - i) % Math.ceil(a.length / 420) === 0).map((x) => ({ t: x[0] * DAY, v: x[1] })) }]} fmt={(x) => `₹${x.toFixed(0)}`} fmtT={n > 400 ? monthT : dayT} height={180} />
            <Foot>European Central Bank reference rates.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function RupeeEffect() {
  const q = useBoth();
  return (
    <Need q={q}>
      {({ f, s }) => {
        const T = s.from + s.c.length - 1;
        const l = [[1, "1 year"], [2, "2 years"], [3, "3 years"], [5, "5 years"], [10, "10 years"]].map(([y, name]) => {
          const d = T - Math.round(y * 365.25);
          const u = (s.c.at(-1) / s.c[d - s.from] - 1) * 100;
          const r = ((s.c.at(-1) * f(T)) / (s.c[d - s.from] * f(d)) - 1) * 100;
          return { name, u, r };
        });
        return (
          <>
            <Table min={320} head={[["Held for"], ["In dollars", "r"], ["In rupees", "r"], ["From the rupee", "r"]]}>
              {l.map((x) => (
                <Tr key={x.name}>
                  <Td><b className="text-white">{x.name}</b></Td>
                  <Td r><Up v={x.u} d={0} /></Td>
                  <Td r><Up v={x.r} d={0} /></Td>
                  <Td r>{signed(x.r - x.u, 0)}</Td>
                </Tr>
              ))}
            </Table>
            <Foot>Bitcoin&apos;s change for a holder in India. When the rupee weakens, a dollar price earns a little extra in rupees.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function Machine() {
  const [coin, pick] = useCoinPick();
  const [amt, setAmt] = useState(100000);
  const c = useCloses(coin.id);
  const r = useRate();
  const q = { d: c.d && r.d ? { s: c.d, f: r.d.f } : null, err: c.err || r.err };
  return (
    <>
      <CoinBar coin={coin} onPick={pick}>
        <label className="flex items-center gap-1 rounded-xl bg-[#040a07] border border-emerald-900/60 px-2.5 py-1.5 text-[13px] text-emerald-200/70">
          ₹
          <input inputMode="numeric" aria-label="Amount in rupees" value={amt || ""} onChange={(e) => setAmt(Math.min(1e9, Number(e.target.value.replace(/\D/g, "")) || 0))} className="w-24 bg-transparent font-bold text-white outline-none" />
        </label>
      </CoinBar>
      <Need q={q}>
        {({ s, f }) => {
          const T = s.from + s.c.length - 1;
          const l = [];
          for (const y of [1, 2, 3, 4, 5, 6, 8, 10, 12]) {
            const d = T - Math.round(y * 365.25);
            const p = s.c[d - s.from];
            if (p > 0 && f(d)) l.push({ y, d, v: ((amt / f(d)) * (s.c.at(-1) ?? s.c.at(-2)) * f(T)) / p });
          }
          return (
            <>
              <Table min={320} head={[["Bought"], ["Worth today", "r"], ["Change", "r"], ["A year", "r"]]}>
                {l.map((x) => (
                  <Tr key={x.y}>
                    <Td>{x.y} year{x.y > 1 ? "s" : ""} ago <span className="text-[11px] text-emerald-200/50">{dayText(x.d)}</span></Td>
                    <Td r><b className="text-white">{rs(x.v)}</b></Td>
                    <Td r><Up v={(x.v / amt - 1) * 100} d={0} /></Td>
                    <Td r><Up v={((x.v / amt) ** (1 / x.y) - 1) * 100} d={0} /></Td>
                  </Tr>
                ))}
              </Table>
              <Foot>{rs(amt || 0)} put into {coin.sym} on that day at the world price and that day&apos;s bank rate, before fees and tax. We only offer coins that are still big today: most coins of ten years ago are gone.</Foot>
            </>
          );
        }}
      </Need>
    </>
  );
}
function Diwali() {
  const q = useBoth();
  return (
    <Need q={q}>
      {({ f, s }) => {
        const v = (d) => s.c[d - s.from] * f(d);
        const l = [];
        const Y = new Date().getUTCFullYear();
        const last = diwali(Y) <= today() ? Y : Y - 1;
        for (let y = last; y >= 2010; y--) {
          const a = diwali(y);
          const b = y === last ? s.from + s.c.length - 1 : diwali(y + 1);
          if (v(a) > 0 && v(b) > 0) l.push({ name: y === last ? `Since Diwali ${y}` : `${y} to ${y + 1}`, v: (v(b) / v(a) - 1) * 100, p: v(a), live: y === last });
        }
        const done = l.filter((x) => !x.live);
        return (
          <>
            <Say>
              Buying on Diwali and selling on the next one was a win in <B>{done.filter((x) => x.v > 0).length} of {done.length}</B> years, in rupees.
            </Say>
            <Table min={300} head={[["From Diwali to Diwali"], ["Price that day", "r"], ["Change", "r"]]}>
              {l.map((x) => (
                <Tr key={x.name}>
                  <Td>{x.name}</Td>
                  <Td r>{rs(x.p)}</Td>
                  <Td r><Up v={x.v} d={0} /></Td>
                </Tr>
              ))}
            </Table>
            <Foot>Bitcoin at the world price and the bank rate of the day.</Foot>
          </>
        );
      }}
    </Need>
  );
}
function MostTraded({ onChart }) {
  const { data, err } = useShared("/api/cex-coins?india=1", 45000);
  const { rows: board } = useBoard();
  const rate = useUsdInr();
  const l = useMemo(() => {
    const m = new Map();
    for (const r of data?.rows || []) {
      const x = m.get(r.id) || { ...r, vol: 0 };
      x.vol += r.vol || 0;
      m.set(r.id, x);
    }
    return [...m.values()].sort((a, b) => b.vol - a.vol);
  }, [data]);
  const all = l.reduce((a, x) => a + x.vol, 0);
  return (
    <Need q={{ d: l.length && rate > 0 ? l : null, err }}>
      {() => (
        <>
          <Say>
            CoinDCX and WazirX traded <B>{rs(all * rate)}</B> of the coins they also price in rupees in 24 hours. The top three made up <B>{Math.round((l.slice(0, 3).reduce((a, x) => a + x.vol, 0) / all) * 100)}%</B> of it.
          </Say>
          <Table min={300} head={[["Coin"], ["Traded, in rupees", "r"], ["Share", "r"]]}>
            {l.slice(0, 10).map((r) => {
              const b = board?.find((x) => x.id === r.id);
              return (
                <Tr key={r.id}>
                  <Td><Coin c={boardCoin(b || { ...r, img: r.image })} onOpen={onChart} sub={null} size="w-5 h-5" /></Td>
                  <Td r>{rs(r.vol * rate)}</Td>
                  <Td r>{((r.vol / all) * 100).toFixed(1)}%</Td>
                </Tr>
              );
            })}
          </Table>
          <Foot>All of each coin&apos;s pairs on these two exchanges (against the rupee and against USDT), as they publish them, written in rupees at the bank rate.</Foot>
        </>
      )}
    </Need>
  );
}
export const SET = { btcinr: BtcInr, machine: Machine, diwaliyear: Diwali, dollarinr: Dollar, rupeeeffect: RupeeEffect, inrtraded: MostTraded };
