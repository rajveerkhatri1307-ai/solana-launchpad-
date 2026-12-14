"use client";

import React, { useState } from "react";
import { Droplets, PieChart, Activity, DollarSign, Fuel } from "lucide-react";
import McapHealthTools from "../McapHealthTools";
import { ToolCard, Field, useSolPrice, usd } from "./ui";

const num = (v, d = 0) => (Number.isFinite(Number(v)) && String(v).trim() !== "" ? Number(v) : d);
const tiny = (n) => (n > 0 && n < 0.01 ? "$" + n.toPrecision(4) : usd(n, 4));

// Real costs measured on mainnet (see CLAUDE.md): coin ≈ 0.0275 SOL, Meteora pool ≈ 0.045 SOL (0.005 SOL fee)
const COIN_SOL = { fee: 0.01, rent: 0.0175 };
const POOL_SOL = { liquidity: 0.01, fee: 0.005, rent: 0.0273 };

export default function PlannerTools() {
  const liveSol = useSolPrice();
  const [solOverride, setSolOverride] = useState("");
  const solPrice = num(solOverride, liveSol);

  const [lpSol, setLpSol] = useState("10");
  const [lpPct, setLpPct] = useState("80");
  const [supply, setSupply] = useState("1000000000");
  const [poolUsd, setPoolUsd] = useState("15000");
  const [buyUsd, setBuyUsd] = useState("1000");
  const [dropCount, setDropCount] = useState("250");
  const [verified, setVerified] = useState(false);
  const [withPool, setWithPool] = useState(true);

  // 17. LP simulator
  const sup = Math.max(1, num(supply, 1e9));
  const lpTokens = (sup * Math.min(100, Math.max(0, num(lpPct, 80)))) / 100;
  const startPrice = lpTokens > 0 ? (num(lpSol) * solPrice) / lpTokens : 0;
  const startMcap = startPrice * sup;

  // 18. Constant-product price impact: price moves by ((x + dx) / x)^2 where x is the SOL side
  const quote = Math.max(1, num(poolUsd, 15000) / 2);
  const buy = Math.max(0, num(buyUsd));
  const impact = (Math.pow((quote + buy) / quote, 2) - 1) * 100;
  const tokensShare = (buy / (quote + buy)) * 50; // % of the pool's token side received

  // 19. Airdrop budget: worst case every recipient needs a new token account
  const recipients = Math.max(1, Math.round(num(dropCount, 1)));
  const txCount = Math.ceil(recipients / 5);
  const dropSol = recipients * 0.00203928 + txCount * (0.000005 + 0.00003);

  // 21. Launch budget
  const coinSol = COIN_SOL.fee + COIN_SOL.rent + (verified ? 0.01 : 0);
  const poolSol = withPool ? POOL_SOL.liquidity + POOL_SOL.fee + POOL_SOL.rent : 0;
  const totalSol = coinSol + poolSol;

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3 flex flex-wrap items-center gap-2">
        <span className="text-emerald-200/70">SOL price:</span>
        <b className="text-white">{liveSol ? usd(liveSol) : "loading..."}</b>
        <span className="text-emerald-200/50">(live)</span>
        <input
          value={solOverride}
          onChange={(e) => setSolOverride(e.target.value)}
          placeholder="Try another price ($)"
          inputMode="decimal"
          className="ml-auto w-40 bg-[#040a07] border border-emerald-900/70 rounded-lg px-2 py-1 text-white outline-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <McapHealthTools />

        <ToolCard n={17} icon={Droplets} title="Initial LP & Market Cap Simulator" desc="Starting price and market cap from the SOL and tokens you put in the pool.">
          <div className="grid grid-cols-3 gap-1.5">
            <Field label="SOL in pool" inputMode="decimal" value={lpSol} onChange={(e) => setLpSol(e.target.value)} />
            <Field label="% of supply" inputMode="decimal" value={lpPct} onChange={(e) => setLpPct(e.target.value)} />
            <Field label="Total supply" inputMode="numeric" value={supply} onChange={(e) => setSupply(e.target.value)} />
          </div>
          <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-0.5">
            <p>Start price: <b className="text-emerald-400">{solPrice ? tiny(startPrice) : "—"}</b></p>
            <p>Starting market cap: <b className="text-white">{solPrice ? usd(startMcap, 0) : "—"}</b></p>
          </div>
        </ToolCard>

        <ToolCard n={18} icon={Activity} iconCls="text-yellow-400" title="Price Impact Calculator" desc="How far one buy moves the price in a constant-product pool (Meteora, Raydium, PumpSwap).">
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="Total pool liquidity ($)" inputMode="decimal" value={poolUsd} onChange={(e) => setPoolUsd(e.target.value)} />
            <Field label="Buy size ($)" inputMode="decimal" value={buyUsd} onChange={(e) => setBuyUsd(e.target.value)} />
          </div>
          <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-0.5">
            <p>Price moves up: <b className={impact > 10 ? "text-red-400" : "text-emerald-400"}>+{impact.toFixed(2)}%</b></p>
            <p className="text-emerald-200/60">The buyer takes {tokensShare.toFixed(2)}% of the pool's tokens (before fees).</p>
          </div>
        </ToolCard>

        <ToolCard n={19} icon={Fuel} title="Airdrop Cost Planner" desc="SOL needed to airdrop with tool 6, assuming every wallet needs a new token account.">
          <Field label="Recipient wallets" inputMode="numeric" value={dropCount} onChange={(e) => setDropCount(e.target.value)} />
          <div className="bg-[#040a07] rounded-lg p-2 text-[11px]">
            <p>Up to <b className="text-yellow-300">{dropSol.toFixed(4)} SOL</b>{solPrice ? ` (${usd(dropSol * solPrice)})` : ""} in {txCount} transactions</p>
            <p className="text-emerald-200/60">Wallets that already hold the token cost almost nothing.</p>
          </div>
        </ToolCard>

        <ToolCard n={20} icon={PieChart} title="Supply Allocation Planner" desc="How your supply splits between the pool and your wallet.">
          <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-1">
            <p>• Liquidity pool (locked): <b className="text-emerald-400">{lpTokens.toLocaleString("en-US")} ({num(lpPct, 80)}%)</b></p>
            <p>• Your wallet / marketing: <b className="text-white">{(sup - lpTokens).toLocaleString("en-US")} ({Math.max(0, 100 - num(lpPct, 80))}%)</b></p>
          </div>
          <p className="text-[10px] text-emerald-200/50">Uses the supply and % from tool 17.</p>
        </ToolCard>

        <ToolCard n={21} icon={DollarSign} title="Total Launch Budget" desc="Exact SOL to create a coin and its Meteora pool on pump.royal.">
          <div className="flex flex-wrap gap-3 text-[11px]">
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> Royal Verified (+0.01)</label>
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={withPool} onChange={(e) => setWithPool(e.target.checked)} /> Meteora pool</label>
          </div>
          <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-0.5">
            <p>• Create coin: <b className="text-white">~{coinSol.toFixed(4)} SOL</b></p>
            {withPool && <p>• Meteora pool (incl. 0.01 SOL liquidity): <b className="text-white">~{poolSol.toFixed(4)} SOL</b></p>}
            <p>• Total: <b className="text-yellow-300">~{totalSol.toFixed(4)} SOL</b>{solPrice ? ` (${usd(totalSol * solPrice)})` : ""}</p>
            <p className="text-emerald-200/60">Keep ~0.01 SOL extra for network fees.</p>
          </div>
        </ToolCard>
      </div>
    </div>
  );
}
