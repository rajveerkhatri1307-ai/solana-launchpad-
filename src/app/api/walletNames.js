// Names wallets carry in public, for lists of holders: never made up, only names their owners gave themselves.
//  - pump.fun profile names: pump.fun's own trade feed names each trader ("trader.username"); the shared trade store reads that
//    feed anyway (tradeStore.js → noteTraders), so every name seen there is kept here (60,000 wallets at most).
//  - .sol names (Solana Name Service), read on-chain: the wallet's favourite domain if it set one, else a domain it owns
//    (the name program's accounts with the wallet as owner and .sol as parent: an indexed read only the site's own RPC
//    answers, so at most a few a minute, in the background); a domain counts only while the wallet still owns it.
// Answers come from memory at once; wallets not looked at yet are queued and named on a later read (kept 12 h, misses 6 h).
import crypto from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { withRpc } from "./solanaRpc";

const NAME = new PublicKey("namesLPneVptA9Z5rqUDD9tMTWEJwofgaYwp8cawRkX");
const ROOT = new PublicKey("58PwtjSDuFHuUkYjH9BYnnQKHfwo9reZhC2zMJv9JPkx"); // .sol
const REV = new PublicKey("33m47vH6Eav6jr5Ry86XjhRft2jRBLDnDgPSHoquXi2Z"); // reverse lookup class
const FAV = new PublicKey("85iDfUvr3HJyLM2LJMLGq4QYwFXiq2WGFX2SR4qHL4bJ"); // name offers: favourite domains

const S = (globalThis.__prNames ||= { pump: new Map(), sns: new Map(), queue: new Set(), busy: false, gpaAt: [] });
const MAX_PUMP = 60000;
const HIT_MS = 12 * 3600e3;
const MISS_MS = 6 * 3600e3;
const isAddr = (a) => typeof a === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
// a name as people may write it: letters, digits, _ . - , 2-32 characters
const cleanName = (n) => {
  const s = String(n || "").trim();
  return /^[A-Za-z0-9_.-]{2,32}$/.test(s) ? s : "";
};

/** pump.fun trades (raw feed objects): remembers each trader's own profile name. */
export function noteTraders(trades) {
  for (const t of trades || []) {
    const a = t?.trader?.address;
    const n = cleanName(t?.trader?.username);
    if (!isAddr(a) || !n) continue;
    if (S.pump.has(a)) S.pump.delete(a);
    S.pump.set(a, n);
  }
  while (S.pump.size > MAX_PUMP) S.pump.delete(S.pump.keys().next().value);
}

const hashed = (s) => crypto.createHash("sha256").update("SPL Name Service" + s).digest();
const nameKey = (h, cls, parent) => PublicKey.findProgramAddressSync([h, cls ? cls.toBuffer() : Buffer.alloc(32), parent ? parent.toBuffer() : Buffer.alloc(32)], NAME)[0];
const reverseKey = (domainKey) => nameKey(hashed(domainKey.toBase58()), REV, null);
const favKey = (owner) => PublicKey.findProgramAddressSync([Buffer.from("favourite_domain"), owner.toBuffer()], FAV)[0];
const readReverse = (data) => {
  try {
    const len = data.readUInt32LE(96);
    const s = data.subarray(100, 100 + len).toString("utf8");
    return /^[a-z0-9_-]{1,40}$/i.test(s) ? `${s}.sol` : "";
  } catch {
    return "";
  }
};

// One background pass over the queue: favourite domains of up to 50 wallets in one read, then, for a few wallets
// without one, the domains they own.
async function work() {
  if (S.busy || !S.queue.size) return;
  S.busy = true;
  try {
    const owners = [...S.queue].slice(0, 50);
    owners.forEach((a) => S.queue.delete(a));
    await withRpc(async (conn) => {
      const keys = owners.map((a) => new PublicKey(a));
      const favs = await conn.getMultipleAccountsInfo(keys.map(favKey));
      const domainOf = new Map(); // owner -> domain account
      favs.forEach((f, i) => {
        if (f?.data?.length >= 33) domainOf.set(owners[i], new PublicKey(f.data.subarray(1, 33)));
      });
      // wallets with no favourite: the domains they own (an indexed read: a few a minute)
      const now = Date.now();
      S.gpaAt = S.gpaAt.filter((t) => now - t < 60000);
      for (const a of owners) {
        if (domainOf.has(a) || S.gpaAt.length >= 6) continue;
        S.gpaAt.push(now);
        try {
          const list = await conn.getProgramAccounts(NAME, {
            dataSlice: { offset: 0, length: 0 },
            filters: [{ memcmp: { offset: 0, bytes: ROOT.toBase58() } }, { memcmp: { offset: 32, bytes: a } }],
          });
          if (list[0]) domainOf.set(a, list[0].pubkey);
        } catch {
          S.queue.add(a); // the read was refused: try again later, never kept as "no name"
          continue;
        }
      }
      const pairs = [...domainOf.entries()];
      const [domains, reverses] = pairs.length
        ? await Promise.all([conn.getMultipleAccountsInfo(pairs.map(([, d]) => d)), conn.getMultipleAccountsInfo(pairs.map(([, d]) => reverseKey(d)))])
        : [[], []];
      const named = new Map();
      pairs.forEach(([a, d], i) => {
        const acc = domains[i];
        // still the wallet's own domain
        if (!acc?.data || new PublicKey(acc.data.subarray(32, 64)).toBase58() !== a) return;
        const n = reverses[i]?.data ? readReverse(reverses[i].data) : "";
        if (n) named.set(a, n);
      });
      for (const a of owners) if (!S.queue.has(a)) S.sns.set(a, { n: named.get(a) || "", at: Date.now() });
      while (S.sns.size > 40000) S.sns.delete(S.sns.keys().next().value);
    }, { budget: ["names", 0] }); // never the site's paid server: name reads are a nicety, not a trade
  } catch {
  } finally {
    S.busy = false;
    if (S.queue.size) setTimeout(work, 2000);
  }
}

/** Names known now for these wallets: { addr: { name, src: "pump" | "sns" } }; the others are looked up for next time. */
export function namesFor(addrs) {
  const out = {};
  const now = Date.now();
  for (const a of addrs || []) {
    if (!isAddr(a)) continue;
    const sns = S.sns.get(a);
    const fresh = sns && now - sns.at < (sns.n ? HIT_MS : MISS_MS);
    if (sns?.n) out[a] = { name: sns.n, src: "sns" };
    else if (S.pump.has(a)) out[a] = { name: S.pump.get(a), src: "pump" };
    if (!fresh && S.queue.size < 2000) S.queue.add(a);
  }
  if (S.queue.size) setTimeout(work, 50);
  return out;
}

export function walletNamesStatus() {
  return { pumpNames: S.pump.size, solNames: [...S.sns.values()].filter((x) => x.n).length, solChecked: S.sns.size, waiting: S.queue.size };
}

/** namesFor, but waits up to `ms` for wallets not looked at yet (a coin page's first read). */
export async function namesSoon(addrs, ms = 2500) {
  const first = namesFor(addrs);
  const until = Date.now() + ms;
  while (Date.now() < until && (addrs || []).some((a) => S.queue.has(a) || (S.busy && !S.sns.has(a) && isAddr(a)))) await new Promise((r) => setTimeout(r, 150));
  return { ...first, ...namesFor(addrs) };
}
