"use client";

import React, { useMemo, useState } from "react";
import { Calculator, Rocket, GraduationCap, TrendingUp, Coins, Wallet, Info } from "lucide-react";
import FaqAndWhySection from "./FaqAndWhySection";
import { useSolPrice } from "./tools/ui";
import { makeCurve, FEE_SHARE_EACH, LAUNCH_RENT_SOL, SHARES } from "./curveSim";
import { MIN_FIRST_BUY_USD, TRADE_FEE_PCT } from "./curveSettings";

const usd = (n, d = 2) => (Number.isFinite(n) ? "$" + n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: n !== 0 && Math.abs(n) < 10 ? Math.min(d, 2) : 0 }) : "—");
const num = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d }) : "—");
const sol = (n, d = 3) => (Number.isFinite(n) ? `${n.toLocaleString("en-US", { maximumFractionDigits: d })} SOL` : "—");

function Card({ icon: Icon, title, sub, children }) {
  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
      <div>
        <h2 className="font-black text-sm text-white flex items-center gap-1.5">
          <Icon className="w-4 h-4 text-emerald-400" /> {title}
        </h2>
        {sub && <p className="text-[11px] text-emerald-200/60 mt-0.5">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function Input({ label, value, onChange, step = "any", suffix }) {
  return (
    <label className="block">
      <span className="text-[10px] text-emerald-200/60">{label}</span>
      <div className="mt-1 flex items-center bg-[#040a07] border border-emerald-900/70 rounded-xl focus-within:border-emerald-500/70">
        <input type="number" min="0" step={step} value={value} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent px-2.5 py-2 text-white font-bold outline-none" />
        {suffix && <span className="pr-2.5 text-[10px] text-emerald-200/50 font-bold">{suffix}</span>}
      </div>
    </label>
  );
}

function Stat({ label, value, tone = "text-white", note }) {
  return (
    <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5">
      <span className="text-[10px] text-emerald-200/50 block">{label}</span>
      <b className={`text-sm ${tone}`}>{value}</b>
      {note && <span className="text-[10px] text-emerald-200/40 block">{note}</span>}
    </div>
  );
}

function Bar({ pct }) {
  return (
    <div className="h-2 rounded-full bg-emerald-950 overflow-hidden">
      <div className="h-full bg-gradient-to-r from-emerald-500 to-yellow-400 transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, pct * 100))}%` }} />
    </div>
  );
}

// 1. Launch & curve simulator: creator's first buy + other buyers, up to graduation.
function LaunchSim({ c }) {
  const [firstBuy, setFirstBuy] = useState(String(MIN_FIRST_BUY_USD));
  const [othersPct, setOthersPct] = useState(40);
  const firstUsd = Math.max(Number(firstBuy) || 0, MIN_FIRST_BUY_USD);
  const r = useMemo(() => {
    const first = c.buy(0, firstUsd / c.solUsd);
    const othersNet = (c.raise - first.after.sol) * (othersPct / 100);
    const state = c.at(first.after.sol + othersNet);
    const volume = state.sol / (1 - TRADE_FEE_PCT / 100);
    const cost = LAUNCH_RENT_SOL + SHARES.launchFee + firstUsd / c.solUsd;
    const share = (1e9 * SHARES.creator) / 100;
    return { first, state, volume, cost, shareAtGrad: c.sellInPool(c.gradMcap, share) * c.solUsd, firstAtGrad: (first.tokens / 1e9) * c.gradMcap };
  }, [c, firstUsd, othersPct]);
  const graduated = r.state.progress >= 0.9999;
  return (
    <Card icon={Rocket} title="Launch Simulator" sub="Launch a coin on the bonding curve and watch it fill up to graduation. Exact figures from the live curve settings.">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Input label={`Your first buy (min $${MIN_FIRST_BUY_USD})`} value={firstBuy} onChange={setFirstBuy} suffix="USD" />
        <label className="block">
          <span className="text-[10px] text-emerald-200/60">Buying by other people: {othersPct}% of the way to graduation</span>
          <input type="range" min="0" max="100" value={othersPct} onChange={(e) => setOthersPct(Number(e.target.value))} className="w-full mt-3 accent-emerald-500" />
        </label>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between text-[10px] text-emerald-200/60">
          <span>Start {usd(c.startMcap, 0)}</span>
          <span className="text-white font-bold">{graduated ? "🎓 Graduated!" : `${(r.state.progress * 100).toFixed(1)}% to graduation`}</span>
          <span>Graduates {usd(c.gradMcap, 0)}</span>
        </div>
        <Bar pct={r.state.progress} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label="Total to launch" value={sol(r.cost, 4)} note={`${usd(r.cost * c.solUsd)} incl. first buy`} />
        <Stat label="Your first buy gets" value={`${num(r.first.tokens)} tokens`} note={`${((r.first.tokens / 1e9) * 100).toFixed(3)}% of supply`} />
        <Stat label="Market cap now" value={usd(r.state.mcap, 0)} tone="text-emerald-400" note={`${sol(r.state.sol, 2)} raised`} />
        <Stat label="Your trading fees so far" value={usd(r.volume * FEE_SHARE_EACH * c.solUsd)} tone="text-yellow-400" note="half of the 1% fee, after Meteora" />
      </div>
      <div className={`rounded-xl border p-3 text-[11px] leading-relaxed ${graduated ? "border-yellow-500/40 bg-yellow-500/5 text-yellow-100/90" : "border-emerald-900/60 bg-[#040a07] text-emerald-100/75"}`}>
        At graduation ({sol(c.raise, 2)} raised) the coin moves into a permanently locked Meteora pool and you receive a free <b>{SHARES.creator}% ({num(1e9 * SHARES.creator / 100)} tokens)</b>, worth about{" "}
        <b>{usd((SHARES.creator / 100) * c.gradMcap, 0)}</b> (≈ {usd(r.shareAtGrad, 0)} if sold all at once). Your first buy is then worth ≈ {usd(r.firstAtGrad)}. After that you keep half of the pool&apos;s trading fees for as long as it trades.
      </div>
    </Card>
  );
}

// 2. Buy on the curve: tokens and price impact for a buy at any point before graduation.
function CurveBuySim({ c }) {
  const [buy, setBuy] = useState("0.5");
  const [progress, setProgress] = useState(20);
  const r = useMemo(() => c.buy(c.raise * (progress / 100), Number(buy) || 0), [c, buy, progress]);
  const impact = r.before.mcap > 0 ? (r.after.mcap / r.before.mcap - 1) * 100 : 0;
  const avgPrice = r.tokens > 0 ? ((Number(buy) || 0) * c.solUsd) / r.tokens : NaN;
  return (
    <Card icon={Coins} title="Buy on the Curve" sub="How many tokens a buy gets and how far it moves the price, at any point before graduation.">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Input label="Buy amount" value={buy} onChange={setBuy} suffix="SOL" />
        <label className="block">
          <span className="text-[10px] text-emerald-200/60">Coin is {progress}% of the way to graduation</span>
          <input type="range" min="0" max="99" value={progress} onChange={(e) => setProgress(Number(e.target.value))} className="w-full mt-3 accent-emerald-500" />
        </label>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label="You get" value={`${num(r.tokens)} tokens`} note={`${((r.tokens / 1e9) * 100).toFixed(3)}% of supply`} />
        <Stat label="Average price" value={Number.isFinite(avgPrice) ? `$${avgPrice.toExponential(3)}` : "—"} note="per token, incl. 1% fee" />
        <Stat label="Price impact" value={`+${impact.toFixed(2)}%`} tone={impact > 5 ? "text-yellow-400" : "text-emerald-400"} />
        <Stat label="Market cap after" value={usd(r.after.mcap, 0)} note={r.after.progress >= 0.9999 ? "graduates!" : `${(r.after.progress * 100).toFixed(1)}% to graduation`} />
      </div>
      {r.filled && <p className="text-[10px] text-yellow-300/80">This buy is bigger than what&apos;s left on the curve; only the part up to graduation fills.</p>}
    </Card>
  );
}

// 3. After graduation: money needed to reach a market cap, and what a share sells for there.
function GraduatedSim({ c }) {
  const [target, setTarget] = useState("18000");
  const [hold, setHold] = useState(String(SHARES.creator));
  const t = Math.max(Number(target) || 0, c.gradMcap);
  const poolSol = c.poolSolFor(t);
  const tokens = (Math.min(Number(hold) || 0, 100) / 100) * 1e9;
  const paper = (tokens / 1e9) * t;
  const real = c.sellInPool(t, tokens) * c.solUsd;
  return (
    <Card icon={GraduationCap} title="After Graduation: Path to a Market Cap" sub="Graduated coins trade in a locked Meteora pool. See how much net buying a target market cap needs, and what a holding sells for there.">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Input label="Target market cap" value={target} onChange={setTarget} suffix="USD" />
        <Input label="Your holding (% of supply)" value={hold} onChange={setHold} suffix="%" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[5000, 18000, 50000, 100000, 1000000].map((v) => (
          <button key={v} type="button" onClick={() => setTarget(String(v))} className="px-2 py-1 rounded-lg border border-emerald-900/70 text-[10px] font-bold text-emerald-300 hover:bg-emerald-950/40">
            {usd(v, 0)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label="Pool must hold" value={sol(poolSol, 2)} note={usd(poolSol * c.solUsd, 0)} />
        <Stat label="Net buying after graduation" value={sol(poolSol - c.poolSol, 2)} tone="text-emerald-400" note={usd((poolSol - c.poolSol) * c.solUsd, 0)} />
        <Stat label="Holding on paper" value={usd(paper, 0)} />
        <Stat label="If sold all at once" value={usd(real, 0)} tone="text-yellow-400" note={paper > 0 ? `${((real / paper) * 100).toFixed(0)}% of paper` : ""} />
      </div>
      <p className="text-[10px] text-emerald-200/50 flex gap-1"><Info className="w-3 h-3 shrink-0 mt-0.5" /> Net buying means buys minus sells. Real trading volume is usually several times higher, and every trade pays the pool&apos;s 1% fee.</p>
    </Card>
  );
}

// 4. Creator earnings from trading volume.
function EarningsSim({ c }) {
  const [daily, setDaily] = useState("5000");
  const [days, setDays] = useState("30");
  const vol = (Number(daily) || 0) * (Number(days) || 0);
  const fees = vol * FEE_SHARE_EACH;
  return (
    <Card icon={Wallet} title="Creator Earnings" sub="Creators keep half of every trading fee, on the curve and in the pool after graduation. Claim any time on My Coins.">
      <div className="grid grid-cols-2 gap-2.5">
        <Input label="Daily trading volume" value={daily} onChange={setDaily} suffix="USD" />
        <Input label="Days" value={days} onChange={setDays} step="1" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Per day" value={usd(Number(daily) * FEE_SHARE_EACH)} />
        <Stat label={`Over ${num(Number(days) || 0)} days`} value={usd(fees, 0)} tone="text-yellow-400" />
        <Stat label="In SOL" value={sol(fees / c.solUsd, 2)} />
      </div>
    </Card>
  );
}

// 5. Trade ROI with fees on both sides.
function RoiSim({ c }) {
  const [buySol, setBuySol] = useState("1");
  const [entryMc, setEntryMc] = useState("5000");
  const [exitMc, setExitMc] = useState("50000");
  const invested = (Number(buySol) || 0) * c.solUsd;
  const ratio = (Number(entryMc) || 0) > 0 ? (Number(exitMc) || 0) / Number(entryMc) : 0;
  const payout = invested * (1 - TRADE_FEE_PCT / 100) * ratio * (1 - TRADE_FEE_PCT / 100);
  const net = payout - invested;
  return (
    <Card icon={TrendingUp} title="Trade ROI Simulator" sub={`Live SOL price ${usd(c.solUsd)}. Includes the ${TRADE_FEE_PCT}% fee on the buy and the sell; ignores price impact.`}>
      <div className="grid grid-cols-3 gap-2.5">
        <Input label="Buy amount" value={buySol} onChange={setBuySol} suffix="SOL" />
        <Input label="Entry market cap" value={entryMc} onChange={setEntryMc} suffix="USD" />
        <Input label="Exit market cap" value={exitMc} onChange={setExitMc} suffix="USD" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Invested" value={usd(invested, 0)} />
        <Stat label={`Exit value (${ratio.toFixed(1)}x)`} value={usd(payout, 0)} tone="text-emerald-400" />
        <Stat label="Net profit" value={`${net >= 0 ? "+" : ""}${usd(net, 0)}`} tone={net >= 0 ? "text-yellow-400" : "text-red-400"} />
      </div>
    </Card>
  );
}

export default function CalculatorsTab() {
  const solUsd = useSolPrice();
  const c = useMemo(() => {
    try {
      return makeCurve(solUsd);
    } catch {
      return null;
    }
  }, [solUsd]);

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-gradient-to-br from-emerald-500/10 via-[#08130e] to-yellow-500/5 border border-emerald-800/60 rounded-2xl p-4">
        <h1 className="font-black text-base text-white flex items-center gap-2">
          <Calculator className="w-5 h-5 text-emerald-400" /> Launch &amp; Trading Simulators
        </h1>
        <p className="text-[11px] text-emerald-100/70 mt-1 leading-relaxed">
          Every number here comes from the same Meteora bonding-curve settings real launches use, priced at the live SOL rate. Plan a launch, size a buy, or see what a coin needs to hit your target.
        </p>
      </div>

      {!c ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-6 text-center text-emerald-200/60">Loading the live SOL price…</div>
      ) : (
        <>
          <LaunchSim c={c} />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <CurveBuySim c={c} />
            <GraduatedSim c={c} />
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <EarningsSim c={c} />
            <RoiSim c={c} />
          </div>
        </>
      )}

      <FaqAndWhySection />
    </div>
  );
}
