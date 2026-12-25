import fs from "fs";
import os from "os";
import path from "path";

// Coin safety for coins on other chains (BNB Chain, Base, Ethereum, Arbitrum…): a coin is listed only
// after GoPlus Security (the free token-security API wallets and DEX screeners use) has analysed its
// contract and simulated buying and selling it. Hidden when (all real data, nothing guessed):
//   it is a honeypot (the sell simulation fails), holders can't sell everything, it can't be bought,
//   buy or sell tax over 10%, unpublished contract code, a hidden owner, an owner who can take control
//   back, change balances, set a tax per wallet or self-destruct the contract, a creator who made
//   honeypots before, an airdrop scam or a copy of a known coin;
//   while the owner is still in control (not renounced): more coins can be minted, transfers paused,
//   wallets blacklisted, the tax raised, sells time-locked or capped, or the contract swapped (proxy);
//   wallets (not contracts: pools, lockers, launchpad vaults; not locked or burn addresses) owning over 60%.
// Coins on GoPlus's trust list pass. A coin GoPlus hasn't finished analysing waits (asked again after
// 10 minutes). Chains GoPlus doesn't cover keep the depth rule (the browser's: $50K+ liquidity, a pool
// at least 3 days old).
const GP = "https://api.gopluslabs.io/api/v1";
const FILE = path.join(os.tmpdir(), "createcrypto-chain-safety-v1.json");
const OK_TTL = 30 * 60e3;
const BAD_TTL = 6 * 3600e3;
const WAIT_TTL = 10 * 60e3;
const PER_MIN = 20; // GoPlus calls per rolling minute (free use)
const BATCH = 20; // addresses per call

// DexScreener chain id -> GoPlus chain id (EVM chain ids; Tron by name)
const GOPLUS_ID = {
  ethereum: "1", bsc: "56", base: "8453", arbitrum: "42161", polygon: "137", optimism: "10", avalanche: "43114",
  fantom: "250", cronos: "25", linea: "59144", scroll: "534352", zksync: "324", blast: "81457", mantle: "5000",
  opbnb: "204", sonic: "146", abstract: "2741", berachain: "80094", unichain: "130", ink: "57073", hyperevm: "999",
  gnosis: "100", celo: "42220", worldchain: "480", soneium: "1868", metis: "1088", mode: "34443", zora: "7777777",
  taiko: "167000", apechain: "33139", kaia: "8217", core: "1116", manta: "169", merlinchain: "4200", bob: "60808",
  story: "1514", seiv2: "1329", ronin: "2020", pulsechain: "369", monad: "143", plasma: "9745", katana: "747474",
  robinhood: "4663", xlayer: "196", tron: "tron",
};

const g = globalThis;
const S = (g.__ccChainSafety = g.__ccChainSafety || {
  map: new Map(), // key -> { ok, why?, wait?, at }
  queue: new Map(), // chain -> Set(addr)
  waiters: new Map(), // key -> [resolve]
  sent: [],
  pausedUntil: 0,
  busy: false,
  loaded: false,
  saveT: null,
  supported: null, // Set of GoPlus chain ids, read from GoPlus (12 h)
  supportedAt: 0,
  unsupported: new Set(), // GoPlus chain ids it answered "not supported" for
  stats: { calls: 0, failed: 0, ok: 0, bad: 0, wait: 0 },
});

const isEvm = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a || ""));
export const chainKey = (chain, addr) => `${chain}:${isEvm(addr) ? String(addr).toLowerCase() : addr}`;

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const now = Date.now();
    for (const [k, v] of Object.entries(j || {})) if (v && !v.wait && now - (v.at || 0) < (v.ok ? OK_TTL : BAD_TTL)) S.map.set(k, v);
  } catch {}
}
function save() {
  if (S.saveT) return;
  S.saveT = setTimeout(() => {
    S.saveT = null;
    try {
      const out = {};
      let n = 0;
      for (const [k, v] of S.map) {
        if (v.wait) continue;
        out[k] = v;
        if (++n > 40000) break;
      }
      fs.writeFileSync(FILE, JSON.stringify(out));
    } catch {}
  }, 5000);
}

async function supportedIds() {
  if (S.supported && Date.now() - S.supportedAt < 12 * 3600e3) return S.supported;
  try {
    const r = await fetch(`${GP}/supported_chains?name=token_security`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    const j = r.ok ? await r.json() : null;
    const ids = Array.isArray(j?.result) ? j.result.map((x) => String(x?.id ?? "")).filter(Boolean) : [];
    if (ids.length) {
      S.supported = new Set(ids);
      S.supportedAt = Date.now();
    }
  } catch {}
  return S.supported;
}

/** Whether coins on this chain get the GoPlus check (else the depth rule applies) */
export function chainChecked(chain) {
  const id = GOPLUS_ID[chain];
  if (!id || S.unsupported.has(id)) return false;
  return !S.supported || S.supported.has(id);
}

const fresh = (v, now = Date.now()) => v && now - (v.at || 0) < (v.wait ? WAIT_TTL : v.ok ? OK_TTL : BAD_TTL);

const ZERO = /^0x0{40}$/i;
const BURN = /^0x0{36}dead$|^0x000000000000000000000000000000000000dead$|^0xdead0{36}$/i;

// One GoPlus answer -> verdict, with the taxes its test buy and sell paid (`tax`, shares of the trade)
export function decide(r) {
  const v = judge(r);
  const n = (k) => (r?.[k] === "" || r?.[k] == null || !Number.isFinite(Number(r[k])) ? null : Number(r[k]));
  const [buy, sell] = [n("buy_tax"), n("sell_tax")];
  return buy == null && sell == null ? v : { ...v, tax: { buy, sell } };
}
function judge(r) {
  if (!r || typeof r !== "object" || !Object.keys(r).length) return { wait: true, why: "not analysed yet" };
  const f = (k) => String(r[k] ?? "") === "1";
  const n = (k) => (r[k] === "" || r[k] == null || !Number.isFinite(Number(r[k])) ? null : Number(r[k]));
  const bad = (why) => ({ ok: false, why });
  if (f("trust_list")) return { ok: true };
  const owner = String(r.owner_address || "").toLowerCase();
  const ownerOn = Boolean(owner) && !ZERO.test(owner) && !BURN.test(owner);
  if (f("is_honeypot")) return bad("honeypot: it can't be sold");
  if (f("cannot_sell_all")) return bad("holders can't sell all their coins");
  if (f("cannot_buy")) return bad("it can't be bought");
  if (f("is_airdrop_scam")) return bad("airdrop scam");
  if (r.fake_token && (r.fake_token === "1" || Number(r.fake_token?.value) === 1)) return bad("copies a known coin");
  if (f("honeypot_with_same_creator")) return bad("its creator made honeypots before");
  const sell = n("sell_tax");
  const buy = n("buy_tax");
  // the scanner hasn't simulated a buy and a sell yet (a minutes-old coin, or a pool type it doesn't know):
  // the coin waits (hidden) and is asked again in 10 minutes
  if (sell == null && buy == null) return { wait: true, why: String(r.is_in_dex ?? "") === "0" ? "no pool the scanner can test yet" : "sell test not run yet" };
  if (String(r.is_open_source ?? "") === "0") return bad("its contract code isn't published");
  if (f("hidden_owner")) return bad("hidden owner");
  if (f("can_take_back_ownership")) return bad("the owner can take control back");
  if (f("owner_change_balance")) return bad("the owner can change balances");
  if (f("selfdestruct")) return bad("the contract can self-destruct");
  if (f("personal_slippage_modifiable")) return bad("the owner can set a tax per wallet");
  if (ownerOn) {
    if (f("is_mintable")) return bad("the owner can mint more coins");
    if (f("transfer_pausable")) return bad("the owner can pause transfers");
    if (f("is_blacklisted")) return bad("the owner can block wallets");
    if (f("slippage_modifiable")) return bad("the owner can raise the tax");
    if (f("trading_cooldown")) return bad("selling is time-locked");
    if (f("anti_whale_modifiable")) return bad("the owner can cap sells");
    if (f("is_proxy")) return bad("the owner can swap the contract");
  }
  if (sell != null && sell > 0.1) return bad(`sell tax ${Math.round(sell * 100)}%`);
  if (buy != null && buy > 0.1) return bad(`buy tax ${Math.round(buy * 100)}%`);
  // only wallets count as owners: contracts holding the coin are its pools (v2 pairs, Uniswap v4's pool
  // manager), lockers, bridges and launchpad vaults (a curve's unsold coins); locked and burnt coins aren't owned
  const pools = new Set((r.dex || []).map((d) => String(d?.pair || "").toLowerCase()).filter(Boolean));
  let top = 0;
  for (const h of r.holders || []) {
    const a = String(h?.address || "").toLowerCase();
    if (Number(h?.is_locked) === 1 || Number(h?.is_contract) === 1 || pools.has(a) || ZERO.test(a) || BURN.test(a)) continue;
    top += Number(h?.percent) || 0;
  }
  if (top > 0.6) return bad(`top holders own ${Math.round(top * 100)}%`);
  return { ok: true };
}

function settle(key, v) {
  S.map.set(key, { ...v, at: Date.now() });
  const kind = v.wait ? "wait" : v.unchecked ? "unchecked" : v.ok ? "ok" : "bad";
  S.stats[kind] = (S.stats[kind] || 0) + 1;
  const w = S.waiters.get(key);
  if (w) {
    S.waiters.delete(key);
    w.forEach((f) => f());
  }
}

async function callGoPlus(chain, addrs) {
  const id = GOPLUS_ID[chain];
  const url = `${GP}/token_security/${id}?contract_addresses=${addrs.map(encodeURIComponent).join(",")}`;
  S.sent.push(Date.now());
  S.stats.calls++;
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (r.status === 429) {
    S.pausedUntil = Date.now() + 60000;
    throw new Error("429");
  }
  const j = r.ok ? await r.json() : null;
  // a chain GoPlus doesn't cover: its coins keep the depth rule
  if (j && Number(j.code) === 2022) {
    S.unsupported.add(id);
    for (const a of addrs) settle(chainKey(chain, a), { unchecked: true });
    return;
  }
  // GoPlus answers rate limits with its own codes (4029 etc.)
  if (!j || !j.result || typeof j.result !== "object" || !(Number(j.code) >= 1 && Number(j.code) < 1000)) {
    if (j && String(j.code).startsWith("40")) S.pausedUntil = Date.now() + 60000;
    S.stats.lastError = `${j?.code ?? r.status} ${String(j?.message || "").slice(0, 60)}`.trim();
    throw new Error(String(j?.code || r.status));
  }
  const res = j.result || {};
  const lower = Object.fromEntries(Object.entries(res).map(([k, v]) => [isEvm(k) ? k.toLowerCase() : k, v]));
  for (const a of addrs) settle(chainKey(chain, a), decide(lower[isEvm(a) ? a.toLowerCase() : a]));
  save();
}

async function pump() {
  if (S.busy) return;
  S.busy = true;
  try {
    await supportedIds();
    for (;;) {
      const now = Date.now();
      S.sent = S.sent.filter((t) => now - t < 60000);
      if (now < S.pausedUntil || S.sent.length >= PER_MIN) break;
      const chain = [...S.queue.keys()].find((c) => S.queue.get(c).size);
      if (!chain) break;
      const set = S.queue.get(chain);
      const addrs = [...set].slice(0, BATCH);
      addrs.forEach((a) => set.delete(a));
      try {
        await callGoPlus(chain, addrs);
      } catch (e) {
        S.stats.failed++;
        if (!/^\d/.test(String(e?.message || ""))) S.stats.lastError = String(e?.message || e).slice(0, 80);
        // put them back for the next round (a busy or unreachable API is no verdict)
        addrs.forEach((a) => set.add(a));
        S.pausedUntil = Math.max(S.pausedUntil, Date.now() + 20000);
        break;
      }
    }
  } finally {
    S.busy = false;
    const left = [...S.queue.values()].some((s) => s.size);
    if (left) setTimeout(pump, Math.max(1500, S.pausedUntil - Date.now()));
  }
}

/** Queue coins for a check (the robot pre-checks every coin it lists) */
export function queueChainCoins(items) {
  load();
  let added = false;
  for (const { chain, addr } of items || []) {
    if (!chain || !addr || chain === "solana" || !chainChecked(chain)) continue;
    const key = chainKey(chain, addr);
    if (fresh(S.map.get(key))) continue;
    if (!S.queue.has(chain)) S.queue.set(chain, new Set());
    S.queue.get(chain).add(isEvm(addr) ? addr.toLowerCase() : addr);
    added = true;
  }
  if (added) pump();
}

/** A coin's verdict right now: { ok, why } | { wait } | null (never asked) | { unchecked } (chain not covered) */
export function chainVerdict(chain, addr) {
  load();
  if (!chainChecked(chain)) return { unchecked: true };
  const v = S.map.get(chainKey(chain, addr));
  return v && fresh(v) ? v : null;
}

// items: [{ chain, addr }] -> { "chain:addr": verdict }. Waits up to `waitMs` for coins not checked yet.
export async function checkChainCoins(items, waitMs = 8000) {
  load();
  queueChainCoins(items);
  const keys = (items || []).filter((x) => x?.chain && x?.addr).map((x) => ({ ...x, key: chainKey(x.chain, x.addr) }));
  const missing = keys.filter((x) => chainChecked(x.chain) && !fresh(S.map.get(x.key)));
  if (missing.length && waitMs > 0) {
    await Promise.race([
      Promise.all(missing.map((x) => new Promise((res) => S.waiters.set(x.key, [...(S.waiters.get(x.key) || []), res])))),
      new Promise((res) => setTimeout(res, waitMs)),
    ]);
  }
  const out = {};
  for (const x of keys) {
    if (!chainChecked(x.chain)) out[x.key] = { unchecked: true };
    else {
      const v = S.map.get(x.key);
      out[x.key] = v && fresh(v) ? { ok: !!v.ok, why: v.why, wait: v.wait || undefined, tax: v.tax } : { wait: true, why: "being checked" };
    }
  }
  // waiters of coins never answered (GoPlus down) are resolved later or dropped here
  if (S.waiters.size > 5000) S.waiters.clear();
  return out;
}

export function chainSafetyStatus() {
  load();
  const now = Date.now();
  return {
    verdicts: S.map.size,
    queued: [...S.queue.values()].reduce((a, s) => a + s.size, 0),
    callsLastMinute: S.sent.filter((t) => now - t < 60000).length,
    paused: now < S.pausedUntil,
    supportedChains: S.supported ? S.supported.size : null,
    ...S.stats,
  };
}
