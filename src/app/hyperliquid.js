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
// CreateCrypto's Hyperliquid referral code (needs $10,000 of the owner's own volume to create): a referred trader gets
// Hyperliquid's referral discount on fees and the code owner a share of them. Off when empty.
export const HL_REFERRAL_CODE = (process.env.NEXT_PUBLIC_HL_REFERRAL_CODE || "").trim(); // exactly as Hyperliquid shows it
export const HL_TAKER_PCT = 0.045; // Hyperliquid's base taker fee (lowest tier)
export const HL_MAKER_PCT = 0.015;

// ---- Site fee policy: the trader's TOTAL fee (Hyperliquid's own + CreateCrypto's) stays 1% under CoinDCX's futures fee with GST ----
// CoinDCX futures (coindcx.com/vip, Dec 2026): 0.05% taker / 0.02% maker on crypto, commodity futures 0.01% flat, plus 18% GST on fees.
// CreateCrypto's fee is whatever room is left under that target after Hyperliquid's fee for this trader and market, rounded DOWN to
// Hyperliquid's 0.001% step, never above HL_FEE_PCT (the most a trader approves at Enable trading) and never below 0: when Hyperliquid
// alone already costs more (e.g. gold), the site takes nothing. Limit, Low fee and stop-limit orders use the maker target (they may
// rest in the book); a limit that fills at once pays Hyperliquid's taker fee and still ends under CoinDCX's taker fee.
export const CDCX = { taker: 0.05, maker: 0.02, commodity: 0.01, gst: 0.18 };
export const CDCX_UNDER = 0.99; // 1% less than CoinDCX
export const isCommodityMarket = (m) => m?.group === "metals" || m?.group === "energy";
export const cdcxPct = (market, maker) => (isCommodityMarket(market) ? CDCX.commodity : maker ? CDCX.maker : CDCX.taker) * (1 + CDCX.gst);
export function siteFeeTenths(market, hlPct, maker) {
  if (!HL_FEE_ON) return 0;
  const room = cdcxPct(market, maker) * CDCX_UNDER - hlPct; // in percent; 1 tenth of a basis point = 0.001%
  return Math.max(0, Math.min(HL_FEE_TENTHS_BPS, Math.floor(room * 1000 + 1e-9)));
}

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

// ---- Market groups: crypto (Hyperliquid's own perps) + gold, oil, indices, stocks, forex (the "xyz" HIP-3 dex by trade.xyz) ----
export const XYZ_DEX = "xyz";
export const HL_GROUPS = [
  ["crypto", "Crypto"],
  ["metals", "Gold & metals"],
  ["energy", "Oil & energy"],
  ["indices", "Indices & ETFs"],
  ["stocks", "Stocks"],
  ["fx", "Forex"],
];
const METALS = new Set(["GOLD", "SILVER", "COPPER", "PLATINUM", "PALLADIUM", "ALUMINIUM"]);
const ENERGY = new Set(["CL", "BRENTOIL", "NATGAS", "HO", "URNM", "XLE"]);
const FX = new Set(["JPY", "EUR", "GBP", "KRW"]);
const INDICES = new Set(["XYZ100", "SP500", "JP225", "KR200", "NIFTY", "EWY", "EWJ", "EWZ", "EWT", "SMH", "MAGS", "XBI", "KRE", "TLT", "TQQQ", "SOXL", "SOXS", "KORU"]);
const XYZ_NAMES = {
  GOLD: "Gold · XAU/USD", SILVER: "Silver · XAG/USD", COPPER: "Copper", PLATINUM: "Platinum · XPT/USD", PALLADIUM: "Palladium · XPD/USD",
  CL: "WTI crude oil", BRENTOIL: "Brent crude oil", NATGAS: "Natural gas", HO: "Heating oil",
  XYZ100: "Nasdaq-100", SP500: "S&P 500", JP225: "Nikkei 225", KR200: "KOSPI 200", NIFTY: "Nifty 50",
  JPY: "US dollar in yen", EUR: "Euro in US dollars", GBP: "Pound in US dollars",
};
// Gold-backed tokens on Hyperliquid's main dex trade like gold: listed with the metals and compared with CoinDCX's commodity fee
const GOLD_TOKENS = new Set(["PAXG", "XAUT"]);
function groupOf(dex, ticker) {
  if (!dex) return GOLD_TOKENS.has(ticker) ? "metals" : "crypto";
  if (METALS.has(ticker)) return "metals";
  if (ENERGY.has(ticker)) return "energy";
  if (FX.has(ticker)) return "fx";
  if (INDICES.has(ticker)) return "indices";
  return "stocks";
}

// Asset ids: main dex = index in meta; builder dex = 100000 + perp_dex_index * 10000 + index (Hyperliquid's "Asset IDs" doc)
let dexIdx = null;
async function dexOffset(dex) {
  if (!dex) return 0;
  if (!dexIdx) {
    const list = await hlInfo({ type: "perpDexs" });
    const m = {};
    (Array.isArray(list) ? list : []).forEach((d, i) => d?.name && (m[d.name] = 100000 + i * 10000));
    dexIdx = m;
  }
  if (!dexIdx[dex]) throw new Error("Hyperliquid didn't list this market group.");
  return dexIdx[dex];
}

// Hyperliquid's fee formula for builder-deployed perps: deployer scale s → ×(s+1) below 1, else ×2s; growth mode ×0.1
function feeMultOf(u, dex) {
  if (!dex) return 1;
  const s = Number(u.deployerFeeScale);
  const sc = Number.isFinite(s) ? (s < 1 ? s + 1 : s * 2) : 2;
  return sc * (u.growthMode === "enabled" ? 0.1 : 1);
}

async function dexMarkets(dex) {
  const [[meta, ctxs], off] = await Promise.all([hlInfo(dex ? { type: "metaAndAssetCtxs", dex } : { type: "metaAndAssetCtxs" }), dexOffset(dex)]);
  return (meta?.universe || [])
    .map((u, i) => {
      const c = ctxs?.[i] || {};
      const mark = Number(c.markPx), prev = Number(c.prevDayPx);
      const ticker = dex ? String(u.name).replace(/^[^:]+:/, "") : u.name;
      return {
        coin: u.name,
        dex,
        ticker,
        name: dex ? XYZ_NAMES[ticker] || "" : GOLD_TOKENS.has(ticker) ? "Gold (token)" : "",
        group: groupOf(dex, ticker),
        feeMult: feeMultOf(u, dex),
        asset: off + i,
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
    .filter((m) => !m.delisted && m.mark > 0);
}

// Every listed perp with its live figures, busiest first. If the gold/stocks group doesn't answer, crypto still loads.
export async function hlMarkets() {
  const [main, xyz] = await Promise.allSettled([dexMarkets(""), dexMarkets(XYZ_DEX)]);
  if (main.status !== "fulfilled") throw main.reason;
  return [...main.value, ...(xyz.status === "fulfilled" ? xyz.value : [])].sort((a, b) => b.vol24 - a.vol24);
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

// nSigFigs 2-5 groups the book into wider price steps (null = every price level)
export const hlBook = (coin, nSigFigs = null) => hlInfo(nSigFigs ? { type: "l2Book", coin, nSigFigs } : { type: "l2Book", coin }, 6000);
export const hlOrderHistory = (user) => hlInfo({ type: "historicalOrders", user }, 10000);
export const hlFundingHistory = (user, startTime) => hlInfo({ type: "userFunding", user, startTime }, 10000);
// Deposits, withdrawals, transfers and liquidations (everything that moved USDC except funding and trades)
export const hlLedger = (user, startTime) => hlInfo({ type: "userNonFundingLedgerUpdates", user, startTime }, 10000);
export const hlAccount = (user, dex = "") => hlInfo(dex ? { type: "clearinghouseState", user, dex } : { type: "clearinghouseState", user });
export const hlOpenOrders = (user, dex = "") => hlInfo(dex ? { type: "frontendOpenOrders", user, dex } : { type: "frontendOpenOrders", user });
export const hlSpotState = (user) => hlInfo({ type: "spotClearinghouseState", user });
export const hlAbstraction = (user) => hlInfo({ type: "userAbstraction", user });
// "unifiedAccount" / "portfolioMargin": one USDC balance (shown in the spot state) backs every market.
// Anything else ("disabled", "default", none): each group (crypto / gold & stocks) has its own USDC balance.
export const isUnified = (mode) => mode === "unifiedAccount" || mode === "portfolioMargin";

// Everything the Futures tab shows about a wallet, across both market groups
export async function hlWalletView(user) {
  const [mode, main, xyz, spot, oMain, oXyz] = await Promise.all([
    hlAbstraction(user).catch(() => null),
    hlAccount(user).catch(() => null),
    hlAccount(user, XYZ_DEX).catch(() => null),
    hlSpotState(user).catch(() => null),
    hlOpenOrders(user).catch(() => null),
    hlOpenOrders(user, XYZ_DEX).catch(() => null),
  ]);
  if (!main && !spot) return null;
  const unified = isUnified(mode);
  const usdcSpot = (spot?.balances || []).find((b) => b.coin === "USDC");
  const spotTotal = Number(usdcSpot?.total || 0), spotHold = Number(usdcSpot?.hold || 0);
  const posOf = (st, dex) =>
    (st?.assetPositions || [])
      .map((p) => p.position)
      .filter((p) => p && Number(p.szi) !== 0)
      .map((p) => ({ ...p, coin: dex && !String(p.coin).includes(":") ? `${dex}:${p.coin}` : p.coin }));
  const positions = [...posOf(main, ""), ...posOf(xyz, XYZ_DEX)];
  const upnl = positions.reduce((t, p) => t + Number(p.unrealizedPnl || 0), 0);
  const av = (st) => Number(st?.marginSummary?.accountValue || 0);
  const wd = (st) => Number(st?.withdrawable || 0);
  const used = (st) => Number(st?.marginSummary?.totalMarginUsed || 0);
  const view = {
    mode: mode || "disabled",
    unified,
    positions,
    orders: [...(Array.isArray(oMain) ? oMain : []), ...(Array.isArray(oXyz) ? oXyz : [])],
    spotUsdc: spotTotal,
    // per group: value and what's free for new orders
    groups: {
      "": { value: av(main), free: wd(main), used: used(main) },
      [XYZ_DEX]: { value: av(xyz), free: wd(xyz), used: used(xyz) },
    },
  };
  if (unified) {
    const free = Math.max(0, spotTotal - spotHold);
    view.equity = spotTotal + upnl;
    view.marginUsed = spotHold;
    view.freeFor = () => free;
    view.withdrawable = free;
  } else {
    view.equity = av(main) + av(xyz);
    view.marginUsed = used(main) + used(xyz);
    view.freeFor = (dex) => (dex ? wd(xyz) : wd(main));
    view.withdrawable = wd(main); // withdrawals leave from the crypto group's balance
  }
  return view;
}
export const hlFills = (user) => hlInfo({ type: "userFills", user });
export const hlRecentTrades = (coin) => hlInfo({ type: "recentTrades", coin }, 6000);
export const hlMaxBuilderFee = (user, builder) => hlInfo({ type: "maxBuilderFee", user, builder });
export const hlAgents = (user) => hlInfo({ type: "extraAgents", user });
// The trader's own fee rates (volume tier) and active staking / referral discounts, from Hyperliquid
export const hlUserFees = (user) => hlInfo({ type: "userFees", user });
export const hlReferral = (user) => hlInfo({ type: "referral", user });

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
  "HyperliquidTransaction:SendAsset": [
    { name: "hyperliquidChain", type: "string" },
    { name: "destination", type: "string" },
    { name: "sourceDex", type: "string" },
    { name: "destinationDex", type: "string" },
    { name: "token", type: "string" },
    { name: "amount", type: "string" },
    { name: "fromSubAccount", type: "string" },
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
  if (/builder fee has not been approved|Builder fee/i.test(m)) return "The CreateCrypto fee approval is missing. Press Enable trading again.";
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

// Move USDC between the crypto group ("") and the gold & stocks group ("xyz"), or from spot ("spot"). Wallet-signed.
export const USDC_TOKEN = "USDC:0x6d1e7cde53ba9467b783cb7c530ce054";
export async function moveUsdc(provider, user, fromDex, toDex, amount) {
  const nonce = Date.now();
  const action = {
    type: "sendAsset",
    hyperliquidChain: "Mainnet",
    signatureChainId: await chainHex(provider),
    destination: user,
    sourceDex: fromDex,
    destinationDex: toDex,
    token: USDC_TOKEN,
    amount: floatToWire(Math.floor(amount * 1e6) / 1e6),
    fromSubAccount: "",
    nonce,
  };
  const signature = await walletSign(provider, user, "HyperliquidTransaction:SendAsset", action);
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
// Joins CreateCrypto's referral code (key order as the SDK's set_referrer)
export const setReferrerAction = (code) => ({ type: "setReferrer", code });
export const setReferrer = (user, code) => agentPost(user, setReferrerAction(code));

// Order wires, key for key as the SDK's order_request_to_order_wire / order_type_to_wire (the action hash depends on it)
export function limitWire(market, { isBuy, size, price, reduceOnly = false, tif = "Gtc" }) {
  const px = roundPx(price, market.szDecimals);
  const sz = roundSz(size, market.szDecimals);
  if (!(sz > 0)) throw new Error("The size is too small for this market.");
  return { a: market.asset, b: isBuy, p: floatToWire(px), s: floatToWire(sz), r: reduceOnly, t: { limit: { tif } } };
}
// Take-profit / stop-loss: a reduce-only market order that wakes up when the mark price reaches triggerPx.
// p is the worst fill allowed once triggered: 10% past the trigger, like Hyperliquid's own market triggers.
export const TPSL_SLIPPAGE = 0.1;
export function triggerWire(market, { isBuy, size, triggerPx, tpsl }) {
  const trig = roundPx(triggerPx, market.szDecimals);
  const sz = roundSz(size, market.szDecimals);
  if (!(trig > 0) || !(sz > 0)) throw new Error("Take-profit / stop-loss price or size is too small for this market.");
  const limit = roundPx(trig * (isBuy ? 1 + TPSL_SLIPPAGE : 1 - TPSL_SLIPPAGE), market.szDecimals);
  return { a: market.asset, b: isBuy, p: floatToWire(limit), s: floatToWire(sz), r: true, t: { trigger: { isMarket: true, triggerPx: floatToWire(trig), tpsl } } };
}

// Stop orders (stop market / stop limit): wake up when the mark price crosses triggerPx, then fill at market (p = worst
// price, 10% past the trigger) or rest as a limit at limitPx. Hyperliquid names the side of the trigger: for a buy "sl"
// fires when the price rises to it and "tp" when it falls to it; for a sell the other way round.
export function stopWire(market, { isBuy, size, triggerPx, limitPx, isMarket, reduceOnly = false, mark }) {
  const trig = roundPx(triggerPx, market.szDecimals);
  const sz = roundSz(size, market.szDecimals);
  if (!(trig > 0) || !(sz > 0)) throw new Error("The stop price or size is too small for this market.");
  const above = trig > mark;
  const tpsl = isBuy === above ? "sl" : "tp";
  const p = isMarket ? roundPx(trig * (isBuy ? 1 + TPSL_SLIPPAGE : 1 - TPSL_SLIPPAGE), market.szDecimals) : roundPx(limitPx, market.szDecimals);
  if (!(p > 0)) throw new Error("Enter a limit price for the stop limit order.");
  return { a: market.asset, b: isBuy, p: floatToWire(p), s: floatToWire(sz), r: reduceOnly, t: { trigger: { isMarket, triggerPx: floatToWire(trig), tpsl } } };
}

// Builds the order action exactly like the SDK's order_wires_to_order_action
// fee = CreateCrypto's fee for this action in tenths of a basis point (siteFeeTenths); 0 = no site fee
export function orderAction(wires, grouping = "na", fee = 0) {
  const action = { type: "order", orders: wires, grouping };
  if (HL_FEE_ON && fee > 0) action.builder = { b: HL_BUILDER, f: Math.min(HL_FEE_TENTHS_BPS, Math.floor(fee)) };
  return action;
}

async function sendOrders(user, wires, grouping, fee) {
  const res = await agentPost(user, orderAction(wires, grouping, fee));
  const statuses = res?.data?.statuses || [];
  const bad = statuses.find((st) => st?.error);
  if (bad && statuses[0]?.error) throw new Error(plainHl(bad.error));
  return statuses;
}

// One order. Market = IOC at the mid ± slippage (Hyperliquid has no true market orders).
// With tp / sl prices, the take-profit and stop-loss ride along ("normalTpsl"): they switch on once the order fills,
// for the same size, and close the position at market when the mark price reaches them.
export async function placeOrder(user, { market, isBuy, size, price, reduceOnly = false, tif = "Gtc", fee = 0, tp, sl }) {
  const main = limitWire(market, { isBuy, size, price, reduceOnly, tif });
  const sz = Number(main.s);
  const extra = [];
  if (tp > 0) extra.push(triggerWire(market, { isBuy: !isBuy, size: sz, triggerPx: tp, tpsl: "tp" }));
  if (sl > 0) extra.push(triggerWire(market, { isBuy: !isBuy, size: sz, triggerPx: sl, tpsl: "sl" }));
  const statuses = await sendOrders(user, [main, ...extra], extra.length ? "normalTpsl" : "na", fee);
  const st = statuses[0] || {};
  const tpslErr = statuses.slice(1).find((x) => x?.error)?.error;
  return tpslErr ? { ...st, tpslError: plainHl(tpslErr) } : st;
}

export async function placeStopOrder(user, { market, isBuy, size, triggerPx, limitPx, isMarket, reduceOnly, fee = 0 }) {
  const mark = market.mark || market.mid;
  const statuses = await sendOrders(user, [stopWire(market, { isBuy, size, triggerPx, limitPx, isMarket, reduceOnly, mark })], "na", fee);
  return statuses[0] || {};
}

// Add (+) or remove (−) margin on an isolated position, in USDC; key order as the SDK's update_isolated_margin
export function marginAction(asset, usdc) {
  const ntli = Math.round(usdc * 1e6);
  if (!ntli) throw new Error("Enter an amount of USDC.");
  return { type: "updateIsolatedMargin", asset, isBuy: true, ntli };
}
export const updateIsolatedMargin = (user, asset, usdc) => agentPost(user, marginAction(asset, usdc));

// Take-profit / stop-loss on an open position ("positionTpsl"): they follow the position's size as it changes.
export async function setPositionTpsl(user, { market, isLong, size, tp, sl, fee = 0 }) {
  const wires = [];
  if (tp > 0) wires.push(triggerWire(market, { isBuy: !isLong, size, triggerPx: tp, tpsl: "tp" }));
  if (sl > 0) wires.push(triggerWire(market, { isBuy: !isLong, size, triggerPx: sl, tpsl: "sl" }));
  if (!wires.length) throw new Error("Enter a take-profit or stop-loss price.");
  const statuses = await sendOrders(user, wires, "positionTpsl", fee);
  const err = statuses.find((x) => x?.error)?.error;
  if (err) throw new Error(plainHl(err));
  return statuses;
}

// Close several positions at market in one go (reduce-only IOC, 3% from the mid), one action per market group.
// feeFor(market) gives the site fee per market; one action carries one fee, so each group takes its lowest.
export async function closePositions(user, items, feeFor = () => 0) {
  const byDex = {};
  for (const { market, szi } of items) {
    const isBuy = szi < 0;
    const g = (byDex[market.dex || ""] ||= { wires: [], fee: Infinity });
    g.wires.push(limitWire(market, { isBuy, size: Math.abs(szi), price: marketPrice(market.mid || market.mark, isBuy, 3), reduceOnly: true, tif: "Ioc" }));
    g.fee = Math.min(g.fee, feeFor(market) || 0);
  }
  const out = [];
  for (const g of Object.values(byDex)) out.push(...(await sendOrders(user, g.wires, "na", Number.isFinite(g.fee) ? g.fee : 0)));
  return out;
}

export const marketPrice = (mid, isBuy, slippagePct = 2) => mid * (isBuy ? 1 + slippagePct / 100 : 1 - slippagePct / 100);

export const cancelOrder = (user, asset, oid) => agentPost(user, { type: "cancel", cancels: [{ a: asset, o: oid }] });
export const cancelOrders = (user, list) => agentPost(user, { type: "cancel", cancels: list.map(({ asset, oid }) => ({ a: asset, o: oid })) });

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
