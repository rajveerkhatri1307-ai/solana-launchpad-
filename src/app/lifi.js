"use client";
import { WC_ON, wcWallet } from "./walletConnect";

// Cross-chain and other-blockchain trading through LI.FI (li.quest): coins on Ethereum, Base,
// BNB Chain, Arbitrum… and real BTC, from the visitor's own wallets. Solana-side payments are
// signed by the Solana wallet (Phantom, Solflare, Trust…); EVM-side ones by an EVM wallet found
// through EIP-6963 (Phantom, Trust, MetaMask, Coinbase…). Every transaction is test-run first
// (Solana simulation / eth_estimateGas); a failing one never reaches the wallet. LI.FI charges its
// own 0.25%. CreateCrypto adds no fee now (`CROSS_FEE_ON` in siteFees.js is false); with it true,
// a site fee is added when NEXT_PUBLIC_LIFI_INTEGRATOR (registered on LI.FI's portal with a fee
// wallet) and NEXT_PUBLIC_LIFI_FEE (e.g. 0.0025) are set.

import { VersionedTransaction } from "@solana/web3.js";
import { executeTrade } from "./jupiterSwap";
import { CROSS_FEE_ON } from "./siteFees";

const API = "https://li.quest/v1";
export const ZERO = "0x0000000000000000000000000000000000000000";
export const SOL_NATIVE = "11111111111111111111111111111111";
const INTEGRATOR = process.env.NEXT_PUBLIC_LIFI_INTEGRATOR || "";
const FEE = Number(process.env.NEXT_PUBLIC_LIFI_FEE || 0);
export const SITE_FEE_ON = CROSS_FEE_ON && Boolean(INTEGRATOR && FEE > 0 && FEE < 0.03);

// The site's chain ids (DexScreener's, plus CoinGecko platform names) -> LI.FI chain ids
export const LIFI_CHAIN = {
  solana: 1151111081099710,
  bitcoin: 20000000000001,
  tron: 728126428,
  sui: 9270000000000000,
  ethereum: 1,
  base: 8453,
  bsc: 56,
  "binance-smart-chain": 56,
  arbitrum: 42161,
  "arbitrum-one": 42161,
  polygon: 137,
  "polygon-pos": 137,
  avalanche: 43114,
  optimism: 10,
  "optimistic-ethereum": 10,
  linea: 59144,
  scroll: 534352,
  zksync: 324,
  sonic: 146,
  unichain: 130,
  mantle: 5000,
  celo: 42220,
  gnosischain: 100,
  gnosis: 100,
  cronos: 25,
  berachain: 80094,
  hyperevm: 999,
  seiv2: 1329,
  monad: 143,
  ink: 57073,
  soneium: 1868,
  worldchain: 480,
  plasma: 9745,
  katana: 747474,
  flare: 14,
  ronin: 2020,
  apechain: 33139,
  mode: 34443,
  metis: 1088,
  fraxtal: 252,
  kaia: 8217,
  xdc: 50,
};
export const lifiChainId = (chain) => LIFI_CHAIN[String(chain || "").toLowerCase()] || null;

async function getJson(url, opts) {
  const r = await fetch(url, { cache: "no-store", ...opts, signal: AbortSignal.timeout(45000) });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `LI.FI answered ${r.status}`);
  return d;
}
const post = (path, body) => getJson(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

let CHAINS = null;
export async function lifiChains() {
  if (CHAINS) return CHAINS;
  const d = await getJson(`${API}/chains?chainTypes=EVM,SVM,UTXO`);
  CHAINS = new Map((d?.chains || []).map((c) => [c.id, c]));
  return CHAINS;
}
export async function lifiChain(id) {
  return (await lifiChains()).get(id) || null;
}

// Token facts (symbol, decimals, USD price) on a chain
const TOKENS = new Map();
export async function lifiToken(chainId, token) {
  const k = `${chainId}:${token}`;
  if (TOKENS.has(k)) return TOKENS.get(k);
  const t = await getJson(`${API}/token?chain=${chainId}&token=${encodeURIComponent(token)}`);
  TOKENS.set(k, t);
  return t;
}

// The best single-transaction routes for a trade (one signature, then LI.FI's bridge delivers)
export async function lifiRoutes({ fromChain, toChain, fromToken, toToken, fromAmount, fromAddress, toAddress }) {
  const options = { slippage: 0.015, order: "RECOMMENDED", allowSwitchChain: false };
  if (SITE_FEE_ON) Object.assign(options, { integrator: INTEGRATOR, fee: FEE });
  const d = await post("/advanced/routes", {
    fromChainId: fromChain,
    toChainId: toChain,
    fromTokenAddress: fromToken,
    toTokenAddress: toToken,
    fromAmount: String(fromAmount),
    fromAddress,
    toAddress,
    options,
  });
  const routes = (d?.routes || []).filter((r) => Array.isArray(r.steps) && r.steps.length === 1);
  if (!routes.length) throw new Error("No route for this trade right now. Try a different amount, or again in a minute.");
  return routes;
}

// The transaction of the first route LI.FI can build right now. `least` (smallest units of the coin
// received): a route delivering less is never used, so when the best route can't be built the trade
// doesn't quietly move to a much worse one (some deliver 30% less after their relay fees).
export async function lifiStepTx(routes, { least = 0n } = {}) {
  let last = null;
  const ok = routes.slice(0, 4).filter((r) => BigInt(r.toAmount || "0") >= BigInt(least));
  if (!ok.length) throw new Error("The best route for this trade can't be used right now, and the others deliver less than you reviewed. Nothing was sent; try again in a minute.");
  for (const r of ok) {
    try {
      const s = await post("/advanced/stepTransaction", r.steps[0]);
      if (s?.transactionRequest) return { route: r, step: s, tx: s.transactionRequest };
    } catch (e) {
      last = e;
    }
  }
  throw new Error(last?.message ? `Couldn't build this trade: ${last.message.slice(0, 120)}` : "Couldn't build this trade right now. Try again in a minute.");
}

// Plain-English summary of a route
export function routeFacts(r, fromUsdHint) {
  const step = r.steps[0];
  const est = step.estimate || {};
  const fromUsd = Number(r.fromAmountUSD || fromUsdHint || 0);
  const toUsd = Number(r.toAmountUSD || 0);
  const fees = [...(est.feeCosts || []), ...(est.gasCosts || [])].reduce((a, f) => a + Number(f.amountUSD || 0), 0);
  return {
    toAmount: BigInt(r.toAmount || "0"),
    toAmountMin: BigInt(r.toAmountMin || "0"),
    fromUsd,
    toUsd,
    feesUsd: fees,
    loss: fromUsd > 0 && toUsd > 0 ? Math.max(0, (1 - toUsd / fromUsd) * 100) : null,
    seconds: Number(est.executionDuration || 0),
    via: step.toolDetails?.name || step.tool || "LI.FI",
    crossChain: r.fromChainId !== r.toChainId,
  };
}

export function lifiPlain(e) {
  const m = String(e?.message || e || "");
  if (e?.code === 4001 || /reject|denied|cancel/i.test(m)) return "You cancelled in your wallet.";
  if (/insufficient funds|exceeds balance|Attempt to debit|insufficient/i.test(m)) return "Not enough funds in your wallet for this trade and its network fee.";
  if (/execution reverted|revert/i.test(m)) return "This trade would fail on-chain right now (price moved or not enough balance), so it wasn't sent.";
  if (/blockhash|expired/i.test(m)) return "The trade took too long and expired. Nothing was spent; try again.";
  return m.slice(0, 200) || "The trade failed.";
}

// ---- EVM wallets (EIP-6963 discovery, window.ethereum fallback, WalletConnect for phones) ----
export function evmWallets() {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve([]);
    const found = new Map();
    const on = (ev) => {
      const d = ev?.detail;
      if (d?.provider && d?.info?.uuid) found.set(d.info.rdns || d.info.uuid, { name: d.info.name, icon: d.info.icon, provider: d.provider });
    };
    window.addEventListener("eip6963:announceProvider", on);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", on);
      const list = Array.from(found.values());
      if (!list.length && window.ethereum) {
        const e = window.ethereum;
        const name = e.isPhantom ? "Phantom" : e.isTrust || e.isTrustWallet ? "Trust Wallet" : e.isCoinbaseWallet ? "Coinbase Wallet" : e.isMetaMask ? "MetaMask" : "Browser wallet";
        list.push({ name, icon: "", provider: e });
      }
      // Phone wallets through WalletConnect (MetaMask, Trust… from Chrome/Safari), when the site has a project id
      if (WC_ON) list.push(wcWallet());
      resolve(list);
    }, 350);
  });
}

export async function evmConnect(provider) {
  const accts = await provider.request({ method: "eth_requestAccounts" });
  if (!accts?.[0]) throw new Error("The wallet didn't share an address.");
  return accts[0];
}

const hex = (n) => "0x" + BigInt(n).toString(16);

export async function ensureChain(provider, chainId) {
  const cur = parseInt(await provider.request({ method: "eth_chainId" }), 16);
  if (cur === chainId) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex(chainId) }] });
  } catch (e) {
    if (e?.code !== 4902 && !/unrecognized|not added|unknown chain/i.test(String(e?.message))) throw e;
    const c = await lifiChain(chainId);
    const mm = c?.metamask;
    if (!mm) throw e;
    await provider.request({ method: "wallet_addEthereumChain", params: [{ chainId: hex(chainId), chainName: mm.chainName, nativeCurrency: mm.nativeCurrency, rpcUrls: mm.rpcUrls, blockExplorerUrls: mm.blockExplorerUrls }] });
  }
  const now = parseInt(await provider.request({ method: "eth_chainId" }), 16);
  if (now !== chainId) throw new Error("Please switch your wallet to the right network and try again.");
}

const pad = (v) => BigInt(v).toString(16).padStart(64, "0");
const addrWord = (a) => String(a).toLowerCase().replace(/^0x/, "").padStart(64, "0");

// Read-only calls go to the chain's public RPC (the wallet may be on another network)
async function rpc(chainId, method, params) {
  const c = await lifiChain(chainId);
  const urls = (c?.metamask?.rpcUrls || []).filter((u) => /^https:/.test(u));
  let last = null;
  for (const u of urls.slice(0, 3)) {
    try {
      const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(10000) });
      const d = await r.json();
      if (d?.error) throw new Error(d.error.message);
      return d.result;
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error("No RPC for this chain");
}

export async function evmBalance(chainId, owner, token) {
  if (!token || token === ZERO) return BigInt((await rpc(chainId, "eth_getBalance", [owner, "latest"])) || "0x0");
  const r = await rpc(chainId, "eth_call", [{ to: token, data: "0x70a08231" + addrWord(owner) }, "latest"]);
  return BigInt(r && r !== "0x" ? r : "0x0");
}

async function waitReceipt(provider, hash, onStep) {
  const until = Date.now() + 180000;
  while (Date.now() < until) {
    const r = await provider.request({ method: "eth_getTransactionReceipt", params: [hash] }).catch(() => null);
    if (r) {
      if (r.status === "0x0") throw new Error("execution reverted");
      return r;
    }
    onStep?.("Waiting for the network to confirm…");
    await new Promise((s) => setTimeout(s, 2500));
  }
  throw new Error("The network didn't confirm within 3 minutes. Check your wallet's activity before trying again.");
}

// Sends LI.FI's EVM transaction: right network, token approval when needed (exact amount only),
// a test-run (eth_estimateGas: a failing trade is never sent), then the wallet signs.
export async function runEvm({ provider, from, chainId, fromToken, fromAmount, step, tx, sym = "", dec = 18, onStep = () => {} }) {
  onStep("Switching your wallet to the right network…");
  await ensureChain(provider, chainId);
  const spender = step?.estimate?.approvalAddress;
  let approved = null;
  if (fromToken && fromToken !== ZERO && spender) {
    const allowance = BigInt(
      (await provider.request({ method: "eth_call", params: [{ to: fromToken, data: "0xdd62ed3e" + addrWord(from) + addrWord(spender) }, "latest"] })) || "0x0"
    );
    if (allowance < BigInt(fromAmount)) {
      onStep("Approve the coin for this trade in your wallet (exact amount only)…");
      const data = "0x095ea7b3" + addrWord(spender) + pad(fromAmount);
      const ah = await provider.request({ method: "eth_sendTransaction", params: [{ from, to: fromToken, data }] });
      await waitReceipt(provider, ah, onStep);
      approved = { chainId, token: fromToken, spender, owner: from, amount: String(fromAmount), sym, dec, at: Date.now() };
      rememberApproval(approved);
    }
  }
  try {
    onStep("Checking the transaction…");
    const base = { from, to: tx.to, data: tx.data, value: tx.value ? hex(tx.value) : "0x0" };
    const gas = BigInt(await provider.request({ method: "eth_estimateGas", params: [base] }));
    onStep("Approve in your wallet…");
    const hash = await provider.request({ method: "eth_sendTransaction", params: [{ ...base, gas: hex((gas * 12n) / 10n) }] });
    onStep("Confirming…");
    await waitReceipt(provider, hash, onStep);
    if (approved) forgetApproval(approved); // the trade used the whole approval
    return hash;
  } catch (e) {
    // The coin was approved but the trade didn't go through: the approval is still open.
    // The box offers to cancel it at once (and reminds the visitor on their next visit).
    if (approved) {
      const err = new Error(e?.message || String(e));
      err.code = e?.code;
      err.leftover = approved;
      throw err;
    }
    throw e;
  }
}

// ---- Unused approvals: remembered on this device until they're used or cancelled ----
const AKEY = "pr_xapprovals_v1";
const sameA = (a, b) => a.chainId === b.chainId && a.token.toLowerCase() === b.token.toLowerCase() && a.spender.toLowerCase() === b.spender.toLowerCase() && a.owner.toLowerCase() === b.owner.toLowerCase();
export function savedApprovals() {
  try {
    return JSON.parse(localStorage.getItem(AKEY) || "[]");
  } catch {
    return [];
  }
}
function rememberApproval(a) {
  try {
    localStorage.setItem(AKEY, JSON.stringify([a, ...savedApprovals().filter((x) => !sameA(x, a))].slice(0, 20)));
  } catch {}
}
export function forgetApproval(a) {
  try {
    localStorage.setItem(AKEY, JSON.stringify(savedApprovals().filter((x) => !sameA(x, a))));
  } catch {}
}

// How much the approved contract may still move (read from the chain)
export async function allowanceLeft(a) {
  const r = await rpc(a.chainId, "eth_call", [{ to: a.token, data: "0xdd62ed3e" + addrWord(a.owner) + addrWord(a.spender) }, "latest"]);
  return BigInt(r && r !== "0x" ? r : "0x0");
}

// Sets the approval back to zero (one small transaction in the visitor's wallet)
export async function cancelApproval({ provider, from, approval, onStep = () => {} }) {
  if (from.toLowerCase() !== approval.owner.toLowerCase()) throw new Error("Connect the wallet that gave this approval to cancel it.");
  onStep("Switching your wallet to the right network…");
  await ensureChain(provider, approval.chainId);
  onStep("Confirm the cancellation in your wallet…");
  const data = "0x095ea7b3" + addrWord(approval.spender) + pad(0);
  const h = await provider.request({ method: "eth_sendTransaction", params: [{ from, to: approval.token, data }] });
  await waitReceipt(provider, h, onStep);
  forgetApproval(approval);
  return h;
}

// Signs and sends LI.FI's Solana transaction (simulated first, resent until confirmed)
// Its test run may take the reviewed SOL and, beside it, the bridge's own fee and account deposits, nothing more
export async function runSolana({ tx, wallet, connection, onStep, inRaw = null, step = null }) {
  const vt = VersionedTransaction.deserialize(Buffer.from(tx.data, "base64"));
  const beside = [...(step?.estimate?.feeCosts || []), ...(step?.estimate?.gasCosts || [])].filter((f) => f.included !== true && Number(f.token?.chainId) === lifiChainId("solana") && f.token?.symbol === "SOL").reduce((n, f) => n + BigInt(String(f.amount || "0").split(".")[0] || 0), 0n);
  const r = await executeTrade({ quote: { transaction: vt, via: "swap" }, wallet, connection, onStep, expect: inRaw ? { side: "buy", mint: null, inRaw, room: 20_000_000n + beside } : null });
  return r.signature;
}

// Delivery status of a sent trade: PENDING / DONE / FAILED (+ the receiving transaction)
export async function lifiStatus({ txHash, bridge, fromChain, toChain }) {
  const q = new URLSearchParams({ txHash, fromChain: String(fromChain), toChain: String(toChain) });
  if (bridge) q.set("bridge", bridge);
  try {
    return await getJson(`${API}/status?${q}`);
  } catch {
    return { status: "PENDING" };
  }
}

// The visitor's Bitcoin address from Phantom, when it has one
export async function phantomBtcAddress() {
  try {
    const p = typeof window !== "undefined" ? window.phantom?.bitcoin : null;
    if (!p?.requestAccounts) return "";
    const a = await p.requestAccounts();
    return (a || []).find((x) => x.purpose === "payment")?.address || a?.[0]?.address || "";
  } catch {
    return "";
  }
}
export const isBtcAddress = (a) => /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(String(a || "").trim());
export const isEvmAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a || "").trim());
// Networks the site connects no wallet to: the coin is bought from SOL / ETH and sent to an address the visitor pastes
// (LI.FI routes them; TRON and Sui checked Dec 2026: 0.5 SOL -> TRX via NEAR in ~75 s, -> SUI via Mayan in ~35 s)
export const PASTE_NET = {
  bitcoin: { name: "Bitcoin", ph: "bc1…", ok: isBtcAddress, dec: 8 },
  tron: { name: "TRON", ph: "T…", ok: (a) => /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(String(a || "").trim()), dec: 6 },
  sui: { name: "Sui", ph: "0x… (64 characters)", ok: (a) => /^0x[0-9a-fA-F]{64}$/.test(String(a || "").trim()), dec: 9 },
};
// A network's own coin as LI.FI names it (EVM networks: the zero address)
export const NATIVE_TOKEN = {
  bitcoin: "bitcoin",
  tron: "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
  sui: "0x2::sui::SUI",
  solana: SOL_NATIVE,
};

export function savedXTrades() {
  try {
    return JSON.parse(localStorage.getItem("pr_xtrades_v1") || "[]");
  } catch {
    return [];
  }
}
export function saveXTrade(t) {
  try {
    const list = [t, ...savedXTrades().filter((x) => x.id !== t.id)].slice(0, 40);
    localStorage.setItem("pr_xtrades_v1", JSON.stringify(list));
  } catch {}
}
