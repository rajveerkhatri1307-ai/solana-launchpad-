// Circle's official USDC bridge (CCTP V2), Ethereum -> Base, run from the visitor's own wallet.
// Lighter pays withdrawals out on Ethereum; Onmeta (and most Indian apps) buy and sell USDC on Base. A Standard
// transfer has no bridge fee (Circle: "Standard Transfer fee currently 0"); the visitor pays only the networks'
// own fees. Burn on Ethereum (approve exact amount + depositForBurn), wait for Circle's attestation (~15-19 min,
// relayed by /api/cctp), then mint on Base (receiveMessage). The site never holds the USDC: the mint recipient is
// the visitor's own address, and every transaction is test-run (eth_estimateGas) before the wallet signs.
import { Interface, zeroPadValue } from "ethers";
import { ensureChain, evmBalance } from "./lifi";

export const ETH_USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TOKEN_MESSENGER = "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d"; // TokenMessengerV2 (same on Ethereum and Base)
const MSG_TRANSMITTER = "0x81D40F21F12A8F0E3252Bccb954D722d4c464B64"; // MessageTransmitterV2
const BASE_DOMAIN = 6;
const STANDARD = 2000; // finality threshold for a Standard (free) transfer
export const MIN_BRIDGE = 1;

const iface = new Interface([
  "function depositForBurn(uint256 amount,uint32 destinationDomain,bytes32 mintRecipient,address burnToken,bytes32 destinationCaller,uint256 maxFee,uint32 minFinalityThreshold)",
  "function receiveMessage(bytes message,bytes attestation)",
  "function approve(address spender,uint256 value)",
  "function allowance(address owner,address spender) view returns (uint256)",
]);
const hex = (n) => "0x" + BigInt(n).toString(16);

async function waitReceipt(provider, hash, onStep) {
  const until = Date.now() + 300000;
  while (Date.now() < until) {
    const r = await provider.request({ method: "eth_getTransactionReceipt", params: [hash] }).catch(() => null);
    if (r) {
      if (r.status === "0x0") throw new Error("The network rejected the transaction.");
      return r;
    }
    onStep?.("Waiting for the network to confirm…");
    await new Promise((s) => setTimeout(s, 3000));
  }
  throw new Error("The network didn't confirm within 5 minutes. Check your wallet's activity before trying again.");
}

async function send(provider, from, to, data, onStep) {
  const base = { from, to, data, value: "0x0" };
  const gas = BigInt(await provider.request({ method: "eth_estimateGas", params: [base] })); // test-run first
  onStep?.("Approve in your wallet…");
  const hash = await provider.request({ method: "eth_sendTransaction", params: [{ ...base, gas: hex((gas * 12n) / 10n) }] });
  return hash;
}

export async function ethUsdc(owner) {
  return Number(await evmBalance(1, owner, ETH_USDC)) / 1e6;
}
export async function baseUsdc(owner) {
  return Number(await evmBalance(8453, owner, BASE_USDC)) / 1e6;
}
export async function ethBalance(chainId, owner) {
  return Number(await evmBalance(chainId, owner, null)) / 1e18;
}

// Circle's current fee for a Standard transfer Ethereum -> Base (0 today); its own API, read through /api/cctp
async function standardFee(units) {
  try {
    const r = await fetch("/api/cctp?fee=1", { signal: AbortSignal.timeout(8000) });
    const list = (await r.json())?.fees;
    const f = Array.isArray(list) ? list.find((x) => Number(x.finalityThreshold) === STANDARD) : null;
    const bps = Number(f?.minimumFee) || 0;
    return bps > 0 ? (units * BigInt(Math.ceil(bps * 100)) + 999999n) / 1000000n : 0n;
  } catch {
    return 0n; // if Circle's fee is higher than this, the burn reverts on Ethereum and nothing is lost
  }
}

// ---- pending bridges, kept on this device so the robot can finish them after a refresh ----
const KEY = (owner) => "pr_cctp_v1:" + String(owner).toLowerCase();
export function savedBridges(owner) {
  try {
    return JSON.parse(localStorage.getItem(KEY(owner)) || "[]");
  } catch {
    return [];
  }
}
function putBridges(owner, list) {
  try {
    localStorage.setItem(KEY(owner), JSON.stringify(list.slice(-10)));
  } catch {}
}
export function updateBridge(owner, hash, patch) {
  putBridges(owner, savedBridges(owner).map((b) => (b.hash === hash ? { ...b, ...patch } : b)));
}
export function dropBridge(owner, hash) {
  putBridges(owner, savedBridges(owner).filter((b) => b.hash !== hash));
}

// Step 1 (Ethereum): approve the exact amount, then burn it for the visitor's own address on Base
export async function bridgeToBase({ provider, from, amount, onStep = () => {} }) {
  const units = BigInt(Math.floor(Number(amount) * 1e6 + 1e-6));
  if (units < BigInt(MIN_BRIDGE * 1e6)) throw new Error(`The smallest amount to move is ${MIN_BRIDGE} USDC.`);
  onStep("Switching your wallet to Ethereum…");
  await ensureChain(provider, 1);
  const have = await evmBalance(1, from, ETH_USDC);
  if (have < units) throw new Error(`Your wallet has ${(Number(have) / 1e6).toFixed(2)} USDC on Ethereum.`);
  const allowance = BigInt(
    (await provider.request({ method: "eth_call", params: [{ to: ETH_USDC, data: iface.encodeFunctionData("allowance", [from, TOKEN_MESSENGER]) }, "latest"] })) || "0x0"
  );
  if (allowance < units) {
    onStep("Allow Circle's bridge to move exactly this amount (approve in your wallet)…");
    const ah = await send(provider, from, ETH_USDC, iface.encodeFunctionData("approve", [TOKEN_MESSENGER, units]), onStep);
    await waitReceipt(provider, ah, onStep);
  }
  const maxFee = await standardFee(units);
  onStep("Checking the bridge transaction…");
  const data = iface.encodeFunctionData("depositForBurn", [units, BASE_DOMAIN, zeroPadValue(from, 32), ETH_USDC, "0x" + "00".repeat(32), maxFee, STANDARD]);
  const hash = await send(provider, from, TOKEN_MESSENGER, data, onStep);
  putBridges(from, [...savedBridges(from), { hash, amount: Number(units) / 1e6, at: Date.now(), stage: "sent" }]);
  onStep("Confirming on Ethereum…");
  await waitReceipt(provider, hash, onStep);
  updateBridge(from, hash, { stage: "attesting" });
  return hash;
}

// Step 2: Circle's attestation (pending until Ethereum finalizes the burn, ~15-19 minutes)
export async function bridgeStatus(hash) {
  const r = await fetch(`/api/cctp?tx=${hash}`, { signal: AbortSignal.timeout(10000) });
  return r.json();
}

// Step 3 (Base): mint the USDC to the visitor's address
export async function finishOnBase({ provider, from, hash, message, attestation, onStep = () => {} }) {
  onStep("Switching your wallet to Base…");
  await ensureChain(provider, 8453);
  const data = iface.encodeFunctionData("receiveMessage", [message, attestation]);
  let tx;
  try {
    onStep("Checking the transaction…");
    tx = await send(provider, from, MSG_TRANSMITTER, data, onStep);
  } catch (e) {
    // already received (by anyone): the USDC is already on Base
    const why = [e?.message, e?.data?.message, e?.error?.message, e?.data?.originalError?.message].filter(Boolean).join(" ");
    if (/nonce already used|already received|already been used/i.test(why)) {
      updateBridge(from, hash, { stage: "done" });
      return null;
    }
    throw e;
  }
  onStep("Confirming on Base…");
  await waitReceipt(provider, tx, onStep);
  updateBridge(from, hash, { stage: "done", baseTx: tx });
  return tx;
}
