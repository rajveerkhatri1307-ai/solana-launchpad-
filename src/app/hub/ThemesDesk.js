"use client";

// Pro Hub → Themes: which kind of coin is rising (AI, privacy, memes, gaming…), whole chains, and the apps people
// really pay to use (fees, not promises).
import React, { useMemo, useState } from "react";
import { Panel, Seg, Table, Tr, Td, Move, Wait, Btn, Source, Nothing, usd } from "./ui";
import { BarList } from "../vizKit";
import TokenLogo from "../TokenLogo";
import { useDesk, useBoard, boardCoin } from "./useHub";
import { fmtPct } from "../pctFormat";

export default function ThemesDesk({ onChart }) {
  const t = useDesk("themes");
  const a = useDesk("apps");
  const { rows: board } = useBoard();
  const [tab, setTab] = useState("themes");
  const [sort, setSort] = useState("best");
  const [q, setQ] = useState("");
  const [n, setN] = useState(20);
  const [span, setSpan] = useState("d7");
  const [per, setPer] = useState("pct");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (t.d?.rows || []).filter((r) => r.chain === (tab === "chains") && (!s || r.name.toLowerCase().includes(s))).sort((x, y) => (sort === "low" ? (x[per] ?? 1e9) - (y[per] ?? 1e9) : sort === "best" ? (y[per] ?? -1e9) - (x[per] ?? -1e9) : y[sort] - x[sort]));
  }, [t.d, tab, sort, q, per]);
  const big = list.length && !q ? [...list].filter((r) => r.mcap >= 1e8 && r[per] != null).sort((x, y) => y[per] - x[per]) : [];
  const ends = big.length > 14 ? [...big.slice(0, 7), ...big.slice(-7)] : big;
  const open = (id) => {
    const r = board?.find((x) => x.id === id);
    if (r) onChart?.(boardCoin(r));
  };
  const apps = [...(a.d?.rows || [])].sort((x, y) => y[span] - x[span]).slice(0, 15);
  return (
    <div className="space-y-3">
      <Panel
        title="What is in fashion"
        note={tab === "themes" ? "Groups of coins with the same purpose, added up: how their value moved." : "Coins that live on one chain only, added up: how their value moved."}
        right={
          <>
            <Seg label="Period" value={per} options={[["pct", "24 hours"], ["d7", "7 days"], ["d30", "30 days"]]} onChange={setPer} />
            <Seg label="Show" value={tab} options={[["themes", "Themes"], ["chains", "Chains"]]} onChange={(v) => (setTab(v), setN(20))} />
          </>
        }
      >
        {!t.d ? (
          <Wait h={320} text={t.err || undefined} />
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)]">
            <div>
              <p className="text-[12px] font-bold text-emerald-200/60 mb-2">Strongest and weakest over $100M</p>
              {ends.length ? <BarList items={ends.map((r) => ({ name: r.name, key: r.id, v: r[per], note: usd(r.mcap) }))} fmt={(v) => fmtPct(v)} signed /> : <Nothing>Search cleared to see the chart.</Nothing>}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <Seg label="Sort" value={sort} options={[["best", "Best"], ["low", "Worst"], ["mcap", "Biggest"], ["vol", "Most traded"]]} onChange={setSort} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "themes" ? "Find a theme" : "Find a chain"} aria-label="Find in this list" className="h-8 w-36 rounded-lg border border-emerald-900/70 focus:border-emerald-400 bg-[#040a07] px-2.5 text-[12.5px] text-white placeholder:text-emerald-200/40 outline-none" />
              </div>
              <Table min={680} head={[[tab === "themes" ? "Theme" : "Chain"], ["24h", "r"], ["7 days", "r"], ["30 days", "r"], ["Rising", "r", "Share of its coins that are up over 24 hours"], ["Value", "r"], ["Traded 24h", "r"], ["Biggest coins"]]}>
                {list.slice(0, n).map((r) => (
                  <Tr key={r.id}>
                    <Td className="font-bold text-white max-w-[13rem]">{r.name}</Td>
                    <Td r><Move v={r.pct} /></Td>
                    <Td r><Move v={r.d7} /></Td>
                    <Td r><Move v={r.d30} /></Td>
                    <Td r className="text-emerald-100/80">{r.up != null ? `${r.up}%` : "—"}</Td>
                    <Td r className="text-emerald-100/80">{usd(r.mcap)}</Td>
                    <Td r className="text-emerald-100/80">{usd(r.vol)}</Td>
                    <Td>
                      <span className="flex items-center gap-1.5">
                        {r.top.map((c) => (
                          <button key={c.id} type="button" onClick={() => open(c.id)} title={`${c.sym} ${fmtPct(c.h24)}`} className="inline-flex items-center gap-1 text-[12px] font-bold text-emerald-100/85 hover:text-white">
                            <TokenLogo src={c.img} mint={c.id} symbol={c.sym} sizeClass="w-4 h-4" /> {c.sym}
                          </button>
                        ))}
                      </span>
                    </Td>
                  </Tr>
                ))}
              </Table>
              {!list.length && <Nothing>Nothing by that name.</Nothing>}
              {list.length > n && <div className="mt-3 text-center"><Btn onClick={() => setN(n + 20)}>Show 20 more</Btn></div>}
            </div>
          </div>
        )}
        <Source at={t.d?.at}>Added up from CoinPaprika&apos;s coin figures and tags; a coin can be in several themes, dollar coins and copies of other coins are left out</Source>
      </Panel>
      <Panel title="Apps people really pay for" note="Fees paid by users. An app with steady fees earns whether or not its coin is in fashion." right={<Seg label="Period" value={span} options={[["d1", "24 hours"], ["d7", "7 days"], ["d30", "30 days"]]} onChange={setSpan} />}>
        {apps.length ? (
          <div className="grid gap-x-8 gap-y-1.5 lg:grid-cols-2">
            {[apps.slice(0, 8), apps.slice(8)].map((l, i) => (
              <BarList key={i} items={l.map((r) => ({ name: r.name, v: r[span], note: r.chg != null && span === "d7" ? `${r.chg >= 0 ? "+" : ""}${Math.round(r.chg)}% vs last week` : r.kind }))} fmt={usd} max={apps[0][span]} />
            ))}
          </div>
        ) : (
          <Wait h={240} text={a.err || undefined} />
        )}
        <Source at={a.d?.at}>DefiLlama</Source>
      </Panel>
    </div>
  );
}
