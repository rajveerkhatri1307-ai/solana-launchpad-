import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient, DAMM_V2_MIGRATION_FEE_ADDRESS, deriveDammV2PoolAddress } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { NATIVE_MINT } from "@solana/spl-token";
import { withRpc } from "./solanaRpc";
import { TREASURY_ADDRESS } from "../treasury";
import { botKeypair } from "./feeBot";
import { launchJson, jupIcons, ownGateway } from "./launchFiles";

// Shared by /api/curve and the launch alerts: the site's launch config, one coin's view and
// coin names/logos, all read on-chain.
export const isAddr = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(s || ""));
export const num = (bn, dec = 9) => Number(bn?.toString?.() || 0) / 10 ** dec;

let CONFIG = { value: null, ts: 0 };
const CACHE = new Map(); // key -> { ts, data }

// Name, ticker and logo of coins launched here: Metaplex metadata on-chain (name/symbol/uri),
// then the logo from the uri's JSON. Kept for the server's life (they never change).
const META_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const META = new Map();
// the rest of a coin's launch details (description and its own links), for its website (site/siteData.js); kept apart so
// coin lists stay small
const MORE = new Map();
export const metaMore = (mint) => MORE.get(mint) || null;
const link = (v) => (typeof v === "string" && /^https:\/\/[^\s"<>]{3,300}$/.test(v.trim()) ? v.trim() : "");
function str(buf, at, max) {
  const len = buf.readUInt32LE(at);
  return { v: buf.subarray(at + 4, at + 4 + Math.min(len, max)).toString("utf8").replace(/\0/g, "").trim(), next: at + 4 + len };
}
const IPFS = (u) => String(u || "").replace(/^ipfs:\/\//, "https://gateway.pinata.cloud/ipfs/").replace("https://ipfs.io/ipfs/", "https://gateway.pinata.cloud/ipfs/");
// a metadata file on IPFS: several gateways at once, the first real answer wins (one gateway is often slow or refused)
// ipfs.io answers "429, switching to a service worker gateway only" (Dec 2026): last
const GATEWAYS = ["https://gateway.pinata.cloud/ipfs/", "https://dweb.link/ipfs/", "https://w3s.link/ipfs/", "https://ipfs.io/ipfs/"];
async function metaJson(uri) {
  const own = launchJson(uri);
  if (own) return own;
  const u = IPFS(uri);
  const path = u.includes("/ipfs/") ? u.split("/ipfs/")[1] : "";
  // the site's own gateway first: it serves the site's launches to this server (the public one refuses Hostinger)
  const gw = ownGateway();
  const urls = [...new Set([...(path && gw ? [gw + path] : []), u, ...(path ? GATEWAYS.map((g) => g + path) : [])])].filter((x) => /^https:\/\//.test(x));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    return await Promise.any(
      urls.map(async (x) => {
        const r = await fetch(x, { signal: ctrl.signal });
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        if (!j || typeof j !== "object") throw new Error("not json");
        return j;
      })
    );
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
}
export async function addMeta(connection, list) {
  const now = Date.now();
  // a metadata file that couldn't be read is asked for again after 2 minutes (it used to stay without a logo for the server's life)
  const need = list.map((c) => c.mint).filter((m) => !META.has(m) || (META.get(m).retryAt && now > META.get(m).retryAt));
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
          let read = false;
          try {
            const j = await metaJson(uri);
            image = IPFS(j?.image || "");
            const x = j?.extensions || {};
            MORE.set(m, {
              description: typeof j?.description === "string" ? j.description.slice(0, 1000) : "",
              website: link(j?.website || x.website || j?.external_url),
              twitter: link(j?.twitter || x.twitter),
              telegram: link(j?.telegram || x.telegram),
            });
            read = true;
          } catch {}
          META.set(m, { name: name.v, symbol: symbol.v, uri, image, ...(read && image ? {} : { retryAt: Date.now() + 120000 }) });
        } catch {}
      })
    );
  }
  // no picture from the coin's own file: Jupiter's copy of its logo
  const noImg = list.map((c) => c.mint).filter((m) => META.has(m) && !META.get(m).image);
  if (noImg.length) {
    const icons = await jupIcons(noImg).catch(() => ({}));
    for (const m of noImg) if (icons[m]) META.set(m, { ...META.get(m), image: icons[m] });
  }
  return list.map((c) => {
    const { retryAt, ...meta } = META.get(c.mint) || {};
    return { ...c, ...meta };
  });
}

export async function cached(key, ttl, fn) {
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.ts < ttl) return hit.data;
  const data = await fn();
  CACHE.set(key, { ts: Date.now(), data });
  if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value);
  return data;
}

// The config is the one whose leftover receiver (the 3.69% share) is the treasury and whose fee
// claimer is the fee robot (FEE_BOT_SECRET) or, for settings made without the robot, the treasury.
// CURVE_CONFIG (Hostinger env) pins it; otherwise it is found on-chain.
// The fee robot calls this after creating the launch settings, so they're found at once
globalThis.__prCurveConfigReset = () => {
  CONFIG = { value: null, ts: 0 };
};

export async function findConfig() {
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

export function graduatedPool(baseMint, cfg) {
  try {
    const dammConfig = DAMM_V2_MIGRATION_FEE_ADDRESS[Number(cfg.migrationFeeOption)];
    return dammConfig ? deriveDammV2PoolAddress(dammConfig, baseMint, NATIVE_MINT).toBase58() : null;
  } catch {
    return null;
  }
}

export function poolView(p, cfg) {
  const s = p.account?.poolState || p.account || p;
  const threshold = num(cfg.migrationQuoteThreshold);
  const reserve = num(s.quoteReserve);
  // Real on-chain price on the curve: sqrtPrice is Q64 lamports per base unit (6-decimal coin)
  const sp = Number(s.sqrtPrice?.toString?.() || 0);
  const priceSol = sp > 0 ? (sp / 2 ** 64) ** 2 * 1e-3 : 0;
  const supply = num(cfg.postMigrationTokenSupply || cfg.preMigrationTokenSupply, 6) || 1e9;
  return {
    pool: p.publicKey?.toBase58?.() || null,
    baseVault: s.baseVault?.toBase58?.() || null, // the curve's own coin account (its unsold coins)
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
    // Who owns the supply, from the config itself: sold on the curve, added to the pool at
    // graduation, locked for the creator, and the rest (the treasury's "leftover")
    split: (() => {
      const curve = num(cfg.swapBaseAmount, 6);
      const pool = num(cfg.migrationBaseThreshold, 6);
      const L = cfg.lockedVestingConfig || {};
      const creator = num(L.cliffUnlockAmount, 6) + num(L.amountPerPeriod, 6) * Number(L.numberOfPeriod?.toString?.() || 0);
      if (!(curve > 0) || !(pool > 0)) return null;
      return { curve, pool, creator, platform: Math.max(0, supply - curve - pool - creator) };
    })(),
    liquiditySol: reserve,
    supply,
    launchedAt: Number(s.activationPoint?.toString?.() || 0) || null,
    // The Meteora DAMM v2 pool the coin graduated into (where it trades and earns pool fees)
    dammPool: Number(s.isMigrated) === 1 ? graduatedPool(s.baseMint, cfg) : null,
  };
}

