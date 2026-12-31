// The browser's Solana connection keeps working when the site's own RPC (Helius) refuses: out of its monthly allowance
// ("429 Too Many Requests: max usage reached", Dec 2026: every buy and sell failed), a key restricted to another site
// (401/403) or a busy moment (429). Each request goes to the site's RPC first; on such an answer it is sent again to the
// free public servers, and the site's RPC is skipped for a while (30 min for an exhausted allowance or a refused key,
// 30 s for a plain rate limit). Only Solana JSON-RPC bodies pass through here; nothing is signed.

const PUBLIC = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
const out = new Map(); // url -> until

const isOut = (u) => (out.get(u) || 0) > Date.now();

async function trouble(res) {
  if (res.status === 401 || res.status === 403) return 30 * 60000;
  if (res.status !== 429 && res.status < 500) {
    // some servers answer 200 with a JSON-RPC error about the allowance
    if (!res.ok) return 0;
    const t = await res.clone().text().catch(() => "");
    return /max usage|credits|exceeded your/i.test(t) ? 30 * 60000 : 0;
  }
  if (res.status >= 500) return 15000;
  const t = await res.clone().text().catch(() => "");
  return /max usage|credits|exceeded your/i.test(t) ? 30 * 60000 : 30000;
}

/** A fetch for web3.js `Connection` (`{ fetch: rpcFetch }`) that falls back to the public Solana servers. */
export async function rpcFetch(input, init) {
  const url = typeof input === "string" ? input : input?.url || String(input);
  if (!isOut(url)) {
    try {
      const res = await fetch(input, init);
      const ms = await trouble(res);
      if (!ms) return res;
      out.set(url, Date.now() + ms);
    } catch (e) {
      if (init?.signal?.aborted) throw e;
      out.set(url, Date.now() + 15000);
    }
  }
  let last = null;
  for (const p of PUBLIC) {
    if (p === url || isOut(p)) continue;
    try {
      const res = await fetch(p, init);
      const ms = await trouble(res);
      if (!ms) return res;
      out.set(p, Date.now() + ms);
      last = res;
    } catch (e) {
      if (init?.signal?.aborted) throw e;
      out.set(p, Date.now() + 15000);
    }
  }
  // every server refused: the site's own answer, so the caller sees the real reason
  return last || fetch(input, init);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits for confirmations by asking (getSignatureStatuses, which falls back like every request) instead of the
 *  library's websocket, which stays on the site's RPC and goes silent when that RPC refuses: a launch or trade that
 *  landed was then reported as expired. Same answer shape as web3.js's confirmTransaction. */
export function patchConfirm(conn) {
  if (!conn || conn.__ccPolled) return conn;
  conn.__ccPolled = true;
  conn.confirmTransaction = async (strategy, commitment) => {
    const sig = typeof strategy === "string" ? strategy : strategy?.signature;
    const lastValid = typeof strategy === "object" ? strategy?.lastValidBlockHeight : null;
    const want = (typeof commitment === "string" ? commitment : commitment?.commitment) || conn.commitment || "confirmed";
    const start = Date.now();
    for (let i = 0; ; i++) {
      const r = await conn.getSignatureStatuses([sig], { searchTransactionHistory: false }).catch(() => null);
      const st = r?.value?.[0];
      if (st?.err) return { context: r.context, value: { err: st.err } };
      const level = st?.confirmationStatus;
      if (st && (level === "finalized" || (want !== "finalized" && level === "confirmed") || want === "processed")) {
        return { context: r.context, value: { err: null } };
      }
      if (lastValid != null && i % 4 === 3) {
        const h = await conn.getBlockHeight("confirmed").catch(() => 0);
        if (h > lastValid) {
          // one last look: it may have landed in the final block
          const again = await conn.getSignatureStatuses([sig], { searchTransactionHistory: true }).catch(() => null);
          const s2 = again?.value?.[0];
          if (s2?.err) return { context: again.context, value: { err: s2.err } };
          if (s2?.confirmationStatus) return { context: again.context, value: { err: null } };
          throw new Error(`Signature ${sig} has expired: block height exceeded.`);
        }
      }
      if (lastValid == null && Date.now() - start > 90000) throw new Error(`Transaction was not confirmed in 90 seconds: ${sig}`);
      await sleep(1500);
    }
  };
  return conn;
}
