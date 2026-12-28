"use client";

// Home → Start here: crypto from zero for a visitor in India. Five steps (wallet, money in, find a coin, trade,
// track), what everything costs (the fees in the code, including the partners' own), how to stay safe, the tax
// basics and plain answers to the usual questions.
import React from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Wallet, IndianRupee, Search, ArrowLeftRight, PieChart, ShieldAlert, Landmark, HelpCircle, CheckCircle2, ChevronRight, Lock, BadgeCheck, AlertTriangle, Receipt } from "lucide-react";
import ContactEmail from "../ContactEmail";
import { UPI_ON, openUpi } from "../onmeta";
import { LAUNCH_FEE_SOL, ACCOUNT_COSTS_SOL, MIN_FIRST_BUY_USD } from "../curveFacts";
import { openTrade, openSection } from "./kit";
import { CROSS_FEE_ON } from "../siteFees";

// Partners' own fees and any site fee switched on in Hostinger (read the same way as lifi.js and derive.js)
const LIFI_SITE_PCT = CROSS_FEE_ON && process.env.NEXT_PUBLIC_LIFI_INTEGRATOR && Number(process.env.NEXT_PUBLIC_LIFI_FEE || 0) > 0 ? Number(process.env.NEXT_PUBLIC_LIFI_FEE) * 100 : 0;
const DV_SITE_PCT =
  String(process.env.NEXT_PUBLIC_DERIVE_REFERRAL || "").trim() && Number(process.env.NEXT_PUBLIC_DERIVE_FEE_PCT || 0) > 0 ? Math.min(Number(process.env.NEXT_PUBLIC_DERIVE_FEE_PCT), 5) : 0;
const pctText = (v) => `${Number(v.toFixed(3))}%`;

function Step({ n, icon: Icon, title, children, action }) {
  return (
    <li className="rounded-2xl border border-emerald-900/60 bg-[#06100b] p-4 flex flex-col min-w-0">
      <span className="flex items-center gap-2">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-400 text-black font-black text-[13px] shrink-0">{n}</span>
        <Icon className="w-4 h-4 text-emerald-300 shrink-0" />
        <span className="font-black text-white text-[14.5px] leading-tight">{title}</span>
      </span>
      <div className="mt-2 text-[12.5px] text-emerald-100/65 leading-relaxed flex-1">{children}</div>
      {action && <div className="mt-3">{action}</div>}
    </li>
  );
}

const Btn = ({ onClick, children, strong }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-black ${
      strong ? "bg-emerald-400 hover:bg-emerald-300 text-black" : "border border-emerald-500/40 text-emerald-100 hover:bg-emerald-500/10"
    }`}
  >
    {children}
  </button>
);

const FEES = [
  ["Buy or sell a Solana coin", "0%", "Jupiter finds the best price. The pool's own fee is inside the price, as on any exchange. Solana's network fee is usually under a cent."],
  ["Limit order", "0%", "Jupiter charges 0.1% when your order fills."],
  ["Big coins on other chains (BTC, ETH, BNB…)", LIFI_SITE_PCT ? pctText(LIFI_SITE_PCT) : "0%", "LI.FI, which finds the route, takes 0.25%, plus that chain's network fee."],
  ["Futures (Lighter)", "0%", "Lighter charges Standard accounts 0% to buy or sell. Deposits of at least 5 USDC; a small Lighter fee to withdraw."],
  ["Options (Derive)", DV_SITE_PCT ? `${pctText(DV_SITE_PCT)} of the premium` : "0%", "Derive's own fee: 0.01% of the value on Low fee orders, more on Instant ones."],
  ["Launch a coin", `${LAUNCH_FEE_SOL} SOL`, `Plus ~${ACCOUNT_COSTS_SOL} SOL of Solana account costs and your own first buy (at least $${MIN_FIRST_BUY_USD}).`],
  ["King of the Hill", "₹4,650, paid in SOL", "Your coin on the top banner for 24 hours."],
  ["Tools pass", "0.015 SOL", "6 months of all 123 tools, launch simulators included (0.02 SOL for a year)."],
];

const SAFE = [
  [Lock, "Never share your secret recovery phrase", "Not with anyone, not on any site, not with 'support'. CreateCrypto will never ask for it. Whoever has it owns your wallet."],
  [BadgeCheck, "Trade only coins that passed the check", "The site hides coins that can't be sold, honeypots and fake market caps. A search result marked RISKY has figures that don't add up: look twice."],
  [AlertTriangle, "Put in only what you can lose", "Small coins can fall 90% in minutes. A past rise is never a promise."],
  [AlertTriangle, "Be careful with leverage", "At 10x leverage a 10% move the wrong way takes all your margin."],
  [CheckCircle2, "Read the review screen", "It shows the exact price you will get, checked again just before you sign. Your wallet shows its own preview too."],
  [ShieldAlert, "Fake helpers", "Nobody from CreateCrypto messages you first. We answer only from the contact email below."],
];

const FAQ = [
  ["Is CreateCrypto an exchange?", "No. It is a site that never holds your money: every trade is signed in your own wallet and runs on Jupiter (spot), Lighter (futures) or Derive (options). Your coins stay in your wallet."],
  ["Are the prices real?", "Yes. Every price comes from real trades, pools or exchanges and is checked against a second source every few seconds. Nothing is estimated; a missing figure shows as —."],
  ["Why can't I find a coin?", "If it failed the scam check (it can't be sold, the creator can still make more, a few wallets hold most of it…) it is hidden everywhere on the site, search too. Opened by its link, its page shows a red banner and only lets you sell."],
  ["Do I need ETH for futures?", "No. Send USDC on Base or Arbitrum from your exchange straight to your Lighter deposit address; withdrawals can go straight back to your exchange."],
  ["Which wallet should I use?", "For Solana coins: Phantom, Solflare or Backpack. For futures and options: an Ethereum wallet such as MetaMask, Rabby or Trust Wallet."],
  ["What if a trade fails?", "Every trade is test-run on Solana before your wallet is asked, so a trade that would fail stops first. If one is sent and doesn't land, nothing leaves your wallet but the tiny network fee."],
];

export default function HomeStart() {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const addr = publicKey?.toBase58?.() || "";
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-emerald-800/60 bg-gradient-to-br from-[#08170f] via-[#06100b] to-[#050b08] p-4 sm:p-5">
        <h1 className="font-black text-white text-[24px] sm:text-[30px] leading-tight">New to crypto? Start here</h1>
        <p className="mt-1 text-[13px] text-emerald-100/65 max-w-3xl leading-relaxed">
          Five steps from nothing to your first trade, in plain words. Your money always stays in your own wallet: CreateCrypto can show you
          prices and build the trade, only you can sign it.
        </p>
      </section>

      <ol className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        <Step
          n="1"
          icon={Wallet}
          title="Get a wallet"
          action={
            addr ? (
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-black text-emerald-300">
                <CheckCircle2 className="w-4 h-4" /> Connected: {addr.slice(0, 4)}…{addr.slice(-4)}
              </span>
            ) : (
              <Btn strong onClick={() => setVisible(true)}>
                <Wallet className="w-4 h-4" /> Connect a wallet
              </Btn>
            )
          }
        >
          Install Phantom or Solflare on your phone or as a browser extension. Write the secret recovery phrase on paper and keep it safe:
          it is the only way back into your wallet.
        </Step>
        <Step
          n="2"
          icon={IndianRupee}
          title="Add money"
          action={
            UPI_ON ? (
              <Btn strong onClick={() => openUpi({})}>
                <IndianRupee className="w-4 h-4" /> Add money with UPI
              </Btn>
            ) : null
          }
        >
          {UPI_ON
            ? "Pay with UPI here and SOL arrives in your wallet. Or buy SOL or USDC on an Indian exchange you already use and send it to your wallet's address."
            : "Buy SOL (or USDC) on an Indian exchange you already use, such as CoinDCX or WazirX, and withdraw it to your wallet's Solana address. Send a small test amount first."}
        </Step>
        <Step n="3" icon={Search} title="Find a coin" action={<Btn onClick={() => openTrade("spot")}>Browse coins <ChevronRight className="w-4 h-4" /></Btn>}>
          Every coin listed here passed the scam check. Open any coin to see its real chart, who holds it, its safety answer and its live
          trades before you decide.
        </Step>
        <Step n="4" icon={ArrowLeftRight} title="Buy and sell" action={<Btn onClick={() => openTrade("spot")}>Open Spot <ChevronRight className="w-4 h-4" /></Btn>}>
          Type an amount, check the review screen (the exact price, checked again right before you sign) and approve it in your wallet. No
          brokerage from us on Solana coins.
        </Step>
        <Step n="5" icon={PieChart} title="Track it" action={<Btn onClick={() => openSection("portfolio")}>My Coins <ChevronRight className="w-4 h-4" /></Btn>}>
          My Coins shows everything your wallet holds in ₹ and $, with your profit and loss. Set price alerts on any coin&apos;s page.
        </Step>
      </ol>

      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <section className="rounded-2xl border border-emerald-900/60 bg-[#06100b] p-4 min-w-0">
          <h2 className="flex items-center gap-2 font-black text-white text-[16px]">
            <Receipt className="w-4 h-4 text-emerald-300" /> What everything costs
          </h2>
          <p className="mt-0.5 text-[11.5px] text-emerald-200/50">The &quot;CreateCrypto&quot; column is our fee; partners&apos; own fees are in the note.</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[520px] text-[12.5px]">
              <thead>
                <tr className="text-left text-[10.5px] uppercase tracking-wide text-emerald-200/45">
                  <th className="py-1.5 pr-3 font-black">What</th>
                  <th className="py-1.5 pr-3 font-black">CreateCrypto</th>
                  <th className="py-1.5 font-black">Note</th>
                </tr>
              </thead>
              <tbody>
                {FEES.map(([what, ours, note]) => (
                  <tr key={what} className="border-t border-emerald-900/40 align-top">
                    <td className="py-2 pr-3 font-bold text-white">{what}</td>
                    <td className="py-2 pr-3 font-mono font-black text-emerald-300 whitespace-nowrap">{ours}</td>
                    <td className="py-2 text-emerald-100/60 leading-snug">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-red-900/40 bg-[#0d0707] p-4 min-w-0">
          <h2 className="flex items-center gap-2 font-black text-white text-[16px]">
            <ShieldAlert className="w-4 h-4 text-red-300" /> Stay safe
          </h2>
          <ul className="mt-2 space-y-2.5">
            {SAFE.map(([Icon, t, s]) => (
              <li key={t} className="flex gap-2.5">
                <Icon className="w-4 h-4 mt-0.5 text-red-300 shrink-0" />
                <span>
                  <span className="block font-black text-white text-[13px]">{t}</span>
                  <span className="block text-[12px] text-red-50/60 leading-snug">{s}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_1.35fr]">
        <section className="rounded-2xl border border-emerald-900/60 bg-[#06100b] p-4 min-w-0">
          <h2 className="flex items-center gap-2 font-black text-white text-[16px]">
            <Landmark className="w-4 h-4 text-emerald-300" /> Tax in India, the basics
          </h2>
          <ul className="mt-2 space-y-1.5 text-[12.5px] text-emerald-100/70 leading-snug list-disc pl-4">
            <li>Gains from selling crypto are taxed at a flat 30%, whatever your income.</li>
            <li>A loss on one coin can&apos;t be set off against a gain on another, or against other income.</li>
            <li>1% TDS is cut on many crypto sales and transfers.</li>
            <li>Keep a record of every buy and sell: My Coins keeps the trades you make here.</li>
          </ul>
          <p className="mt-2 text-[11px] text-emerald-200/45">General information, not tax advice. Rules change: check with your CA.</p>
        </section>

        <section className="rounded-2xl border border-emerald-900/60 bg-[#06100b] p-4 min-w-0">
          <h2 className="flex items-center gap-2 font-black text-white text-[16px]">
            <HelpCircle className="w-4 h-4 text-emerald-300" /> Questions people ask
          </h2>
          <div className="mt-1 divide-y divide-emerald-900/40">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-2">
                <summary className="cursor-pointer list-none flex items-center gap-2 font-black text-white text-[13px]">
                  <ChevronRight className="w-4 h-4 text-emerald-300 shrink-0 transition-transform group-open:rotate-90" />
                  {q}
                </summary>
                <p className="mt-1.5 pl-6 text-[12.5px] text-emerald-100/65 leading-relaxed">{a}</p>
              </details>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t border-emerald-900/40">
            <ContactEmail label="Still stuck? Write to us" />
          </div>
        </section>
      </div>
    </div>
  );
}
