// Price alerts on Telegram and on the device itself (Web Push, api/webPush.js: the phone's or computer's own notifications, after
// the browser's permission). A visitor links their Telegram once ("Get alerts on Telegram" → the site's bot → Start), and from then
// on the alerts they set on the site (price above / below, trailing stops) are also kept here and checked by this robot every
// 15 s, so they arrive in Telegram even with CreateCrypto closed. Prices come from the site's own checked sources (the exchange
// robot, the price robot through /api/verify-prices, never a price in conflict, and another chain's main pool).
// Nothing personal is kept: a random key per browser (stored here only as its SHA-256), the Telegram chat number the bot writes
// to, and the alerts themselves (coin, target). "/stop" in Telegram or "Turn off" on the site removes them.
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { botOn, listen, pull, tgCall } from "./tgUpdates";
import { askSelf } from "./speedGuard";
import { fxRates } from "./fxRates";
import { beat, easeLevel, registerRobot } from "./robots";
import { pickTradingPool } from "../pickPool";
import { cleanSub, sendPush } from "./webPush";

const S = (globalThis.__prTgAlerts ||= {
  users: new Map(), // sha256(key) -> { chat | push, cur, at, seen, alerts: { id: alert }, told }
  codes: new Map(), // code -> { at, cur, key?, chat? }
  bot: null,
  timer: null,
  loaded: false,
  dirty: false,
  last: { at: 0, coins: 0, priced: 0, err: "" },
  stats: { linked: 0, sent: 0, failed: 0, stopped: 0, devices: 0, pushed: 0, pushFailed: 0 },
  dex: new Map(), // other-chain coin -> { at, price }
});
const FILE = path.join(os.tmpdir(), "createcrypto-tg-alerts-v1.json");
const site = () => (process.env.SITE_URL || "https://createcrypto.in").replace(/\/+$/, "");
const EVERY = 15000;
const CODE_TTL = 15 * 60e3;
export const MAX_ALERTS = 50;
const MAX_USERS = 20000;
const hash = (k) => crypto.createHash("sha256").update(String(k)).digest("hex");
const esc = (t) => String(t || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

/* ---------- keeping (survives restarts) ---------- */
function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [h, u] of j.users || []) S.users.set(h, { fired: [], raised: {}, ...u, told: new Set(u.told || []) });
    if (j.stats) S.stats = { ...S.stats, ...j.stats };
  } catch {}
}
function save() {
  if (!S.dirty) return;
  S.dirty = false;
  try {
    const users = [...S.users].map(([h, u]) => [h, { ...u, told: [...u.told].slice(-200) }]);
    fs.writeFileSync(FILE, JSON.stringify({ users, stats: S.stats }));
  } catch {}
}

export async function botName() {
  if (!botOn()) return null;
  if (S.bot && Date.now() - S.bot.at < 3600e3) return S.bot.username;
  try {
    const me = await tgCall("getMe");
    S.bot = { username: me.username, at: Date.now() };
  } catch {}
  return S.bot?.username || null;
}

/* ---------- money in the person's own currency ---------- */
function fmt(usd, cur, rates) {
  const r = cur && cur !== "USD" ? Number(rates?.[cur]) : 0;
  const c = r > 0 ? cur : "USD";
  const v = r > 0 ? usd * r : usd;
  const opt = v >= 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 };
  let s;
  try {
    s = new Intl.NumberFormat(c === "INR" ? "en-IN" : "en-US", { style: "currency", currency: c, ...opt }).format(v);
  } catch {
    s = `$${v}`;
  }
  return c === "USD" ? s : `${s} (${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", ...(usd >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 }) }).format(usd)})`;
}
const coinUrl = (a) => `${site()}/?coin=${encodeURIComponent(a.addr)}${a.chain && a.chain !== "solana" && a.addr.length >= 32 ? `&chain=${encodeURIComponent(a.chain)}` : ""}`;

async function send(chat, text, button) {
  try {
    await tgCall("sendMessage", {
      chat_id: chat,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}),
    });
    S.stats.sent++;
    return true;
  } catch (e) {
    S.stats.failed++;
    // the person blocked the bot or deleted the chat: nothing more can reach them
    if (e.code === 403 || /blocked|chat not found|deactivated/i.test(e.message)) dropChat(chat);
    return false;
  }
}
function dropChat(chat) {
  for (const [h, u] of S.users) if (u.chat === chat) S.users.delete(h);
  S.dirty = true;
}

async function push(u, payload) {
  try {
    const r = await sendPush(u.push, { icon: "/logo.png", ...payload });
    if (r.gone) {
      for (const [h, x] of S.users) if (x === u) S.users.delete(h);
      S.dirty = true;
      return false;
    }
    S.stats[r.ok ? "pushed" : "pushFailed"]++;
    return r.ok;
  } catch {
    S.stats.pushFailed++;
    return false;
  }
}

async function tell(u, a, price, rates) {
  if (u.push) {
    const s = a.symbol || "Your coin";
    return push(u, {
      title: a.trail ? `${s} fell ${a.trail.pct}% from its high` : `${s} is ${a.direction === "above" ? "above" : "below"} ${fmt(a.target, u.cur, rates)}`,
      body: a.trail ? `Now ${fmt(price, u.cur, rates)}. Your trailing stop: tap to sell ${a.trail.share || 100}%, your wallet confirms.` : `Now ${fmt(price, u.cur, rates)}. Tap to open ${s}.`,
      url: coinUrl(a),
      tag: a.id,
    });
  }
  const sym = esc(a.symbol || "Your coin");
  const text = a.trail
    ? `📉 <b>${sym}</b> fell ${a.trail.pct}% from its high of ${fmt(a.trail.high, u.cur, rates)}\nNow ${fmt(price, u.cur, rates)}.\n\nYour trailing stop on CreateCrypto: open the coin to sell ${a.trail.share || 100}%. Your wallet confirms the sale.`
    : `🔔 <b>${sym}</b> is ${a.direction === "above" ? "above" : "below"} ${fmt(a.target, u.cur, rates)}\nNow ${fmt(price, u.cur, rates)}.\n\nYour price alert on CreateCrypto.`;
  return send(u.chat, text, { text: a.trail ? `Sell ${a.symbol || "it"} on CreateCrypto` : `Open ${a.symbol || "the coin"} on CreateCrypto`, url: coinUrl(a) });
}

/* ---------- the bot's chat ---------- */
async function onMessage(m) {
  if (m?.chat?.type !== "private" || !m.text) return;
  const chat = m.chat.id;
  const t = m.text.trim();
  const start = /^\/start(?:\s+al_([A-Za-z0-9_-]{16,40}))?$/.exec(t);
  if (start && start[1]) {
    const c = S.codes.get(start[1]);
    if (!c || Date.now() - c.at > CODE_TTL) return send(chat, "That link has run out. Open CreateCrypto and tap “Get alerts on Telegram” again.");
    if (c.key) return send(chat, "✅ Already connected.");
    if (S.users.size >= MAX_USERS) return send(chat, "Telegram alerts are full right now. Please try again later.");
    const key = crypto.randomBytes(24).toString("base64url");
    S.users.set(hash(key), { chat, cur: c.cur, at: Date.now(), seen: Date.now(), alerts: {}, told: new Set(), fired: [], raised: {} });
    c.key = key;
    c.chat = chat;
    S.stats.linked++;
    S.dirty = true;
    return send(chat, "✅ <b>Connected to CreateCrypto.</b>\n\nYour price alerts and trailing stops will come here, even when the site is closed. Send /list to see them, /stop to turn Telegram alerts off.\n\nPrices are the site's own checked figures. Alerts are a reminder, not advice.");
  }
  if (start) return send(chat, `Hi! Open ${site()}, set a price alert on any coin and tap “Get alerts on Telegram”. Your alerts then come here, even with the site closed.`);
  if (/^\/stop\b/.test(t)) {
    let n = 0;
    for (const [h, u] of S.users) if (u.chat === chat) (S.users.delete(h), n++);
    S.stats.stopped += n ? 1 : 0;
    S.dirty = true;
    return send(chat, n ? "Telegram alerts are off. Your alerts on the site stay as they are. Tap “Get alerts on Telegram” on the site to turn them on again." : "Telegram alerts aren't on for this chat.");
  }
  if (/^\/list\b/.test(t)) {
    const fx = await fxRates().catch(() => null);
    const lines = [];
    for (const u of S.users.values())
      if (u.chat === chat)
        for (const a of Object.values(u.alerts))
          if (!a.firedAt) lines.push(a.trail ? `• <b>${esc(a.symbol)}</b>: trailing stop ${a.trail.pct}%, goes off at ${fmt(a.target, u.cur, fx?.rates)}` : `• <b>${esc(a.symbol)}</b> ${a.direction} ${fmt(a.target, u.cur, fx?.rates)}`);
    return send(chat, lines.length ? `Your waiting alerts:\n${lines.slice(0, 40).join("\n")}` : "No alerts waiting. Set one on any coin's page on CreateCrypto.");
  }
  return send(chat, "Commands: /list your waiting alerts · /stop turn Telegram alerts off.");
}
listen("alerts", onMessage);

/* ---------- what the site asks ---------- */
export async function newCode(cur) {
  const code = crypto.randomBytes(15).toString("base64url");
  S.codes.set(code, { at: Date.now(), cur: /^[A-Z]{3}$/.test(cur || "") ? cur : "USD" });
  const bot = await botName();
  return bot ? { code, url: `https://t.me/${bot}?start=al_${code}` } : null;
}
/** This device's notifications: the browser's push subscription → a key (the same device again replaces its old one). */
export function linkPush(sub, cur) {
  load();
  const clean = cleanSub(sub);
  if (!clean) return null;
  let old = null;
  for (const [h, u] of S.users) if (u.push?.endpoint === clean.endpoint) ((old = u), S.users.delete(h));
  if (!old && S.users.size >= MAX_USERS) return null;
  const key = crypto.randomBytes(24).toString("base64url");
  S.users.set(hash(key), { ...(old || { at: Date.now(), alerts: {}, told: new Set() }), push: clean, chat: null, cur: /^[A-Z]{3}$/.test(cur || "") ? cur : old?.cur || "USD", seen: Date.now() });
  if (!old) S.stats.devices++;
  S.dirty = true;
  return key;
}

/** The browser asks every 2 s while it waits for "Start": the key is handed over once. */
export function checkCode(code) {
  const c = S.codes.get(String(code || ""));
  if (!c || Date.now() - c.at > CODE_TTL) return { linked: false, gone: true };
  if (!c.key) return { linked: false };
  const key = c.key;
  S.codes.delete(code);
  return { linked: true, key };
}

const cleanAlert = (a) => {
  const target = Number(a?.target);
  const addr = String(a?.addr || "").slice(0, 80);
  if (!a?.id || !addr || !(target > 0) || !Number.isFinite(target)) return null;
  const trail = a.trail && Number(a.trail.pct) > 0 && Number(a.trail.pct) < 100 ? { pct: Number(a.trail.pct), high: Number(a.trail.high) || 0, share: Math.min(100, Math.max(1, Number(a.trail.share) || 100)) } : null;
  return {
    id: String(a.id).slice(0, 80),
    addr,
    chain: String(a.chain || "").slice(0, 30),
    symbol: String(a.symbol || "").slice(0, 24),
    direction: a.direction === "above" ? "above" : "below",
    target,
    trail,
    triggered: Boolean(a.triggered),
    hitPrice: Number(a.hitPrice) || 0,
    hitAt: Number(a.hitAt) || 0,
  };
};

/** The browser's whole alert list → kept here; answers what fired here and new trailing highs since the last sync. */
export async function sync(key, cur, list) {
  load();
  const u = S.users.get(hash(key));
  if (!u) return { linked: false };
  u.seen = Date.now();
  if (/^[A-Z]{3}$/.test(cur || "")) u.cur = cur;
  const fx = await fxRates().catch(() => null);
  const mine = (Array.isArray(list) ? list : []).slice(0, MAX_ALERTS).map(cleanAlert).filter(Boolean);
  const next = {};
  const raised = [];
  const fired = [];
  for (const a of mine) {
    const old = u.alerts[a.id];
    if (a.triggered) {
      // the open site caught it first: Telegram still hears of it, once (only a fresh hit: not one from before linking)
      // (not to a device: the open site already showed its own notification there)
      if (!u.push && !u.told.has(a.id) && !old?.firedAt && a.hitAt > Date.now() - 10 * 60e3 && a.hitPrice > 0 && old) {
        u.told.add(a.id);
        await tell(u, { ...old, trail: old.trail || a.trail }, a.hitPrice, fx?.rates);
      }
      u.told.add(a.id);
      continue;
    }
    if (old?.firedAt) {
      fired.push({ id: a.id, hitPrice: old.hitPrice, hitAt: old.firedAt });
      next[a.id] = old;
      continue;
    }
    const keep = { ...a };
    if (old?.trail && a.trail && old.trail.high > (a.trail.high || 0)) {
      keep.trail = { ...a.trail, high: old.trail.high };
      keep.target = old.target;
      raised.push({ id: a.id, high: old.trail.high, target: old.target });
    }
    next[a.id] = keep;
  }
  u.alerts = next;
  S.dirty = true;
  return { linked: true, fired, raised };
}

export async function unlink(key) {
  load();
  const h = hash(key);
  const u = S.users.get(h);
  if (!u) return false;
  S.users.delete(h);
  S.dirty = true;
  if (u.chat) await send(u.chat, "Telegram alerts were turned off from the site. Tap “Get alerts on Telegram” on CreateCrypto to turn them on again.");
  return true;
}
export async function testMessage(key) {
  load();
  const u = S.users.get(hash(key));
  if (!u) return false;
  if (u.push) return push(u, { title: "CreateCrypto alerts are on", body: "This is how your price alerts will look. They come even when CreateCrypto is closed.", url: "/", tag: "test" });
  return send(u.chat, "🔔 <b>Test:</b> this is how your CreateCrypto alerts will look. They come here when a coin reaches your price, even with the site closed.");
}

/* ---------- the robot ---------- */
async function pricesOf(alerts) {
  const out = {};
  const addrs = [...new Set(alerts.map((a) => a.addr))];
  const chainOf = Object.fromEntries(alerts.map((a) => [a.addr, a.chain]));
  const cex = addrs.filter((a) => a.length < 32);
  const sol = addrs.filter((a) => a.length >= 32 && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) && (!chainOf[a] || chainOf[a] === "solana"));
  const other = addrs.filter((a) => a.length >= 32 && !sol.includes(a) && chainOf[a]);
  const jobs = [];
  for (let i = 0; i < cex.length; i += 100)
    jobs.push(
      askSelf(`/api/cex-live?bn=1&ids=${encodeURIComponent(cex.slice(i, i + 100).join(","))}`).then((r) => {
        for (const [id, x] of Object.entries(r?.json?.prices || {})) if (x?.p > 0) out[id] = x.p;
      })
    );
  for (let i = 0; i < sol.length; i += 40)
    jobs.push(
      askSelf("/api/verify-prices", { method: "POST", body: { coins: sol.slice(i, i + 40).map((mint) => ({ mint })) } }).then((r) => {
        // two sources that don't agree are no reason to wake anybody
        for (const [m, x] of Object.entries(r?.json?.results || {})) if (x?.price > 0 && x.status !== "conflict") out[m] = x.price;
      })
    );
  // another chain's coin: its main pool on DexScreener, each coin at most every 30 s, 10 a turn
  for (const a of other.slice(0, 10)) {
    const c = S.dex.get(a);
    if (c && Date.now() - c.at < 30000) {
      if (c.price > 0) out[a] = c.price;
      continue;
    }
    jobs.push(
      fetch(`https://api.dexscreener.com/token-pairs/v1/${encodeURIComponent(chainOf[a])}/${encodeURIComponent(a)}`, { signal: AbortSignal.timeout(10000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((pairs) => {
          const p = Array.isArray(pairs) ? Number(pickTradingPool(pairs, a, chainOf[a])?.priceUsd) : 0;
          S.dex.set(a, { at: Date.now(), price: p > 0 ? p : 0 });
          if (p > 0) out[a] = p;
        })
        .catch(() => {})
    );
  }
  await Promise.all(jobs.map((j) => j.catch(() => {})));
  return out;
}

async function turn() {
  load();
  const now = Date.now();
  for (const [c, x] of S.codes) if (now - x.at > CODE_TTL) S.codes.delete(c);
  // a browser that hasn't synced for 60 days: its alerts are let go
  for (const [h, u] of S.users) if (now - (u.seen || u.at) > 60 * 86400e3) (S.users.delete(h), (S.dirty = true));
  if (!botOn()) {
    // device notifications only
  } else if (S.codes.size) await pull(); // someone is about to tap Start
  else if (now - (S.lastPull || 0) > 60000) {
    S.lastPull = now;
    await pull(); // /list and /stop from linked chats, once a minute
  }
  const waiting = [];
  for (const u of S.users.values()) for (const a of Object.values(u.alerts)) if (!a.firedAt) waiting.push([u, a]);
  S.last = { at: now, coins: 0, priced: 0, err: "" };
  if (!waiting.length) return;
  const prices = await pricesOf(waiting.map(([, a]) => a));
  S.last.coins = new Set(waiting.map(([, a]) => a.addr)).size;
  S.last.priced = Object.keys(prices).length;
  const fx = await fxRates().catch(() => null);
  for (const [u, a] of waiting) {
    const p = prices[a.addr];
    if (!(p > 0)) continue;
    if (a.trail && p > (a.trail.high || 0)) {
      a.trail.high = p;
      a.target = p * (1 - a.trail.pct / 100);
      S.dirty = true;
      continue;
    }
    const hit = a.direction === "above" ? p >= a.target : p <= a.target;
    if (!hit || u.told.has(a.id)) continue;
    a.firedAt = Date.now();
    a.hitPrice = p;
    u.told.add(a.id);
    S.dirty = true;
    await tell(u, a, p, fx?.rates);
  }
}

export function startTgAlerts() {
  const def = { id: "tgalerts", name: "Alert robot", job: "Sends people's price alerts and trailing stops to their device's notifications and Telegram, even with the site closed", everyMs: EVERY };
  registerRobot({ ...def, restart: () => ((S.timer = null), startTgAlerts()) });
  if (S.timer) return;
  load();
  const tick = async () => {
    try {
      await turn();
      beat("tgalerts");
    } catch (e) {
      S.last.err = String(e.message || e).slice(0, 160);
      beat("tgalerts", e);
    }
    save();
    S.timer = setTimeout(tick, S.codes.size ? 2000 : easeLevel() >= 2 ? EVERY * 3 : EVERY);
  };
  S.timer = setTimeout(tick, 3000);
}

export function tgAlertStats() {
  load();
  let alerts = 0, devices = 0;
  for (const u of S.users.values()) {
    alerts += Object.values(u.alerts).filter((a) => !a.firedAt).length;
    if (u.push) devices++;
  }
  return { on: botOn(), bot: S.bot?.username || null, people: S.users.size, onDevices: devices, onTelegram: S.users.size - devices, waitingAlerts: alerts, linking: S.codes.size, last: S.last, ...S.stats };
}
