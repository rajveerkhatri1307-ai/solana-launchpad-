"use client";

import React, { useState } from "react";
import { ToolCard, ToolLink, Field, Box, Row, Two, Bar, Stats, Note, useSolPrice, usd, fmt, price, num, capText, useAccountRent, solText } from "./ui";
import { capTarget, liquidityShare, startPrice, priceImpact, airdropCost, supplySplit, launchBudget } from "./calc";

export default function PlannerTools() {
  const live = useSolPrice();
  const [f, setF] = useState({});
  const v = (k, d) => f[k] ?? d;
  const F = (k, label, d, more = {}) => <Field label={label} inputMode="decimal" value={v(k, d)} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value }))} {...more} />;
  const sol = num(v("sol", ""), live);
  const SolPrice = () => F("sol", `SOL price ($)${live ? `, now ${usd(live)}` : ""}`, "", { placeholder: live ? String(live) : "loading..." });

  const t = capTarget({ start: num(v("a", "20000")), target: num(v("b", "2000000")), bagPct: num(v("c", "0.1")), supply: num(v("d", "1000000000")) });
  const ratio = liquidityShare({ liquidity: num(v("lq", "15000")), mcap: num(v("mc", "120000")) });
  const s = startPrice({ sol: num(v("ps", "10")), solPrice: sol, pct: num(v("pp", "80")), supply: num(v("pt", "1000000000")) });
  const i = priceImpact({ liquidity: num(v("il", "15000")), buy: num(v("ib", "1000")) });
  const rent = useAccountRent();
  const drop = airdropCost(num(v("w", "250"), 1), rent);
  const part = Math.min(100, Math.max(0, num(v("sp", "80"))));
  const split = supplySplit({ supply: num(v("ss", "1000000000")), pct: part });
  const b = launchBudget({ firstBuyUsd: Math.max(1, num(v("fb", "1"), 1)), solPrice: sol });

  return (
    <>
      <ToolCard n={15}>
        <Two>
          {F("a", "Market cap now ($)", "20000")}
          {F("b", "Target market cap ($)", "2000000")}
          {F("c", "Your share of the supply (%)", "0.1")}
          {F("d", "Total supply", "1000000000")}
        </Two>
        <Stats items={[["Has to grow", Number.isFinite(t.x) ? `${fmt(t.x, 1)}x` : "—", "text-emerald-400"], ["Price there", price(t.price)], ["Your bag there", usd(t.bag, 0), "text-yellow-300"]]} />
        <Note>
          What the figures mean, not a forecast. To compare with a real coin's size, use <ToolLink n={109}>What If It Had Its Market Cap</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={16}>
        <Two>
          {F("lq", "Pool liquidity ($)", "15000")}
          {F("mc", "Market cap ($)", "120000")}
        </Two>
        <Stats items={[["Liquidity / market cap", Number.isFinite(ratio) ? `${fmt(ratio, 1)}%` : "—", ratio >= 20 ? "text-emerald-400" : ratio >= 8 ? "text-yellow-300" : "text-red-400"]]} />
        <p className="text-sm text-white font-bold">{!Number.isFinite(ratio) ? "" : ratio >= 20 ? "Deep: big trades move the price little." : ratio >= 8 ? "Normal for a young coin." : "Thin: one big sale can crash the price."}</p>
        <Note>
          Check a real coin with <ToolLink n={71}>Liquidity Health</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={17}>
        <Two>
          {F("ps", "SOL in the pool", "10")}
          {F("pp", "Share of supply in the pool (%)", "80")}
          {F("pt", "Total supply", "1000000000")}
          {SolPrice()}
        </Two>
        <Stats items={[["First price", price(s.price), "text-yellow-300"], ["First market cap", capText(s.cap) || "—"], ["Coins in the pool", fmt(s.inPool, 0)]]} />
        <Note>For your own pool elsewhere. Coins launched on CreateCrypto start on a bonding curve and need no SOL for a pool.</Note>
      </ToolCard>

      <ToolCard n={18}>
        <Two>
          {F("il", "Pool liquidity, both sides ($)", "15000")}
          {F("ib", "Buy size ($)", "1000")}
        </Two>
        <Stats items={[["Price moves up", `+${fmt(i.pct, 2)}%`, i.pct > 10 ? "text-red-400" : "text-emerald-400"], ["You pay above today's price", `${fmt(i.paid, 2)}%`], ["You take of the pool's coins", `${fmt(i.share, 2)}%`]]} />
        <Note>Before fees, for pools that hold both sides evenly (Raydium, PumpSwap, Meteora dynamic pools).</Note>
      </ToolCard>

      <ToolCard n={19}>
        <Two>
          {F("w", "Wallets to pay", "250", { inputMode: "numeric" })}
          {SolPrice()}
        </Two>
        <Stats items={[["At most", `${drop.sol.toFixed(4)} SOL`, "text-yellow-300"], sol > 0 && ["In dollars", usd(drop.sol * sol)], ["Transactions", drop.txs]]} />
        <Note>
          If every wallet needs a new account for your coin ({solText(rent)} each, read from Solana now). Wallets that already hold it cost almost nothing. Then send it with the <ToolLink n={6}>Token Airdropper</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={20}>
        <Two>
          {F("ss", "Total supply", "1000000000")}
          {F("sp", "In the pool (%)", "80")}
        </Two>
        <Box tall>
          <Row k="Pool" v={`${fmt(split.pool, 0)} coins`} cls="text-emerald-400" />
          <Bar pct={part} />
          <Row k="Your wallet" v={`${fmt(split.mine, 0)} coins (${fmt(100 - part, 2)}%)`} />
        </Box>
        <Note>
          Buyers look at how much the creator keeps: above about 10% worries most of them. Locking a team share over time helps, plan it with the <ToolLink n={93}>Vesting Planner</ToolLink>.
        </Note>
      </ToolCard>

      <ToolCard n={21}>
        <Two>
          {F("fb", "Your first buy ($, at least 1)", "1")}
          {SolPrice()}
        </Two>
        <Stats items={[["Launch fee and rent", `about ${b.fixed.toFixed(3)} SOL`], ["Your first buy", Number.isFinite(b.buy) ? `${b.buy.toFixed(4)} SOL` : "—"], ["In total", Number.isFinite(b.total) ? `about ${b.total.toFixed(4)} SOL` : "—", "text-yellow-300"], sol > 0 && ["In dollars", usd(b.total * sol)]]} />
        <Note>Keep about 0.01 SOL extra for network fees. The first buy is yours: you get coins for it.</Note>
      </ToolCard>
    </>
  );
}
