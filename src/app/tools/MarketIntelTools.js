"use client";

import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Flame, Sparkle, Tags, Microscope, Scale, Droplet, Columns2, ScrollText, Zap, Link2, Globe, Sun, TrendingUp, TrendingDown, Building2, Clock, Trash2, Gauge } from "lucide-react";
import { ToolCard, Field, RunButton, Result, useRunner, usd, short } from "./ui";
import { trendingTokens, newPools, priceCheck, poolInspect, tokenPools, compareTokens, recentTrades, bigCoinLookup, solMarket, bigMovers, burnedSupply, curveProgress } from "./moreEngine";

const fmt = (n, d = 2) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");
const price = (p) => (!Number.isFinite(p) || p <= 0 ? "—" : p < 0.01 ? "$" + p.toPrecision(4) : usd(p, 4));
const pct = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : `${Number(n) >= 0 ? "+" : ""}${Number(n).toFixed(2)}%`);
const pctCls = (n) => (n == null ? "text-white" : Number(n) >= 0 ? "text-emerald-300" : "text-red-300");
const ago = (t) => {
  const ms = typeof t === "number" ? t : Date.parse(t);
  if (!ms) return "—";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  return s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${(s / 3600).toFixed(1)}h` : `${(s / 86400).toFixed(1)}d`;
};
const Box = ({ children }) => <div className="bg-[#040a07] rounded-lg p-2.5 space-y-1 text-[11px] max-h-64 overflow-y-auto">{children}</div>;
const Row = ({ k, v, cls = "text-white" }) => (
  <div className="flex justify-between gap-2">
    <span className="text-emerald-200/60 shrink-0">{k}</span>
    <span className={`font-bold text-right break-all ${cls}`}>{v}</span>
  </div>
);
const Acct = ({ a, label }) => (
  <a href={`https://solscan.io/account/${a}`} target="_blank" rel="noreferrer" className="text-emerald-400 hover:text-white">
    {label || short(a)}
  </a>
);

export default function MarketIntelTools() {
  const { connection } = useConnection();
  const { busy, results, run } = useRunner();
  const [f, setF] = useState({});
  const v = (k) => f[k] ?? "";
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const [out, setOut] = useState({});
  const go = (k, fn) => run(k, async (st) => { const r = await fn(st); setOut((p) => ({ ...p, [k]: r })); return { text: "Done." }; });
  const ca = (k) => <Field value={v(k)} onChange={set(k)} placeholder="Token CA" />;

  const pools = out.tp?.pairs || [];
  const main = out.tp?.main;

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <ToolCard n={66} icon={Flame} title="Most Boosted Coins" desc="Solana coins with the most DexScreener boosts right now, with live price and 24h change.">
          <RunButton busy={busy === "tr"} onClick={() => go("tr", () => trendingTokens())}>Load</RunButton>
          <Result state={results.tr} />
          {out.tr && (
            <Box>
              {out.tr.map((t) => (
                <Row key={t.mint} k={<Acct a={t.mint} label={t.symbol} />} v={<>{price(t.price)} <span className={pctCls(t.change24)}>{pct(t.change24)}</span></>} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={67} icon={Sparkle} title="Newest Pools" desc="The latest Solana pools to open (GeckoTerminal), with age, liquidity and trades.">
          <RunButton busy={busy === "np"} onClick={() => go("np", () => newPools())}>Load</RunButton>
          <Result state={results.np} />
          {out.np && (
            <Box>
              {out.np.map((p) => (
                <Row key={p.pool} k={<Acct a={p.pool} label={p.name} />} v={`${ago(p.createdAt)} · ${p.dex} · ${p.liquidity != null ? usd(p.liquidity, 0) : "—"} · ${p.tx24} tx`} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={68} icon={Tags} title="Multi-Token Price Check" desc="Live price, 24h change and market cap for up to 30 tokens at once.">
          <Field rows={3} value={v("pc")} onChange={set("pc")} placeholder="Token CAs, one per line" />
          <RunButton busy={busy === "pc"} onClick={() => go("pc", () => priceCheck(v("pc")))}>Check Prices</RunButton>
          <Result state={results.pc} />
          {out.pc && (
            <Box>
              {out.pc.map((t) => (
                <Row key={t.mint} k={t.symbol || short(t.mint)} v={t.price == null ? "No pool found" : <>{price(t.price)} <span className={pctCls(t.change24)}>{pct(t.change24)}</span> · MC {usd(t.mcap, 0)}</>} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={69} icon={Microscope} title="Pool Inspector" desc="Everything about one pool by its address: DEX, both tokens, price, liquidity, volume and trades.">
          <Field value={v("pi")} onChange={set("pi")} placeholder="Pool / pair address" />
          <RunButton busy={busy === "pi"} onClick={() => go("pi", () => poolInspect(v("pi")))}>Inspect Pool</RunButton>
          <Result state={results.pi} />
          {out.pi && (
            <Box>
              <Row k="DEX" v={out.pi.dexId} />
              <Row k="Pair" v={`${out.pi.baseToken?.symbol} / ${out.pi.quoteToken?.symbol}`} />
              <Row k="Price" v={price(Number(out.pi.priceUsd))} cls="text-yellow-300" />
              <Row k="Liquidity" v={out.pi.liquidity?.usd != null ? usd(out.pi.liquidity.usd, 0) : "—"} />
              <Row k="Volume 24h" v={usd(out.pi.volume?.h24 || 0, 0)} />
              <Row k="Trades 24h" v={`${out.pi.txns?.h24?.buys ?? 0} buys / ${out.pi.txns?.h24?.sells ?? 0} sells`} />
              <Row k="Opened" v={out.pi.pairCreatedAt ? `${ago(out.pi.pairCreatedAt)} ago` : "—"} />
            </Box>
          )}
        </ToolCard>

        <ToolCard n={70} icon={Scale} title="Buy / Sell Pressure" desc="Buys vs sells on the coin's busiest pool over 5m, 1h, 6h and 24h." wide>
          {ca("tpM")}
          <RunButton busy={busy === "tp"} onClick={() => go("tp", () => tokenPools(v("tpM")))}>Load Coin (tools 70-75, 80-81)</RunButton>
          <Result state={results.tp} />
          {main && (
            <Box>
              {["m5", "h1", "h6", "h24"].map((k) => {
                const b = main.txns?.[k]?.buys ?? 0, s = main.txns?.[k]?.sells ?? 0;
                const share = b + s ? (b / (b + s)) * 100 : 0;
                return (
                  <div key={k} className="space-y-0.5">
                    <Row k={k.toUpperCase()} v={b + s ? `${b} buys / ${s} sells (${share.toFixed(0)}% buys)` : "No trades"} />
                    {b + s > 0 && (
                      <div className="h-1.5 bg-red-500/60 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${share}%` }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={71} icon={Droplet} title="Liquidity Health" desc="Liquidity compared with market cap and 24h volume. Uses the coin loaded in tool 70.">
          {!main && <p className="text-emerald-200/60">Load a coin in tool 70 first.</p>}
          {main && (
            <Box>
              <Row k="Liquidity" v={main.liquidity?.usd != null ? usd(main.liquidity.usd, 0) : "Bonding curve / unknown"} />
              <Row k="Market cap" v={usd(main.marketCap || main.fdv || 0, 0)} />
              {main.liquidity?.usd > 0 && (main.marketCap || main.fdv) > 0 && <Row k="Liquidity / MC" v={`${((main.liquidity.usd / (main.marketCap || main.fdv)) * 100).toFixed(2)}%`} cls="text-yellow-300" />}
              {main.liquidity?.usd > 0 && <Row k="24h volume / liquidity" v={`${(Number(main.volume?.h24 || 0) / main.liquidity.usd).toFixed(2)}×`} />}
              <p className="text-emerald-200/50 pt-1">Under ~5% liquidity/MC means big sells move the price a lot.</p>
            </Box>
          )}
        </ToolCard>

        <ToolCard n={72} icon={Columns2} title="Compare Two Coins" desc="Two coins side by side: price, change, market cap, liquidity and volume.">
          <Field value={v("ccA")} onChange={set("ccA")} placeholder="Coin A CA" />
          <Field value={v("ccB")} onChange={set("ccB")} placeholder="Coin B CA" />
          <RunButton busy={busy === "cc"} onClick={() => go("cc", () => compareTokens(v("ccA"), v("ccB")))}>Compare</RunButton>
          <Result state={results.cc} />
          {out.cc && (
            <Box>
              <Row k="" v={`${out.cc[0].baseToken?.symbol}  vs  ${out.cc[1].baseToken?.symbol}`} cls="text-yellow-300" />
              <Row k="Price" v={`${price(Number(out.cc[0].priceUsd))} / ${price(Number(out.cc[1].priceUsd))}`} />
              <Row k="24h" v={`${pct(out.cc[0].priceChange?.h24)} / ${pct(out.cc[1].priceChange?.h24)}`} />
              <Row k="Market cap" v={`${usd(out.cc[0].marketCap || 0, 0)} / ${usd(out.cc[1].marketCap || 0, 0)}`} />
              <Row k="Liquidity" v={`${usd(out.cc[0].liquidity?.usd || 0, 0)} / ${usd(out.cc[1].liquidity?.usd || 0, 0)}`} />
              <Row k="Volume 24h" v={`${usd(out.cc[0].volume?.h24 || 0, 0)} / ${usd(out.cc[1].volume?.h24 || 0, 0)}`} />
            </Box>
          )}
        </ToolCard>

        <ToolCard n={73} icon={ScrollText} title="Recent Trades" desc="The last 30 real trades on the coin's busiest pool, with wallet and size.">
          {ca("rtM")}
          <RunButton busy={busy === "rt"} onClick={() => go("rt", () => recentTrades(v("rtM")))}>Load Trades</RunButton>
          <Result state={results.rt} />
          {out.rt && (
            <Box>
              {out.rt.map((t, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <span className={t.side === "BUY" ? "text-emerald-300 font-bold" : "text-red-300 font-bold"}>{t.side}</span>
                  <span className="text-white">{usd(t.usd)}</span>
                  <span className="text-emerald-200/70">{price(t.price)}</span>
                  {t.wallet ? <Acct a={t.wallet} /> : <a href={`https://solscan.io/tx/${t.tx}`} target="_blank" rel="noreferrer" className="text-emerald-400 hover:text-white">tx</a>}
                  <span className="text-emerald-200/50">{ago(t.time)}</span>
                </div>
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={74} icon={Zap} title="Volume Spike Check" desc="Is the last hour busier than this coin's usual hour? Uses the coin loaded in tool 70.">
          {!main && <p className="text-emerald-200/60">Load a coin in tool 70 first.</p>}
          {main && (() => {
            const h1 = Number(main.volume?.h1 || 0), h24 = Number(main.volume?.h24 || 0);
            const avg = h24 / 24;
            const x = avg > 0 ? h1 / avg : 0;
            return (
              <Box>
                <Row k="Last hour" v={usd(h1, 0)} />
                <Row k="Average hour (24h)" v={usd(avg, 0)} />
                <Row k="Spike" v={avg > 0 ? `${x.toFixed(2)}× normal` : "—"} cls={x >= 3 ? "text-yellow-300" : "text-white"} />
              </Box>
            );
          })()}
        </ToolCard>

        <ToolCard n={75} icon={Link2} title="Coin Links & Socials" desc="The coin's website and social links as listed on DexScreener. Uses the coin loaded in tool 70.">
          {!main && <p className="text-emerald-200/60">Load a coin in tool 70 first.</p>}
          {main && (
            <Box>
              {[...(main.info?.websites || []).map((w) => ({ label: w.label || "Website", url: w.url })), ...(main.info?.socials || []).map((s) => ({ label: s.type, url: s.url }))].map((l, i) => (
                <Row key={i} k={l.label} v={<a href={l.url} target="_blank" rel="noreferrer" className="text-emerald-400 hover:text-white">{l.url}</a>} />
              ))}
              {!main.info?.websites?.length && !main.info?.socials?.length && <p className="text-emerald-200/60">No links listed for this coin.</p>}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={76} icon={Globe} title="Any Crypto Lookup" desc="Price, market cap, rank and 1h/24h/7d change of any coin by name (CoinGecko).">
          <Field value={v("bc")} onChange={set("bc")} placeholder="e.g. bitcoin, monero, kaspa" />
          <RunButton busy={busy === "bc"} onClick={() => go("bc", () => bigCoinLookup(v("bc")))}>Look Up</RunButton>
          <Result state={results.bc} />
          {out.bc && (
            <Box>
              {out.bc.map((c) => (
                <div key={c.id} className="border-b border-emerald-900/40 pb-1">
                  <Row k={`${c.name} (${String(c.symbol).toUpperCase()})${c.market_cap_rank ? ` #${c.market_cap_rank}` : ""}`} v={price(c.current_price)} cls="text-yellow-300" />
                  <Row k="1h / 24h / 7d" v={`${pct(c.price_change_percentage_1h_in_currency)} / ${pct(c.price_change_percentage_24h_in_currency)} / ${pct(c.price_change_percentage_7d_in_currency)}`} />
                  <Row k="Market cap" v={c.market_cap ? usd(c.market_cap, 0) : "—"} />
                </div>
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={77} icon={Sun} title="SOL Market" desc="SOL's live price, 24h change, high, low and traded volume.">
          <RunButton busy={busy === "sm"} onClick={() => go("sm", () => solMarket())}>Load</RunButton>
          <Result state={results.sm} />
          {out.sm && (
            <Box>
              <Row k="Price" v={usd(out.sm.price)} cls="text-yellow-300" />
              <Row k="24h" v={pct(out.sm.change24)} cls={pctCls(out.sm.change24)} />
              <Row k="24h high / low" v={`${usd(out.sm.high)} / ${usd(out.sm.low)}`} />
              <Row k="24h volume" v={usd(out.sm.volumeUsd, 0)} />
              <Row k="Source" v={out.sm.source} />
            </Box>
          )}
        </ToolCard>

        <ToolCard n={78} icon={TrendingUp} title="Top 250: Biggest Gainers" desc="The top-250 coins that rose most in 24h (CoinGecko).">
          <RunButton busy={busy === "bm"} onClick={() => go("bm", () => bigMovers())}>Load (tools 78-79)</RunButton>
          <Result state={results.bm} />
          {out.bm && (
            <Box>
              {out.bm.gainers.map((c) => (
                <Row key={c.symbol + c.name} k={`${c.name} (${c.symbol})`} v={<span className={pctCls(c.change24)}>{pct(c.change24)}</span>} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={79} icon={TrendingDown} title="Top 250: Biggest Losers" desc="The top-250 coins that fell most in 24h. Load them with tool 78.">
          {!out.bm && <p className="text-emerald-200/60">Press Load in tool 78.</p>}
          {out.bm && (
            <Box>
              {out.bm.losers.map((c) => (
                <Row key={c.symbol + c.name} k={`${c.name} (${c.symbol})`} v={<span className={pctCls(c.change24)}>{pct(c.change24)}</span>} />
              ))}
            </Box>
          )}
        </ToolCard>

        <ToolCard n={80} icon={Building2} title="Volume by DEX" desc="Where the coin trades: each DEX's share of 24h volume. Uses the coin loaded in tool 70.">
          {!main && <p className="text-emerald-200/60">Load a coin in tool 70 first.</p>}
          {main && (() => {
            const by = {};
            pools.forEach((p) => (by[p.dexId] = (by[p.dexId] || 0) + Number(p.volume?.h24 || 0)));
            const total = Object.values(by).reduce((s, x) => s + x, 0);
            return (
              <Box>
                {Object.entries(by).sort((a, b) => b[1] - a[1]).map(([d, vol]) => (
                  <Row key={d} k={d} v={`${usd(vol, 0)}${total ? ` (${((vol / total) * 100).toFixed(1)}%)` : ""}`} />
                ))}
                <Row k="Pools" v={pools.length} />
              </Box>
            );
          })()}
        </ToolCard>

        <ToolCard n={81} icon={Clock} title="Coin Age & First Pool" desc="When the coin's first pool opened and on which DEX. Uses the coin loaded in tool 70.">
          {!main && <p className="text-emerald-200/60">Load a coin in tool 70 first.</p>}
          {main && (() => {
            const first = [...pools].filter((p) => p.pairCreatedAt).sort((a, b) => a.pairCreatedAt - b.pairCreatedAt)[0];
            return first ? (
              <Box>
                <Row k="First pool opened" v={new Date(first.pairCreatedAt).toLocaleString()} cls="text-yellow-300" />
                <Row k="Age" v={ago(first.pairCreatedAt)} />
                <Row k="First DEX" v={first.dexId} />
                <Row k="Busiest pool now" v={`${main.dexId} · ${short(main.pairAddress)}`} />
              </Box>
            ) : (
              <p className="text-emerald-200/60">No pool dates listed.</p>
            );
          })()}
        </ToolCard>

        <ToolCard n={82} icon={Trash2} title="Burned Supply Check" desc="Tokens sent to Solana's incinerator address, which nobody can ever spend.">
          {ca("bs")}
          <RunButton busy={busy === "bs"} onClick={() => go("bs", () => burnedSupply(connection, v("bs")))}>Check</RunButton>
          <Result state={results.bs} />
          {out.bs && (
            <Box>
              <Row k="Supply now" v={fmt(out.bs.supply)} />
              <Row k="In incinerator" v={fmt(out.bs.burnedToIncinerator)} cls="text-yellow-300" />
              <Row k="Share" v={`${out.bs.pct.toFixed(4)}%`} />
              <p className="text-emerald-200/50 pt-1">Tokens burned with a burn instruction are already removed from the supply above.</p>
            </Box>
          )}
        </ToolCard>

        <ToolCard n={83} icon={Gauge} title="pump.fun Curve Progress" desc="How close a pump.fun coin is to graduating, read from its bonding curve on-chain.">
          {ca("cp")}
          <RunButton busy={busy === "cp"} onClick={() => go("cp", () => curveProgress(connection, v("cp")))}>Check Curve</RunButton>
          <Result state={results.cp} />
          {out.cp && (
            <Box>
              <Row k="Status" v={out.cp.complete ? "Graduated" : "On the curve"} cls="text-yellow-300" />
              <Row k="Progress" v={`${out.cp.pct.toFixed(2)}%`} />
              <div className="h-1.5 bg-emerald-950 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${out.cp.pct}%` }} />
              </div>
              {!out.cp.complete && <Row k="Tokens left to sell" v={fmt(out.cp.tokensLeft, 0)} />}
              <Row k={`Raised (${out.cp.quoteLabel})`} v={fmt(out.cp.realQuote, 4)} />
              <Row k="Curve account" v={<Acct a={out.cp.curve} />} />
            </Box>
          )}
        </ToolCard>
      </div>
    </div>
  );
}
