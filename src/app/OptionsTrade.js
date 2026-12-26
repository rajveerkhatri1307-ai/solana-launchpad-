"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, Loader2, LogOut, Wallet, X } from "lucide-react";
import { evmWallets, evmConnect } from "./lifi";
import {
  DV_MIN_DEPOSIT,
  DV_WITHDRAW_FEE,
  cancelOptionOrder,
  depositAddress,
  depositFromWallet,
  enableTrading,
  estFee,
  ethUsdcBalance,
  forgetKey,
  instrument,
  managerFor,
  pendingDeposits,
  placeOptionOrder,
  portfolios,
  roundAmount,
  sameManagerCoins,
  savedKey,
  subaccountIds,
  ticker,
  withdrawUsdc,
  dvPlain,
  siteFeeUsd,
  DV_FEE_PCT,
} from "./derive";
import { formatUsdPrice } from "./chartHelpers";

// Options orders on Derive from the visitor's own EVM wallet: account, deposit, enable trading, order ticket,
// positions and open orders. The chain (TradeOptions.js) passes the picked option in `pick`.
const LONG = "#16c784", SHORT = "#ea3943";
const WALLET_KEY = "pr_dv_wallet_v1";
const usd = (v) => (!(Number(v) >= 0) ? "—" : `$${Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const px = (v) => (!(v > 0) ? "—" : v >= 1 ? `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : formatUsdPrice(v)); // quoted in USDC
const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[90] bg-black/70 flex items-end sm:items-center justify-center p-2" onClick={onClose}>
      <div className="w-full max-w-md bg-[#07110c] border border-emerald-800/70 rounded-2xl p-4 space-y-3 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-black text-white">{title}</p>
          <button type="button" onClick={onClose} className="text-emerald-200/60 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function OptionsTrade({ sym, pick, onClearPick, spot }) {
  const [wallets, setWallets] = useState([]);
  const [wallet, setWallet] = useState(null); // { name, provider, user }
  // remember the wallet's public address so My Coins → My portfolio can show this options account too
  useEffect(() => {
    if (!wallet?.user) return;
    try {
      const seen = JSON.parse(localStorage.getItem("pr_dv_addr_v1") || "[]").filter((a) => a !== wallet.user);
      localStorage.setItem("pr_dv_addr_v1", JSON.stringify([wallet.user, ...seen].slice(0, 3)));
    } catch {}
  }, [wallet?.user]);
  const [managerId, setManagerId] = useState(null);
  const [group, setGroup] = useState([]);
  const [ids, setIds] = useState(null); // public subaccount ids
  const [ports, setPorts] = useState(null); // with the trading key
  const [keyOk, setKeyOk] = useState(false);
  const [pending, setPending] = useState([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [modal, setModal] = useState(null); // "deposit" | "withdraw"
  const [posPick, setPosPick] = useState(null); // selling an option you hold (any expiry)
  useEffect(() => setPosPick(null), [pick]);
  const sellHeld = async (name) => {
    try {
      const t = await ticker(name);
      const p = name.split("-");
      const d = p[1] || "";
      setPosPick({ name, side: "sell", bid: Number(t.b) || 0, ask: Number(t.a) || 0, minp: Number(t.minp) || 0, maxp: Number(t.maxp) || 0, mark: Number(t.M) || 0, expiry: Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), 8) });
    } catch (e) {
      setMsg({ ok: false, text: dvPlain(e) });
    }
  };
  const active = posPick || pick;

  useEffect(() => {
    let dead = false;
    setManagerId(null);
    managerFor(sym)
      .then(async (m) => {
        if (dead) return;
        setManagerId(m);
        if (m != null) setGroup(await sameManagerCoins(m));
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [sym]);

  // reconnect the wallet used last time (no popup if it's still allowed)
  useEffect(() => {
    evmWallets().then(async (list) => {
      setWallets(list);
      try {
        const last = localStorage.getItem(WALLET_KEY);
        const w = list.find((x) => x.name === last);
        if (!w) return;
        const accts = await w.provider.request({ method: "eth_accounts" });
        if (accts?.[0]) setWallet({ name: w.name, provider: w.provider, user: accts[0].toLowerCase() });
      } catch {}
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!wallet) return;
    const user = wallet.user;
    const [i, p] = await Promise.all([subaccountIds(user).catch(() => null), pendingDeposits(user).catch(() => null)]);
    if (i) setIds(i);
    if (p) setPending(p);
    const k = savedKey(user);
    setKeyOk(Boolean(k));
    if (k && i?.length) {
      try {
        setPorts(await portfolios(user));
      } catch (e) {
        if (/trading key|Enable options/i.test(e?.message)) {
          forgetKey(user);
          setKeyOk(false);
        }
      }
    }
  }, [wallet]);

  useEffect(() => {
    if (!wallet) return;
    setIds(null);
    setPorts(null);
    refresh();
    const id = setInterval(() => document.visibilityState === "visible" && refresh(), 6000);
    return () => clearInterval(id);
  }, [wallet, refresh]);

  const sub = useMemo(() => {
    const list = (ports || []).filter((p) => p.manager_id === managerId);
    return list.sort((a, b) => Number(b.subaccount_value) - Number(a.subaccount_value))[0] || null;
  }, [ports, managerId]);
  const usdc = Number(sub?.collaterals?.find((c) => c.asset_name === "USDC" || c.currency === "USDC")?.amount || 0);
  const optionPositions = (sub?.positions || []).filter((p) => p.instrument_type === "option" && Number(p.amount) !== 0);
  const openOrders = sub?.open_orders || [];
  const hasAccount = (ids || []).length > 0;

  const connect = async (w) => {
    setMsg(null);
    try {
      const user = (await evmConnect(w.provider)).toLowerCase();
      setWallet({ name: w.name, provider: w.provider, user });
      localStorage.setItem(WALLET_KEY, w.name);
    } catch (e) {
      setMsg({ ok: false, text: dvPlain(e) });
    }
  };

  const enable = async () => {
    setBusy("enable");
    setMsg(null);
    try {
      await enableTrading(wallet.provider, wallet.user);
      setKeyOk(true);
      setMsg({ ok: true, text: "Options trading is on for 30 days. Orders now go through without a wallet popup." });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: dvPlain(e) });
    }
    setBusy("");
  };

  const pos = active ? optionPositions.find((p) => p.instrument_name === active.name) : null;

  return (
    <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-black text-white text-sm">Trade options from your wallet</p>
        <span className="text-[10.5px] text-emerald-200/50">on Derive · on-chain · you keep control of your money</span>
        {wallet && (
          <button type="button" onClick={() => (setWallet(null), localStorage.removeItem(WALLET_KEY))} className="ml-auto text-[11px] text-emerald-200/60 hover:text-white flex items-center gap-1">
            {wallet.name} {short(wallet.user)} <LogOut className="w-3 h-3" />
          </button>
        )}
      </div>

      {!wallet ? (
        <div className="space-y-2">
          <p className="text-[11.5px] text-emerald-200/60">Connect an Ethereum wallet (MetaMask, Trust Wallet, Phantom, Coinbase…). Options are paid in USDC on Ethereum.</p>
          <div className="flex flex-wrap gap-2">
            {wallets.length ? (
              wallets.map((w) => (
                <button key={w.name} type="button" onClick={() => connect(w)} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500 text-black text-xs font-black">
                  {w.icon ? <img src={w.icon} alt="" className="w-4 h-4" /> : <Wallet className="w-4 h-4" />} Connect {w.name}
                </button>
              ))
            ) : (
              <p className="text-[11.5px] text-amber-200/80">No Ethereum wallet found in this browser. Open this page in MetaMask or Trust Wallet&apos;s browser.</p>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
            {[
              ["USDC", hasAccount && keyOk && ports ? usd(usdc) : hasAccount ? "—" : "$0.00"],
              ["Account value", sub ? usd(sub.subaccount_value) : "—"],
              ["Open options", sub ? String(optionPositions.length) : "—"],
              ["Coins here", group.length ? group.join(", ") : sym],
            ].map(([k, v]) => (
              <div key={k} className="bg-[#040a07] border border-emerald-900/60 rounded-lg p-2">
                <p className="text-[10px] uppercase font-bold text-emerald-200/50">{k}</p>
                <p className="font-black text-white font-mono truncate">{v}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setModal("deposit")} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-black">
              Deposit USDC
            </button>
            {hasAccount && keyOk && sub && (
              <button type="button" onClick={() => setModal("withdraw")} className="px-3 py-1.5 rounded-lg border border-emerald-700 text-emerald-200 text-xs font-black">
                Withdraw
              </button>
            )}
            {hasAccount && !keyOk && (
              <button type="button" disabled={busy === "enable"} onClick={enable} className="px-3 py-1.5 rounded-lg bg-sky-500 text-black text-xs font-black flex items-center gap-1 disabled:opacity-60">
                {busy === "enable" && <Loader2 className="w-3 h-3 animate-spin" />} Enable options trading
              </button>
            )}
          </div>
          {!hasAccount && (
            <p className="text-[11.5px] text-emerald-200/60">
              Step 1: deposit at least {DV_MIN_DEPOSIT} USDC. Step 2: tap Enable options trading (one wallet signature, no gas). Then pick any ask price in the chain to buy.
            </p>
          )}
          {hasAccount && keyOk && ports && !sub && (
            <p className="text-[11.5px] text-amber-200/80">
              Your Derive money is in another account group. {sym} options need their own deposit ({group.join(", ") || sym} share one). Tap Deposit USDC.
            </p>
          )}
          {pending.length > 0 && (
            <p className="text-[11.5px] text-sky-200/80 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" /> {pending.length} deposit{pending.length > 1 ? "s" : ""} on the way (Derive credits after ~2 minutes of Ethereum confirmations).
            </p>
          )}
        </>
      )}

      {msg && <p className={`text-[11.5px] ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}

      {active && wallet && (
        <OrderTicket
          key={active.name + active.side}
          pick={active}
          spot={spot}
          sym={sym}
          ready={keyOk && Boolean(sub)}
          usdc={usdc}
          position={pos}
          onDone={(text) => {
            setMsg({ ok: true, text });
            refresh();
          }}
          onError={(text) => setMsg({ ok: false, text })}
          onClose={() => (posPick ? setPosPick(null) : onClearPick && onClearPick())}
          wallet={wallet}
          subId={sub?.subaccount_id}
        />
      )}

      {wallet && sub && (optionPositions.length > 0 || openOrders.length > 0) && (
        <div className="space-y-2">
          {optionPositions.length > 0 && (
            <div className="overflow-x-auto">
              <p className="text-[10px] uppercase font-black text-emerald-200/50 mb-1">Your options</p>
              <table className="w-full text-[11px] min-w-[520px]">
                <thead>
                  <tr className="text-emerald-200/50 text-[10px] uppercase">
                    <th className="text-left py-1">Option</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">Paid</th>
                    <th className="text-right">Now</th>
                    <th className="text-right">Profit / loss</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {optionPositions.map((p) => {
                    const pnl = Number(p.unrealized_pnl);
                    return (
                      <tr key={p.instrument_name} className="border-t border-emerald-950/60">
                        <td className="py-1.5 font-bold text-white">{p.instrument_name}</td>
                        <td className="text-right font-mono">{Number(p.amount)}</td>
                        <td className="text-right font-mono">{px(Number(p.average_price))}</td>
                        <td className="text-right font-mono">{px(Number(p.mark_price))}</td>
                        <td className="text-right font-mono font-black" style={{ color: pnl >= 0 ? LONG : SHORT }}>
                          {pnl >= 0 ? "+" : "−"}
                          {usd(Math.abs(pnl))}
                        </td>
                        <td className="text-right">
                          {Number(p.amount) > 0 && (
                            <button
                              type="button"
                              onClick={() => sellHeld(p.instrument_name)}
                              className="px-2 py-0.5 rounded font-black text-white"
                              style={{ background: SHORT }}
                            >
                              Sell
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {openOrders.length > 0 && (
            <div>
              <p className="text-[10px] uppercase font-black text-emerald-200/50 mb-1">Open orders</p>
              {openOrders.map((o) => (
                <div key={o.order_id} className="flex items-center gap-2 text-[11px] border-t border-emerald-950/60 py-1.5">
                  <span className="font-black" style={{ color: o.direction === "buy" ? LONG : SHORT }}>{o.direction === "buy" ? "Buy" : "Sell"}</span>
                  <span className="text-white font-bold">{o.instrument_name}</span>
                  <span className="font-mono text-emerald-200/70">
                    {Number(o.filled_amount)}/{Number(o.amount)} at {px(Number(o.limit_price))}
                  </span>
                  <button
                    type="button"
                    className="ml-auto text-red-300 hover:text-white font-black"
                    onClick={async () => {
                      try {
                        await cancelOptionOrder(wallet.user, sub.subaccount_id, o.order_id, o.instrument_name);
                        refresh();
                      } catch (e) {
                        setMsg({ ok: false, text: dvPlain(e) });
                      }
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {modal === "deposit" && wallet && <DepositModal wallet={wallet} managerId={managerId} subId={sub?.subaccount_id} group={group} sym={sym} onClose={() => (setModal(null), refresh())} />}
      {modal === "withdraw" && wallet && sub && <WithdrawModal wallet={wallet} sub={sub} usdc={usdc} onClose={() => (setModal(null), refresh())} />}
    </div>
  );
}

function OrderTicket({ pick, spot, sym, ready, usdc, position, onDone, onError, onClose, wallet, subId }) {
  const side = pick.side === "sell" ? "sell" : "buy";
  const [inst, setInst] = useState(null);
  const [amount, setAmount] = useState("");
  const [market, setMarket] = useState(false); // default: low-fee limit order that waits in the book (Derive's maker fee)
  const [limit, setLimit] = useState("");
  const [review, setReview] = useState(false);
  const [tick, setTick] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => box.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    instrument(pick.name)
      .then((i) => {
        setInst(i);
        const held = Number(position?.amount) || 0;
        setAmount(String(side === "sell" && held > 0 ? held : Number(i.minimum_amount)));
        // best price that still waits in the book: one tick inside the spread, else the best bid (buy) / ask (sell)
        const t = Number(i.tick_size) || 0.01, b = Number(pick.bid) || 0, a = Number(pick.ask) || 0;
        const dec = Math.max(0, Math.ceil(-Math.log10(t) - 1e-9));
        let lp = side === "buy" ? (b > 0 ? (a > 0 && b + t < a ? b + t : b) : 0) : a > 0 ? (b > 0 && a - t > b ? a - t : a) : 0;
        if (!(lp > 0)) lp = Number(pick.mark) || 0;
        if (lp > 0) setLimit(String(Number(lp.toFixed(Math.min(12, dec)))));
      })
      .catch(() => {});
  }, [pick.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const ref = side === "buy" ? pick.ask : pick.bid;
  const band = (v) => Math.min(pick.maxp > 0 ? pick.maxp : Infinity, Math.max(pick.minp > 0 ? pick.minp : 0, v)); // Derive's allowed price band
  const price = market ? band(side === "buy" ? ref * 1.03 : ref * 0.97) : Number(limit);
  const amt = inst ? roundAmount(Number(amount) || 0, inst.amount_step) : 0;
  const min = Number(inst?.minimum_amount) || 0;
  const held = Number(position?.amount) || 0;
  const fee = inst && amt > 0 ? estFee(inst, spot || 0, (market ? ref : Number(limit)) || ref || 0, amt, !market) : 0;
  const feeInstant = inst && amt > 0 ? estFee(inst, spot || 0, ref || 0, amt, false) : 0;
  const feeLow = inst && amt > 0 ? estFee(inst, spot || 0, Number(limit) || ref || 0, amt, true) : 0;
  const crosses = !market && Number(limit) > 0 && (side === "buy" ? pick.ask > 0 && Number(limit) >= pick.ask : pick.bid > 0 && Number(limit) <= pick.bid);
  const shown = market ? ref : Number(limit);
  const siteFee = siteFeeUsd((market ? price : Number(limit)) * amt || 0); // charged on the signed price, as derive.js does
  const cost = (ref || 0) * amt + siteFee;
  const problems = [];
  if (!ready) problems.push("Deposit USDC and tap Enable options trading first.");
  if (!(ref > 0) && market) problems.push(side === "buy" ? "Nobody is selling this option right now: use a limit order." : "Nobody is buying this option right now: use a limit order.");
  if (inst && amt < min) problems.push(`Minimum is ${min} ${inst.base_currency}.`);
  if (side === "sell" && amt > held + 1e-12) problems.push(`You hold ${held}. You can only sell options you own here.`);
  if (side === "buy" && ready && cost + fee > usdc) problems.push(`Not enough USDC: about ${usd(cost + fee)} needed, ${usd(usdc)} in your account.`);
  if (!market && !(Number(limit) > 0)) problems.push("Enter a limit price.");
  if (crosses) problems.push(`At this price it would fill instantly at the higher fee. Set it ${side === "buy" ? `below the ask ${px(pick.ask)}` : `above the bid ${px(pick.bid)}`}, or use Instant.`);

  const place = async () => {
    setBusy(true);
    try {
      const r = await placeOptionOrder({ owner: wallet.user, subaccountId: subId, name: pick.name, side, amount: amt, limitPrice: price, market, postOnly: !market, reduceOnly: side === "sell" });
      const o = r?.order || r;
      const filled = Number(o?.filled_amount || 0);
      onDone(
        market
          ? filled > 0
            ? `${side === "buy" ? "Bought" : "Sold"} ${filled} ${pick.name} at ${px(Number(o.average_price))}.`
            : "Nothing filled at that price (no buyer/seller close enough). Try a limit order."
          : `Low-fee order placed: ${side} ${amt} ${pick.name} at ${px(price)}. It fills when someone ${side === "buy" ? "sells" : "buys"} at your price; cancel it any time.`
      );
      onClose && onClose();
    } catch (e) {
      onError(dvPlain(e));
    }
    setBusy(false);
    setReview(false);
  };

  const color = side === "buy" ? LONG : SHORT;
  return (
    <div ref={box} className="border rounded-xl p-3 space-y-2.5" style={{ borderColor: color + "88", background: color + "0d" }}>
      <div className="flex items-center justify-between">
        <p className="font-black text-white text-sm">
          <span style={{ color }}>{side === "buy" ? "BUY" : "SELL"}</span> {pick.name}
        </p>
        <button type="button" onClick={() => onClose && onClose()} className="text-emerald-200/60 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {[
          [false, "Low fee", "waits for a " + (side === "buy" ? "seller" : "buyer"), feeLow],
          [true, "Instant", "fills now", feeInstant],
        ].map(([v, l, sub, f]) => (
          <button key={l} type="button" onClick={() => setMarket(v)} className={`px-2 py-1.5 rounded-lg text-left ${market === v ? "bg-white text-black" : "border border-emerald-900 text-emerald-200/70"}`}>
            <span className="block text-[11.5px] font-black">
              {l} · fee {inst && amt > 0 ? usd(f) : "…"}
            </span>
            <span className="block text-[10px] opacity-70">{sub}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 text-[11.5px]">
        <label className="space-y-1">
          <span className="text-[10px] uppercase font-bold text-emerald-200/50">Amount ({inst?.base_currency || sym})</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="w-full bg-[#040a07] border border-emerald-900 rounded-lg px-2 py-1.5 font-mono text-white" />
          <span className="text-[10px] text-emerald-200/45">min {min || "…"}</span>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] uppercase font-bold text-emerald-200/50">{market ? `${side === "buy" ? "Ask" : "Bid"} now` : "Your price (USD)"}</span>
          {market ? (
            <p className="bg-[#040a07] border border-emerald-900 rounded-lg px-2 py-1.5 font-mono text-white">{px(ref)}</p>
          ) : (
            <input value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={ref ? String(ref) : ""} inputMode="decimal" className="w-full bg-[#040a07] border border-emerald-900 rounded-lg px-2 py-1.5 font-mono text-white" />
          )}
          {market && <span className="text-[10px] text-emerald-200/45">fills now, never worse than {px(price)}</span>}
        </label>
      </div>
      <div className="text-[11.5px] space-y-0.5">
        <p className="flex justify-between"><span className="text-emerald-200/60">{side === "buy" ? "Premium" : "You receive about"}</span><b className="font-mono text-white">{usd((market ? ref : Number(limit)) * amt || 0)}</b></p>
        <p className="flex justify-between"><span className="text-emerald-200/60">Derive fee (up to)</span><b className="font-mono text-white">{usd(fee)}</b></p>
        {DV_FEE_PCT > 0 && <p className="flex justify-between"><span className="text-emerald-200/60">CreateCrypto fee ({DV_FEE_PCT}%)</span><b className="font-mono text-white">{usd(siteFee)}</b></p>}
        {side === "buy" && <p className="flex justify-between"><span className="text-emerald-200/60">Most you can lose</span><b className="font-mono text-white">{usd((shown * amt || 0) + fee + siteFee)}</b></p>}
      </div>
      {problems.length > 0 && <p className="text-[11px] text-amber-200/90">{problems[0]}</p>}
      <button
        type="button"
        disabled={problems.length > 0 || !inst}
        onClick={() => (setTick(false), setReview(true))}
        className="w-full py-2 rounded-xl font-black text-white disabled:opacity-40"
        style={{ background: color }}
      >
        Review {side === "buy" ? "buy" : "sell"}
      </button>
      {review && (
        <Modal title="Review your options order" onClose={() => setReview(false)}>
          <div className="text-[12px] space-y-1">
            <p className="flex justify-between"><span className="text-emerald-200/60">Order</span><b className="text-white">{side === "buy" ? "Buy" : "Sell"} {amt} × {pick.name}</b></p>
            <p className="flex justify-between"><span className="text-emerald-200/60">Type</span><b className="text-white">{market ? `Instant (worst price ${px(price)})` : `Low fee, waits at ${px(price)}`}</b></p>
            <p className="flex justify-between"><span className="text-emerald-200/60">{side === "buy" ? "Premium" : "Receive about"}</span><b className="text-white font-mono">{usd((market ? ref : price) * amt)}</b></p>
            <p className="flex justify-between"><span className="text-emerald-200/60">Derive fee (up to)</span><b className="text-white font-mono">{usd(fee)}</b></p>
            {DV_FEE_PCT > 0 && <p className="flex justify-between"><span className="text-emerald-200/60">CreateCrypto fee ({DV_FEE_PCT}%, up to)</span><b className="text-white font-mono">{usd(siteFee)}</b></p>}
            <p className="flex justify-between"><span className="text-emerald-200/60">Expires</span><b className="text-white">{new Date(pick.expiry).toUTCString().slice(5, 22)} UTC</b></p>
          </div>
          {side === "buy" && (
            <label className="flex items-start gap-2 text-[11.5px] text-amber-100/90 bg-amber-500/10 border border-amber-400/30 rounded-lg p-2">
              <input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} className="mt-0.5" />
              <span>I understand this option can expire worthless and I can lose the whole premium I pay.</span>
            </label>
          )}
          <button
            type="button"
            disabled={busy || (side === "buy" && !tick)}
            onClick={place}
            className="w-full py-2 rounded-xl font-black text-white flex items-center justify-center gap-2 disabled:opacity-40"
            style={{ background: color }}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Confirm {side === "buy" ? "buy" : "sell"}
          </button>
        </Modal>
      )}
    </div>
  );
}

function DepositModal({ wallet, managerId, subId, group, sym, onClose }) {
  const [tab, setTab] = useState("address");
  const [addr, setAddr] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [amount, setAmount] = useState("");
  const [bal, setBal] = useState(null);
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (managerId == null && !subId) return;
    depositAddress(wallet.user, managerId, subId)
      .then(setAddr)
      .catch((e) => setErr(dvPlain(e)));
  }, [wallet.user, managerId, subId]);

  const loadBal = async () => {
    try {
      const { ensureChain } = await import("./lifi");
      await ensureChain(wallet.provider, 1);
      setBal(await ethUsdcBalance(wallet.provider, wallet.user));
    } catch (e) {
      setErr(dvPlain(e));
    }
  };

  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      await depositFromWallet({ provider: wallet.provider, owner: wallet.user, amount: Number(amount), managerId, subaccountId: subId, onStep: setStep });
      setStep("Sent. Derive credits it after about 2 minutes. You can close this window.");
    } catch (e) {
      setErr(dvPlain(e));
      setStep("");
    }
    setBusy(false);
  };

  return (
    <Modal title={`Deposit USDC for ${group.length ? group.join(" / ") : sym} options`} onClose={onClose}>
      <div className="flex gap-1">
        {[
          ["address", "From an exchange"],
          ["wallet", "From this wallet"],
        ].map(([k, l]) => (
          <button key={k} type="button" onClick={() => (setTab(k), k === "wallet" && bal == null && loadBal())} className={`flex-1 px-2 py-1.5 rounded-lg text-[11px] font-black ${tab === k ? "bg-emerald-500 text-black" : "border border-emerald-900 text-emerald-200/70"}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === "address" ? (
        <div className="space-y-2 text-[11.5px]">
          <p className="text-emerald-200/70">Send USDC to your personal Derive deposit address. Derive moves it into your options account after about 2 minutes.</p>
          {addr ? (
            <button type="button" onClick={() => (navigator.clipboard?.writeText(addr), setCopied(true))} className="w-full flex items-center gap-2 bg-[#040a07] border border-emerald-800 rounded-lg p-2 font-mono text-[11px] text-white break-all text-left">
              <span className="flex-1">{addr}</span>
              {copied ? <Check className="w-4 h-4 text-emerald-300 shrink-0" /> : <Copy className="w-4 h-4 text-emerald-300 shrink-0" />}
            </button>
          ) : (
            !err && <p className="flex items-center gap-1 text-emerald-200/60"><Loader2 className="w-3 h-3 animate-spin" /> Getting your address…</p>
          )}
          <div className="flex items-start gap-2 bg-amber-500/10 border border-amber-400/30 rounded-lg p-2 text-amber-100/90">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Send only <b>USDC</b> on the <b>Ethereum (ERC20)</b> network, at least {DV_MIN_DEPOSIT} USDC. Other coins or networks can be lost. This address belongs to your wallet {short(wallet.user)} only.
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-2 text-[11.5px]">
          <p className="text-emerald-200/70">Your wallet sends USDC on Ethereum straight into Derive: an approval, then the deposit (Ethereum gas, paid in ETH).</p>
          <p className="text-emerald-200/60">USDC in this wallet on Ethereum: <b className="text-white font-mono">{bal == null ? "…" : usd(bal)}</b></p>
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={`At least ${DV_MIN_DEPOSIT}`} inputMode="decimal" className="w-full bg-[#040a07] border border-emerald-900 rounded-lg px-2 py-1.5 font-mono text-white" />
          <button type="button" disabled={busy || !(Number(amount) >= DV_MIN_DEPOSIT) || (bal != null && Number(amount) > bal)} onClick={go} className="w-full py-2 rounded-xl bg-emerald-500 text-black font-black flex items-center justify-center gap-2 disabled:opacity-40">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Deposit
          </button>
          {step && <p className="text-sky-200/80">{step}</p>}
        </div>
      )}
      {err && <p className="text-[11.5px] text-red-300">{err}</p>}
    </Modal>
  );
}

function WithdrawModal({ wallet, sub, usdc, onClose }) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const go = async () => {
    setBusy(true);
    try {
      await withdrawUsdc(wallet.provider, wallet.user, sub.subaccount_id, Number(amount));
      setRes({ ok: true, text: `Withdrawal sent to ${short(wallet.user)} on Ethereum. It arrives once Derive's next batch is proven (usually within a few hours).` });
    } catch (e) {
      setRes({ ok: false, text: dvPlain(e) });
    }
    setBusy(false);
  };
  return (
    <Modal title="Withdraw USDC to your wallet" onClose={onClose}>
      <p className="text-[11.5px] text-emerald-200/70">
        USDC in this account: <b className="text-white font-mono">{usd(usdc)}</b>. It goes back to your wallet on Ethereum; Derive takes about {DV_WITHDRAW_FEE} USD. Your wallet signs it (no gas).
      </p>
      <div className="flex gap-2">
        <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Amount" className="flex-1 bg-[#040a07] border border-emerald-900 rounded-lg px-2 py-1.5 font-mono text-white" />
        <button type="button" onClick={() => setAmount(String(Math.floor(usdc * 100) / 100))} className="px-2 rounded-lg border border-emerald-800 text-[11px] font-black text-emerald-200">
          Max
        </button>
      </div>
      <button type="button" disabled={busy || !(Number(amount) > DV_WITHDRAW_FEE) || Number(amount) > usdc} onClick={go} className="w-full py-2 rounded-xl bg-emerald-500 text-black font-black flex items-center justify-center gap-2 disabled:opacity-40">
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} Withdraw
      </button>
      {res && <p className={`text-[11.5px] ${res.ok ? "text-emerald-300" : "text-red-300"}`}>{res.text}</p>}
    </Modal>
  );
}
