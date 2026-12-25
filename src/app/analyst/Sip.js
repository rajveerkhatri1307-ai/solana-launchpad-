"use client";

// "What if I had done a SIP?": a fixed rupee amount every week or month in one coin, at each day's real closing price
// and that day's official dollar rate (European Central Bank). Past results only.
import { useEffect, useMemo, useState } from "react";
import { LineChart } from "../vizKit";
import { Panel, Seg, Stat, Wait, Nothing, inr, tone } from "../hub/ui";
import { useBoard, useShared } from "../hub/useHub";
import { useUsdInr } from "../fx";
import TokenLogo from "../TokenLogo";
import { BigCoinPicker, signed, dateOf } from "./common";
import { sipRun } from "./math";

const YEARS = [["1", "1 yr"], ["2", "2 yr"], ["3", "3 yr"], ["5", "5 yr"], ["all", "All"]];

export default function Sip({ start }) {
  const { rows } = useBoard();
  const [coin, setCoin] = useState(start || null);
  const [amount, setAmount] = useState("2000");
  const [every, setEvery] = useState("month");
  const [years, setYears] = useState("3");
  const [fd, setFd] = useState("7");
  const rate = useUsdInr();
  useEffect(() => {
    if (!coin && rows?.length) setCoin(rows.find((r) => r.id === "bitcoin") || rows[0]);
  }, [rows, coin]);
  const { data: c, err } = useShared(coin ? `/api/market-brain?closes=${coin.id}&days=4000` : null, 600000);
  const { data: fx, err: fxErr } = useShared("/api/tool-data?kind=inr", 3600000);
  const closes = c?.closes?.[coin?.id];
  const r = useMemo(() => {
    if (!closes?.length || !fx?.days?.length) return null;
    const from = years === "all" ? 0 : Math.floor(Date.now() / 1000) - Number(years) * 31557600;
    return sipRun(closes, fx.days, { amount: Math.min(1e8, Number(amount) || 0), every, from, fd: Math.min(30, Number(fd) || 0), now: { price: coin.p, rate, t: Date.now() / 1000 } });
  }, [closes, fx, years, amount, every, fd, coin, rate]);
  const line = useMemo(() => {
    if (!r) return null;
    const k = Math.max(1, Math.floor(r.line.length / 240)); // enough points for any screen; the last day always stays
    const l = r.line.filter((_, i) => i % k === 0 || i === r.line.length - 1);
    // the line ends on the live price, like the sentence above it
    if (l.length && Date.now() - l.at(-1).t > 3600000) l.push({ t: Date.now(), put: r.put, value: r.value });
    return [
      { name: "Worth", points: l.map((p) => ({ t: p.t, v: p.value })), area: true },
      { name: "Money put in", points: l.map((p) => ({ t: p.t, v: p.put })), dash: true },
    ];
  }, [r]);
  const short = r && years !== "all" && (Date.now() / 1000 - r.from) / 31557600 < Number(years) - 0.1;
  const field = "mt-1 block w-full rounded-lg border border-emerald-800/70 bg-[#040a07] px-3 py-2 text-[15px] font-bold text-white outline-none focus:border-emerald-400";
  return (
    <Panel title="SIP tester" note="What a fixed rupee amount, put in every month or week, would really have become. Real daily prices and real dollar rates.">
      <div className="grid gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-3">
          <div>
            <p className="text-[12px] font-bold text-emerald-200/65 mb-1">Coin</p>
            {coin && (
              <p className="flex items-center gap-2 mb-1.5">
                <TokenLogo src={coin.img} mint={coin.id} symbol={coin.sym} sizeClass="w-7 h-7" />
                <b className="text-white text-[15px]">{coin.name}</b>
              </p>
            )}
            <BigCoinPicker onPick={setCoin} placeholder="Change the coin" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[12px] font-bold text-emerald-200/65">
              Amount (₹)
              <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, "").slice(0, 9))} inputMode="numeric" className={field} />
            </label>
            <label className="text-[12px] font-bold text-emerald-200/65">
              Compare with FD (%)
              <input value={fd} onChange={(e) => setFd(e.target.value.replace(/[^0-9.]/g, "").slice(0, 4))} inputMode="decimal" className={field} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Seg label="How often" value={every} onChange={setEvery} options={[["month", "Every month"], ["week", "Every week"]]} />
            <Seg label="For how long" value={years} onChange={setYears} options={YEARS} />
          </div>
        </div>
        <div className="min-w-0">
          {!r ? (
            fxErr && !fx ? <Nothing>The official rupee rates didn&apos;t load. Trying again by itself.</Nothing> : err || (c && !closes) ? <Nothing>No long price history for this coin.</Nothing> : <Wait h={260} />
          ) : (
            <>
              <p className="text-[15px] sm:text-[17px] font-bold text-white leading-snug">
                {inr(Number(amount))} every {every} since {dateOf(r.from)} would be <span className={tone(r.gain)}>{inr(r.value)}</span> today.
                <span className="block text-[12.5px] font-medium text-emerald-100/65 mt-1">
                  {r.buys} payments, {inr(r.put)} put in. That is {signed(r.pct)}{r.yearly != null ? `, or ${signed(r.yearly)} a year` : ""}.{short ? ` ${coin.sym} has traded for less than that, so it starts on its first day.` : ""}
                </span>
              </p>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 -mx-3 divide-x divide-emerald-900/40">
                <Stat label="Gain or loss" value={`${r.gain >= 0 ? "+" : ""}${inr(r.gain)}`} sub={r.tax > 0 ? `${inr(r.gain - r.tax)} after 30% tax + cess` : "no tax on a loss"} />
                <Stat label="Worst moment" value={signed(r.low.pct)} sub={r.low.t ? `below the money put in, ${dateOf(r.low.t)}` : "never below the money put in"} />
                <Stat label="All at once on day one" value={inr(r.once)} sub={r.once > r.value ? "better than the SIP this time" : "less than the SIP this time"} />
                <Stat label={`Fixed deposit at ${Number(fd) || 0}%`} value={inr(r.bank)} sub={`same money, ${r.bank > r.value ? "ahead of" : "behind"} ${coin.sym}`} />
              </div>
              <div className="mt-3">
                <LineChart series={line} height={250} fmt={(v) => inr(v)} zero label={`${coin.name} SIP: worth against the money put in`} />
              </div>
            </>
          )}
        </div>
      </div>
      <p className="text-[12px] text-emerald-100/50 mt-3">Exchange fees and 1% TDS are not taken off. The past doesn&apos;t repeat itself on schedule: a SIP lowers the risk of buying at one bad moment, it doesn&apos;t remove the risk.</p>
    </Panel>
  );
}
