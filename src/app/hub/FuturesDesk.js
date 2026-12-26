"use client";

// Pro Hub → Futures: how traders with borrowed money are placed. Binance's perpetual futures (funding, open bets and
// their 24h change, share of accounts betting on a rise) and the Fear & Greed index.
import React from "react";
import { Panel, Stat, Table, Tr, Td, Move, Wait, Btn, Source, usd, price, has } from "./ui";
import { BarList, LineChart } from "../vizKit";
import { useShared } from "./useHub";

const pc4 = (v) => (has(v) ? `${v >= 0 ? "+" : ""}${Number(v).toFixed(4)}%` : "—");
export default function FuturesDesk({ onTrade }) {
  const { data: d, err } = useShared("/api/derivatives", 60000);
  if (!d?.top?.length)
    return (
      <Panel title="Futures">
        <Wait h={300} text={err ? "Futures figures aren't answering right now. They are asked again on their own." : d?.error ? `${d.error} It is asked again on its own.` : "Loading futures figures…"} />
      </Panel>
    );
  const fg = d.fearGreed;
  const week = fg?.weekAgo != null ? (typeof fg.weekAgo === "object" ? fg.weekAgo.value : fg.weekAgo) : null;
  const hist = (fg?.history || []).map((p) => (Array.isArray(p) ? { t: p[0], v: p[1] } : { t: p.t || p.time || p.at, v: p.v ?? p.value })).filter((p) => p.t && has(p.v)).map((p) => ({ t: p.t < 1e12 ? p.t * 1000 : p.t, v: Number(p.v) })).sort((a, b) => a.t - b.t);
  const next = d.top.find((r) => r.nextFunding)?.nextFunding;
  const ends = [...(d.highestFunding || []), ...(d.lowestFunding || [])].map((r) => ({ name: r.coin, v: Number(r.funding) })).filter((r) => has(r.v)).sort((a, b) => b.v - a.v);
  const uniq = ends.filter((r, i) => ends.findIndex((x) => x.name === r.name) === i);
  return (
    <div className="space-y-3">
      <Panel className="!p-1.5 sm:!p-2">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-emerald-900/50 lg:divide-x">
          <Stat label="Average funding" value={pc4(d.avgFunding)} sub={d.avgFunding < 0 ? "Bets on a fall pay the others" : "Bets on a rise pay the others"} />
          <Stat label="Markets where rise-bets pay" value={has(d.positiveShare) ? `${Math.round(d.positiveShare)}%` : "—"} sub="of futures trading $5M+ a day" />
          <Stat label="Open bets, 16 busiest" value={usd(d.totalOiUsd)} sub={next ? `Next payment ${new Date(next).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""} />
          <Stat label="Fear & Greed" value={fg?.now ? fg.now.value : "—"} sub={fg?.now ? `${fg.now.label}${week != null ? ` · ${week} a week ago` : ""}` : ""} />
        </div>
      </Panel>
      <Panel title="The busiest futures" note="Funding is what one side pays the other every 8 hours. Open bets growing while the price rises means new money is behind the move." right={onTrade && <Btn strong onClick={onTrade}>Trade futures at 0% fee</Btn>}>
        <Table min={760} head={[["Coin"], ["Price", "r"], ["24h", "r"], ["Funding", "r"], ["Open bets", "r"], ["Open bets, 24h", "r"], ["Accounts betting on a rise", "r"], ["Traded 24h", "r"]]}>
          {d.top.map((r) => (
            <Tr key={r.symbol}>
              <Td className="font-black text-white">{r.coin}</Td>
              <Td r className="text-white">{price(r.mark)}</Td>
              <Td r><Move v={r.change24h} /></Td>
              <Td r className="text-emerald-100/85">{pc4(r.funding)}</Td>
              <Td r className="text-emerald-100/85">{usd(r.oiUsd)}</Td>
              <Td r><Move v={r.oiChange24h} /></Td>
              <Td r>
                {has(r.longPct) ? (
                  <span className="inline-flex items-center gap-2 justify-end">
                    <span className="flex w-20 h-1.5 gap-[2px]"><span className="rounded-l-full bg-emerald-500" style={{ width: `${r.longPct}%` }} /><span className="flex-1 rounded-r-full bg-red-500" /></span>
                    <b className="text-white w-9">{Math.round(r.longPct)}%</b>
                  </span>
                ) : "—"}
              </Td>
              <Td r className="text-emerald-100/85">{usd(r.vol24h)}</Td>
            </Tr>
          ))}
        </Table>
        <Source at={d.updatedAt}>Binance futures</Source>
      </Panel>
      <div className="grid gap-3 xl:grid-cols-2">
        <Panel title="Where one side pays the most" note="Above zero: bets on a rise are crowded and pay. Below zero: bets on a fall are crowded and pay. Extremes often snap back.">
          {uniq.length ? <BarList items={uniq} fmt={pc4} signed /> : <Wait h={200} />}
        </Panel>
        {hist.length > 5 && (
          <Panel title="Fear & Greed, last 30 days" note="0 = everyone is afraid, 100 = everyone is greedy.">
            <LineChart series={[{ name: "Fear & Greed", points: hist, area: true }]} refs={[{ v: 50, name: "Neutral" }]} height={230} fmt={(v) => String(Math.round(v))} fmtT={(t) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short" })} />
            <Source>alternative.me</Source>
          </Panel>
        )}
      </div>
    </div>
  );
}
