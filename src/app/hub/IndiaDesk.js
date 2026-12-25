"use client";

// Pro Hub → India: what coins cost in rupees on Indian exchanges against the world price turned into rupees at the
// bank rate. The gap is what an Indian buyer really pays extra (or saves).
import React, { useMemo, useState } from "react";
import { Panel, Seg, Stat, Table, Tr, Td, Move, Coin, Btn, Wait, Nothing, Source, inr, usd } from "./ui";
import { useShared, useBoard, boardCoin } from "./useHub";
import { useUsdInr } from "../fx";
import { fmtPct } from "../pctFormat";

const EX = { coindcx: "CoinDCX", wazirx: "WazirX" };
export default function IndiaDesk({ onChart }) {
  const { data, err } = useShared("/api/cex-coins?india=1", 45000);
  const rate = useUsdInr();
  const { rows: board } = useBoard();
  const [sort, setSort] = useState("vol");
  const [q, setQ] = useState("");
  const [n, setN] = useState(25);
  const rows = useMemo(() => {
    if (!data?.rows || !(rate > 0)) return null;
    const m = new Map();
    for (const r of data.rows) {
      if (!(r.inr > 0) || !(r.usd > 0)) continue;
      const x = m.get(r.id) || { id: r.id, sym: r.sym, name: r.name, image: r.image, usd: r.usd, mcap: r.mcap, vol: 0, at: {} };
      x.at[r.ex] = r.inr;
      x.vol += r.vol || 0;
      m.set(r.id, x);
    }
    return [...m.values()]
      .map((x) => {
        const best = Object.entries(x.at).sort((a, b) => a[1] - b[1])[0];
        return { ...x, ex: best[0], inr: best[1], gap: (best[1] / (x.usd * rate) - 1) * 100 };
      })
      // a price far off the world's is a market nobody trades, not a bargain
      .filter((x) => Math.abs(x.gap) < 30);
  }, [data, rate]);
  if (!rows?.length)
    return (
      <Panel title="India desk">
        <Wait h={300} text={err || (data && !data.rows?.length ? "The Indian exchanges' prices aren't here right now." : "Loading rupee prices…")} />
      </Panel>
    );
  // the cheaper of the two exchanges' USDT, the first step of most purchases in India
  const [usdtAt, usdt] = Object.entries(data.usdtInr || {}).filter(([, v]) => v > 0).sort((a, b) => a[1] - b[1])[0] || [];
  const usdtGap = usdt > 0 ? (usdt / rate - 1) * 100 : null;
  const busy = rows.filter((r) => r.vol > 0).sort((a, b) => b.vol - a.vol).slice(0, 60);
  const gaps = busy.map((r) => r.gap).sort((a, b) => a - b);
  const mid = gaps.length ? gaps[gaps.length >> 1] : null;
  const s = q.trim().toLowerCase();
  const list = rows.filter((r) => (s ? r.sym.toLowerCase().startsWith(s) || r.name.toLowerCase().includes(s) : sort === "vol" || r.vol >= 3000)).sort((a, b) => (sort === "low" ? a.gap - b.gap : sort === "high" ? b.gap - a.gap : b.vol - a.vol));
  const coinOf = (r) => {
    const b = board?.find((x) => x.id === r.id);
    return b ? boardCoin(b) : { cgId: r.id, pairAddress: `${r.sym}USDT`, baseToken: { address: r.id, symbol: r.sym, name: r.name }, info: { imageUrl: r.image }, priceUsd: r.usd, marketCap: r.mcap, cex: { live: null, on: [] } };
  };
  return (
    <div className="space-y-3">
      <Panel className="!p-1.5 sm:!p-2">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-emerald-900/50 lg:divide-x">
          <Stat label="A digital dollar (USDT) in India" value={usdt > 0 ? `₹${usdt.toFixed(2)}` : "—"} sub={usdtGap != null ? `${fmtPct(usdtGap)} on the bank rate, ${EX[usdtAt] || usdtAt}` : ""} />
          <Stat label="Bank dollar" value={`₹${rate.toFixed(2)}`} sub="the rate without crypto" />
          <Stat label="Usual extra on a coin" value={mid == null ? "—" : fmtPct(mid)} sub="middle of the busiest coins" />
          <Stat label="On ₹10,000 of coins" value={mid == null ? "—" : inr(Math.abs(10000 - 10000 / (1 + mid / 100)))} sub={mid >= 0 ? "goes to the gap, before fees and tax" : "saved against the world price"} />
        </div>
      </Panel>
      <Panel
        title="Rupee price against the world"
        note="The lowest rupee price on CoinDCX and WazirX, against the world price at the bank rate. +4% means you pay 4% more in India than the coin is worth outside."
        right={
          <>
            <Seg label="Sort" value={sort} options={[["vol", "Most traded"], ["low", "Cheapest here"], ["high", "Dearest here"]]} onChange={(v) => (setSort(v), setN(25))} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a coin" aria-label="Find a coin" className="h-8 w-32 rounded-lg border border-emerald-900/70 focus:border-emerald-400 bg-[#040a07] px-2.5 text-[12.5px] text-white placeholder:text-emerald-200/40 outline-none" />
          </>
        }
      >
        {list.length ? (
          <Table min={720} head={[["Coin"], ["Price in India", "r"], ["Where", "", "The exchange with the lowest rupee price"], ["World price in ₹", "r"], ["Gap", "r"], ["Extra on ₹10,000", "r"], ["Traded in India, 24h", "r"], ["Market cap", "r"]]}>
            {list.slice(0, n).map((r) => (
              <Tr key={r.id}>
                <Td><span className="block max-w-[11rem]"><Coin c={coinOf(r)} onOpen={onChart} /></span></Td>
                <Td r className="text-white font-bold">{inr(r.inr)}</Td>
                <Td className="text-emerald-100/80">{EX[r.ex] || r.ex}</Td>
                <Td r className="text-emerald-100/80">{inr(r.usd * rate)}</Td>
                <Td r className="text-white font-bold">{fmtPct(r.gap)}</Td>
                <Td r className="text-emerald-100/80">{inr(Math.round(10000 - 10000 / (1 + r.gap / 100)))}</Td>
                <Td r className="text-emerald-100/80">{r.vol > 0 ? inr(r.vol * rate) : "—"}</Td>
                <Td r className="text-emerald-100/80">{usd(r.mcap)}</Td>
              </Tr>
            ))}
          </Table>
        ) : (
          <Nothing>{q ? "Not listed on these Indian exchanges." : "Nothing here right now."}</Nothing>
        )}
        {list.length > n && <div className="mt-3 text-center"><Btn onClick={() => setN(n + 25)}>Show 25 more</Btn></div>}
        <Source>CoinDCX, WazirX, the coins&apos; world exchanges, bank rate from open.er-api.com. India also takes 30% tax on gains and 1% TDS on sales.</Source>
      </Panel>
    </div>
  );
}
