"use client";

// Market → Solana: the coins this site follows and has checked, looked at all together, and the network itself.
import React, { useMemo, useState } from "react";
import { BarList } from "../../vizKit";
import { CardPage } from "./Cards";
import { solanaDexCoins, num } from "../../hubPick";
import { fmtPct } from "../../pctFormat";
import { lifeStart } from "../life";
import { useKind, Need, Seg, Say, B, Foot, Facts, Hero, Columns, Dots, Table, Tr, Td, Coin, Up, usd, n0, median, compact, Wait, signed } from "./kit";

const hrs = (c) => (Date.now() - lifeStart(c)) / 3600000;
const useSol = (coins) => useMemo(() => solanaDexCoins(coins || []).filter((c) => num(c.volume?.h24) > 0 && num(c.marketCap) > 0), [coins]);
const Go = ({ l, h = 200, children }) => (l.length < 30 ? <Wait h={h} /> : children);
const share = (l, f) => (l.length ? Math.round((l.filter(f).length / l.length) * 100) : null);
const Rows = ({ l, cols, onChart, min = 380 }) => (
  <Table min={min} head={[["Coin"], ...cols.map(([k]) => [k, "r"])]}>
    {l.map((c) => (
      <Tr key={c.baseToken.address}>
        <Td><Coin c={c} onOpen={onChart} size="w-5 h-5" /></Td>
        {cols.map(([k, f]) => <Td key={k} r className="whitespace-nowrap">{f(c)}</Td>)}
      </Tr>
    ))}
  </Table>
);
const NOTE = "Only coins this site follows and that passed its scam check, so the real market is worse than this.";

function Spread({ coins }) {
  const l = useSol(coins);
  const [k, set] = useState("h24");
  const G = [["Fell over 50%", -1e9, -50], ["Fell 20-50%", -50, -20], ["Fell 5-20%", -20, -5], ["About the same", -5, 5], ["Rose 5-20%", 5, 20], ["Rose 20-100%", 20, 100], ["Rose 100-400%", 100, 400], ["Rose over 400%", 400, 1e12]];
  const v = l.map((c) => num(c.priceChange?.[k])).filter((x) => x != null);
  return (
    <Go l={v}>
      <div className="mb-2.5"><Seg label="Period" value={k} options={[["h24", "24 hours"], ["h6", "6 hours"], ["h1", "1 hour"]]} onChange={set} /></div>
      <BarList items={G.map(([name, a, b]) => ({ name, v: v.length ? (v.filter((x) => x >= a && x < b).length / v.length) * 100 : 0 }))} fmt={(x) => `${x.toFixed(0)}%`} />
      <Foot>Share of coins by how far they moved. The middle coin: {signed(median(v))}. {NOTE}</Foot>
    </Go>
  );
}
function Turnover({ coins, onChart }) {
  const l = useSol(coins);
  const s = l.filter((c) => c.marketCap >= 1e5 && num(c.liquidity?.usd) > 5000).map((c) => ({ ...c, x: c.volume.h24 / c.marketCap })).sort((a, b) => b.x - a.x).slice(0, 9);
  return (
    <Go l={l}>
      <Rows l={s} onChart={onChart} cols={[["Turned over", (c) => <b className="text-white">{c.x.toFixed(1)}x</b>], ["Traded 24h", (c) => usd(c.volume.h24)], ["24h", (c) => fmtPct(num(c.priceChange?.h24))]]} />
      <Foot>Money traded in 24 hours against the coin&apos;s whole market cap. Over 5x means everyone is flipping: exciting, and quickly over.</Foot>
    </Go>
  );
}
function TradeSize({ coins, onChart }) {
  const l = useSol(coins);
  const [k, set] = useState("big");
  const s = l.map((c) => ({ ...c, n: (num(c.txns?.h24?.buys) || 0) + (num(c.txns?.h24?.sells) || 0) })).filter((c) => c.n >= 200).map((c) => ({ ...c, avg: c.volume.h24 / c.n }));
  const t = [...s].sort((a, b) => (k === "big" ? b.avg - a.avg : a.avg - b.avg)).slice(0, 9);
  return (
    <Go l={s}>
      <div className="mb-2.5"><Seg label="Show" value={k} options={[["big", "Big trades"], ["small", "Small trades"]]} onChange={set} /></div>
      <Rows l={t} onChart={onChart} cols={[["Average trade", (c) => <b className="text-white">{usd(c.avg)}</b>], ["Trades 24h", (c) => compact(c.n)], ["24h", (c) => fmtPct(num(c.priceChange?.h24))]]} />
      <Foot>The middle coin&apos;s average trade is {usd(median(s.map((c) => c.avg)))}. Big trades: larger wallets or trading robots. Small ones: a crowd, or bots faking one.</Foot>
    </Go>
  );
}
function ByAge({ coins }) {
  const l = useSol(coins).filter((c) => lifeStart(c) > 0 && num(c.priceChange?.h1) != null);
  const G = [["Under 1 hour", 0, 1], ["1-6 hours", 1, 6], ["6-24 hours", 6, 24], ["1-7 days", 24, 168], ["1-4 weeks", 168, 720], ["Older", 720, 1e9]];
  const r = G.map(([name, a, b]) => {
    const g = l.filter((c) => hrs(c) >= a && hrs(c) < b);
    return { name, n: g.length, up: share(g, (c) => c.priceChange.h1 > 0), mid: median(g.map((c) => c.priceChange.h1)) };
  }).filter((x) => x.n >= 5);
  return (
    <Go l={l}>
      <Table min={320} head={[["Coin's age"], ["Rising this hour", "r"], ["Middle coin, 1h", "r"]]}>
        {r.map((x) => (
          <Tr key={x.name}>
            <Td><b className="text-white">{x.name}</b></Td>
            <Td r>{x.up}%</Td>
            <Td r><Up v={x.mid} /></Td>
          </Tr>
        ))}
      </Table>
      <Foot>{NOTE}</Foot>
    </Go>
  );
}
function Births({ coins }) {
  const l = useSol(coins).filter((c) => lifeStart(c) > 0 && hrs(c) < 24);
  const now = new Date();
  const it = Array.from({ length: 24 }, (_, i) => {
    const h = 23 - i;
    const g = l.filter((c) => Math.floor(hrs(c)) === h);
    const t = new Date(now.getTime() - (h + 1) * 3600000);
    return { name: `${t.getHours()}h`, full: h === 0 ? "In the last hour" : `${h} to ${h + 1} hours ago`, v: g.length, note: g.length ? `${share(g, (c) => c.marketCap > 1e5)}% are over $100K now` : "" };
  });
  return (
    <Go l={l}>
      <Columns items={it} fmt={(v) => n0(v)} label="Living coins by the hour they were born" height={150} nameHead="Born" />
      <Foot>When today&apos;s living coins began trading, by hour (your local time). Thousands more are made each day and die within minutes; those are not here.</Foot>
    </Go>
  );
}
function Young({ coins, onChart }) {
  const l = useSol(coins).filter((c) => lifeStart(c) > 0 && hrs(c) < 72 && c.marketCap >= 1e5).sort((a, b) => b.marketCap - a.marketCap).slice(0, 10);
  const age = (h) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);
  return l.length ? (
    <>
      <Rows l={l} onChart={onChart} cols={[["Age", (c) => age(hrs(c))], ["Market cap", (c) => <b className="text-white">{usd(c.marketCap)}</b>], ["Traded 24h", (c) => usd(c.volume.h24)]]} />
      <Foot>The biggest coins that are less than 3 days old. {NOTE}</Foot>
    </>
  ) : (
    <Wait h={200} />
  );
}
const HOME = [["pump.fun", (c) => /pump$/.test(c.baseToken.address)], ["LetsBonk", (c) => /bonk$/.test(c.baseToken.address)], ["Bags", (c) => /BAGS$/.test(c.baseToken.address)], ["Moonshot", (c) => /moon$/.test(c.baseToken.address)], ["Believe / Jupiter Studio", (c) => /(BLV|jups)$/.test(c.baseToken.address)]];
function Homes({ coins }) {
  const l = useSol(coins);
  const all = l.reduce((a, c) => a + c.volume.h24, 0);
  const r = [...HOME, ["Others", () => true]].reduce((o, [name, f]) => {
    const g = o.left.filter(f);
    o.left = o.left.filter((c) => !f(c));
    if (g.length) o.out.push({ name, vol: g.reduce((a, c) => a + c.volume.h24, 0), up: share(g, (c) => num(c.priceChange?.h24) > 0), mid: median(g.map((c) => num(c.priceChange?.h24)).filter((v) => v != null)), n: g.length });
    return o;
  }, { left: l, out: [] }).out.filter((x) => x.n >= 5);
  return (
    <Go l={l}>
      <Table min={380} head={[["Launched on"], ["Money traded", "r"], ["Share", "r"], ["Coins rising", "r"], ["Middle coin", "r"]]}>
        {r.map((x) => (
          <Tr key={x.name}>
            <Td><b className="text-white">{x.name}</b></Td>
            <Td r>{usd(x.vol)}</Td>
            <Td r>{Math.round((x.vol / all) * 100)}%</Td>
            <Td r>{x.up}%</Td>
            <Td r><Up v={x.mid} /></Td>
          </Tr>
        ))}
      </Table>
      <Foot>Told by the ending each launch site gives its coin addresses (…pump, …bonk). {NOTE}</Foot>
    </Go>
  );
}
const SIZES = [["Under $50K", 0, 5e4], ["$50K-$250K", 5e4, 2.5e5], ["$250K-$1M", 2.5e5, 1e6], ["$1M-$10M", 1e6, 1e7], ["Over $10M", 1e7, 1e15]];
function BySize({ coins }) {
  const l = useSol(coins);
  const r = SIZES.map(([name, a, b]) => {
    const g = l.filter((c) => c.marketCap >= a && c.marketCap < b);
    const t = g.map((c) => c.txns?.h1).filter((x) => x && x.buys + x.sells >= 10);
    return { name, n: g.length, up: share(g, (c) => num(c.priceChange?.h24) > 0), mid: median(g.map((c) => num(c.priceChange?.h24)).filter((v) => v != null)), buy: t.length > 4 ? Math.round(median(t.map((x) => (x.buys / (x.buys + x.sells)) * 100))) : null };
  }).filter((x) => x.n >= 5);
  return (
    <Go l={l}>
      <Table min={380} head={[["Market cap"], ["Rising in 24h", "r"], ["Middle coin", "r"], ["Buys this hour", "r"]]}>
        {r.map((x) => (
          <Tr key={x.name}>
            <Td><b className="text-white">{x.name}</b></Td>
            <Td r>{x.up}%</Td>
            <Td r><Up v={x.mid} /></Td>
            <Td r>{x.buy == null ? "—" : `${x.buy}%`}</Td>
          </Tr>
        ))}
      </Table>
      <Foot>Big coins of today had to rise to get there, so bigger groups always look better. Buys = share of the typical coin&apos;s trades.</Foot>
    </Go>
  );
}
function Map({ coins, onChart }) {
  const l = useSol(coins).filter((c) => num(c.liquidity?.usd) > 1000 && c.marketCap >= 3e5).sort((a, b) => b.volume.h24 - a.volume.h24).slice(0, 45);
  const lg = Math.log10;
  return (
    <Go l={l}>
      <Dots items={l.map((c) => ({ key: c.baseToken.address, name: c.baseToken.symbol, full: `${c.baseToken.symbol} · ${c.baseToken.name}`, x: lg(c.marketCap), y: lg(c.liquidity.usd), c }))} xName="Market cap" yName="Money in its pool" fmtX={(v) => usd(10 ** v)} fmtY={(v) => usd(10 ** v)} height={330} onPick={(i) => onChart?.(i.c)} />
      <Foot>The 45 busiest coins over $300K. Low on the right is dangerous: a high price held up by little money. Both scales grow tenfold per step. Tap a dot for the coin&apos;s page.</Foot>
    </Go>
  );
}
function Net() {
  const q = useKind("solnet");
  return (
    <Need q={q}>
      {(d) => (
        <>
          <Hero value={`${n0(d.min.at(-1))} a second`} sub="real transactions, without the network's own votes." />
          <Columns items={d.min.map((v, i) => ({ name: `-${d.min.length - 1 - i}`, full: i === d.min.length - 1 ? "Last minute" : `${d.min.length - 1 - i} minutes ago`, v }))} fmt={(v) => n0(v)} height={130} label="Transactions a second, minute by minute" nameHead="Minute" />
          <div className="mt-3"><Facts items={[["A new block every", `${d.slotMs} ms`], ["Epoch", d.epoch, `${d.done}% done`], ["Next epoch in", `${((d.left * d.slotMs) / 3600000).toFixed(1)} h`, "staking rewards are paid then"]]} /></div>
          <Foot>Read from a Solana server just now, the last 30 minutes.</Foot>
        </>
      )}
    </Need>
  );
}
const SET = { solnet: Net, spread: Spread, solmap: Map, young: Young, births: Births, homes: Homes, bysize: BySize, byage: ByAge, turnover: Turnover, tradesize: TradeSize };
export { SET };
export default function Solana(ctx) {
  return <CardPage page="solana" set={SET} title="Solana" note="All the site's checked Solana coins at once: which ages, sizes and launch sites do well today, and how the network is doing." {...ctx} />;
}
