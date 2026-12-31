// The browser's Solana connection keeps working when the site's own RPC (Helius) refuses: out of its monthly allowance
// ("429 Too Many Requests: max usage reached", Dec 2026: every buy and sell failed), a key restricted to another site
// (401/403) or a busy moment (429). Each request goes to the site's RPC first; on such an answer it is sent again to the
// free public servers, and the site's RPC is skipped for a while (30 min for an exhausted allowance or a refused key,
// 30 s for a plain rate limit). Only Solana JSON-RPC bodies pass through here; nothing is signed.

const PUBLIC = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
// more paid servers (Helius, QuickNode, Triton, Alchemy…), comma-separated in NEXT_PUBLIC_SOLANA_RPC_URLS: tried after the
// site's own RPC and before the public ones, and every signed transaction is sent to all of them
const EXTRA = String(process.env.NEXT_PUBLIC_SOLANA_RPC_URLS || "")
  .split(",")
  .map((u) => u.trim())
  .filter((u) => /^https:\/\//.test(u));
const BACKUPS = [...new Set([...EXTRA, ...PUBLIC])];
const out = new Map(); // url -> until

const isOut = (u) => (out.get(u) || 0) > Date.now();

// publicnode answers 403 "Indexed requests require a personal token" for wallet token-account reads only: that one
// request goes to the next server, the server itself stays in use (taking it out for 30 min left mainnet-beta alone,
// and when that one was busy the visitor saw Helius's "max usage reached")
const ONE_REQUEST = -1;
async function trouble(res) {
  if (res.status === 401 || res.status === 403) {
    const t = await res.clone().text().catch(() => "");
    return /indexed requests|personal token|method.*not (allowed|supported)|not available on this/i.test(t) ? ONE_REQUEST : 30 * 60000;
  }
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
      if (ms > 0) out.set(url, Date.now() + ms);
    } catch (e) {
      if (init?.signal?.aborted) throw e;
      out.set(url, Date.now() + 15000);
    }
  }
  let last = null;
  // two rounds: a public server busy for a second (429) is asked once more before the visitor sees an error
  for (let round = 0; round < 2; round++) {
    if (round) await sleep(1200);
    for (const p of BACKUPS) {
      if (p === url || (round === 0 && isOut(p))) continue;
      try {
        const res = await fetch(p, init);
        const ms = await trouble(res);
        if (!ms) return res;
        if (ms > 0) out.set(p, Date.now() + ms);
        last = res;
      } catch (e) {
        if (init?.signal?.aborted) throw e;
        out.set(p, Date.now() + 15000);
      }
    }
  }
  // every server refused: a public server's own answer ("busy"), never the site's RPC's "max usage" while it is out of
  // its allowance (that told visitors the site had run out, when only one server had)
  if (last) return last;
  if (isOut(url)) return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "Solana's servers are busy. Please try again in a few seconds." } }), { status: 200, headers: { "Content-Type": "application/json" } });
  return fetch(input, init);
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

/** Sends a signed transaction to every Solana server at once (the connection's own, NEXT_PUBLIC_SOLANA_RPC_URLS, the
 *  public ones). It is one signature, so it can only ever land once; the more leaders hear it, the sooner it lands, and
 *  one server that is slow, busy or out of its allowance no longer holds a trade back. Returns the signature from the
 *  first server that accepts it. */
export async function sendEverywhere(connection, raw) {
  const bytes = raw instanceof Uint8Array ? raw : Uint8Array.from(raw);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sendTransaction", params: [btoa(bin), { encoding: "base64", skipPreflight: true, maxRetries: 0 }] });
  const own = connection?.rpcEndpoint;
  const side = BACKUPS.filter((u) => u !== own && !isOut(u)).map((u) =>
    fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(8000) })
      .then((r) => r.json())
      .then((j) => {
        if (j?.result) return j.result;
        throw new Error(j?.error?.message || "refused");
      })
  );
  const main = connection.sendRawTransaction(bytes, { skipPreflight: true, maxRetries: 0 });
  try {
    return await Promise.any([main, ...side]);
  } catch {
    return main; // every server refused: the connection's own reason
  }
}
