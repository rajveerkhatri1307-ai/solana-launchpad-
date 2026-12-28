"use client";

// Treasury admin for CreateCrypto bonding-curve launches.
//  1. Create the launch settings (Meteora Dynamic Bonding Curve config) once, signed by the treasury.
//  2. The fee robot (api/feeBot.js, its own wallet from Hostinger env FEE_BOT_SECRET) is the settings'
//     fee claimer and collects trading fees, launch fees, graduation fees, pool fees and the 3.69% share
//     into the treasury every 2 hours. Manual buttons remain only for settings made without the robot.
//     Every transaction is simulated before the wallet signs.
import React, { useCallback, useEffect, useState } from "react";
import { Keypair, PublicKey } from "@solana/web3.js";
import { NATIVE_MINT } from "@solana/spl-token";
import BN from "bn.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { TREASURY_ADDRESS } from "../treasury";
import { buildClaimPoolFeeTxs } from "../poolFees";
import RobotsPanel from "./RobotsPanel";
import {
  buildCurveParams,
  START_MCAP_USD,
  GRADUATION_MCAP_USD,
  TREASURY_SHARE_PCT,
  CREATOR_SHARE_PCT,
  TRADE_FEE_PCT,
  CREATOR_FEE_SPLIT_PCT,
  LAUNCH_FEE_SOL,
  GRADUATION_FEE_PCT,
} from "../curveSettings";

const MAX_U64 = new BN("18446744073709551615");
const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");
const fmt = (n, d = 4) => (Number.isFinite(n) ? n.toFixed(d) : "—");

export default function AdminPage() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [mounted, setMounted] = useState(false);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    try {
      const base = await fetch("/api/curve", { cache: "no-store" }).then((r) => r.json());
      if (base?.config) {
        const all = await fetch("/api/curve?all=1", { cache: "no-store" }).then((r) => r.json());
        setData({ ...base, coins: all?.coins || [] });
      } else setData(base);
    } catch (e) {
      setData({ error: e.message });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isTreasury = publicKey?.toBase58() === TREASURY_ADDRESS;

  // Simulate, sign, send and re-send until confirmed.
  const run = async (label, build, extraSigners = []) => {
    if (!publicKey) return setVisible(true);
    setBusy(label);
    setMsg("");
    try {
      const built = await build();
      const tx = built?.transaction || built;
      const signers = [...extraSigners, ...(built?.signers || [])];
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;
      if (signers.length) tx.partialSign(...signers);
      const sim = await connection.simulateTransaction(tx);
      if (sim.value.err) {
        const log = (sim.value.logs || []).filter((l) => /Error|failed|insufficient/i.test(l)).slice(-2).join(" ");
        throw new Error(`Solana would reject this: ${log || JSON.stringify(sim.value.err)}`);
      }
      let sig;
      if (signTransaction) {
        const signed = await signTransaction(tx);
        const raw = signed.serialize();
        sig = await connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 3 });
        let done = false;
        const resend = setInterval(() => !done && connection.sendRawTransaction(raw, { skipPreflight: true }).catch(() => {}), 2000);
        try {
          const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
          if (res.value.err) throw new Error("Transaction failed on-chain");
        } finally {
          done = true;
          clearInterval(resend);
        }
      } else {
        sig = await sendTransaction(tx, connection);
        await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      }
      setMsg(`✅ ${label} done: ${sig.slice(0, 12)}…`);
      setTimeout(load, 3000);
    } catch (e) {
      setMsg(`❌ ${label}: ${e?.message || e}`);
    } finally {
      setBusy("");
    }
  };

  const client = () => new DynamicBondingCurveClient(connection, "confirmed");

  const runRobot = async () => {
    setBusy("Run robot");
    try {
      const r = await fetch("/api/fee-bot?run=1", { cache: "no-store" }).then((x) => x.json());
      setMsg(r.note ? `ℹ️ ${r.note}` : `✅ Robot ran: ${r.last?.actions?.length || 0} collection(s)${r.last?.error ? ` · ${r.last.error}` : ""}`);
      setTimeout(load, 1500);
    } catch (e) {
      setMsg(`❌ Robot: ${e?.message || e}`);
    } finally {
      setBusy("");
    }
  };

  const createConfig = async () => {
    const solUsd = Number(data?.solUsd);
    if (!(solUsd > 0)) return setMsg("❌ Live SOL price unavailable, try again in a minute.");
    const robot = data?.feeBot?.ready ? data.feeBot.address : null;
    if (!robot) return setMsg("❌ Set up the fee robot first (FEE_BOT_SECRET on Hostinger), so your earnings are collected automatically.");
    if (robot === TREASURY_ADDRESS) return setMsg("❌ The fee robot must be a separate wallet, not the treasury.");
    const cfg = Keypair.generate();
    await run(
      "Create launch settings",
      () =>
        client().partner.createConfig({
          config: cfg.publicKey,
          feeClaimer: new PublicKey(robot),
          leftoverReceiver: new PublicKey(TREASURY_ADDRESS),
          payer: publicKey,
          quoteMint: NATIVE_MINT,
          ...buildCurveParams(solUsd),
        }),
      [cfg]
    );
  };

  const claimTrading = (pool) =>
    run("Claim trading fees", () =>
      client().partner.claimPartnerTradingFee({ pool: new PublicKey(pool), feeClaimer: publicKey, payer: publicKey, maxBaseAmount: new BN(0), maxQuoteAmount: MAX_U64 })
    );
  const claimLaunchFee = (pool) =>
    run("Claim launch fee", () => client().partner.claimPartnerPoolCreationFee({ pool: new PublicKey(pool), feeReceiver: publicKey }));
  const claimGradFee = (pool) =>
    run("Withdraw graduation fee", () => client().partner.partnerWithdrawMigrationFee({ pool: new PublicKey(pool), sender: publicKey }));
  const withdrawShare = (pool) =>
    run(`Withdraw ${TREASURY_SHARE_PCT}% share`, () => client().migration.withdrawLeftover({ payer: publicKey, pool: new PublicKey(pool) }));

  // Meteora's migrator graduates coins automatically; this is a manual fallback.
  // After graduation: the treasury's locked position in the Meteora pool keeps earning trading fees
  const claimPoolFees = async (dammPool) => {
    if (!publicKey) return setVisible(true);
    try {
      const txs = await buildClaimPoolFeeTxs(connection, new PublicKey(dammPool), publicKey);
      if (!txs.length) return setMsg("❌ This wallet has no position in that pool.");
      for (const tx of txs) await run("Claim pool fees", async () => tx);
    } catch (e) {
      setMsg(`❌ Claim pool fees: ${e?.message || e}`);
    }
  };

  const graduate = async (pool) => {
    if (!publicKey) return setVisible(true);
    const c = client();
    try {
      const lockTx = await c.migration.createLocker({ payer: publicKey, pool: new PublicKey(pool) });
      lockTx.feePayer = publicKey;
      lockTx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
      const sim = await connection.simulateTransaction(lockTx);
      if (!sim.value.err) await run("Create creator lock", async () => lockTx);
    } catch {
      /* locker already exists or not needed */
    }
    await run("Graduate coin", async () => {
      const r = await c.migration.migrateToDammV2({ payer: publicKey, pool: new PublicKey(pool) });
      return { transaction: r.transaction, signers: [r.firstPositionNftKeypair, r.secondPositionNftKeypair] };
    });
  };

  if (!mounted) return null;
  const coins = data?.coins || [];
  const bot = data?.feeBot;
  const robotClaims = Boolean(data?.config?.feeClaimer && data.config.feeClaimer !== TREASURY_ADDRESS);
  const totals = coins.reduce(
    (a, c) => ({ fees: a.fees + (c.partnerFeeSol || 0), raised: a.raised + (c.solRaised || 0), grads: a.grads + (c.graduated ? 1 : 0) }),
    { fees: 0, raised: 0, grads: 0 }
  );

  return (
    <main className="min-h-screen bg-[#07090f] text-white p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">CreateCrypto · Treasury admin</h1>
            <p className="text-xs text-gray-400">Treasury {TREASURY_ADDRESS}</p>
          </div>
          <button
            onClick={() => setVisible(true)}
            className="px-4 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-sm font-bold"
          >
            {publicKey ? `Wallet ${short(publicKey.toBase58())}` : "Connect wallet"}
          </button>
        </div>

        {publicKey && !isTreasury && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
            This wallet is not the treasury. Connect {short(TREASURY_ADDRESS)} to create settings or collect fees.
          </div>
        )}
        {msg && <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm break-all">{msg}</div>}

        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
          <h2 className="font-bold text-lg">Launch settings</h2>
          <ul className="text-sm text-gray-300 grid sm:grid-cols-2 gap-x-6 gap-y-1">
            <li>Start market cap: ~${START_MCAP_USD.toLocaleString()}</li>
            <li>Graduates at: ~${GRADUATION_MCAP_USD.toLocaleString()} market cap</li>
            <li>Treasury share: {TREASURY_SHARE_PCT}% of supply (after graduation)</li>
            <li>Creator share: {CREATOR_SHARE_PCT}% locked, released at graduation</li>
            <li>Trading fee: {TRADE_FEE_PCT}% ({100 - CREATOR_FEE_SPLIT_PCT}/{CREATOR_FEE_SPLIT_PCT} treasury/creator)</li>
            <li>Launch fee: {LAUNCH_FEE_SOL} SOL · graduation fee {GRADUATION_FEE_PCT}%</li>
          </ul>
          {!data ? (
            <p className="text-sm text-gray-400">Loading…</p>
          ) : data.error ? (
            <p className="text-sm text-red-400">{data.error}</p>
          ) : data.config ? (
            <div className="text-sm space-y-1">
              <p className="text-emerald-400 font-bold">✅ Live. Coins can be launched.</p>
              <p className="text-gray-300 break-all">Config: {data.config.address}</p>
              <p className="text-gray-400">SOL to graduate: {fmt(data.config.solToGraduate, 2)} SOL</p>
              {data.config.others?.length > 1 && (
                <p className="text-amber-300">
                  {data.config.others.length} configs found. Pin the right one with the Hostinger env var CURVE_CONFIG={data.config.address}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-amber-300">
                Not set up yet. {bot?.ready
                  ? "The fee robot creates the launch settings by itself, within about 2 minutes of holding 0.015 SOL or more (one time, about 0.004 SOL). Nothing to press."
                  : "Once the fee robot is set up and funded, it creates the launch settings by itself (one time, about 0.004 SOL)."}{" "}
                The start and graduation market caps are fixed in SOL at the live price then (now ${fmt(Number(data.solUsd), 2)}/SOL).
              </p>
              {bot?.ready && bot?.last?.waitingForConfig && (
                <p className="text-sm text-amber-200">Waiting: {bot.last.errors?.find((e) => /launch settings/i.test(e.label))?.err || "the robot is trying again every 2 minutes"}</p>
              )}
              {!bot?.ready && (
                <p className="text-sm text-red-300">
                  First set up the fee robot (Hostinger env FEE_BOT_SECRET, see below). The robot becomes the settings' fee
                  collector, which can't be changed later.
                </p>
              )}
              <button
                disabled={!isTreasury || !!busy || !bot?.ready}
                onClick={createConfig}
                className="px-5 py-2.5 rounded-lg bg-emerald-500 text-black font-black disabled:opacity-40"
              >
                {busy === "Create launch settings" ? "Creating…" : "Create them now with the treasury wallet (optional)"}
              </button>
            </div>
          )}
        </section>

        <ChartBotBox />
        <RobotsPanel />
        <PriceBotBox />
        <LaunchAlertsBox />

        {data && !data.error && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-lg">🤖 Fee robot</h2>
              {bot?.ready && (
                <button onClick={runRobot} disabled={!!busy} className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 text-xs font-bold disabled:opacity-40">
                  {busy === "Run robot" ? "Running…" : "Run now"}
                </button>
              )}
            </div>
            {!bot?.ready ? (
              <p className="text-amber-300">
                {bot?.keyProblem === "seed-phrase"
                  ? "FEE_BOT_SECRET holds a recovery phrase (12/24 words). Put the robot account's private key there instead (Phantom: Settings → Manage accounts → the robot account → Show private key), then redeploy."
                  : bot?.keyProblem === "unreadable"
                  ? "FEE_BOT_SECRET reached the site but isn't a valid private key. Copy the robot account's whole private key again (no spaces, no quotes), save it and redeploy."
                  : "Not set up: the site can't see FEE_BOT_SECRET. Make a new wallet for the robot (not the treasury), put its private key in the Hostinger environment variable FEE_BOT_SECRET, send it 0.03 SOL for network fees, and redeploy."}
              </p>
            ) : (
              <>
                <p className="text-gray-300 break-all">
                  Robot wallet {bot.address}
                  {robotClaims || !data.config ? "" : " · these launch settings were made without the robot: collect with the buttons below"}
                </p>
                <p className="text-gray-400">
                  Collects trading fees, launch fees, graduation fees, pool fees and your {TREASURY_SHARE_PCT}% share into the treasury every 2 hours.
                  {bot.last?.botSol != null && ` Robot balance ${fmt(bot.last.botSol, 4)} SOL${bot.last.botSol < 0.017 ? " (low: send it 0.03 SOL)" : ""}.`}
                </p>
                <p className="text-gray-400">
                  Last run: {bot.lastRunAt ? new Date(bot.lastRunAt).toLocaleString() : "not yet"}
                  {bot.last?.error ? ` · ❌ ${bot.last.error}` : bot.last ? ` · ${bot.last.actions?.length || 0} collection(s)` : ""}
                  {bot.forwardedSinceStart > 0 && ` · ${fmt(bot.forwardedSinceStart, 4)} SOL forwarded since the server started`}
                </p>
                {bot.last?.errors?.length > 0 && (
                  <p className="text-amber-300 text-xs">{bot.last.errors.slice(0, 3).map((e) => `${e.label}: ${e.err}`).join(" · ")}</p>
                )}
                {bot.history?.length > 0 && (
                  <ul className="text-xs text-gray-500 space-y-0.5">
                    {bot.history.slice(0, 8).map((h, i) => (
                      <li key={i}>
                        {new Date(h.at).toLocaleString()} · {h.label}
                        {h.coin ? ` · ${short(h.coin)}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        )}

        {data?.config && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-lg">Coins ({coins.length ? "on the curve and graduated" : "none yet"})</h2>
              <div className="text-xs text-gray-400">
                Unclaimed trading fees {fmt(totals.fees)} SOL · SOL raised {fmt(totals.raised, 2)} · graduated {totals.grads}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-gray-400 text-left">
                  <tr>
                    <th className="py-2 pr-3">Coin</th>
                    <th className="pr-3">Progress</th>
                    <th className="pr-3">Fees (SOL)</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {coins.map((c) => (
                    <tr key={c.pool} className="border-t border-white/5 align-top">
                      <td className="py-2 pr-3">
                        <a className="text-emerald-300 hover:underline" href={`/?coin=${c.mint}`} target="_blank" rel="noreferrer">
                          {short(c.mint)}
                        </a>
                        <div className="text-gray-500">by {short(c.creator)}</div>
                      </td>
                      <td className="pr-3">
                        {c.graduated ? (
                          <span className="text-emerald-400 font-bold">Graduated</span>
                        ) : (
                          <span>
                            {fmt(c.solRaised, 2)} / {fmt(c.solToGraduate, 2)} SOL ({Math.round(c.progress * 100)}%)
                          </span>
                        )}
                      </td>
                      <td className="pr-3">{fmt(c.partnerFeeSol)}</td>
                      <td className="space-x-1 space-y-1">
                        {robotClaims ? (
                          <span className="text-gray-500">Fees: robot collects</span>
                        ) : (
                          <>
                            <Btn on={() => claimTrading(c.pool)} dis={!isTreasury || !!busy || !(c.partnerFeeSol > 0)}>Trading fees</Btn>
                            <Btn on={() => claimLaunchFee(c.pool)} dis={!isTreasury || !!busy}>Launch fee</Btn>
                          </>
                        )}
                        {c.graduated && (
                          <>
                            {!robotClaims && <Btn on={() => claimGradFee(c.pool)} dis={!isTreasury || !!busy}>Graduation fee</Btn>}
                            {!robotClaims && c.dammPool && <Btn on={() => claimPoolFees(c.dammPool)} dis={!isTreasury || !!busy}>Pool fees</Btn>}
                            <Btn on={() => withdrawShare(c.pool)} dis={!publicKey || !!busy || c.treasuryShareWithdrawn}>
                              {c.treasuryShareWithdrawn ? `${TREASURY_SHARE_PCT}% withdrawn` : `Withdraw ${TREASURY_SHARE_PCT}%`}
                            </Btn>
                          </>
                        )}
                        {c.readyToGraduate && (
                          <Btn on={() => graduate(c.pool)} dis={!publicKey || !!busy}>Graduate now</Btn>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-gray-500">
              Meteora's migrator graduates coins automatically when they reach the target; "Graduate now" is only a fallback.
              The {TREASURY_SHARE_PCT}% share always goes to the treasury, whoever presses the button.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}

function Btn({ on, dis, children }) {
  return (
    <button
      onClick={on}
      disabled={dis}
      className="px-2 py-1 rounded-md border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-30 whitespace-nowrap"
    >
      {children}
    </button>
  );
}

// Chart robot (api/chartBot.js): keeps the charts people open ready and checks them
function ChartBotBox() {
  const [st, setSt] = React.useState(null);
  React.useEffect(() => {
    const load = () => fetch("/api/chart-bot", { cache: "no-store" }).then((r) => r.json()).then(setSt).catch(() => {});
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, []);
  if (!st) return null;
  const a = st.chartAnswers10min || {};
  const c = st.checks10min || {};
  const pf = typeof st.gates?.pumpfun === "object" ? st.gates.pumpfun : null;
  const sc = st.smallCharts;
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-1.5 text-sm">
      <h2 className="font-bold text-lg">📈 Chart robot</h2>
      <p className={st.running ? "text-emerald-300" : "text-amber-300"}>
        {st.running ? `Running · last round ${st.lastCycleSecondsAgo ?? "–"}s ago` : "Not running yet (starts with the server)"} · watching {st.watching?.openCharts || 0} open charts and {st.watching?.topRows || 0} top rows
      </p>
      <p className="text-white/70 text-xs">
        Last 10 min: {a.count || 0} chart answers, {a.fromMemory || 0} straight from memory, median {a.medianMs ?? "–"} ms (90% within {a.p90Ms ?? "–"} ms)
      </p>
      <p className="text-white/70 text-xs">
        Checks against the live price: {c.ok || 0} ok, {c.off || 0} off, {c.nothingToCompare || 0} with nothing to compare yet · rebuilt so far: {st.totals?.rebuilt || 0}
      </p>
      {sc && <p className="text-white/70 text-xs">Small charts: {sc.withLine}/{sc.onScreen5min} on screen have a line · read first for missing ones: {st.totals?.sparkFilled || 0}</p>}
      {pf && (
        <p className="text-white/50 text-xs">
          pump.fun feed: {pf.usedLastMinute}/{pf.limitPerMin} reads in the last minute · refused 429 {pf.r429} times{pf.last429 ? ` (last ${new Date(pf.last429).toLocaleTimeString()})` : ""}
        </p>
      )}
      {st.latestIssues?.length > 0 && <p className="text-amber-300/90 text-xs">Latest fix: {st.latestIssues[0].text}</p>}
    </section>
  );
}

// Price robot (api/priceBot.js): one verified price, market cap, liquidity and % change per coin on screen
function PriceBotBox() {
  const [st, setSt] = React.useState(null);
  React.useEffect(() => {
    const load = () => fetch("/api/price-bot", { cache: "no-store" }).then((r) => r.json()).then(setSt).catch(() => {});
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, []);
  if (!st) return null;
  const q = st.quotes || {};
  const src = st.sources || {};
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-1.5 text-sm">
      <h2 className="font-bold text-lg">💲 Price robot</h2>
      <p className={st.running ? "text-emerald-300" : "text-amber-300"}>
        {st.running ? `Running every ${Math.round((st.cycleMs || 2000) / 1000)}s · last round took ${st.lastCycleMs ?? "–"} ms` : "Not running yet (starts with the server)"} · watching {st.watching?.coins || 0} coins on visitors&apos; screens ({st.watching?.coinPages || 0} open coin pages)
      </p>
      <p className="text-white/70 text-xs">
        Exact on-chain (bonding curves): {q.exactOnChain || 0} · verified by two sources: {q.verified || 0} · one source only: {q.singleSource || 0} · sources disagree: {q.sourcesDisagree || 0} · no price: {q.noPrice || 0}
      </p>
      <p className="text-white/50 text-xs">
        Last minute: {src.curveReads?.live ?? 0} on-screen + {src.curveReads?.list ?? 0} list on-chain reads (max {src.curveReads?.maxPerMinute ?? "–"}), {src.jupiterCallsLastMinute ?? 0}/{src.budgetPerMinute?.jup ?? "–"} Jupiter, {src.dexscreenerCallsLastMinute ?? 0}/{src.budgetPerMinute?.dex ?? "–"} DexScreener · SOL ${src.solUsd ? Number(src.solUsd).toFixed(2) : "–"}
      </p>
      <p className="text-white/50 text-xs">
        Caught so far: DexScreener behind the chain {st.totals?.dexBehindCurve || 0} times, Jupiter off {st.totals?.jupOff || 0}, sources disagreeing {st.totals?.conflicts || 0}, 24h changes corrected from real history {st.totals?.gainsFixed || 0}
      </p>
      {st.changes24h && (
        <p className="text-white/50 text-xs">
          24h changes now: {st.changes24h.verified} verified, {st.changes24h.fromRealHistory} from real price history, {st.changes24h.singleSource} one source, {st.changes24h.sourcesDisagree} being checked, {st.changes24h.hiddenNoMatch} hidden (no source matches the real history) · history lookups {src.historyCallsLastMinute ?? 0}/{src.budgetPerMinute?.history ?? "–"} a minute
        </p>
      )}
      {st.issues?.length > 0 && <p className="text-amber-300/90 text-xs">Latest: {st.issues[0].text}</p>}
    </section>
  );
}

// Telegram launch alerts: posts every new coin and graduation to your channel
function LaunchAlertsBox() {
  const [st, setSt] = React.useState(null);
  React.useEffect(() => {
    fetch("/api/launch-alerts", { cache: "no-store" }).then((r) => r.json()).then(setSt).catch(() => setSt({ ready: false }));
  }, []);
  if (!st) return null;
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-1.5 text-sm">
      <h2 className="font-bold text-lg">📣 Telegram launch alerts</h2>
      {st.ready ? (
        <>
          <p className="text-emerald-300">On: posting every new coin and graduation to {st.channel}.</p>
          <p className="text-white/60 text-xs">Posted so far: {st.posted || 0}{st.lastRunAt ? ` · last check ${new Date(st.lastRunAt).toLocaleTimeString()}` : ""}</p>
          {st.errors?.length > 0 && <p className="text-amber-300 text-xs">Last problem: {st.errors[st.errors.length - 1]}</p>}
        </>
      ) : (
        <p className="text-white/60 text-xs">
          Off. To turn it on: make a Telegram channel, create a bot with @BotFather, add the bot to the channel as an admin, then set
          TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL (e.g. @createcrypto_launches) in Hostinger and redeploy.
        </p>
      )}
    </section>
  );
}
