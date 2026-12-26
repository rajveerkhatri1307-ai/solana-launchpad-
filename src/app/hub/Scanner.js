"use client";

// Pro Hub → Scanner: every tradable coin the site follows (scam-checked, any chain) run through one set of filters,
// one table for all of them. A coin that lacks a filter's figure is left out of that filter; nothing is estimated.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { GitCompare, BarChart2 } from "lucide-react";
import { Panel, Toggle, Coin, Move, Table, Tr, Td, Btn, Nothing, usd, price, has } from "./ui";
import { useBasket, useHubFeed, useLive } from "./useHub";
import { coinChain, chainLabel } from "../chains";
import { isGenuine } from "../coinQuality";
import { isMemeLike, num } from "../hubPick";
import { InteractiveMiniSparkline } from "../CoinTable";
import { storedSparks, rememberSparks } from "../sparkStore";
import { watchRow } from "../browserSparklines";
import { keyOf } from "../useCoinSearch";
import { lifeStart } from "./life";

const h = (c, k) => num(c.priceChange?.[k]);
const vol = (c, k = "h24") => num(c.volume?.[k]);
const tx = (c, k) => {
  const b = num(c.txns?.[k]?.buys);
  const s = num(c.txns?.[k]?.sells);
  return b == null || s == null ? null : { b, s, n: b + s };
};
const buyShare = (c, k = "h1", min = 40) => {
  const t = tx(c, k);
  return t && t.n >= min ? (t.b / t.n) * 100 : null;
};
const age = (c) => {
  const t = lifeStart(c);
  return t ? (Date.now() - t) / 3600000 : null;
};
const ageText = (a) => (a == null ? "—" : a < 1 ? `${Math.max(1, Math.round(a * 60))}m` : a < 48 ? `${Math.round(a)}h` : a < 24 * 60 ? `${Math.round(a / 24)}d` : a < 24 * 365 ? `${Math.round(a / 730)} mo` : `${(a / 8760).toFixed(1)}y`);

// id, name, what it finds, the figure it sorts by (null = not in this filter), how that figure is written
export const SCANS = [
  ["runners", "Small-cap runners", "Coins under $5M that rose 20% or more in 24 hours with real trading behind it.", (c) => (num(c.marketCap) >= 3e4 && num(c.marketCap) <= 5e6 && h(c, "h24") >= 20 && vol(c) >= 1e4 ? h(c, "h24") : null), "24h move", (v) => <Move v={v} />],
  ["hot", "Most traded", "Where the most money changed hands in 24 hours.", (c) => vol(c), "Traded 24h", usd],
  ["fresh", "Just launched", "First traded less than a day ago, newest first.", (c) => (age(c) != null && age(c) <= 24 ? -age(c) : null), "Age", (v) => ageText(-v)],
  ["deep", "Deep pools", "The most money in their pools: easiest to buy and sell without moving the price.", (c) => num(c.liquidity?.usd), "In its pool", usd],
  ["press", "Buy pressure", "Over the last hour, the highest share of trades that were buys (40 trades or more).", (c) => buyShare(c), "Buys, 1h", (v) => `${v.toFixed(0)}%`],
  ["surge", "Volume surge", "The last hour ran at several times the coin's own usual hour today.", (c) => (vol(c, "h1") != null && vol(c) >= 5e4 && vol(c, "h1") * 24 >= vol(c) * 2 ? (vol(c, "h1") * 24) / vol(c) : null), "Pace, 1h", (v) => `${v.toFixed(1)}x`],
  ["turn", "Changing hands", "Traded in a day against the whole coin's value: high = everyone is trading it.", (c) => (num(c.marketCap) >= 5e4 && vol(c) >= 5e4 ? (vol(c) / num(c.marketCap)) * 100 : null), "Of its value", (v) => `${v.toFixed(0)}%`],
  ["big", "Big orders", "The biggest average trade: larger wallets at work (100 trades or more a day).", (c) => (tx(c, "h24")?.n >= 100 && vol(c) >= 1e5 ? vol(c) / tx(c, "h24").n : null), "Average trade", usd],
  ["crowd", "Crowd", "The most trades in 24 hours.", (c) => tx(c, "h24")?.n ?? null, "Trades 24h", (v) => v.toLocaleString("en-IN")],
  ["back", "Bouncing back", "Down 15% or more today but up 5% or more this hour, with more buys than sells.", (c) => (h(c, "h24") <= -15 && h(c, "h1") >= 5 && buyShare(c, "h1", 20) >= 52 ? h(c, "h1") : null), "1h move", (v) => <Move v={v} />],
  ["steady", "Steady climbers", "Up over 24 hours, 6 hours and 1 hour, without one single jump making it all.", (c) => (h(c, "h24") >= 8 && h(c, "h24") <= 300 && h(c, "h6") > 0 && h(c, "h1") > 0 && h(c, "h1") < h(c, "h24") / 3 && h(c, "h6") < h(c, "h24") * 0.85 && vol(c) >= 3e4 ? h(c, "h24") : null), "24h move", (v) => <Move v={v} />],
  ["fall", "Falling hard", "The steepest 24-hour falls among coins with $50K or more traded.", (c) => (h(c, "h24") < 0 && vol(c) >= 5e4 ? -h(c, "h24") : null), "24h move", (v) => <Move v={-v} />],
];

/** 24h lines of the rows shown (the site's shared small-chart data). */
function useLines(rows) {
  const [lines, setLines] = useState(() => storedSparks());
  const key = rows.map(keyOf).join(",");
  useEffect(() => {
    if (!key) return;
    let off = false;
    const load = async () => {
      try {
        const items = rows.map((c) => {
          const ch = coinChain(c);
          return { addr: c.baseToken.address, sym: c.baseToken.symbol || "", pair: c.pairAddress || "", ...(ch && ch !== "solana" ? { chain: ch } : {}) };
        });
        const r = await fetch("/api/sparklines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
        const j = r.ok ? await r.json() : null;
        if (!off && j?.sparks) {
          setLines((p) => ({ ...p, ...j.sparks }));
          rememberSparks(j.sparks);
        }
      } catch {}
    };
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 45000);
    return () => {
      off = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return lines;
}

const Row = React.memo(function Row({ c, v, show, by, line, onChart, inIt, full, add }) {
  const live = useLive(c.baseToken.address);
  const box = useRef(null);
  useEffect(() => watchRow(box.current), []);
  const ch = coinChain(c);
  return (
    <Tr onClick={onChart ? () => onChart(c) : undefined} label={`Open ${c.baseToken?.name || c.name || c.baseToken?.symbol || "coin"}`}>
      <Td>
        <span ref={box} data-addr={c.baseToken.address} className="block max-w-[11rem]">
          <Coin c={c} onOpen={onChart} sub={ch && ch !== "solana" ? chainLabel(ch) : undefined} />
        </span>
      </Td>
      <Td r className="text-white font-black">{by === "h24" && live?.h24 != null ? <Move v={live.h24} span="24h" /> : show(v)}</Td>
      <Td r className="text-white">{price(live?.p || c.priceUsd)}</Td>
      {by !== "h1" && <Td r><Move v={h(c, "h1")} span="1h" /></Td>}
      {by !== "h24" && <Td r><Move v={live?.h24 ?? h(c, "h24")} span="24h" /></Td>}
      <Td>
        <span className="block w-[104px] h-[30px] ml-auto">
          {line?.length >= 2 ? <InteractiveMiniSparkline w={104} h={30} points={line.map((p) => p[1])} times={line.map((p) => p[0])} up={line.at(-1)[1] >= line[0][1]} /> : null}
        </span>
      </Td>
      <Td r className="text-emerald-100/80">{usd(vol(c))}</Td>
      <Td r className="text-emerald-100/80">{c.onCurve && !num(c.liquidity?.usd) ? "On curve" : usd(num(c.liquidity?.usd))}</Td>
      <Td r className="text-emerald-100/80">{usd(num(c.marketCap))}</Td>
      <Td r className="text-emerald-100/80">{ageText(age(c))}</Td>
      <Td r>
        <span className="inline-flex gap-0.5">
          <button type="button" title={inIt ? "In the comparison (Charts)" : full ? "The comparison is full (6 coins)" : "Add to the comparison (Charts)"} aria-label="Compare" disabled={inIt || full} onClick={() => add(c)} className={`p-1.5 rounded-md hover:bg-emerald-500/15 ${inIt ? "text-emerald-400" : "text-emerald-200/60 hover:text-white disabled:opacity-40"}`}>
            <GitCompare className="w-4 h-4" />
          </button>
          <button type="button" title="Open its page" aria-label="Open its page" onClick={() => onChart?.(c)} className="p-1.5 rounded-md text-emerald-200/60 hover:text-white hover:bg-emerald-500/15">
            <BarChart2 className="w-4 h-4" />
          </button>
        </span>
      </Td>
    </Tr>
  );
});

export default function Scanner({ coins, onChart }) {
  const [id, setId] = useState("runners");
  const [chain, setChain] = useState("");
  const [n, setN] = useState(20);
  const basket = useBasket();
  const scan = SCANS.find((s) => s[0] === id);
  const move = { "24h move": "h24", "1h move": "h1" }[scan[4]] || ""; // that move is then the first column, not shown twice
  const pool = useMemo(() => {
    const seen = new Set();
    return coins.filter((c) => {
      const a = c.baseToken?.address;
      if (!a || seen.has(a) || !coinChain(c) || !isMemeLike(c) || !(num(c.priceUsd) > 0) || !isGenuine(c)) return false;
      seen.add(a);
      return true;
    });
  }, [coins]);
  const chains = useMemo(() => {
    const m = new Map();
    for (const c of pool) m.set(coinChain(c), (m.get(coinChain(c)) || 0) + 1);
    return [...m].filter((x) => x[1] >= 5).sort((a, b) => b[1] - a[1]).slice(0, 9).map((x) => x[0]);
  }, [pool]);
  const found = useMemo(() => {
    const out = [];
    for (const c of pool) {
      if (chain && coinChain(c) !== chain) continue;
      const v = scan[3](c);
      if (v != null && Number.isFinite(v)) out.push([c, v]);
    }
    return out.sort((a, b) => b[1] - a[1]);
  }, [pool, scan, chain]);
  // the order holds still while prices tick (it is set again when the filter changes, and every 20 s)
  const [order, setOrder] = useState([]);
  const latest = useRef(found);
  latest.current = found;
  useEffect(() => {
    const set = () => setOrder(latest.current.map((x) => keyOf(x[0])));
    set();
    const t = setInterval(set, 20000);
    return () => clearInterval(t);
  }, [id, chain, pool.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const by = new Map(found.map((x) => [keyOf(x[0]), x]));
  const rows = order.map((k) => by.get(k)).filter(Boolean).slice(0, n);
  const list = rows.map((x) => x[0]);
  const key = list.map(keyOf).join();
  const feed = useMemo(() => list, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useHubFeed(feed);
  const lines = useLines(feed);
  return (
    <Panel title="Scanner" note={scan[2]}>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {SCANS.map(([k, name]) => (
          <Toggle key={k} on={id === k} onClick={() => (setId(k), setN(20))}>
            {name}
          </Toggle>
        ))}
      </div>
      {chains.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          <span className="text-[12px] text-emerald-200/55 mr-0.5">Chain</span>
          <Toggle on={!chain} onClick={() => setChain("")}>All</Toggle>
          {chains.map((c) => (
            <Toggle key={c} on={chain === c} onClick={() => setChain(c)}>
              {chainLabel(c)}
            </Toggle>
          ))}
        </div>
      )}
      {rows.length ? (
        <Table min={1020} head={[["Coin"], [scan[4], "r"], ["Price", "r"], ...(move !== "h1" ? [["1h", "r"]] : []), ...(move !== "h24" ? [["24h", "r"]] : []), ["Last 24h", "r"], ["Traded 24h", "r"], ["Liquidity", "r"], ["Market cap", "r"], ["Age", "r"], ["", "r"]]}>
          {rows.map(([c, v]) => (
            <Row key={keyOf(c)} c={c} v={v} show={scan[5]} by={move} line={lines[c.baseToken.address]} onChart={onChart} inIt={basket.inIt(c)} full={basket.full} add={basket.add} />
          ))}
        </Table>
      ) : (
        <Nothing>{pool.length ? "No coin fits this filter right now. It fills by itself as the market moves." : "Loading coins…"}</Nothing>
      )}
      {found.length > n && (
        <div className="mt-3 text-center">
          <Btn onClick={() => setN(n + 20)}>Show 20 more</Btn>
        </div>
      )}
    </Panel>
  );
}
