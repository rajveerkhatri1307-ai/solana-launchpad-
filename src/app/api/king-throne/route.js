import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { checkCoins, checkCoinNow } from "../coinSafety";
import { withRpc } from "../solanaRpc";
import { readMetadata } from "../../tools/solanaTools";
import { fromDexPair, cleanLogo } from "../../searchMappers";
import { fxRates } from "../fxRates";
import { getSolUsd } from "../solUsd";
import { KING_INR } from "../../curveFacts";
import { bodyJson } from "../reqBody";

export const dynamic = "force-dynamic";

// King of the Hill: a paid 24h spot on the #1 banner, seen by every visitor.
// The blockchain is the record: a claim is a payment to the fee wallet worth KING_INR (a flat ₹4,650, paid in SOL)
// carrying the memo "pumproyal-throne:<mint>". The SOL it takes is worked out from today's rupee rate (fxRates) and SOL
// price (getSolUsd); a payment counts when it holds at least 80% of today's figure, so a SOL move between paying and the
// check never refuses an honest claim (claims paid before the change were 1 SOL, more than that). Claims queue: each one
// starts when the one before it ends, so nobody's paid 24 hours is cut short.
const P = (globalThis.__thronePrice ||= { lamports: 0, usd: 0, solUsd: 0, inrPerUsd: 0, at: 0 });
async function price() {
  if (P.lamports && Date.now() - P.at < 60000) return P;
  try {
    const [fx, sol] = await Promise.all([fxRates(), getSolUsd()]);
    const inr = Number(fx?.rates?.INR) || 0;
    if (inr > 0 && sol > 0) Object.assign(P, { usd: KING_INR / inr, solUsd: sol, inrPerUsd: inr, lamports: Math.ceil((KING_INR / inr / sol) * 1e9), at: Date.now() });
  } catch {}
  return P;
}
const minLamports = () => (P.lamports ? Math.floor(P.lamports * 0.8) : Infinity);
const SLOT_MS = 24 * 3600 * 1000;
const MEMO_PREFIX = "pumproyal-throne:";
const LOOKBACK_SEC = 30 * 86400;
const TREASURY = (() => {
  try {
    return new PublicKey((process.env.NEXT_PUBLIC_TREASURY_WALLET || "").trim() || "14jfSysw4Gds2SzNf7oP1AXLEC7ePJC79MG9gnGemAxj").toBase58();
  } catch {
    return "14jfSysw4Gds2SzNf7oP1AXLEC7ePJC79MG9gnGemAxj";
  }
})();
const NO_EMPTY_HISTORY = { skip: ["publicnode"] };
const TX_OPTS = { maxSupportedTransactionVersion: 0, commitment: "confirmed" };
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const S = (globalThis.__throne ||= { claims: {}, scannedAt: 0, scanning: null, coins: new Map() });

function memoMint(text) {
  const m = String(text || "").match(/pumproyal-throne:([1-9A-HJ-NP-Za-km-z]{32,44})/);
  return m ? m[1] : null;
}

// A claim needs both: a transfer to the fee wallet worth the King price (minLamports) and the throne memo.
function claimFromTx(tx, sig) {
  if (!tx || tx.meta?.err || !tx.blockTime) return null;
  const ixs = [...(tx.transaction?.message?.instructions || []), ...(tx.meta?.innerInstructions || []).flatMap((x) => x.instructions || [])];
  let mint = null;
  let paid = 0;
  let payer = null;
  for (const ix of ixs) {
    if (ix.program === "spl-memo") mint = mint || memoMint(typeof ix.parsed === "string" ? ix.parsed : "");
    if (ix.program === "system" && ix.parsed?.type === "transfer" && ix.parsed.info?.destination === TREASURY) {
      paid += Number(ix.parsed.info.lamports) || 0;
      payer = payer || ix.parsed.info.source;
    }
  }
  if (!mint || paid < minLamports()) return null;
  return { sig, mint, payer, paidAt: tx.blockTime * 1000, sol: paid / 1e9 };
}

function schedule() {
  const list = Object.values(S.claims).sort((a, b) => a.paidAt - b.paidAt);
  let end = 0;
  return list.map((c) => {
    const startsAt = Math.max(c.paidAt, end);
    end = startsAt + SLOT_MS;
    return { ...c, startsAt, expiresAt: end };
  });
}

async function verifySig(sig) {
  return withRpc(async (connection) => claimFromTx(await connection.getParsedTransaction(sig, TX_OPTS), sig), NO_EMPTY_HISTORY);
}

async function scan() {
  if (S.scanning) return S.scanning;
  if (!P.lamports) return; // no price to judge payments by yet: read the history next time
  if (Date.now() - S.scannedAt < 60000) return;
  S.scanning = withRpc(async (connection) => {
    const cutoff = Date.now() / 1000 - LOOKBACK_SEC;
    const list = await connection.getSignaturesForAddress(new PublicKey(TREASURY), { limit: 1000 }, "confirmed");
    const hits = list.filter((s) => !s.err && (!s.blockTime || s.blockTime >= cutoff) && String(s.memo || "").includes(MEMO_PREFIX) && !S.claims[s.signature]);
    for (const h of hits) {
      try {
        const c = claimFromTx(await connection.getParsedTransaction(h.signature, TX_OPTS), h.signature);
        if (c) S.claims[c.sig] = c;
      } catch {}
    }
    S.scannedAt = Date.now();
  }, NO_EMPTY_HISTORY).finally(() => {
    S.scanning = null;
  });
  return S.scanning;
}

// The crowned coin's live market from DexScreener (its deepest pool), or, for a coin with
// no pool yet, its on-chain name, ticker and logo with no figures.
async function coinFor(mint) {
  const hit = S.coins.get(mint);
  if (hit && Date.now() - hit.at < 60000) return hit.coin;
  let coin = null;
  try {
    const r = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const pairs = r.ok ? await r.json() : [];
    const own = (Array.isArray(pairs) ? pairs : []).filter((p) => p?.baseToken?.address === mint && Number(p.priceUsd) > 0);
    own.sort((a, b) => (Number(b.liquidity?.usd) || 0) + (Number(b.volume?.h24) || 0) - (Number(a.liquidity?.usd) || 0) - (Number(a.volume?.h24) || 0));
    if (own[0]) coin = fromDexPair(own[0]);
  } catch {}
  if (!coin) {
    try {
      const meta = await withRpc((connection) => readMetadata(connection, new PublicKey(mint)));
      if (meta?.name) {
        let image = "";
        try {
          const j = await fetch(meta.uri.replace(/^ipfs:\/\//, "https://gateway.pinata.cloud/ipfs/"), { signal: AbortSignal.timeout(6000) }).then((r) => r.json());
          image = cleanLogo(j?.image);
        } catch {}
        coin = {
          pairAddress: mint,
          chainId: "solana",
          baseToken: { address: mint, name: meta.name.slice(0, 28), symbol: meta.symbol.slice(0, 12) },
          info: { imageUrl: image },
          priceUsd: null,
          priceChange: { m5: null, h1: null, h6: null, h24: null },
          volume: { h24: null },
          liquidity: { usd: null },
          marketCap: null,
          noMarket: true,
        };
      }
    } catch {}
  }
  if (coin) S.coins.set(mint, { coin, at: Date.now() });
  return coin;
}

async function state() {
  const now = Date.now();
  const slots = schedule().filter((s) => s.expiresAt > now);
  const cur = slots.find((s) => s.startsAt <= now) || null;
  let coin = cur ? await coinFor(cur.mint) : null;
  // a paid king that has since failed the safety check (honeypot, can't be sold, flagged) isn't shown
  if (coin) {
    const sv = (await checkCoins([{ mint: cur.mint }]).catch(() => ({})))[cur.mint];
    if (sv && !sv.ok) coin = null;
  }
  return {
    priceInr: KING_INR,
    priceUsd: P.usd || null,
    priceSol: P.lamports ? P.lamports / 1e9 : null,
    lamports: P.lamports || null,
    treasury: TREASURY,
    king: cur && coin ? { mint: cur.mint, coin, startsAt: cur.startsAt, expiresAt: cur.expiresAt, sig: cur.sig } : null,
    queue: slots.filter((s) => s.startsAt > now).map((s) => ({ mint: s.mint, startsAt: s.startsAt, expiresAt: s.expiresAt })),
    nextFreeAt: slots.length ? slots.at(-1).expiresAt : now,
  };
}

export async function GET(request) {
  // ?mint= checks a coin before anyone pays for it
  const mint = new URL(request.url).searchParams.get("mint");
  if (mint != null) {
    if (!MINT_RE.test(mint.trim())) return NextResponse.json({ coin: null, error: "Enter a valid Solana token address." }, { status: 400 });
    const sv = await checkCoinNow(mint.trim()).catch(() => null);
    if (sv && !sv.ok) return NextResponse.json({ coin: null, error: `This coin can't be crowned: ${sv.why}.` });
    return NextResponse.json({ coin: await coinFor(mint.trim()) });
  }
  await price();
  try {
    await scan();
  } catch {}
  return NextResponse.json(await state(), { headers: { "Cache-Control": "no-store" } });
}

// Called right after a payment, so the crown shows at once instead of on the next scan.
export async function POST(request) {
  let body = {};
  try {
    body = await bodyJson(request, 16 * 1024);
  } catch {}
  const sig = String(body?.sig || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(sig)) return NextResponse.json({ error: "Invalid transaction signature." }, { status: 400 });
  await price();
  let claim = null;
  for (let i = 0; i < 5 && !claim; i++) {
    try {
      claim = await verifySig(sig);
    } catch {}
    if (!claim) await new Promise((r) => setTimeout(r, 2000));
  }
  if (!claim || !MINT_RE.test(claim.mint)) {
    return NextResponse.json({ error: "That transaction isn't a confirmed King of the Hill payment yet. If you just paid, wait a moment and refresh." }, { status: 404 });
  }
  S.claims[claim.sig] = claim;
  const st = await state();
  const mine = schedule().find((s) => s.sig === claim.sig);
  return NextResponse.json({ ...st, claim: mine || null });
}
