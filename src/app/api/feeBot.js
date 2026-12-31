// Fee robot: collects the treasury's earnings from every coin launched on CreateCrypto and sends
// them to the treasury wallet, with no button presses.
//
// The robot is its own small wallet (key in Hostinger env FEE_BOT_SECRET, never in the code and
// never the treasury's key). It is the launch settings' fee claimer, so it can sign the claims;
// every claim pays out to the treasury (or to the robot, which forwards the SOL at the end of the
// run). What it does, every coin, every run:
//   - curve trading fees (0.4% of every trade before graduation)  -> treasury
//   - launch fee (0.01 SOL less Meteora's 10%), once               -> treasury
//   - after graduation: graduation fee (1% of the SOL raised)      -> robot -> treasury
//   - after graduation: the 3.69% share (withdrawLeftover)            -> treasury (always the leftover receiver)
//   - after graduation: pool trading fees of its locked position   -> treasury
//   - a coin full for 30+ min that Meteora's migrator hasn't graduated: graduates it
//   - finally, SOL above a small reserve for network fees          -> treasury
// It also sets itself up: registers CreateCrypto on Meteora as a launchpad, and creates the launch settings
// (fee claimer = robot, 3.69% receiver = treasury) the first time it holds enough SOL and none exist.
// Every transaction is simulated first; a failing one is skipped, never sent.
import { Keypair, PublicKey, SystemProgram, Transaction, VersionedTransaction, ComputeBudgetProgram } from "@solana/web3.js";
import { NATIVE_MINT, getAssociatedTokenAddressSync } from "@solana/spl-token";
import BN from "bn.js";
import bs58 from "bs58";
import { DynamicBondingCurveClient, deriveDammV2PoolAddress, DAMM_V2_MIGRATION_FEE_ADDRESS } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { CpAmm, getTokenProgram, getUnClaimLpFee } from "@meteora-ag/cp-amm-sdk";

const MAX_U64 = new BN("18446744073709551615");
export const BOT_RESERVE_LAMPORTS = 20_000_000; // 0.02 SOL kept for network fees and token-account rent
const MIN_CURVE_FEE = 2_000_000; // claim curve trading fees from 0.002 SOL (each claim costs ~0.00001)
// The first claim on a coin also opens the treasury's token account for it (~0.002 SOL deposit, kept in the
// treasury's own account; the 3.69% lands there later). Before graduation, wait for 0.01 SOL so a coin that
// never graduates doesn't cost its own fees in deposits.
const MIN_FIRST_CURVE_FEE = 10_000_000;
const MIN_FINAL_FEE = 200_000; // after graduation the curve fee no longer grows: take what is left
const MIN_POOL_FEE = 2_000_000; // pool trading fees from 0.002 SOL
const MIN_SWEEP = 2_000_000; // forward to the treasury from 0.002 SOL
const MIN_GRADUATE_LAMPORTS = 17_000_000; // graduating (fallback) pays ~0.014 SOL of account rent (measured)
const STUCK_SECONDS = 30 * 60;
// Creating the launch settings pays the config account's rent once (measured ~0.0088 SOL) plus network fees
export const MIN_AUTO_CONFIG_LAMPORTS = 15_000_000;

// The robot's wallet from FEE_BOT_SECRET: a base58 private key (Phantom "Export private key")
// or a JSON array of 64 numbers (Solana CLI keypair file).
export function botKeypair(secret = process.env.FEE_BOT_SECRET) {
  const s = String(secret || "").trim();
  if (!s) return null;
  try {
    const bytes = s.startsWith("[") ? Uint8Array.from(JSON.parse(s)) : bs58.decode(s);
    if (bytes.length === 64) return Keypair.fromSecretKey(bytes);
    if (bytes.length === 32) return Keypair.fromSeed(bytes);
  } catch {}
  return null;
}

const u = (x) => BigInt(x?.toString?.() ?? x ?? 0);
const sol = (lamports) => Number(lamports) / 1e9;

// Sends a transaction signed by the robot: priority fee, simulate, send, re-send every 2 s until confirmed.
export function liveSender(connection, bot) {
  return async (tx, signers = []) => {
    const hasPrice = tx.instructions.some((ix) => ix.programId.equals(ComputeBudgetProgram.programId) && ix.data[0] === 3);
    if (!hasPrice) tx.instructions.unshift(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }));
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = bot.publicKey;
    tx.signatures = [];
    tx.sign(bot, ...signers);
    const raw = tx.serialize();
    // Test-run from the raw bytes: in the server bundle Meteora's SDK can hold its own copy of web3.js, and
    // simulateTransaction(tx) then fails its "instanceof Transaction" check and crashes reading the
    // transaction as a message ("reading 'numRequiredSignatures'"). The wire bytes are the same whatever copy built them.
    const sim = await connection.simulateTransaction(VersionedTransaction.deserialize(raw), { commitment: "confirmed" });
    if (sim.value.err) {
      const why = (sim.value.logs || []).find((l) => /Error Message|Error:|insufficient/i.test(l)) || JSON.stringify(sim.value.err);
      return { ok: false, err: why.replace(/^Program log: /, "").slice(0, 160) };
    }
    const sig = await connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
    const until = Date.now() + 75_000;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 2000));
      const st = (await connection.getSignatureStatuses([sig]).catch(() => null))?.value?.[0];
      if (st?.err) return { ok: false, sig, err: JSON.stringify(st.err).slice(0, 160) };
      if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return { ok: true, sig };
      const h = await connection.getBlockHeight("confirmed").catch(() => 0);
      if (h > lastValidBlockHeight) break;
      connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    }
    return { ok: false, sig, err: "not confirmed in time; tried again next run" };
  };
}

// One full run. `send(tx, extraSigners)` signs with the robot and sends (liveSender, or a test chain).
// `done` remembers one-off claims already found finished, so they aren't re-simulated every run.
export async function runFeeBot({ connection, bot, treasury, send, configs, done = new Set(), now = Math.floor(Date.now() / 1000), partner = null, autoConfig = null }) {
  const client = new DynamicBondingCurveClient(connection, "confirmed");
  const amm = new CpAmm(connection);
  const me = bot.publicKey;
  const actions = [];
  const errors = [];
  const step = async (label, coin, build, extraSigners = [], { quietFail = false } = {}) => {
    let tx;
    try {
      const built = await build();
      tx = built?.transaction || built;
      if (!tx) return false;
      const r = await send(tx, extraSigners.concat(built?.signers || []));
      if (r.ok) {
        actions.push({ label, coin, sig: r.sig || null });
        return true;
      }
      if (!quietFail) errors.push({ label, coin, err: r.err || "failed" });
    } catch (e) {
      if (!quietFail) errors.push({ label, coin, err: String(e?.message || e).slice(0, 160) });
    }
    return false;
  };

  // Registers CreateCrypto as a launchpad on Meteora's program, once: a "partner metadata" account (name,
  // website, logo) tied to the fee claimer. Trading apps read it to show which launchpad a coin came from.
  if (partner && !done.has("partner-metadata")) {
    let has = null;
    try {
      has = await client.state.getPartnerMetadata(me);
    } catch {}
    const exists = Array.isArray(has) ? has.length > 0 : Boolean(has);
    if (exists || (await step("Registered CreateCrypto as a launchpad", null, () => client.partner.createPartnerMetadata({ ...partner, feeClaimer: me, payer: me })))) {
      done.add("partner-metadata");
    }
  }

  let cfgList = configs;
  if (!cfgList) {
    const list = await client.state.getPoolConfigsByOwner(me);
    cfgList = list.filter((c) => c.account.leftoverReceiver?.equals(treasury)).map((c) => ({ address: c.publicKey, account: c.account }));
  }

  // No launch settings yet: create them (once). Read again first, and never when older settings exist
  // (treasury-signed ones, or a pinned CURVE_CONFIG), so a flaky empty answer can't make a second set.
  let configCreated = null;
  let waitingForConfig = false;
  if (!configs && !cfgList.length && autoConfig) {
    const mine = (c) => c.account.leftoverReceiver?.equals(treasury);
    const again = (await client.state.getPoolConfigsByOwner(me)).filter(mine);
    const older = (await client.state.getPoolConfigsByOwner(treasury)).filter(mine);
    if (again.length) {
      cfgList = again.map((c) => ({ address: c.publicKey, account: c.account }));
    } else if (!older.length && !autoConfig.pinned) {
      const bal = await connection.getBalance(me);
      if (bal < MIN_AUTO_CONFIG_LAMPORTS) {
        waitingForConfig = true;
        errors.push({ label: "Create the launch settings", coin: null, err: `The robot needs ${sol(MIN_AUTO_CONFIG_LAMPORTS)} SOL to create them (it holds ${sol(bal).toFixed(4)})` });
      } else {
        const cfgKp = Keypair.generate();
        const ok = await step(
          "Created the launch settings",
          null,
          () => client.partner.createConfig({ config: cfgKp.publicKey, feeClaimer: me, leftoverReceiver: treasury, payer: me, quoteMint: NATIVE_MINT, ...autoConfig.params() }),
          [cfgKp]
        );
        if (ok) configCreated = cfgKp.publicKey.toBase58();
        else waitingForConfig = true;
      }
    }
  }
  let pools = 0;
  for (const cfg of cfgList) {
    const cfgState = cfg.account || (await client.state.getPoolConfig(cfg.address));
    const list = await client.state.getPoolsByConfig(cfg.address);
    for (const p of list) {
      pools++;
      const pool = p.publicKey;
      const st = p.account.poolState || p.account;
      const coin = st.baseMint.toBase58();
      const migrated = Number(st.isMigrated) === 1;

      // Curve trading fees, straight to the treasury
      let minFee = migrated ? MIN_FINAL_FEE : MIN_CURVE_FEE;
      if (!migrated && u(st.partnerQuoteFee) >= BigInt(MIN_CURVE_FEE) && u(st.partnerQuoteFee) < BigInt(MIN_FIRST_CURVE_FEE)) {
        const mintAcc = await connection.getAccountInfo(st.baseMint);
        const ata = getAssociatedTokenAddressSync(st.baseMint, treasury, true, mintAcc?.owner);
        if (!(await connection.getAccountInfo(ata))) minFee = MIN_FIRST_CURVE_FEE;
      }
      if (u(st.partnerQuoteFee) >= BigInt(minFee)) {
        await step(`Trading fees ${sol(u(st.partnerQuoteFee)).toFixed(4)} SOL`, coin, () =>
          client.partner.claimPartnerTradingFee({ pool, feeClaimer: me, payer: me, receiver: treasury, maxBaseAmount: new BN(0), maxQuoteAmount: MAX_U64 })
        );
      }

      // Launch fee, once per coin (the program refuses a second claim; that refusal just marks it done)
      const lk = `launch:${pool.toBase58()}`;
      if (!done.has(lk)) {
        const ok = await step("Launch fee", coin, () => client.partner.claimPartnerPoolCreationFee({ pool, feeReceiver: treasury }), [], { quietFail: true });
        done.add(lk);
        void ok;
      }

      if (!migrated) {
        // Full for a while but not graduated yet (Meteora's migrator normally does this within minutes)
        const full = u(st.quoteReserve) >= u(cfgState.migrationQuoteThreshold);
        const finished = Number(st.finishCurveTimestamp || 0);
        if (full && finished && now - finished > STUCK_SECONDS) {
          const bal = await connection.getBalance(me);
          if (bal >= MIN_GRADUATE_LAMPORTS) {
            await step("Creator lock", coin, () => client.migration.createLocker({ payer: me, pool }), [], { quietFail: true });
            await step("Graduate coin", coin, async () => {
              const r = await client.migration.migrateToDammV2({ payer: me, pool });
              return { transaction: r.transaction, signers: [r.firstPositionNftKeypair, r.secondPositionNftKeypair] };
            });
          } else {
            errors.push({ label: "Graduate coin", coin, err: "robot needs 0.017 SOL to graduate a coin Meteora hasn't" });
          }
        }
        continue;
      }

      // Graduation fee (to the robot, forwarded below)
      if ((Number(st.migrationFeeWithdrawStatus) & 4) === 0) {
        await step("Graduation fee", coin, () => client.partner.partnerWithdrawMigrationFee({ pool, sender: me }), [], { quietFail: true });
      }
      // The 3.69% share always goes to the leftover receiver = treasury
      if (Number(st.isWithdrawLeftover) === 0) {
        await step("3.69% share to treasury", coin, () => client.migration.withdrawLeftover({ payer: me, pool }));
      }
      // Pool trading fees of the robot's locked position, paid straight to the treasury
      try {
        const opt = DAMM_V2_MIGRATION_FEE_ADDRESS[Number(cfgState.migrationFeeOption)];
        if (opt) {
          const dammPool = deriveDammV2PoolAddress(opt, st.baseMint, NATIVE_MINT);
          const positions = await amm.getUserPositionByPool(dammPool, me);
          if (positions.length) {
            const ps = await amm.fetchPoolState(dammPool);
            const solIsA = ps.tokenAMint.equals(NATIVE_MINT);
            for (const pos of positions) {
              const fee = getUnClaimLpFee(ps, pos.positionState, now);
              const solFee = u(solIsA ? fee.feeTokenA : fee.feeTokenB);
              const coinFee = u(solIsA ? fee.feeTokenB : fee.feeTokenA);
              if (solFee < BigInt(MIN_POOL_FEE) && !(coinFee > 0n && solFee >= BigInt(MIN_FINAL_FEE))) continue;
              await step(`Pool fees ${sol(solFee).toFixed(4)} SOL`, coin, () =>
                amm.claimPositionFee({
                  owner: me,
                  feePayer: me,
                  receiver: treasury,
                  tempWSolAccount: me,
                  pool: dammPool,
                  position: pos.position,
                  positionNftAccount: pos.positionNftAccount,
                  tokenAMint: ps.tokenAMint,
                  tokenBMint: ps.tokenBMint,
                  tokenAVault: ps.tokenAVault,
                  tokenBVault: ps.tokenBVault,
                  tokenAProgram: getTokenProgram(ps.tokenAFlag),
                  tokenBProgram: getTokenProgram(ps.tokenBFlag),
                })
              );
            }
          }
        }
      } catch (e) {
        errors.push({ label: "Pool fees", coin, err: String(e?.message || e).slice(0, 160) });
      }
    }
  }

  // Forward the robot's SOL above the reserve to the treasury: never while the launch settings don't exist yet
  // (creating them needs the SOL; the first live run forwarded 0.015 SOL before a failed attempt to create them)
  let forwarded = 0;
  const bal = await connection.getBalance(me);
  const extra = bal - BOT_RESERVE_LAMPORTS - 10_000;
  const noSettings = !configCreated && (waitingForConfig || (!configs && !cfgList.length));
  if (extra >= MIN_SWEEP && !noSettings) {
    const ok = await step(`Sent ${sol(extra).toFixed(4)} SOL to treasury`, null, () =>
      new Transaction().add(SystemProgram.transfer({ fromPubkey: me, toPubkey: treasury, lamports: extra }))
    );
    if (ok) forwarded = sol(extra);
  }
  const botSol = sol(await connection.getBalance(me));
  return { pools, configs: cfgList.length, actions, errors, forwarded, botSol, configCreated, waitingForConfig };
}

// ---- Server schedule (shared by instrumentation.js and the API routes through globalThis) ----
const EVERY_MS = 2 * 60 * 60_000;
const S = (globalThis.__prFeeBot ||= { running: false, lastRunAt: 0, last: null, history: [], done: new Set(), timer: null, totalSol: 0 });

export function feeBotStatus() {
  const bot = botKeypair();
  const raw = String(process.env.FEE_BOT_SECRET || "").trim();
  return {
    ready: Boolean(bot),
    // Why it isn't ready (never the key itself): no variable reached the server, or its value isn't a private key
    keyProblem: bot ? null : !raw ? "missing" : raw.split(/\s+/).length >= 12 ? "seed-phrase" : "unreadable",
    address: bot ? bot.publicKey.toBase58() : null,
    running: S.running,
    lastRunAt: S.lastRunAt || null,
    nextRunAt: S.lastRunAt ? S.lastRunAt + EVERY_MS : null,
    last: S.last,
    history: S.history.slice(0, 20),
    forwardedSinceStart: S.totalSol,
  };
}

export async function runFeeBotOnce(reason = "schedule") {
  if (S.running) return S.last;
  const bot = botKeypair();
  if (!bot) return null;
  S.running = true;
  try {
    const [{ withRpc }, { TREASURY_ADDRESS }] = await Promise.all([import("./solanaRpc"), import("../treasury")]);
    const treasury = new PublicKey(TREASURY_ADDRESS);
    if (bot.publicKey.equals(treasury)) {
      S.last = { at: Date.now(), reason, error: "FEE_BOT_SECRET is the treasury's own key. Use a separate robot wallet." };
      return S.last;
    }
    const site = (process.env.SITE_URL || "https://createcrypto.in").replace(/\/+$/, "");
    const partner = { name: "CreateCrypto", website: site, logo: `${site}/logo.png` };
    const pinned = Boolean((process.env.CURVE_CONFIG || process.env.NEXT_PUBLIC_CURVE_CONFIG || "").trim());
    let autoConfig = null;
    if (!pinned) {
      const [{ getSolUsd }, { buildCurveParams }] = await Promise.all([import("./solUsd"), import("../curveSettings")]);
      const solUsd = Number(await getSolUsd().catch(() => 0));
      // The start/graduation market caps are fixed in SOL at today's live price; no price, no settings
      if (solUsd > 0) autoConfig = { params: () => buildCurveParams(solUsd), solUsd };
    }
    const res = await withRpc((connection) => runFeeBot({ connection, bot, treasury, send: liveSender(connection, bot), done: S.done, partner, autoConfig }), { skip: ["publicnode"] });
    if (res.configCreated) globalThis.__prCurveConfigReset?.();
    S.totalSol += res.forwarded || 0;
    S.last = { at: Date.now(), reason, ...res };
    for (const a of res.actions) S.history.unshift({ at: Date.now(), ...a });
    S.history = S.history.slice(0, 50);
    return S.last;
  } catch (e) {
    S.last = { at: Date.now(), reason, error: String(e?.message || e).slice(0, 200) };
    return S.last;
  } finally {
    S.lastRunAt = Date.now();
    S.running = false;
  }
}

// Called on server start: first run after 90 s, then every 2 hours.
export function startFeeBot() {
  if (S.timer || !botKeypair()) return;
  S.timer = setTimeout(function tick() {
    runFeeBotOnce("schedule").finally(() => {
      // Until the launch settings exist, check every 2 minutes (so they appear soon after the robot is funded)
      S.timer = setTimeout(tick, S.last?.waitingForConfig || S.last?.configs === 0 ? 2 * 60_000 : EVERY_MS);
      S.timer.unref?.();
    });
  }, 90_000);
  S.timer.unref?.();
}

// Called by /api/curve: if the server slept through a run, start one in the background.
export function kickFeeBot() {
  if (!botKeypair() || S.running || (!S.lastRunAt && S.timer)) return; // the first scheduled run is already coming
  const gap = S.last?.waitingForConfig || S.last?.configs === 0 ? 2 * 60_000 : EVERY_MS + 10 * 60_000;
  if (Date.now() - S.lastRunAt > gap) runFeeBotOnce("catch-up").catch(() => {});
}
