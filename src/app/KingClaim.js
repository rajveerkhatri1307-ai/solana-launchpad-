"use client";

// King of the Hill claims (the banner itself, KingSpotlight.js, only shows the king). A claim is a flat ₹4,650 (KING_INR), paid in SOL at
// today's rates (the SOL figure comes from /api/king-throne), to the treasury with the
// memo `pumproyal-throne:<mint>`, verified on-chain by /api/king-throne, and queued 24 hours each. It is offered only for a
// creator's own coins: ticked in the launch form (same transaction, CreateModal.js uses throneMemoIx) and on My Coins (this button).
import { useState } from "react";
import { Crown, X, Sparkles, CheckCircle2, AlertCircle } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction, LAMPORTS_PER_SOL, ComputeBudgetProgram } from "@solana/web3.js";
import { TREASURY_ADDRESS } from "./treasury";
import { KING_INR } from "./curveFacts";
import { money, curCode, groupNum } from "./currency";

/** The King price as the visitor reads it: exactly ₹4,650 in rupees, else that sum in their currency. */
export function kingPriceTxt(usd) {
  if (curCode() === "INR" || !(usd > 0)) return `₹${groupNum(KING_INR, 0, 0)}`;
  return money(usd, { digits: 0 });
}
/** Today's King price: { usd, lamports, sol } from /api/king-throne (null until it answers). */
export async function kingPrice() {
  const d = await fetch("/api/king-throne", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return d?.lamports > 0 ? { usd: Number(d.priceUsd) || 0, lamports: Number(d.lamports), sol: Number(d.lamports) / LAMPORTS_PER_SOL, throne: d } : null;
}
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export function throneMemoIx(payer, mint) {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    data: new TextEncoder().encode(`pumproyal-throne:${mint}`),
  });
}

const fmtLeft = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};

/** "Crown it": puts this coin on the King of the Hill banner for 24 hours (₹4,650, paid in SOL). */
export default function KingClaim({ mint, name, symbol, small = false }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [open, setOpen] = useState(false);
  const [throne, setThrone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const label = name || symbol || "Your coin";

  const show = (e) => {
    e?.stopPropagation();
    setErr("");
    setOk("");
    setOpen(true);
    fetch("/api/king-throne", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setThrone(d))
      .catch(() => {});
  };

  const pay = async () => {
    setErr("");
    setOk("");
    if (!publicKey) return setErr("Connect your wallet first (Select Wallet, top right).");
    setBusy(true);
    try {
      // 1. The coin must be real and pass the scam check (the server refuses it otherwise)
      const chk = await fetch(`/api/king-throne?mint=${encodeURIComponent(mint)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      if (!chk?.coin) throw new Error(chk?.error || "This coin can't be crowned right now. Try again in a minute.");
      // 2. Today's price in SOL, and enough SOL for it + network fee
      const pr = await kingPrice();
      if (!pr) throw new Error("Couldn't read today's SOL price. Try again in a minute.");
      setThrone(pr.throne);
      const bal = await connection.getBalance(publicKey, "confirmed");
      const need = pr.lamports + 15000;
      if (bal < need) throw new Error(`You need at least ${(need / LAMPORTS_PER_SOL).toFixed(4)} SOL. Your wallet has ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL.`);
      // 3. The price in SOL to the treasury with the throne memo, so the claim is on-chain; test-run before the wallet is asked
      const tx = new Transaction().add(
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50000 }),
        SystemProgram.transfer({ fromPubkey: publicKey, toPubkey: new PublicKey(TREASURY_ADDRESS), lamports: pr.lamports }),
        throneMemoIx(publicKey, mint)
      );
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;
      const sim = await connection.simulateTransaction(tx);
      if (sim.value.err) throw new Error("This payment would fail on Solana: " + JSON.stringify(sim.value.err));
      const sig = await sendTransaction(tx, connection, { skipPreflight: false });
      const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error("The payment failed on Solana, so nothing was charged except the network fee.");
      // 4. Register it now (the server checks the transaction itself)
      const reg = await fetch("/api/king-throne", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sig }) })
        .then((r) => r.json())
        .catch(() => null);
      const startsAt = reg?.claim?.startsAt;
      setOk(startsAt && startsAt > Date.now() + 60000 ? `Paid! ${label} is queued and takes the throne in ${fmtLeft(startsAt - Date.now())}, for 24 hours.` : `${label} is now King of the Hill for 24 hours!`);
    } catch (e) {
      setErr(/reject|cancel/i.test(e?.message || "") ? "You cancelled the payment. Nothing was charged." : e?.message || "The payment didn't go through.");
    } finally {
      setBusy(false);
    }
  };

  // Only when someone holds the throne (or is queued) does a new claim wait
  const nextFree = (throne?.king || throne?.queue?.length) && throne.nextFreeAt > Date.now() + 60000 ? throne.nextFreeAt : null;
  const mine = throne?.king?.mint === mint && throne.king.expiresAt > Date.now() ? throne.king : null;

  return (
    <>
      <button
        type="button"
        onClick={show}
        className={`king-btn inline-flex items-center gap-1.5 text-black font-black rounded-xl ${small ? "text-xs px-3 py-2" : "text-[13px] px-3.5 py-2.5"}`}
      >
        <Crown className="w-4 h-4" /> King of the Hill · {kingPriceTxt(throne?.priceUsd)}
      </button>
      {open && (
        <div onClick={() => !busy && setOpen(false)} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3">
          <div onClick={(e) => e.stopPropagation()} className="king-aura rounded-2xl w-full max-w-md shadow-2xl text-xs">
            <div className="king-inner rounded-[15px] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-yellow-500/30">
                <span className="inline-flex items-center gap-1.5 font-black text-sm text-yellow-300">
                  <Crown className="w-4 h-4" /> Crown {symbol ? `$${symbol}` : label} · {kingPriceTxt(throne?.priceUsd)}
                </span>
                <button type="button" aria-label="Close" onClick={() => !busy && setOpen(false)} className="text-gray-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-[12px] text-yellow-50/80 leading-relaxed">
                  Puts <b>{label}</b> on the <b>King of the Hill</b> banner at the top of the Home page, Markets and Pro Hub for <b>24 hours</b>. Every visitor sees it.
                  The payment is checked on Solana, and the coin must pass the scam check.
                </p>
                <div className="rounded-xl bg-black/30 border border-yellow-500/20 px-3 py-2 text-[11.5px] text-yellow-100/80">
                  {mine ? (
                    <>Your coin holds the throne now, {fmtLeft(mine.expiresAt - Date.now())} left. Paying again queues another 24 hours after the current ones.</>
                  ) : nextFree ? (
                    <>
                      The throne is taken. Your claim joins the queue and starts in <b className="text-yellow-300">{fmtLeft(nextFree - Date.now())}</b>, for a full 24 hours.
                    </>
                  ) : throne ? (
                    <>The throne is open: your coin is crowned the moment the payment confirms.</>
                  ) : (
                    <>Checking the throne…</>
                  )}
                </div>
                {err && (
                  <div className="bg-red-500/15 border border-red-500/40 text-red-300 rounded-xl p-2.5 flex items-center gap-2 text-[11.5px]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{err}</span>
                  </div>
                )}
                {ok && (
                  <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 rounded-xl p-2.5 flex items-center gap-2 text-[11.5px]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{ok}</span>
                  </div>
                )}
                {!ok && (
                  <button type="button" onClick={pay} disabled={busy} className="king-btn w-full disabled:opacity-60 text-black font-black text-[13px] py-3 rounded-xl flex items-center justify-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    <span>{busy ? "Confirming on Solana…" : throne?.lamports ? `Pay ${kingPriceTxt(throne.priceUsd)} (${(throne.lamports / LAMPORTS_PER_SOL).toFixed(3)} SOL) and crown it` : `Pay ${kingPriceTxt(throne?.priceUsd)} in SOL and crown it`}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
