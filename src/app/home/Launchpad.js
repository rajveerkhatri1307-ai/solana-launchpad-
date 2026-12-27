"use client";

// Home → Launchpad: everything about launching a coin here, from the launch rules in the code (curveFacts.js) and
// what is on-chain right now: whether launches are open (/api/curve), the coins launched here with their real curve
// progress and market cap (/api/curve?all=1), and King of the Hill (/api/king-throne). Calculators only do arithmetic
// on the figures the visitor types; nothing here is a forecast.
import React, { useMemo, useState } from "react";
import { Rocket, Wand2, Crown, Coins, Lock, PieChart, Calculator, ShieldCheck, Users, Send, ChevronRight, CheckCircle2, Clock, Wallet, Globe } from "lucide-react";
import TokenLogo from "../TokenLogo";
import { useUsdInr } from "../fx";
import {
  CURVE_SUPPLY, START_MCAP_USD, GRADUATION_MCAP_USD, TREASURY_SHARE_PCT, CREATOR_SHARE_PCT, TRADE_FEE_PCT, CREATOR_FEE_SPLIT_PCT,
  LAUNCH_FEE_SOL, GRADUATION_FEE_PCT, MIN_FIRST_BUY_USD, ACCOUNT_COSTS_SOL,
} from "../curveFacts";
import { money, rupees, ago, useFeed, openSection } from "./kit";

// Meteora keeps 20% of the curve's trading fee; the rest is split creator / CreateCrypto
const METEORA_CUT = 0.2;
const CREATOR_RATE = (TRADE_FEE_PCT / 100) * (1 - METEORA_CUT) * (CREATOR_FEE_SPLIT_PCT / 100);

function Card({ icon: Icon, title, note, children, className = "" }) {
  return (
    <section className={`rounded-2xl border border-emerald-900/60 bg-[#06100b] p-4 min-w-0 ${className}`}>
      <header className="flex items-start gap-2.5 mb-3">
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/25 shrink-0">
          <Icon className="w-4 h-4 text-emerald-300" />
        </span>
        <span className="min-w-0">
          <span className="block font-black text-white text-[15px] leading-tight">{title}</span>
          {note && <span className="block mt-0.5 text-[11.5px] text-emerald-200/50 leading-snug">{note}</span>}
        </span>
      </header>
      {children}
    </section>
  );
}

function Field({ label, value, onChange, prefix = "$", min = 0, step = 1 }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-black uppercase tracking-wide text-emerald-200/50 mb-1">{label}</span>
      <span className="flex items-center rounded-xl border border-emerald-900/70 focus-within:border-emerald-400/70 bg-[#040b07] px-3">
        <span className="text-emerald-200/60 text-[14px] font-bold">{prefix}</span>
        <input
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent py-2 pl-1.5 text-[15px] font-black text-white outline-none"
        />
      </span>
    </label>
  );
}

const SORTS = [
  ["new", "Newest"],
  ["near", "Closest to graduating"],
  ["big", "Biggest"],
];

export default function HomeLaunchpad({ onOpenCreate, onOpenLogo, onChart }) {
  const rate = useUsdInr();
  const status = useFeed("/api/curve", 120000, 0);
  const all = useFeed("/api/curve?all=1", 60000, 300);
  const king = useFeed("/api/king-throne", 60000, 600);
  const solUsd = Number(all?.solUsd || status?.solUsd) || 0;
  const open = Boolean(status?.config || all?.config);

  const [buy, setBuy] = useState(String(MIN_FIRST_BUY_USD));
  const [daily, setDaily] = useState("5000");
  const [sort, setSort] = useState("new");

  const buyUsd = Math.max(MIN_FIRST_BUY_USD, Number(buy) || 0);
  const totalSol = solUsd > 0 ? LAUNCH_FEE_SOL + ACCOUNT_COSTS_SOL + buyUsd / solUsd : null;
  const earnDay = Math.max(0, Number(daily) || 0) * CREATOR_RATE;

  const coins = useMemo(() => {
    const list = Array.isArray(all?.coins) ? all.coins.slice() : [];
    if (sort === "near") list.sort((a, b) => (b.graduated ? -1 : b.progress || 0) - (a.graduated ? -1 : a.progress || 0));
    else if (sort === "big") list.sort((a, b) => (b.mcapSol || 0) - (a.mcapSol || 0));
    else list.sort((a, b) => (b.launchedAt || 0) - (a.launchedAt || 0));
    return list.slice(0, 60);
  }, [all, sort]);

  const openCoin = (c) =>
    onChart?.({
      chainId: "solana",
      baseToken: { address: c.mint, symbol: c.symbol || "", name: c.name || c.symbol || "" },
      info: { imageUrl: c.image || "" },
      priceUsd: solUsd > 0 && c.priceSol > 0 ? c.priceSol * solUsd : 0,
      marketCap: solUsd > 0 && c.mcapSol > 0 ? c.mcapSol * solUsd : 0,
      liquidity: { usd: solUsd > 0 ? (c.liquiditySol || 0) * solUsd * 2 : 0 },
      onCurve: !c.graduated,
      priceChange: {},
      volume: {},
    });

  const k = king?.king;
  return (
    <div className="space-y-3">
      {/* ---------- top ---------- */}
      <section className="rounded-2xl border border-emerald-800/60 bg-gradient-to-br from-[#08170f] via-[#06100b] to-[#050b08] p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          <div className="flex-1 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black border ${
                open ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300" : "border-yellow-500/40 bg-yellow-500/10 text-yellow-200"
              }`}
            >
              {open ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
              {status || all ? (open ? "Launches are open" : "Launches are being set up") : "Checking launch status…"}
            </span>
            <h1 className="mt-2 font-black text-white text-[24px] sm:text-[32px] leading-tight">Launch your own coin</h1>
            <p className="mt-1 text-[13px] text-emerald-100/65 max-w-2xl leading-relaxed">
              A {CURVE_SUPPLY.toLocaleString("en-US")} supply Solana coin on a Meteora bonding curve. No mint authority, no presale, liquidity
              locked forever. You keep earning from every trade.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button type="button" onClick={onOpenCreate} className="inline-flex items-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-black font-black text-[14px] px-5 py-3 rounded-xl">
              <Rocket className="w-4 h-4" /> Launch a coin
            </button>
            <button type="button" onClick={onOpenLogo} className="inline-flex items-center gap-2 border border-emerald-500/40 hover:bg-emerald-500/10 text-emerald-100 font-black text-[14px] px-5 py-3 rounded-xl">
              <Wand2 className="w-4 h-4 text-emerald-300" /> Make a logo with AI
            </button>
          </div>
        </div>
        {/* the coin's road, at the real settings */}
        <ol className="mt-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
          {[
            ["Launch", `Starts at about $${START_MCAP_USD.toLocaleString("en-US")} market cap`],
            ["On the curve", "Every buy moves the price up, every sell down"],
            ["Graduation", `At about $${GRADUATION_MCAP_USD.toLocaleString("en-US")} market cap`],
            ["Locked pool", "Moves to a Meteora pool, liquidity locked forever"],
          ].map(([t, s], i) => (
            <li key={t} className="relative rounded-xl border border-emerald-900/50 bg-[#040b07] px-3 py-2.5">
              <span className="flex items-center gap-2 text-[12.5px] font-black text-white">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-400/90 text-black text-[11px]">{i + 1}</span>
                {t}
              </span>
              <span className="block mt-1 text-[11px] text-emerald-200/55 leading-snug">{s}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-3 lg:grid-cols-3">
        {/* ---------- cost ---------- */}
        <Card icon={Calculator} title="What a launch costs" note="Your first buy is yours: you get the coins for it">
          <Field label="Your first buy (at least $1)" value={buy} onChange={setBuy} min={MIN_FIRST_BUY_USD} />
          <dl className="mt-3 space-y-1.5 text-[12.5px]">
            <div className="flex justify-between">
              <dt className="text-emerald-200/60">Launch fee</dt>
              <dd className="font-mono text-white">{LAUNCH_FEE_SOL} SOL</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-emerald-200/60">Solana account costs</dt>
              <dd className="font-mono text-white">~{ACCOUNT_COSTS_SOL} SOL</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-emerald-200/60">First buy</dt>
              <dd className="font-mono text-white">{solUsd > 0 ? `${(buyUsd / solUsd).toFixed(4)} SOL` : `$${buyUsd}`}</dd>
            </div>
            <div className="flex justify-between border-t border-emerald-900/50 pt-1.5">
              <dt className="font-black text-white">Total</dt>
              <dd className="font-mono font-black text-emerald-300 text-right">
                {totalSol ? `≈${totalSol.toFixed(4)} SOL` : "—"}
                {totalSol && solUsd > 0 && rupees(totalSol * solUsd) && <span className="block text-[11px] text-emerald-200/55">{rupees(totalSol * solUsd)}</span>}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[10.5px] text-emerald-200/40">At today&apos;s SOL price{solUsd > 0 ? ` of $${solUsd.toFixed(2)}` : ""}. Solana network fees are a tiny part of a cent.</p>
        </Card>

        {/* ---------- who gets what ---------- */}
        <Card icon={PieChart} title="Who owns the coins" note="Set in the launch settings, the same for every coin">
          <div className="flex h-4 rounded-full overflow-hidden gap-[2px] bg-[#040b07]">
            <span className="h-full bg-emerald-400" style={{ width: "58%" }} title="Sold on the curve" />
            <span className="h-full bg-teal-300" style={{ width: "32%" }} title="Added to the pool at graduation" />
            <span className="h-full bg-yellow-300" style={{ width: `${CREATOR_SHARE_PCT}%` }} title="Creator" />
            <span className="h-full bg-purple-300" style={{ width: `${TREASURY_SHARE_PCT}%` }} title="CreateCrypto" />
          </div>
          <ul className="mt-3 space-y-1.5 text-[12.5px]">
            {[
              ["bg-emerald-400", "Sold on the curve", "about 58%"],
              ["bg-teal-300", "Goes into the locked pool at graduation", "about 32%"],
              ["bg-yellow-300", "You, the creator: locked, released at graduation", `${CREATOR_SHARE_PCT}%`],
              ["bg-purple-300", "CreateCrypto, only after graduation", `${TREASURY_SHARE_PCT}%`],
            ].map(([c, t, v]) => (
              <li key={t} className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${c}`} />
                <span className="flex-1 text-emerald-100/70">{t}</span>
                <span className="font-mono font-black text-white">{v}</span>
              </li>
            ))}
          </ul>
        </Card>

        {/* ---------- creator earnings ---------- */}
        <Card icon={Coins} title="What you earn" note="Arithmetic on the trading you type, not a promise">
          <Field label="If your coin trades this much a day" value={daily} onChange={setDaily} step={100} />
          <div className="mt-3 rounded-xl border border-emerald-800/50 bg-[#040b07] p-3">
            <p className="text-[11px] text-emerald-200/55">You would earn about</p>
            <p className="font-black text-emerald-300 text-[22px] leading-tight">
              {money(earnDay)} <span className="text-[12px] text-emerald-200/55">a day</span>
            </p>
            {rupees(earnDay) && <p className="text-[11.5px] text-emerald-200/55">{rupees(earnDay)} a day · {rupees(earnDay * 30)} in 30 days</p>}
          </div>
          <p className="mt-2 text-[11px] text-emerald-200/50 leading-snug">
            Every trade pays a {TRADE_FEE_PCT}% fee. Meteora keeps 20% of it; the rest is split {CREATOR_FEE_SPLIT_PCT}/{100 - CREATOR_FEE_SPLIT_PCT}
            {" "}between you and CreateCrypto. After graduation you also get half of the pool&apos;s fees, and your {CREATOR_SHARE_PCT}% of the coin.
          </p>
        </Card>
      </div>

      {/* ---------- coins launched here ---------- */}
      <Card icon={Rocket} title="Coins launched on CreateCrypto" note="Real curve progress and market cap, read on-chain">
        <div className="flex gap-1 mb-2 overflow-x-auto no-scrollbar">
          {SORTS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSort(id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[12px] font-black ${sort === id ? "bg-emerald-400 text-black" : "border border-emerald-900/70 text-emerald-100/70 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {coins.length ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {coins.map((c) => {
              const mc = solUsd > 0 && c.mcapSol > 0 ? c.mcapSol * solUsd : null;
              const p = Math.round((c.progress || 0) * 100);
              return (
                <button key={c.mint} type="button" onClick={() => openCoin(c)} className="flex items-center gap-3 rounded-xl border border-emerald-900/50 hover:border-emerald-500/50 bg-[#040b07] p-2.5 text-left min-w-0">
                  <TokenLogo src={c.image} mint={c.mint} symbol={c.symbol} sizeClass="w-10 h-10 rounded-xl text-[10px] shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="font-black text-white text-[13px] truncate">{c.symbol || c.mint.slice(0, 4)}</span>
                      {c.graduated && <span className="shrink-0 text-[9.5px] font-black px-1.5 py-0.5 rounded bg-emerald-400/15 text-emerald-300">Graduated</span>}
                    </span>
                    <span className="block text-[10.5px] text-emerald-200/50 truncate">{c.name || ""}{mc ? ` · MC ${money(mc)}` : ""}</span>
                    {!c.graduated && (
                      <span className="mt-1 flex items-center gap-1.5">
                        <span className="flex-1 h-1.5 rounded-full bg-emerald-950 overflow-hidden">
                          <span className="block h-full bg-emerald-400 rounded-full" style={{ width: `${Math.max(2, p)}%` }} />
                        </span>
                        <span className="text-[10px] font-black text-emerald-200/60">{p}%</span>
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-emerald-800/60 p-6 text-center">
            <p className="font-black text-white text-[14px]">{all ? "No coin has been launched here yet" : "Reading the coins launched here…"}</p>
            {all && (
              <p className="mt-1 text-[12px] text-emerald-200/55">
                {open ? "Be the first: yours would show here with its live curve progress." : "Launches open as soon as the launch settings are created on-chain."}
              </p>
            )}
            {all && open && (
              <button type="button" onClick={onOpenCreate} className="mt-3 inline-flex items-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-black font-black text-[13px] px-4 py-2 rounded-xl">
                <Rocket className="w-4 h-4" /> Launch the first coin
              </button>
            )}
          </div>
        )}
      </Card>

      <div className="grid gap-3 lg:grid-cols-3">
        {/* ---------- King of the Hill ---------- */}
        <Card icon={Crown} title="King of the Hill" note={`${king?.priceSol || 1} SOL puts your coin on the top banner for 24 hours`}>
          {k ? (
            <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/[0.05] p-3">
              <p className="text-[11px] font-black text-yellow-200/80 uppercase tracking-wide">King right now</p>
              <p className="mt-0.5 font-black text-white text-[15px]">{k.coin?.symbol || k.coin?.baseToken?.symbol || k.mint.slice(0, 6)}</p>
              {k.expiresAt && <p className="text-[11px] text-yellow-100/60">Until {new Date(k.expiresAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>}
            </div>
          ) : (
            <p className="text-[12.5px] text-emerald-100/70">{king ? "The throne is free right now: the banner shows the day's top gainer." : "Checking the throne…"}</p>
          )}
          {king?.queue?.length > 0 && <p className="mt-2 text-[11.5px] text-emerald-200/55">{king.queue.length} more coin{king.queue.length > 1 ? "s" : ""} waiting in line, 24 hours each.</p>}
          <p className="mt-2 text-[11.5px] text-emerald-200/55 leading-snug">Tick &quot;King of the Hill&quot; in the launch form to claim it in the same transaction, or crown a coin you launched later from My Coins. The coin must pass the scam check.</p>
        </Card>

        {/* ---------- after the launch ---------- */}
        <Card icon={Users} title="After you launch" note="Tools for creators, all free">
          <ul className="space-y-2 text-[12.5px]">
            {[
              [Globe, "Your coin's own website", "createcrypto.in/site/your-ticker, made at launch: your logo as an animated video, live price, Buy button"],
              [Wallet, "Claim everything", "Your trading fees, pool fees and your 5% in one approval, on My Coins"],
              [Users, "Get your first 10 buyers", "A step-by-step kit on your coin's page until it graduates"],
              [Send, "Share kit", "A picture with your coin's real market cap for WhatsApp, Telegram and X"],
            ].map(([Icon, t, s]) => (
              <li key={t} className="flex gap-2">
                <Icon className="w-4 h-4 mt-0.5 text-emerald-300 shrink-0" />
                <span>
                  <span className="block font-black text-white">{t}</span>
                  <span className="block text-[11.5px] text-emerald-200/55 leading-snug">{s}</span>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => openSection("portfolio")} className="mt-3 inline-flex items-center gap-1 text-[12px] font-black text-emerald-300 hover:text-emerald-200">
            Open My Coins <ChevronRight className="w-4 h-4" />
          </button>
        </Card>

        {/* ---------- the rules ---------- */}
        <Card icon={ShieldCheck} title="Fair for every buyer" note="Rules no creator can change">
          <ul className="space-y-1.5 text-[12.5px] text-emerald-100/75">
            {[
              [Lock, `Fixed supply of ${CURVE_SUPPLY.toLocaleString("en-US")}: nobody can make more`],
              [Lock, "No freeze authority: nobody can lock your coins"],
              [Lock, "Liquidity locked forever after graduation"],
              [Clock, `The creator's ${CREATOR_SHARE_PCT}% stays locked until graduation`],
              [Coins, `A ${GRADUATION_FEE_PCT}% graduation fee, nothing hidden`],
            ].map(([Icon, t]) => (
              <li key={t} className="flex gap-2">
                <Icon className="w-3.5 h-3.5 mt-0.5 text-emerald-300 shrink-0" />
                {t}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {status?.feeBot?.last?.at && <p className="text-center text-[10.5px] text-emerald-200/35">Launch settings checked {ago(status.feeBot.last.at)}</p>}
    </div>
  );
}
