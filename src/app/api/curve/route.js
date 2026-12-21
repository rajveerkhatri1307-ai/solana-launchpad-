import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient, DAMM_V2_MIGRATION_FEE_ADDRESS, deriveDammV2PoolAddress } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { NATIVE_MINT } from "@solana/spl-token";
import { CpAmm } from "@meteora-ag/cp-amm-sdk";
import { withRpc } from "../solanaRpc";
import { getSolUsd } from "../solUsd";
import { TREASURY_ADDRESS } from "../../treasury";
import { botKeypair, feeBotStatus, kickFeeBot } from "../feeBot";

export const dynamic = "force-dynamic";

// Bonding-curve launches (Meteora Dynamic Bonding Curve).
//   GET /api/curve                 -> the site's launch config (or null until /admin creates it)
//   GET /api/curve?mint=<mint>     -> one coin's real curve status
//   GET /api/curve?creator=<addr>  -> coins that wallet launched on the site's config
//   GET /api/curve?all=1           -> every coin on the config, with the treasury's unclaimed fees
// All figures are read from the program's accounts; nothing is estimated.

const isAddr = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(s || ""));
const num = (bn, dec = 9) => Number(bn?.toString?.() || 0) / 10 ** dec;

let CONFIG = { value: null, ts: 0 };
const CACHE = new Map(); // key -> { ts, data }

// Name, ticker and logo of coins launched here: Metaplex metadata on-chain (name/symbol/uri),
// then the logo from the uri's JSON. Kept for the server's life (they never change).
const META_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const META = new Map();
function str(buf, at, max) {
  const len = buf.readUInt32LE(at);
  return { v: buf.subarray(at + 4, at + 4 + Math.min(len, max)).toString("utf8").replace(/\0/g, "").trim(), next: at + 4 + len };
}
const IPFS = (u) => String(u || "").replace(/^ipfs:\/\//, "https://ipfs.io/ipfs/");
async function addMeta(connection, list) {
  const need = list.map((c) => c.mint).filter((m) => !META.has(m));
  for (let i = 0; i < need.length; i += 100) {
    const part = need.slice(i, i + 100);
    const pdas = part.map((m) => PublicKey.findProgramAddressSync([Buffer.from("metadata"), META_PROGRAM.toBuffer(), new PublicKey(m).toBuffer()], META_PROGRAM)[0]);
    const accs = await connection.getMultipleAccountsInfo(pdas).catch(() => []);
    await Promise.all(
      part.map(async (m, k) => {
        const d = accs?.[k]?.data;
        if (!d || d.length < 70) return;
        try {
          const name = str(d, 65, 32);
          const symbol = str(d, name.next, 10);
          const uri = str(d, symbol.next, 200).v;
          let image = "";
          try {
            const j = await (await fetch(IPFS(uri), { signal: AbortSignal.timeout(5000) })).json();
            image = IPFS(j?.image || "");
          } catch {}
          META.set(m, { name: name.v, symbol: symbol.v, uri, image });
        } catch {}
      })
    );
  }
  return list.map((c) => ({ ...c, ...(META.get(c.mint) || {}) }));
}

async function cached(key, ttl, fn) {
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.ts < ttl) return hit.data;
  const data = await fn();
  CACHE.set(key, { ts: Date.now(), data });
  if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value);
  return data;
}

// The config is the one whose leftover receiver (the 5% share) is the treasury and whose fee
// claimer is the fee robot (FEE_BOT_SECRET) or, for settings made without the robot, the treasury.
// CURVE_CONFIG (Hostinger env) pins it; otherwise it is found on-chain.
async function findConfig() {
  const pinned = (process.env.CURVE_CONFIG || process.env.NEXT_PUBLIC_CURVE_CONFIG || "").trim();
  if (CONFIG.value && Date.now() - CONFIG.ts < 10 * 60_000) return CONFIG.value;
  if (!pinned && CONFIG.ts && !CONFIG.value && Date.now() - CONFIG.ts < 30_000) return null;
  const found = await withRpc(async (connection) => {
    const client = new DynamicBondingCurveClient(connection, "confirmed");
    if (isAddr(pinned)) {
      const c = await client.state.getPoolConfig(new PublicKey(pinned));
      return c ? { address: pinned, account: c } : null;
    }
    const bot = botKeypair();
    const owners = [bot?.publicKey, new PublicKey(TREASURY_ADDRESS)].filter(Boolean);
    let mine = [];
    for (const owner of owners) {
      const list = await client.state.getPoolConfigsByOwner(owner);
      mine = list.filter((c) => c.account.leftoverReceiver?.toBase58() === TREASURY_ADDRESS);
      if (mine.length) break; // the robot's settings win over old treasury-signed ones
    }
    if (!mine.length) return null;
    // Oldest config wins, so a second one created by mistake never takes over
    return { address: mine[mine.length - 1].publicKey.toBase58(), account: mine[mine.length - 1].account, all: mine.map((c) => c.publicKey.toBase58()) };
  }, { skip: ["publicnode"] });
  CONFIG = { value: found, ts: Date.now() };
  return found;
}

function graduatedPool(baseMint, cfg) {
  try {
    const dammConfig = DAMM_V2_MIGRATION_FEE_ADDRESS[Number(cfg.migrationFeeOption)];
    return dammConfig ? deriveDammV2PoolAddress(dammConfig, baseMint, NATIVE_MINT).toBase58() : null;
  } catch {
    return null;
  }
}

function poolView(p, cfg) {
  const s = p.account?.poolState || p.account || p;
  const threshold = num(cfg.migrationQuoteThreshold);
  const reserve = num(s.quoteReserve);
  // Real on-chain price on the curve: sqrtPrice is Q64 lamports per base unit (6-decimal coin)
  const sp = Number(s.sqrtPrice?.toString?.() || 0);
  const priceSol = sp > 0 ? (sp / 2 ** 64) ** 2 * 1e-3 : 0;
  const supply = num(cfg.postMigrationTokenSupply || cfg.preMigrationTokenSupply, 6) || 1e9;
  return {
    pool: p.publicKey?.toBase58?.() || null,
    mint: s.baseMint.toBase58(),
    creator: s.creator.toBase58(),
    config: s.config.toBase58(),
    solRaised: reserve,
    solToGraduate: threshold,
    progress: threshold > 0 ? Math.min(1, reserve / threshold) : 0,
    graduated: Number(s.isMigrated) === 1,
    readyToGraduate: threshold > 0 && reserve >= threshold && Number(s.isMigrated) !== 1,
    treasuryShareWithdrawn: Number(s.isWithdrawLeftover) === 1,
    partnerFeeSol: num(s.partnerQuoteFee),
    creatorFeeSol: num(s.creatorQuoteFee),
    migrationFeeWithdrawStatus: Number(s.migrationFeeWithdrawStatus || 0),
    priceSol,
    mcapSol: priceSol * supply,
    liquiditySol: reserve,
    supply,
    launchedAt: Number(s.activationPoint?.toString?.() || 0) || null,
    // The Meteora DAMM v2 pool the coin graduated into (where it trades and earns pool fees)
    dammPool: Number(s.isMigrated) === 1 ? graduatedPool(s.baseMint, cfg) : null,
  };
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const creator = String(searchParams.get("creator") || "").trim();
  const all = searchParams.get("all") === "1";
  try {
    const found = await findConfig();
    const solUsd = await getSolUsd().catch(() => 0);
    const feeBot = feeBotStatus();
    if (!found) {
      return NextResponse.json({ config: null, treasury: TREASURY_ADDRESS, solUsd, feeBot }, { headers: { "Cache-Control": "no-store" } });
    }
    kickFeeBot();
    const cfg = found.account;
    const config = {
      address: found.address,
      solToGraduate: num(cfg.migrationQuoteThreshold),
      launchFeeSol: num(cfg.creationFee ?? cfg.poolCreationFee ?? 0),
      feeClaimer: cfg.feeClaimer?.toBase58?.() || null,
      others: found.all || [],
    };

    if (isAddr(mint)) {
      const data = await cached(`m:${mint}`, 15_000, () =>
        withRpc(async (connection) => {
          const client = new DynamicBondingCurveClient(connection, "confirmed");
          const p = await client.state.getPoolByBaseMint(new PublicKey(mint));
          if (!p) return null;
          const c = p.account.poolState.config.toBase58() === found.address ? cfg : await client.state.getPoolConfig(p.account.poolState.config);
          const view = { ...poolView(p, c), onSiteConfig: p.account.poolState.config.toBase58() === found.address };
          // After graduation the coin trades in its Meteora DAMM v2 pool: read price and SOL there
          if (view.graduated && view.dammPool) {
            try {
              const ps = await new CpAmm(connection).fetchPoolState(new PublicKey(view.dammPool));
              const raw = (Number(ps.sqrtPrice.toString()) / 2 ** 64) ** 2;
              const coinIsA = ps.tokenAMint.toBase58() === mint;
              view.priceSol = (coinIsA ? raw : 1 / raw) * 1e-3;
              view.mcapSol = view.priceSol * view.supply;
              const vault = coinIsA ? ps.tokenBVault : ps.tokenAVault;
              view.liquiditySol = (await connection.getTokenAccountBalance(vault)).value.uiAmount || 0;
            } catch {}
          }
          return view;
        }, { skip: ["publicnode"] })
      );
      return NextResponse.json({ config, solUsd, coin: data }, { headers: { "Cache-Control": "no-store" } });
    }

    if (isAddr(creator) || all) {
      const key = all ? "all" : `c:${creator}`;
      const list = await cached(key, 20_000, () =>
        withRpc(async (connection) => {
          const client = new DynamicBondingCurveClient(connection, "confirmed");
          const pools = all
            ? await client.state.getPoolsByConfig(new PublicKey(found.address))
            : (await client.state.getPoolsByCreator(new PublicKey(creator))).filter(
                (p) => (p.account.poolState || p.account).config.toBase58() === found.address
              );
          return addMeta(connection, pools.map((p) => poolView(p, cfg)));
        }, { skip: ["publicnode"] })
      );
      return NextResponse.json({ config, solUsd, coins: list }, { headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ config, solUsd, treasury: TREASURY_ADDRESS, feeBot }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Could not read the bonding curve" }, { status: 502 });
  }
}
