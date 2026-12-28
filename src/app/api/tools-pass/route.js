import { NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";
import { PublicKey } from "@solana/web3.js";
import { withRpc } from "../solanaRpc";
import { tooMany } from "../visitor";

export const dynamic = "force-dynamic";

// Tools passes are verified from real payments to the fee wallet on Solana, so a pass works
// on any device and can't be unlocked by editing the browser.
const PLANS = { 15000000: { id: "6m", label: "6 Months Pass", days: 180 }, 20000000: { id: "1y", label: "1 Year Pass", days: 365 } };
const TREASURY = (() => {
  try {
    return new PublicKey((process.env.NEXT_PUBLIC_TREASURY_WALLET || "").trim() || "14jfSysw4Gds2SzNf7oP1AXLEC7ePJC79MG9gnGemAxj").toBase58();
  } catch {
    return "14jfSysw4Gds2SzNf7oP1AXLEC7ePJC79MG9gnGemAxj";
  }
})();
const IGNORED_PROGRAMS = new Set([
  "ComputeBudget111111111111111111111111111111",
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
  "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95", // Lighthouse: safety checks Phantom adds to transactions
]);
const LOOKBACK_SEC = 370 * 86400;
const NO_EMPTY_HISTORY = { skip: ["publicnode"] };
const FILE = path.join(os.tmpdir(), "pumproyal-tools-passes-v1.json");

const S = (globalThis.__toolsPass ||= { passes: {}, newest: null, scannedAt: 0, scanning: null, loaded: false });

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (j?.treasury === TREASURY) {
      S.passes = j.passes || {};
      S.newest = j.newest || null;
    }
  } catch {}
}
function save() {
  try {
    fs.writeFileSync(FILE, JSON.stringify({ treasury: TREASURY, passes: S.passes, newest: S.newest }));
  } catch {}
}

// A pass payment is a transaction whose only real instruction is one SOL transfer of a plan
// price to the fee wallet (coin-creation and pool fees include other instructions).
function passFromTx(tx, sig) {
  if (!tx || tx.meta?.err || !tx.blockTime) return null;
  const ixs = (tx.transaction?.message?.instructions || []).filter((ix) => !IGNORED_PROGRAMS.has(ix.programId?.toString()));
  if (ixs.length !== 1) return null;
  const ix = ixs[0];
  if (ix.program !== "system" || ix.parsed?.type !== "transfer") return null;
  const { source, destination, lamports } = ix.parsed.info || {};
  const plan = PLANS[Number(lamports)];
  if (!plan || destination !== TREASURY || !source) return null;
  return { wallet: source, plan: plan.label, sol: Number(lamports) / 1e9, paidAt: tx.blockTime * 1000, expiresAt: (tx.blockTime + plan.days * 86400) * 1000, sig };
}

function addPass(p) {
  if (!p) return;
  const cur = S.passes[p.wallet];
  // Several passes stack: a new one starts when the current one ends
  if (cur && cur.sigs?.includes(p.sig)) return;
  const start = cur && cur.expiresAt > p.paidAt ? cur.expiresAt : p.paidAt;
  const days = (p.expiresAt - p.paidAt) / 86400000;
  S.passes[p.wallet] = {
    plan: p.plan,
    sol: p.sol,
    expiresAt: start + days * 86400000,
    sig: p.sig,
    sigs: [...(cur?.sigs || []), p.sig].slice(-20),
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TX_OPTS = { maxSupportedTransactionVersion: 0, commitment: "confirmed" };

async function parseSigs(connection, sigs) {
  const out = [];
  for (let i = 0; i < sigs.length; i += 10) {
    const batch = sigs.slice(i, i + 10);
    let txs;
    try {
      txs = await connection.getParsedTransactions(batch, TX_OPTS);
    } catch {
      // Batch refused (rate limit): fetch one by one, slowly
      txs = [];
      for (const sig of batch) {
        for (let attempt = 0; ; attempt++) {
          await sleep(400 * 2 ** attempt);
          try {
            txs.push(await connection.getParsedTransaction(sig, TX_OPTS));
            break;
          } catch (e) {
            // Newer transaction formats can't be read by this library; pass payments made
            // on this site are classic transactions, so those are skipped
            if (/Transaction version/i.test(String(e?.message))) {
              txs.push(null);
              break;
            }
            if (attempt >= 4) throw e;
          }
        }
      }
    }
    txs.forEach((tx, k) => out.push(passFromTx(tx, batch[k])));
  }
  return out.filter(Boolean);
}

async function scan() {
  load();
  if (S.scanning) return S.scanning;
  if (Date.now() - S.scannedAt < 20000) return;
  S.scanning = withRpc(async (connection) => {
    const treasury = new PublicKey(TREASURY);
    const cutoff = Date.now() / 1000 - LOOKBACK_SEC;
    const found = [];
    let before;
    for (let page = 0; page < 20; page++) {
      const list = await connection.getSignaturesForAddress(treasury, { before, until: S.newest || undefined, limit: 1000 }, "confirmed");
      if (!list.length) break;
      found.push(...list.filter((s) => !s.err && (!s.blockTime || s.blockTime >= cutoff)));
      before = list.at(-1).signature;
      if (list.length < 1000 || (list.at(-1).blockTime && list.at(-1).blockTime < cutoff)) break;
    }
    const passes = await parseSigs(connection, found.map((s) => s.signature).reverse()); // oldest first, so stacking works
    passes.forEach(addPass);
    if (found.length) S.newest = found[0].signature;
    S.scannedAt = Date.now();
    save();
  }, NO_EMPTY_HISTORY).finally(() => {
    S.scanning = null;
  });
  return S.scanning;
}

export async function GET(request) {
  const busy = tooMany(request, "tools-pass", 60);
  if (busy) return busy;
  const { searchParams } = new URL(request.url);
  const wallet = String(searchParams.get("wallet") || "").trim();
  const sig = String(searchParams.get("sig") || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) return NextResponse.json({ error: "Invalid wallet." }, { status: 400 });

  try {
    load();
    if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(sig)) {
      // Just paid: check that exact transaction instead of waiting for a scan
      const p = await withRpc(async (connection) => (await parseSigs(connection, [sig]))[0] || null, NO_EMPTY_HISTORY);
      if (p && p.wallet === wallet) {
        addPass(p);
        save();
      }
    } else {
      await scan();
    }
  } catch (err) {
    const cached = S.passes[wallet];
    if (!cached) return NextResponse.json({ active: false, error: err?.message || "Could not check right now." }, { status: 503 });
  }

  const p = S.passes[wallet];
  const active = Boolean(p && p.expiresAt > Date.now());
  return NextResponse.json({ active, plan: p?.plan || null, expiresAt: p?.expiresAt || null, sig: p?.sig || null });
}
