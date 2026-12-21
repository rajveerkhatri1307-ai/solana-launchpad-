"use client";

// Hyperliquid perpetual futures, traded from the visitor's own wallet (the site never holds funds).
// Signing follows Hyperliquid's official Python SDK exactly (msgpack action hash + EIP-712), checked
// against it with the same keys and actions:
// - "user-signed" actions (enable an agent, approve the site's builder fee, withdraw) are signed by the
//   visitor's own EVM wallet (eth_signTypedData_v4, on whatever network the wallet is on);
// - trading actions (orders, cancels, leverage) are signed by an "agent" key made in this browser and
//   approved once by the wallet, so each order doesn't need a wallet popup. The agent can trade and
//   cancel, but can never withdraw or move funds.

export const HL_API = "https://api.hyperliquid.xyz";
export const HL_WS = "wss://api.hyperliquid.xyz/ws";
export const HL_BRIDGE = "0x2Df1c51E09aECF9cacB7bc98cB1742757f163dF7"; // Arbitrum USDC → Hyperliquid
export const ARB_USDC = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
export const ARB_CHAIN = 42161;
export const MIN_DEPOSIT = 5; // Hyperliquid: deposits under 5 USDC are lost
export const MIN_ORDER_USD = 10; // Hyperliquid's minimum order value

// The site's fee on futures (a Hyperliquid "builder fee", paid to the builder wallet with each fill).
// Needs NEXT_PUBLIC_HL_BUILDER (an address holding 100+ USDC on Hyperliquid); without it, trades carry no site fee.
export const HL_BUILDER = (process.env.NEXT_PUBLIC_HL_BUILDER || "").trim().toLowerCase();
const feePct = Number(process.env.NEXT_PUBLIC_HL_BUILDER_FEE || "0.05"); // percent, max 0.1 on perps
export const HL_FEE_PCT = Number.isFinite(feePct) && feePct > 0 && feePct <= 0.1 ? feePct : 0.05;
export const HL_FEE_TENTHS_BPS = Math.round(HL_FEE_PCT * 1000); // 0.05% = 5 bps = 50 tenths of a bp
export const HL_FEE_ON = /^0x[0-9a-f]{40}$/.test(HL_BUILDER);
export const HL_TAKER_PCT = 0.045; // Hyperliquid's base taker fee (lowest tier)
export const HL_MAKER_PCT = 0.015;

const AGENT_NAME = "pumproyal";
const AGENT_KEY = "pr_hl_agent_v1:";

let libs = null;
async function lib() {
  if (!libs) {
    const [ethers, mp] = await Promise.all([import("ethers"), import("@msgpack/msgpack")]);
    libs = { ethers, encode: mp.encode };
  }
  return libs;
}

// ---- Info (public, read-only) ----
export async function hlInfo(body, timeoutMs = 10000) {
  const r = await fetch(`${HL_API}/info`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`Hyperliquid answered ${r.status}`);
  return r.json();
}

// Every listed perp with its live figures, busiest first
export async function hlMarkets() {
  const [meta, ctxs] = await hlInfo({ type: "metaAndAssetCtxs" });
  return (meta?.universe || [])
    .map((u, i) => {
      const c = ctxs?.[i] || {};
      const mark = Number(c.markPx), prev = Number(c.prevDayPx);
      return {
        coin: u.name,
        asset: i,
        szDecimals: u.szDecimals,
        maxLeverage: u.maxLeverage,
        onlyIsolated: Boolean(u.onlyIsolated || u.marginMode === "strictIsolated" || u.marginMode === "noCross"),
        delisted: Boolean(u.isDelisted),
        mark,
        mid: Number(c.midPx) || mark,
        oracle: Number(c.oraclePx),
        prevDay: prev,
        chg24: prev > 0 && mark > 0 ? ((mark - prev) / prev) * 100 : null,
        funding: Number(c.funding), // per hour
        oiUsd: Number(c.openInterest) * mark,
        vol24: Number(c.dayNtlVlm),
      };
    })
    .filter((m) => !m.delisted && m.mark > 0)
    .sort((a, b) => b.vol24 - a.vol24);
}

export const HL_INTERVALS = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };
export async function hlCandles(coin, interval = "15m", bars = 500) {
  const sec = HL_INTERVALS[interval] || 900;
  const end = Date.now();
  const rows = await hlInfo({ type: "candleSnapshot", req: { coin, interval, startTime: end - sec * 1000 * bars, endTime: end } });
  return (Array.isArray(rows) ? rows : [])
    .map((k) => ({ time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v * +k.c }))
    .filter((k) => k.time > 0 && k.close > 0);
}

export const hlBook = (coin) => hlInfo({ type: "l2Book", coin }, 6000);
export const hlAccount = (user) => hlInfo({ type: "clearinghouseState", user });
export const hlOpenOrders = (user) => hlInfo({ type: "frontendOpenOrders", user });
export const hlFills = (user) => hlInfo({ type: "userFills", user });
export const hlMaxBuilderFee = (user, builder) => hlInfo({ type: "maxBuilderFee", user, builder });
export const hlAgents = (user) => hlInfo({ type: "extraAgents", user });

// ---- Number rules (Hyperliquid rejects prices/sizes that break them) ----
// Same as the SDK's float_to_wire: 8 decimals, trailing zeros removed.
export function floatToWire(x) {
  let s = Number(x).toFixed(8);
  if (Math.abs(Number(s) - Number(x)) >= 1e-12) throw new Error("Number can't be sent exactly");
  s = s.replace(/\.?0+$/, "");
  return s === "-0" || s === "" ? "0" : s;
}
// Perp prices: at most 5 significant figures and at most (6 - szDecimals) decimals; whole numbers always allowed.
export function roundPx(px, szDecimals) {
  if (!(px > 0)) return 0;
  if (px >= 1e5) return Math.round(px);
  const sig = Number(px.toPrecision(5));
  const dec = Math.max(0, 6 - szDecimals);
  return Number(sig.toFixed(dec));
}
export function roundSz(sz, szDecimals) {
  const f = 10 ** szDecimals;
  return Math.floor(sz * f + 1e-9) / f;
}

// ---- Signing ----
export async function actionHash(action, nonce) {
  const { ethers, encode } = await lib();
  const packed = encode(action);
  const data = new Uint8Array(packed.length + 9);
  data.set(packed, 0);
  new DataView(data.buffer).setBigUint64(packed.length, BigInt(nonce));
  data[packed.length + 8] = 0; // no vault
  return ethers.keccak256(data);
}

const L1_DOMAIN = { chainId: 1337, name: "Exchange", verifyingContract: "0x0000000000000000000000000000000000000000", version: "1" };
const AGENT_TYPES = { Agent: [{ name: "source", type: "string" }, { name: "connectionId", type: "bytes32" }] };

export async function signL1(agentKey, action, nonce) {
  const { ethers } = await lib();
  const connectionId = await actionHash(action, nonce);
  const w = new ethers.Wallet(agentKey);
  const sig = ethers.Signature.from(await w.signTypedData(L1_DOMAIN, AGENT_TYPES, { source: "a", connectionId }));
  return { r: sig.r, s: sig.s, v: sig.v };
}

const USER_TYPES = {
  "HyperliquidTransaction:ApproveAgent": [
    { name: "hyperliquidChain", type: "string" },
    { name: "agentAddress", type: "address" },
    { name: "agentName", type: "string" },
    { name: "nonce", type: "uint64" },
  ],
  "HyperliquidTransaction:ApproveBuilderFee": [
    { name: "hyperliquidChain", type: "string" },
    { name: "maxFeeRate", type: "string" },
    { name: "builder", type: "address" },
    { name: "nonce", type: "uint64" },
  ],
  "HyperliquidTransaction:Withdraw": [
    { name: "hyperliquidChain", type: "string" },
    { name: "destination", type: "string" },
    { name: "amount", type: "string" },
    { name: "time", type: "uint64" },
  ],
};

// The EIP-712 document the visitor's wallet signs for a user-signed action
export function userTypedData(primaryType, action) {
  return {
    domain: { name: "HyperliquidSignTransaction", version: "1", chainId: parseInt(action.signatureChainId, 16), verifyingContract: "0x0000000000000000000000000000000000000000" },
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      [primaryType]: USER_TYPES[primaryType],
    },
    primaryType,
    message: action,
  };
}

async function walletSign(provider, user, primaryType, action) {
  const { ethers } = await lib();
  const raw = await provider.request({ method: "eth_signTypedData_v4", params: [user, JSON.stringify(userTypedData(primaryType, action))] });
  const sig = ethers.Signature.from(raw);
  return { r: sig.r, s: sig.s, v: sig.v };
}

export async function hlExchange(action, signature, nonce) {
  const r = await fetch(`${HL_API}/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, nonce, signature, vaultAddress: null }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(`Hyperliquid answered ${r.status}`);
  if (j.status !== "ok") throw new Error(plainHl(typeof j.response === "string" ? j.response : JSON.stringify(j.response)));
  return j.response;
}

export function plainHl(msg) {
  const m = String(msg || "");
  if (/insufficient margin|Insufficient margin/i.test(m)) return "Not enough margin: deposit more USDC or lower the size or leverage.";
  if (/does not exist/i.test(m)) return "Trading isn't enabled for this wallet yet (or this browser's key expired). Press Enable trading.";
  if (/builder fee has not been approved|Builder fee/i.test(m)) return "The pump.royal fee approval is missing. Press Enable trading again.";
  if (/MinTradeNtl|minimum value/i.test(m)) return `Orders must be worth at least $${MIN_ORDER_USD}.`;
  if (/could not immediately match|IocCancel/i.test(m)) return "The market moved past your price limit, so nothing was filled. Try again.";
  if (/reduce only/i.test(m)) return "That would open a new position instead of closing one.";
  if (/User rejected|denied|4001/i.test(m)) return "You cancelled it in your wallet.";
  return m.slice(0, 200);
}

const chainHex = async (provider) => String(await provider.request({ method: "eth_chainId" }));

// ---- Agent key (this browser only) ----
export function savedAgent(user) {
  try {
    const v = JSON.parse(localStorage.getItem(AGENT_KEY + user.toLowerCase()) || "null");
    return v?.key && v?.address ? v : null;
  } catch {
    return null;
  }
}
export function forgetAgent(user) {
  try {
    localStorage.removeItem(AGENT_KEY + user.toLowerCase());
  } catch {}
}

// Is this browser's agent still approved for the wallet?
export async function agentActive(user) {
  const a = savedAgent(user);
  if (!a) return false;
  try {
    const list = await hlAgents(user);
    const want = a.address.toLowerCase();
    return (Array.isArray(list) ? list : []).some((x) => String(x?.address || "").toLowerCase() === want && (!x.validUntil || x.validUntil > Date.now()));
  } catch {
    return true; // can't check right now: try, Hyperliquid will refuse if it isn't
  }
}

export async function enableAgent(provider, user) {
  const { ethers } = await lib();
  const w = ethers.Wallet.createRandom();
  const nonce = Date.now();
  const action = { type: "approveAgent", hyperliquidChain: "Mainnet", signatureChainId: await chainHex(provider), agentAddress: w.address, agentName: AGENT_NAME, nonce };
  const signature = await walletSign(provider, user, "HyperliquidTransaction:ApproveAgent", action);
  await hlExchange(action, signature, nonce);
  try {
    localStorage.setItem(AGENT_KEY + user.toLowerCase(), JSON.stringify({ key: w.privateKey, address: w.address, at: Date.now() }));
  } catch {}
  return w.address;
}

// Builder-fee approval: only when the site's builder can receive it (Hyperliquid needs 100+ USDC in its account)
let builderOk = null;
export async function builderReady() {
  if (!HL_FEE_ON) return false;
  if (builderOk && Date.now() - builderOk.t < 10 * 60e3) return builderOk.ok;
  try {
    const st = await hlAccount(HL_BUILDER);
    const ok = Number(st?.marginSummary?.accountValue || 0) >= 100;
    builderOk = { ok, t: Date.now() };
    return ok;
  } catch {
    return false;
  }
}
export async function builderApproved(user) {
  try {
    return Number(await hlMaxBuilderFee(user, HL_BUILDER)) >= HL_FEE_TENTHS_BPS;
  } catch {
    return false;
  }
}
export async function approveBuilder(provider, user) {
  const nonce = Date.now();
  const action = { type: "approveBuilderFee", hyperliquidChain: "Mainnet", signatureChainId: await chainHex(provider), maxFeeRate: `${HL_FEE_PCT}%`, builder: HL_BUILDER, nonce };
  const signature = await walletSign(provider, user, "HyperliquidTransaction:ApproveBuilderFee", action);
  await hlExchange(action, signature, nonce);
}

export async function withdrawUsdc(provider, user, amount) {
  const nonce = Date.now();
  const action = { type: "withdraw3", hyperliquidChain: "Mainnet", signatureChainId: await chainHex(provider), destination: user, amount: floatToWire(amount), time: nonce };
  const signature = await walletSign(provider, user, "HyperliquidTransaction:Withdraw", action);
  return hlExchange(action, signature, nonce);
}

// ---- Trading (signed by the agent) ----
async function agentPost(user, action) {
  const a = savedAgent(user);
  if (!a) throw new Error("Trading isn't enabled in this browser yet. Press Enable trading.");
  const nonce = Date.now();
  const signature = await signL1(a.key, action, nonce);
  return hlExchange(action, signature, nonce);
}

export const setLeverage = (user, asset, leverage, isCross) => agentPost(user, { type: "updateLeverage", asset, isCross, leverage });

// One order. Market = IOC at the mid ± slippage (Hyperliquid has no true market orders).
export async function placeOrder(user, { market, isBuy, size, price, reduceOnly = false, tif = "Gtc", withFee }) {
  const px = roundPx(price, market.szDecimals);
  const sz = roundSz(size, market.szDecimals);
  if (!(sz > 0)) throw new Error("The size is too small for this market.");
  const action = {
    type: "order",
    orders: [{ a: market.asset, b: isBuy, p: floatToWire(px), s: floatToWire(sz), r: reduceOnly, t: { limit: { tif } } }],
    grouping: "na",
  };
  if (withFee) action.builder = { b: HL_BUILDER, f: HL_FEE_TENTHS_BPS };
  const res = await agentPost(user, action);
  const st = res?.data?.statuses?.[0];
  if (st?.error) throw new Error(plainHl(st.error));
  return st || {};
}

export const marketPrice = (mid, isBuy, slippagePct = 2) => mid * (isBuy ? 1 + slippagePct / 100 : 1 - slippagePct / 100);

export const cancelOrder = (user, asset, oid) => agentPost(user, { type: "cancel", cancels: [{ a: asset, o: oid }] });

// Liquidation price for a new isolated position (Hyperliquid's published formula; maintenance margin is
// half the initial margin at the market's max leverage). Cross positions use the whole account, so they
// are shown from Hyperliquid's own figure once open.
export function estLiqPrice({ price, isLong, leverage, maxLeverage }) {
  if (!(price > 0) || !(leverage > 0)) return null;
  const l = 1 / (2 * maxLeverage);
  const side = isLong ? 1 : -1;
  const marginPerUnit = price / leverage;
  const mmPerUnit = price * l;
  const liq = price - (side * (marginPerUnit - mmPerUnit)) / (1 - l * side);
  return liq > 0 ? liq : 0;
}

// ---- Deposit: Arbitrum USDC sent to Hyperliquid's bridge (credited in about a minute) ----
export async function arbUsdcBalance(provider, user) {
  const data = "0x70a08231" + user.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const r = await provider.request({ method: "eth_call", params: [{ to: ARB_USDC, data }, "latest"] });
  return Number(BigInt(r && r !== "0x" ? r : "0x0")) / 1e6;
}
export function depositTx(user, amount) {
  const units = BigInt(Math.floor(amount * 1e6));
  const data = "0xa9059cbb" + HL_BRIDGE.toLowerCase().replace(/^0x/, "").padStart(64, "0") + units.toString(16).padStart(64, "0");
  return { from: user, to: ARB_USDC, data, value: "0x0" };
}
