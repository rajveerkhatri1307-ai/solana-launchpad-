// Derive (formerly Lyra) on-chain options exchange: buying and selling options from the visitor's own EVM wallet.
// The site never holds funds. Derive settles on Ethereum; every call goes through /api/derive (a plain relay).
//
// - Account: a wallet's money sits in Derive "subaccounts". Each subaccount runs under one margin manager, and
//   each manager trades a set of coins (BTC+ETH options, SOL/XRP options, HYPE options…). The first deposit for
//   a manager creates its subaccount.
// - Deposit: USDC on Ethereum, either sent to the wallet's own Derive deposit address (from an exchange or any
//   wallet; swept in ~2 min) or approved + deposited straight from the wallet (two Ethereum transactions).
// - "Enable options trading": the wallet signs once to register a trading key made in this browser
//   (`pr_dv_key_v1:<wallet>`). That key can only trade options and read the account: it can't withdraw or move funds.
// - Withdraw: signed by the wallet itself (Derive takes ~1 USD).
// Signing follows Derive's official TypeScript SDK (@derivexyz/derive-ts) byte for byte: keep the Action layout,
// domain and encodings exactly as they are.
import { ethers } from "ethers";

export const DV_CHAIN = 1; // Ethereum
export const DV_USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"; // USDC on Ethereum
export const DV_USDC_ASSET = "0x57B03E14d409ADC7fAb6CFc44b5886CAD2D5f02b"; // Derive's USDC protocol asset
export const DV_ACTION_MANAGER = "0xE366CcA474968e33b777E13905829A3b800CFAD3";
const MODULES = {
  trade: "0xB8D20c2B7a1Ad2EE33Bc50eF10876eD3035b5e7b",
  withdrawal: "0x9d0E8f5b25384C7310CB8C6aE32C8fbeb645d083",
  setSessionKey: "0xe330CF64ff6EbF41699aad344Cb21d78db1D2bb6",
};
const VERIFYING = "0xeB8d770ec18DB98Db922E9D83260A585b9F0DeAD";
export const ACTION_TYPEHASH = "0x4d7a9f27c403ff9c0f19bce61d76d82f9aa29f8d6d4b0c5474607d9770d1af17";
export const DV_MIN_DEPOSIT = 10; // Derive: smaller deposits are not credited to the account
export const DV_WITHDRAW_FEE = 1; // USD, Derive's standard withdrawal fee
const SCOPE_TRADE_OPTIONS = 6; // trade:orderbook:option

// Site earnings on options (both off until set on Hostinger):
// - NEXT_PUBLIC_DERIVE_REFERRAL: the site's Derive API Broker referral code (default code = the owner's Derive wallet address,
//   case sensitive). Sent on every order: Derive pays the site 10%+ of its own fees, visitors pay nothing extra.
// - NEXT_PUBLIC_DERIVE_FEE_PCT: builder fee in % of the option's premium (max 5), sent as `extra_fee` (total USDC per order,
//   0.000001–1000). Only charged together with the referral code; paid to the site's Derive wallet every 4 weeks.
export const DV_REFERRAL = String(process.env.NEXT_PUBLIC_DERIVE_REFERRAL || "").trim();
const FEE_PCT_RAW = Number(process.env.NEXT_PUBLIC_DERIVE_FEE_PCT || 0);
export const DV_FEE_PCT = DV_REFERRAL && FEE_PCT_RAW > 0 ? Math.min(FEE_PCT_RAW, 5) : 0;
export function siteFeeUsd(premiumUsd) {
  if (!(DV_FEE_PCT > 0) || !(premiumUsd > 0)) return 0;
  return Math.min(1000, Math.max(0.000001, Math.round(premiumUsd * DV_FEE_PCT * 1e4) / 1e6));
}
const KEY_DAYS = 30;

const coder = ethers.AbiCoder.defaultAbiCoder();
const DOMAIN = { name: "Matching", version: "1.0", chainId: DV_CHAIN, verifyingContract: VERIFYING };
const ACTION_TYPES = {
  Action: [
    { name: "subaccountId", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "module", type: "address" },
    { name: "data", type: "bytes" },
    { name: "expiry", type: "uint256" },
    { name: "owner", type: "address" },
    { name: "signer", type: "address" },
  ],
};
export const DOMAIN_SEPARATOR = ethers.TypedDataEncoder.hashDomain(DOMAIN);

// ---------- relay ----------
export async function dv(method, params = {}, headers = {}) {
  const r = await fetch("/api/derive", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ method, params }),
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json().catch(() => null);
  if (!d) throw new Error("Derive isn't answering right now.");
  if (d.error) {
    const e = new Error(dvPlain(d.error));
    e.code = d.error.code;
    throw e;
  }
  return d.result;
}

export function dvPlain(err) {
  const m = String(err?.data || err?.message || err || "");
  const code = err?.code;
  if (code === 14000 || /account not found|does not exist/i.test(m)) return "No Derive account yet: deposit USDC first.";
  if (/insufficient|margin/i.test(m)) return "Not enough USDC in your Derive account for this order.";
  if (/max_fee|fee too low/i.test(m)) return "The fee moved: please review the order again.";
  if (/price.*band|outside.*band|limit price/i.test(m)) return "That price is too far from the market. Refresh and try again.";
  if (/amount.*(step|minimum)|too small/i.test(m)) return "The amount is below Derive's minimum for this option.";
  if (/session key|unauthori|signature/i.test(m)) return "Your trading key isn't valid any more: tap Enable options trading again.";
  if (/user rejected|denied|4001/i.test(m)) return "You cancelled in your wallet.";
  return m.slice(0, 220) || "Derive refused the request.";
}

// ---------- encodings (same bytes as the SDK) ----------
const E18 = (v) => ethers.parseUnits(String(v), 18);
const checkE12 = (x, f) => {
  if (x % 1_000_000n !== 0n) throw new Error(`${f} has more than 12 decimals`);
  return x;
};
const word = (x) => ethers.toBeHex(BigInt.asUintN(256, x), 32);

export function encodeTradeData({ assetAddress, subId, limitPrice, amount, maxFee, recipientSubaccountId, isBid }) {
  const lp = checkE12(E18(limitPrice), "price"), am = checkE12(E18(amount), "amount"), mf = checkE12(E18(maxFee), "max fee");
  return ethers.concat([
    ethers.zeroPadValue(ethers.getAddress(assetAddress), 32),
    word(BigInt(subId)),
    word(lp),
    word(am),
    word(mf),
    word(BigInt(recipientSubaccountId)),
    ethers.zeroPadValue(isBid ? "0x01" : "0x00", 32),
  ]);
}

export function encodeSessionKeyData({ sessionKey, expirySec, scopes, subaccountIds }) {
  return coder.encode(["address", "uint256", "uint256[]", "uint256[]"], [ethers.getAddress(sessionKey), expirySec, scopes, subaccountIds]);
}

export function encodeWithdrawalData({ protocolAsset, maxFeeUsd, recipient, amount, decimals }) {
  return coder.encode(["address", "uint256", "address", "uint256", "bool"], [ethers.getAddress(protocolAsset), checkE12(E18(maxFeeUsd), "fee"), ethers.getAddress(recipient), ethers.parseUnits(String(amount), decimals), false]);
}

export function randomNonce() {
  return (BigInt(Date.now()) * 1_000_000n + BigInt(Math.floor(Math.random() * 1_000_000))).toString();
}

function actionMessage(f) {
  return {
    subaccountId: String(f.subaccountId),
    nonce: String(f.nonce),
    module: ethers.getAddress(f.module),
    data: f.data,
    expiry: String(f.expirySec),
    owner: ethers.getAddress(f.owner),
    signer: ethers.getAddress(f.signer),
  };
}

// keccak(0x1901 ‖ domainSeparator ‖ actionHash), as the SDK's SignedAction.digest()
export function actionDigest(f) {
  return ethers.TypedDataEncoder.hash(DOMAIN, ACTION_TYPES, actionMessage(f));
}

// The wallet itself signs (session-key registration, withdrawals): eth_signTypedData_v4 on Ethereum
async function walletSignAction(provider, owner, f) {
  const typed = {
    domain: DOMAIN,
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      ...ACTION_TYPES,
    },
    primaryType: "Action",
    message: actionMessage(f),
  };
  return provider.request({ method: "eth_signTypedData_v4", params: [owner, JSON.stringify(typed)] });
}

// Login headers signed by the wallet (EIP-191 over the millisecond timestamp)
async function walletHeaders(provider, owner) {
  const ts = Date.now().toString();
  const sig = await provider.request({ method: "personal_sign", params: [ethers.hexlify(ethers.toUtf8Bytes(ts)), owner] });
  return { "X-DeriveWallet": ethers.getAddress(owner), "X-DeriveTimestamp": ts, "X-DeriveSignature": sig };
}

// ---------- trading key (session key) ----------
const keyName = (owner) => `pr_dv_key_v1:${String(owner).toLowerCase()}`;
export function savedKey(owner) {
  try {
    const k = JSON.parse(localStorage.getItem(keyName(owner)) || "null");
    if (k?.pk && k.exp * 1000 > Date.now() + 10 * 60e3) return k;
  } catch {}
  return null;
}
export function forgetKey(owner) {
  try {
    localStorage.removeItem(keyName(owner));
  } catch {}
}

async function keyHeaders(owner, k) {
  const w = new ethers.Wallet(k.pk);
  const ts = Date.now().toString();
  return { "X-DeriveWallet": ethers.getAddress(owner), "X-DeriveTimestamp": ts, "X-DeriveSignature": await w.signMessage(ts) };
}

export async function dvPrivate(owner, method, params) {
  const k = savedKey(owner);
  if (!k) throw new Error("Tap Enable options trading first.");
  return dv(method, params, await keyHeaders(owner, k));
}

// Wallet signs twice: the key registration (typed data) and a login (plain message). No gas.
export async function enableTrading(provider, owner) {
  const { ensureChain } = await import("./lifi");
  await ensureChain(provider, DV_CHAIN);
  const w = ethers.Wallet.createRandom();
  const exp = Math.floor(Date.now() / 1000) + KEY_DAYS * 86400;
  const f = {
    subaccountId: 0,
    nonce: randomNonce(),
    module: MODULES.setSessionKey,
    data: encodeSessionKeyData({ sessionKey: w.address, expirySec: exp, scopes: [SCOPE_TRADE_OPTIONS], subaccountIds: [] }),
    expirySec: Math.floor(Date.now() / 1000) + 600,
    owner,
    signer: owner,
  };
  const signature = await walletSignAction(provider, owner, f);
  const headers = await walletHeaders(provider, owner);
  await dv(
    "private/set_session_key",
    {
      wallet: ethers.getAddress(owner),
      public_session_key: w.address,
      expiry_sec: exp,
      subaccount_ids: null,
      nonce: f.nonce,
      signer: ethers.getAddress(owner),
      signature,
      signature_expiry_sec: f.expirySec,
      protocol_scopes: ["trade:orderbook:option"],
      offchain_scopes: ["account_info"],
      label: "CreateCrypto options",
    },
    headers
  );
  localStorage.setItem(keyName(owner), JSON.stringify({ pk: w.privateKey, addr: w.address, exp }));
  return true;
}

// ---------- markets and accounts ----------
let universes = null;
export async function managerFor(sym) {
  if (!universes) universes = await dv("public/get_risk_universes");
  for (const u of universes || [])
    for (const m of u.managers || []) if (m.margin_type === "SM" && (m.instruments || []).includes(`${sym}-OPTION`)) return m.manager_id;
  return null;
}
export async function sameManagerCoins(managerId) {
  if (!universes) universes = await dv("public/get_risk_universes");
  for (const u of universes || []) for (const m of u.managers || []) if (m.manager_id === managerId) return (m.instruments || []).filter((i) => i.endsWith("-OPTION")).map((i) => i.replace("-OPTION", ""));
  return [];
}

export const subaccountIds = async (owner) => (await dv("public/get_subaccounts", { wallet: ethers.getAddress(owner) }))?.subaccount_ids || [];
export const pendingDeposits = async (owner) => (await dv("public/get_pending_deposits", { wallet: ethers.getAddress(owner) }))?.pending_deposits || [];
export async function depositAddress(owner, managerId, subaccountId) {
  const r = await dv("public/register_deposit_address", subaccountId ? { wallet: ethers.getAddress(owner), subaccount_id: subaccountId } : { wallet: ethers.getAddress(owner), manager_id: managerId });
  return r?.deposit_address || null;
}

// Every subaccount with its manager, USDC, positions and open orders (needs the trading key)
export async function portfolios(owner) {
  const r = await dvPrivate(owner, "private/get_all_portfolios", { wallet: ethers.getAddress(owner) });
  return Array.isArray(r) ? r : r?.portfolios || [];
}

const instCache = new Map();
export async function instrument(name) {
  if (!instCache.has(name)) instCache.set(name, dv("public/get_instrument", { instrument_name: name }).catch((e) => (instCache.delete(name), Promise.reject(e))));
  return instCache.get(name);
}
export const ticker = (name) => dv("public/get_ticker", { instrument_name: name });

const stepFloor = (v, step) => {
  const s = Number(step) || 0.00001;
  const d = Math.max(0, Math.ceil(-Math.log10(s) - 1e-9));
  return Number((Math.floor(v / s + 1e-9) * s).toFixed(Math.min(12, d)));
};
const tickRound = (v, tick, up) => {
  const t = Number(tick) || 0.01;
  const d = Math.max(0, Math.ceil(-Math.log10(t) - 1e-9));
  return Number(((up ? Math.ceil(v / t - 1e-9) : Math.floor(v / t + 1e-9)) * t).toFixed(Math.min(12, d)));
};
export const roundAmount = stepFloor;
export const roundPrice = tickRound;

// Derive's option fees: a taker (fills now) pays base fee + min(taker rate × index, 12.5% × price) per option;
// a maker (a limit order that waits in the book and gets filled) pays only min(maker rate × index, 12.5% × price): no base fee.
export function estFee(inst, index, price, amount, maker = false) {
  const rate = maker ? Number(inst.maker_fee_rate) || 0.0001 : Number(inst.taker_fee_rate) || 0.0003;
  const base = maker ? 0 : Number(inst.base_fee) || 0, cap = Number(inst.mark_price_fee_rate_cap) || 0.125;
  const per = Math.min(rate * index, cap * price);
  return base + per * amount;
}

// Signed order. `market` crosses the book now (worst price = limitPrice); otherwise it rests until filled or cancelled.
export async function placeOptionOrder({ owner, subaccountId, name, side, amount, limitPrice, market, postOnly, reduceOnly }) {
  const k = savedKey(owner);
  if (!k) throw new Error("Tap Enable options trading first.");
  const [inst, t] = await Promise.all([instrument(name), ticker(name)]);
  const amt = stepFloor(amount, inst.amount_step);
  if (!(amt >= Number(inst.minimum_amount))) throw new Error(`Minimum for this option is ${inst.minimum_amount} ${inst.base_currency}.`);
  let lp = tickRound(limitPrice, inst.tick_size, side === "buy");
  if (Number(t.minp) > 0) lp = Math.max(lp, tickRound(Number(t.minp), inst.tick_size, true));
  if (Number(t.maxp) > 0) lp = Math.min(lp, tickRound(Number(t.maxp), inst.tick_size, false));
  if (!(lp > 0)) throw new Error("No valid price for this option right now.");
  // site builder fee (total USDC for this order, on the premium at the signed price); 0 when switched off
  const extraFee = siteFeeUsd(lp * amt);
  // per-unit fee cap the signature allows (Derive rejects the order if its fee would be higher; it never charges more than its fee)
  const index = Math.max(Number(t.I) || 0, lp);
  const maxFee = (3 * index * Number(inst.taker_fee_rate || 0.0003) + Number(inst.base_fee || 0) / Math.max(Number(inst.amount_step), amt / 20) + extraFee / amt).toFixed(6);
  const w = new ethers.Wallet(k.pk);
  const f = {
    subaccountId,
    nonce: randomNonce(),
    module: MODULES.trade,
    data: encodeTradeData({ assetAddress: inst.base_asset_address, subId: inst.base_asset_sub_id, limitPrice: lp, amount: amt, maxFee, recipientSubaccountId: subaccountId, isBid: side === "buy" }),
    expirySec: Math.floor(Date.now() / 1000) + (market ? 300 : 30 * 86400),
    owner,
    signer: w.address,
  };
  const signature = w.signingKey.sign(actionDigest(f)).serialized;
  const fmt = (v) => ethers.formatUnits(E18(v), 18);
  return dv(
    "private/order",
    {
      subaccount_id: subaccountId,
      instrument_name: name,
      direction: side,
      limit_price: fmt(lp),
      amount: fmt(amt),
      max_fee: fmt(maxFee),
      nonce: f.nonce,
      signer: w.address,
      signature,
      signature_expiry_sec: f.expirySec,
      order_type: market ? "market" : "limit",
      time_in_force: market ? "ioc" : postOnly ? "post_only" : "gtc",
      reject_post_only: !market && postOnly ? true : undefined, // never let a low-fee order turn into a taker fill
      reduce_only: reduceOnly || undefined,
      label: "pumproyal",
      referral_code: DV_REFERRAL || undefined,
      extra_fee: extraFee > 0 ? extraFee.toFixed(6) : undefined,
    },
    await keyHeaders(owner, k)
  );
}

export const cancelOptionOrder = (owner, subaccountId, orderId, name) => dvPrivate(owner, "private/cancel", { subaccount_id: subaccountId, order_id: orderId, instrument_name: name });

// Withdraw USDC to the wallet on Ethereum (the wallet signs; Derive takes ~1 USD)
export async function withdrawUsdc(provider, owner, subaccountId, amount) {
  const { ensureChain } = await import("./lifi");
  await ensureChain(provider, DV_CHAIN);
  const amt = Math.floor(Number(amount) * 1e6) / 1e6;
  if (!(amt > DV_WITHDRAW_FEE)) throw new Error(`Withdraw more than ${DV_WITHDRAW_FEE} USDC (Derive's fee).`);
  const f = {
    subaccountId,
    nonce: randomNonce(),
    module: MODULES.withdrawal,
    data: encodeWithdrawalData({ protocolAsset: DV_USDC_ASSET, maxFeeUsd: "1.5", recipient: owner, amount: amt, decimals: 6 }),
    expirySec: Math.floor(Date.now() / 1000) + 600,
    owner,
    signer: owner,
  };
  const signature = await walletSignAction(provider, owner, f);
  const headers = await walletHeaders(provider, owner);
  return dv(
    "private/withdraw",
    {
      subaccount_id: subaccountId,
      asset_name: "USDC",
      amount_in_underlying: String(amt),
      max_fee_usd: "1.5",
      force_batch: false,
      recipient: ethers.getAddress(owner),
      nonce: f.nonce,
      signer: ethers.getAddress(owner),
      signature,
      signature_expiry_sec: f.expirySec,
    },
    headers
  );
}

// ---------- direct deposit from the wallet (approve + depositToNewSubaccount / deposit) ----------
const pad = (v) => BigInt(v).toString(16).padStart(64, "0");
const addrWord = (a) => String(a).toLowerCase().replace(/^0x/, "").padStart(64, "0");

export async function ethUsdcBalance(provider, owner) {
  const r = await provider.request({ method: "eth_call", params: [{ to: DV_USDC, data: "0x70a08231" + addrWord(owner) }, "latest"] });
  return Number(BigInt(r && r !== "0x" ? r : "0x0")) / 1e6;
}

async function sendTx(provider, tx) {
  await provider.request({ method: "eth_estimateGas", params: [tx] }); // test-run: a failing transaction is never sent
  const hash = await provider.request({ method: "eth_sendTransaction", params: [tx] });
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    const rc = await provider.request({ method: "eth_getTransactionReceipt", params: [hash] }).catch(() => null);
    if (rc) {
      if (rc.status !== "0x1") throw new Error("The Ethereum transaction failed.");
      return hash;
    }
  }
  return hash;
}

export async function depositFromWallet({ provider, owner, amount, managerId, subaccountId, onStep = () => {} }) {
  const { ensureChain } = await import("./lifi");
  await ensureChain(provider, DV_CHAIN);
  const raw = BigInt(Math.floor(Number(amount) * 1e6));
  if (raw < BigInt(DV_MIN_DEPOSIT * 1e6)) throw new Error(`Deposit at least ${DV_MIN_DEPOSIT} USDC.`);
  const allowance = BigInt((await provider.request({ method: "eth_call", params: [{ to: DV_USDC, data: "0xdd62ed3e" + addrWord(owner) + addrWord(DV_ACTION_MANAGER) }, "latest"] })) || "0x0");
  if (allowance < raw) {
    onStep("Approve USDC in your wallet (1 of 2)…");
    await sendTx(provider, { from: owner, to: DV_USDC, data: "0x095ea7b3" + addrWord(DV_ACTION_MANAGER) + pad(raw) });
  }
  onStep("Confirm the deposit in your wallet…");
  const data = subaccountId
    ? "0x" + ethers.id("deposit(address,uint256,uint64,address)").slice(2, 10) + addrWord(DV_USDC_ASSET) + pad(raw) + pad(subaccountId) + addrWord(owner)
    : "0x" + ethers.id("depositToNewSubaccount(address,uint256,uint32,address)").slice(2, 10) + addrWord(DV_USDC_ASSET) + pad(raw) + pad(managerId) + addrWord(owner);
  const hash = await sendTx(provider, { from: owner, to: DV_ACTION_MANAGER, data });
  onStep("Sent. Derive credits it in about 2 minutes…");
  return hash;
}
