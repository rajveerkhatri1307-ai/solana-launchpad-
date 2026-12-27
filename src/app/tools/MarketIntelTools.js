"use client";

import CopyText from "../CopyText";
import React, { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { ToolCard, ToolLink, CoinField, Field, RunButton, Result, Box, Row, Bar, Stats, Note, Acct, useTask, useTools, usd, short, fmt, price, pct, pctCls, ago, capText } from "./ui";
import { trendingTokens, newPools, priceCheck, poolInspect, tokenPools, compareTokens, recentTrades, bigCoinLookup, solMarket, bigMovers, burnedSupply, curveProgress } from "./moreEngine";
import { poolTotals } from "./solanaTools";

const Move = ({ v }) => <span className={pctCls(v)}>{pct(v)}</span>;
const cap = (p) => Number(p?.marketCap || p?.fdv || 0);
// These load by themselves when opened: they need nothing from the visitor
const AUTO = { 66: "tr", 67: "np", 77: "sm", 78: "bm", 79: "bm" };

export default function MarketIntelTools() {
  const { connection } = useConnection();
  const { coin: ca, only } = useTools();
  const tr = useTask();
  const np = useTask();
  const pc = useTask();
  const pi = useTask();
  const tp = useTask(); // one coin's pools: tools 70, 71, 74, 75, 80 and 81 read different parts of it
  const cc = useTask();
  const rt = useTask();
  const bc = useTask();
  const sm = useTask();
  const bm = useTask();
  const bs = useTask();
  const cp = useTask();
  const [many, setMany] = useState("");
  const [pool, setPool] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [name, setName] = useState("");

  const LOAD = { tr: [tr, () => trendingTokens()], np: [np, () => newPools()], sm: [sm, () => solMarket()], bm: [bm, () => bigMovers()] };
  useEffect(() => {
    const k = AUTO[only];
    if (k && !LOAD[k][0].data) LOAD[k][0].go(LOAD[k][1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);
  const Again = ({ k }) => (
    <RunButton tone="ghost" busy={LOAD[k][0].busy} onClick={() => LOAD[k][0].go(LOAD[k][1])}>
      Refresh
    </RunButton>
  );
  const mine = tp.data?.mint === ca ? tp.data : null;
  const main = mine?.main;
  const pools = mine?.pairs || [];
  const sum = main ? poolTotals(pools, main) : null; // liquidity and volume over all the coin's real pools
  const tot = sum && mine?.allLiquidity > 0 ? { ...sum, liquidity: mine.allLiquidity, count: Math.max(sum.count, 2) } : sum;
  const LoadCoin = ({ children }) => (
    <>
      <CoinField />
      <RunButton busy={tp.busy} disabled={!ca} onClick={() => tp.go(async () => ({ ...(await tokenPools(ca)), mint: ca }))}>
        {children}
      </RunButton>
      <Result state={tp.state} />
    </>
  );
  const o = pi.data;
  const [x, y] = cc.data || [];

  return (
    <>
      <ToolCard n={66}>
        <Result state={tr.state} />
        {tr.data && (
          <Box>
            {tr.data.map((t) => (
              <Row key={t.mint} k={<><Acct a={t.mint} label={t.symbol} /> {t.boosts > 0 && <span className="text-emerald-200/45">{fmt(t.boosts, 0)} boosts</span>}</>} v={<>{price(t.price)} <Move v={t.change24} /></>} />
            ))}
          </Box>
        )}
        {Again({ k: "tr" })}
        <Note>Boosts are paid advertising on DexScreener: they show who spends on attention, not which coin is good. Tap a ticker to copy its address.</Note>
      </ToolCard>

      <ToolCard n={67}>
        <Result state={np.state} />
        {np.data && (
          <Box>
            {np.data.map((p) => (
              <Row key={p.pool} k={<Acct a={p.pool} label={p.name} />} v={<span className="font-normal text-emerald-200/80">{ago(p.createdAt)} old{p.dex ? ` · ${p.dex}` : ""} · {p.curve ? "on its launch curve" : p.liquidity != null ? capText(p.liquidity) || "$0" : "no figure"} · {p.tx24} trades</span>} />
            ))}
          </Box>
        )}
        {Again({ k: "np" })}
        <Note>
          Brand-new pools are the riskiest place in crypto. Run the <ToolLink n={102}>Coin X-ray</ToolLink> before touching one.
        </Note>
      </ToolCard>

      <ToolCard n={68}>
        <Field label="Coin addresses" rows={5} value={many} onChange={(e) => setMany(e.target.value)} placeholder="One per line (up to 30)" spellCheck={false} />
        <RunButton busy={pc.busy} disabled={!many.trim()} onClick={() => pc.go(() => priceCheck(many))}>
          Check the prices
        </RunButton>
        <Result state={pc.state} />
        {pc.data && (
          <Box>
            {pc.data.map((t) => (
              <Row key={t.mint} k={t.symbol || short(t.mint)} v={t.price == null ? "No market found" : <>{price(t.price)} <Move v={t.change24} /> <span className="text-emerald-200/60">{capText(t.mcap)}</span></>} />
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={69}>
        <Field label="Pool address" value={pool} onChange={(e) => setPool(e.target.value)} placeholder="Paste a pool (pair) address" spellCheck={false} />
        <RunButton busy={pi.busy} disabled={!pool.trim()} onClick={() => pi.go(() => poolInspect(pool))}>
          Inspect the pool
        </RunButton>
        <Result state={pi.state} />
        {o && (
          <>
            <Stats items={[["Price", price(Number(o.priceUsd)), "text-yellow-300"], ["Liquidity", o.liquidity?.usd != null ? capText(o.liquidity.usd) || "$0" : "On its curve"], ["Volume 24h", capText(Number(o.volume?.h24 || 0)) || "$0"], ["Opened", o.pairCreatedAt ? `${ago(o.pairCreatedAt)} ago` : "—"]]} />
            <Box tall>
              <Row k="DEX" v={<span className="capitalize">{o.dexId}</span>} />
              <Row k="Pair" v={`${o.baseToken?.symbol} / ${o.quoteToken?.symbol}`} />
              <Row k="Trades 24h" v={`${fmt(o.txns?.h24?.buys ?? 0, 0)} buys / ${fmt(o.txns?.h24?.sells ?? 0, 0)} sells`} />
              <Row k="Coin" v={<Acct a={o.baseToken?.address} />} />
            </Box>
          </>
        )}
      </ToolCard>

      <ToolCard n={70}>
        {LoadCoin({ children: "Show buyers against sellers" })}
        {main && (
          <Box tall>
            {[["m5", "Last 5 minutes"], ["h1", "Last hour"], ["h6", "Last 6 hours"], ["h24", "Last 24 hours"]].map(([k, say]) => {
              const buys = main.txns?.[k]?.buys ?? 0;
              const sells = main.txns?.[k]?.sells ?? 0;
              const share = buys + sells ? (buys / (buys + sells)) * 100 : 0;
              return (
                <div key={k} className="space-y-1 pb-1">
                  <Row k={say} v={buys + sells ? `${fmt(buys, 0)} buys / ${fmt(sells, 0)} sells` : "No trades"} />
                  {buys + sells > 0 && (
                    <div className="h-2.5 bg-red-500/70 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${share}%` }} />
                    </div>
                  )}
                  {buys + sells > 0 && <p className="text-xs text-emerald-200/60">{share.toFixed(0)}% of trades were buys</p>}
                </div>
              );
            })}
            <Note>Counts trades, not money, in the coin's busiest pool. Who made them: <ToolLink n={105}>Top Traders</ToolLink>.</Note>
          </Box>
        )}
      </ToolCard>

      <ToolCard n={71}>
        {LoadCoin({ children: "Check its liquidity" })}
        {main && (
          <>
            <Stats
              items={[
                [tot?.count > 1 ? "Liquidity, all pools" : "Liquidity", tot ? capText(tot.liquidity) || "$0" : main.liquidity?.usd != null ? capText(main.liquidity.usd) || "$0" : "On its curve"],
                ["Market cap", capText(cap(main)) || "—"],
                tot?.liquidity > 0 && cap(main) > 0 && tot.liquidity <= cap(main) * 2 && ["Liquidity / cap", `${((tot.liquidity / cap(main)) * 100).toFixed(2)}%`, tot.liquidity / cap(main) < 0.05 ? "text-red-400" : "text-emerald-400"],
                tot?.liquidity > 0 && ["Volume / liquidity", `${(tot.volume24 / tot.liquidity).toFixed(2)}x`],
              ]}
            />
            {tot?.count > 1 && (
              <Note>
                Busiest pool: {main.dexId} with {capText(Number(main.liquidity?.usd || 0)) || "$0"}. Every pool of the coin together{mine?.allLiquidity > 0 ? ", as Jupiter routes trades" : ", against SOL or a dollar coin"}; one by one: <ToolLink n={33}>All Pools Finder</ToolLink>.
              </Note>
            )}
            {tot?.liquidity > cap(main) * 2 && cap(main) > 0 && (
              <Note>This market cap can't be right: the pool alone holds more than the whole supply would be worth. DexScreener counts only part of this coin's supply, so no share is shown.</Note>
            )}
            <Note>
              Under about 5% of market cap, one big sale moves the price a lot. A volume of many times the liquidity can be trading bots. See what a buy would do with <ToolLink n={18}>Price Impact</ToolLink>.
            </Note>
          </>
        )}
      </ToolCard>

      <ToolCard n={72}>
        <CoinField label="First coin" value={a} onChange={setA} />
        <CoinField label="Second coin" value={b} onChange={setB} />
        <RunButton busy={cc.busy} disabled={!a || !b} onClick={() => cc.go(() => compareTokens(a, b))}>
          Compare them
        </RunButton>
        <Result state={cc.state} />
        {x && y && (
          <Box tall>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-white font-black">
                  <th className="text-left font-normal text-emerald-200/50">24 hours</th>
                  <th className="text-right py-1">{x.baseToken?.symbol}</th>
                  <th className="text-right">{y.baseToken?.symbol}</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Price", price(Number(x.priceUsd)), price(Number(y.priceUsd))],
                  ["Change", <Move key="a" v={x.priceChange?.h24} />, <Move key="b" v={y.priceChange?.h24} />],
                  ["Market cap", capText(cap(x)) || "—", capText(cap(y)) || "—"],
                  ["Liquidity", x.liquidity?.usd != null ? capText(x.liquidity.usd) || "$0" : "On its curve", y.liquidity?.usd != null ? capText(y.liquidity.usd) || "$0" : "On its curve"],
                  ["Volume", capText(Number(x.volume?.h24 || 0)) || "$0", capText(Number(y.volume?.h24 || 0)) || "$0"],
                  ["Trades", fmt((x.txns?.h24?.buys || 0) + (x.txns?.h24?.sells || 0), 0), fmt((y.txns?.h24?.buys || 0) + (y.txns?.h24?.sells || 0), 0)],
                ].map(([k, l, r]) => (
                  <tr key={k} className="border-t border-emerald-900/40">
                    <td className="py-1.5 text-emerald-200/60">{k}</td>
                    <td className="text-right font-bold text-white">{l}</td>
                    <td className="text-right font-bold text-white">{r}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
        )}
      </ToolCard>

      <ToolCard n={73}>
        <CoinField />
        <RunButton busy={rt.busy} disabled={!ca} onClick={() => rt.go(() => recentTrades(ca))}>
          Load the last trades
        </RunButton>
        <Result state={rt.state} />
        {rt.data && (
          <Box>
            {rt.data.map((t, i) => (
              <div key={i} className="flex justify-between gap-2">
                <span className={`w-10 ${t.side === "BUY" ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}`}>{t.side === "BUY" ? "Buy" : "Sell"}</span>
                <span className="text-white font-bold w-20 text-right">{usd(t.usd)}</span>
                <span className="text-emerald-200/70 hidden sm:inline">{price(t.price)}</span>
                {t.wallet ? <Acct a={t.wallet} /> : <CopyText value={t.tx} title="Copy transaction ID" className="text-emerald-400 hover:text-white text-xs">Copy ID</CopyText>}
                <span className="text-emerald-200/50 w-12 text-right">{ago(t.time)}</span>
              </div>
            ))}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={74}>
        {LoadCoin({ children: "Check for a spike" })}
        {main &&
          (() => {
            const h1 = Number(main.volume?.h1 || 0);
            const avg = Number(main.volume?.h24 || 0) / 24;
            const times = avg > 0 ? h1 / avg : 0;
            return (
              <>
                <Stats items={[["Last hour", capText(h1) || "$0"], ["Usual hour", capText(avg) || "$0"], ["Against usual", avg > 0 ? `${times.toFixed(2)}x` : "—", times >= 3 ? "text-yellow-300" : "text-white"]]} />
                <p className="text-sm text-white font-bold">{avg <= 0 ? "No trading in the last 24 hours." : times >= 3 ? "Much busier than usual right now." : times >= 1.3 ? "A bit busier than usual." : times >= 0.7 ? "A normal hour for this coin." : "Quieter than usual."}</p>
                <Note>Usual hour = the coin's 24h volume divided by 24.</Note>
              </>
            );
          })()}
      </ToolCard>

      <ToolCard n={75}>
        {LoadCoin({ children: "Show its links" })}
        {main && (
          <Box tall>
            {[...(main.info?.websites || []).map((w) => ({ label: w.label || "Website", url: w.url })), ...(main.info?.socials || []).map((s) => ({ label: s.type, url: s.url }))].map((l, i) => (
              <Row key={i} k={<span className="capitalize">{l.label}</span>} v={<CopyText value={l.url} className="text-emerald-400 hover:text-white break-all">{l.url}</CopyText>} />
            ))}
            {!main.info?.websites?.length && !main.info?.socials?.length && <p className="text-emerald-200/70">No links listed for this coin. Many real projects list theirs, so treat that as a small warning.</p>}
          </Box>
        )}
      </ToolCard>

      <ToolCard n={76}>
        <Field label="Coin" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && bc.go(() => bigCoinLookup(name))} placeholder="bitcoin, monero, kaspa..." />
        <RunButton busy={bc.busy} disabled={!name.trim()} onClick={() => bc.go(() => bigCoinLookup(name))}>
          Look it up
        </RunButton>
        <Result state={bc.state} />
        {bc.data && (
          <Box>
            {bc.data.map((c) => (
              <div key={c.id} className="border-b border-emerald-900/40 last:border-0 pb-2 space-y-0.5">
                <Row k={<b className="text-white">{c.name} <span className="text-emerald-400">{String(c.symbol).toUpperCase()}</span></b>} v={price(c.current_price)} cls="text-yellow-300" />
                <Row k="1h / 24h" v={<><Move v={c.price_change_percentage_1h_in_currency} /> / <Move v={c.price_change_percentage_24h_in_currency} /></>} />
                <Row k="Market cap" v={capText(c.market_cap) || "—"} />
                {c.volume24 > 0 && <Row k="Volume 24h" v={capText(c.volume24)} />}
                {c.athPct != null && <Row k="Below its all-time high" v={pct(c.athPct)} />}
                {c.on?.length > 0 && <Row k="Traded on" v={c.on.slice(0, 6).join(", ")} cls="text-emerald-200/80 font-normal capitalize" />}
              </div>
            ))}
          </Box>
        )}
        <Note>
          Compare its price everywhere with <ToolLink n={106}>Price on Every Exchange</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={77}>
        <Result state={sm.state} />
        {sm.data && (
          <>
            <Stats items={[["SOL", usd(sm.data.price), "text-yellow-300"], ["24 hours", pct(sm.data.change24), pctCls(sm.data.change24)], ["High", usd(sm.data.high)], ["Low", usd(sm.data.low)]]} />
            {sm.data.high > sm.data.low && (
              <Box tall>
                <div className="flex justify-between text-xs text-emerald-200/60">
                  <span>{usd(sm.data.low)}</span>
                  <span>where today's price sits</span>
                  <span>{usd(sm.data.high)}</span>
                </div>
                <Bar pct={((sm.data.price - sm.data.low) / (sm.data.high - sm.data.low)) * 100} cls="bg-yellow-400" />
                <Row k="Traded in 24 hours" v={capText(sm.data.volumeUsd) || "—"} />
                <Row k="Source" v={sm.data.source} cls="text-emerald-200/80 font-normal" />
              </Box>
            )}
          </>
        )}
        {Again({ k: "sm" })}
      </ToolCard>

      {[
        [78, "gainers"],
        [79, "losers"],
      ].map(([n, side]) => (
        <ToolCard key={n} n={n}>
          <Result state={bm.state} />
          {bm.data && (
            <Box>
              {bm.data[side].map((c, i) => (
                <Row key={c.symbol + c.name} k={<>{i + 1}. <span className="text-white">{c.name}</span> {String(c.symbol).toUpperCase()}</>} v={<Move v={c.change24} />} />
              ))}
            </Box>
          )}
          {Again({ k: "bm" })}
        </ToolCard>
      ))}

      <ToolCard n={80}>
        {LoadCoin({ children: "Show where it trades" })}
        {main &&
          (() => {
            const by = {};
            pools.forEach((p) => (by[p.dexId] = (by[p.dexId] || 0) + Number(p.volume?.h24 || 0)));
            const total = Object.values(by).reduce((s, v) => s + v, 0);
            return (
              <Box tall>
                {Object.entries(by)
                  .sort((q, w) => w[1] - q[1])
                  .map(([d, vol]) => (
                    <div key={d} className="space-y-1">
                      <Row k={<span className="capitalize">{d}</span>} v={`${capText(vol) || "$0"}${total ? ` · ${((vol / total) * 100).toFixed(1)}%` : ""}`} />
                      <Bar pct={total ? (vol / total) * 100 : 0} />
                    </div>
                  ))}
                <Row k="Pools" v={pools.length} />
              </Box>
            );
          })()}
      </ToolCard>

      <ToolCard n={81}>
        {LoadCoin({ children: "Find its first pool" })}
        {main &&
          (() => {
            const first = [...pools].filter((p) => p.pairCreatedAt).sort((q, w) => q.pairCreatedAt - w.pairCreatedAt)[0];
            return first ? (
              <>
                <Stats items={[["Age", ago(first.pairCreatedAt), "text-yellow-300"], ["First DEX", <span key="d" className="capitalize">{first.dexId}</span>]]} />
                <Box tall>
                  <Row k="First pool opened" v={new Date(first.pairCreatedAt).toLocaleString()} />
                  <Row k="Busiest pool now" v={<><span className="capitalize">{main.dexId}</span> · <Acct a={main.pairAddress} /></>} />
                </Box>
              </>
            ) : (
              <p className="text-sm text-emerald-200/70">No pool dates are listed for this coin.</p>
            );
          })()}
      </ToolCard>

      <ToolCard n={82}>
        <CoinField />
        <RunButton busy={bs.busy} disabled={!ca} onClick={() => bs.go(() => burnedSupply(connection, ca))}>
          Check the incinerator
        </RunButton>
        <Result state={bs.state} />
        {bs.data && (
          <Box tall>
            <Row k="Supply now" v={fmt(bs.data.supply, 0)} />
            <Row k="In the incinerator" v={fmt(bs.data.burnedToIncinerator, 0)} cls="text-yellow-300" />
            <Row k="Share" v={`${bs.data.pct.toFixed(4)}%`} />
            <Note>Coins destroyed with a burn instruction have already left the supply above.</Note>
          </Box>
        )}
      </ToolCard>

      <ToolCard n={83}>
        <CoinField hint="For coins made on pump.fun." />
        <RunButton busy={cp.busy} disabled={!ca} onClick={() => cp.go(() => curveProgress(connection, ca))}>
          Read its curve
        </RunButton>
        <Result state={cp.state} />
        {cp.data && (
          <Box tall>
            <div className="flex items-center justify-between gap-3">
              <b className="text-white text-lg">{cp.data.complete ? "Graduated" : `${cp.data.pct.toFixed(2)}% of the way`}</b>
              <Acct a={cp.data.curve} />
            </div>
            <Bar pct={cp.data.pct} />
            {!cp.data.complete && <Row k="Coins left to sell" v={fmt(cp.data.tokensLeft, 0)} />}
            <Row k={`Raised (${cp.data.quoteLabel})`} v={fmt(cp.data.realQuote, 4)} />
            <Note>{cp.data.complete ? "The curve is finished: the coin trades in a normal pool now." : "At 100% the coin leaves the curve and gets a normal pool."}</Note>
          </Box>
        )}
      </ToolCard>
    </>
  );
}
