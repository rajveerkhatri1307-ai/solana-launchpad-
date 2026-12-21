// Launch alerts: posts every coin launched on CreateCrypto, and every graduation, to a Telegram
// channel the moment it happens, so traders who follow the channel can buy early.
// Needs two Hostinger env vars: TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_CHANNEL
// (@channelname, or the channel's -100… id; the bot must be an admin of the channel).
// Optional SITE_URL (e.g. https://createcrypto.in) for the links. Everything posted is read on-chain.

import os from "os";
import path from "path";
import fs from "fs";
import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { withRpc } from "./solanaRpc";
import { getSolUsd } from "./solUsd";
import { addMeta, findConfig, poolView } from "./curveData";

const EVERY_MS = 60_000;
const STATE_FILE = path.join(os.tmpdir(), "pumproyal-launch-alerts.json");
const site = () => (process.env.SITE_URL || "https://fun-yellowgreen-deer-52.hostingersite.com").replace(/\/+$/, "");
const S = (globalThis.__prAlerts ||= { started: false, running: false, seen: null, graduated: null, last: null, sent: 0, errors: [], tries: new Map() });
// A post that keeps failing (e.g. Telegram down) is retried on the next runs, then given up after 3 tries
const failed = (key) => {
  const n = (S.tries.get(key) || 0) + 1;
  S.tries.set(key, n);
  return n >= 3;
};

const esc = (t) => String(t || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const usd = (v) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`);

function loadState() {
  if (S.seen) return;
  try {
    const j = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    S.seen = new Set(j.seen || []);
    S.graduated = new Set(j.graduated || []);
  } catch {
    S.seen = null; // first run ever: existing coins are remembered without posting them
    S.graduated = null;
  }
}
function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({ seen: [...S.seen], graduated: [...S.graduated] }));
  } catch {}
}

async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || `Telegram HTTP ${r.status}`);
  return j;
}

// One post: photo (the coin's logo) with a caption, else plain text
async function post(coin, caption) {
  const chat_id = process.env.TELEGRAM_CHANNEL;
  const reply_markup = { inline_keyboard: [[{ text: "Buy on CreateCrypto", url: `${site()}/c/${coin.mint}` }]] };
  if (/^https:\/\//.test(coin.image || "")) {
    try {
      return await tg("sendPhoto", { chat_id, photo: coin.image, caption, parse_mode: "HTML", reply_markup });
    } catch {}
  }
  return tg("sendMessage", { chat_id, text: caption, parse_mode: "HTML", reply_markup, link_preview_options: { is_disabled: true } });
}

export function launchAlertsStatus() {
  return {
    ready: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHANNEL),
    channel: process.env.TELEGRAM_CHANNEL || null,
    lastRunAt: S.last,
    posted: S.sent,
    errors: S.errors.slice(-5),
  };
}

export async function runLaunchAlerts() {
  if (S.running || !process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHANNEL) return;
  S.running = true;
  try {
    loadState();
    const found = await findConfig();
    if (!found) return;
    const [solUsd, coins] = await Promise.all([
      getSolUsd().catch(() => 0),
      withRpc(async (connection) => {
        const client = new DynamicBondingCurveClient(connection, "confirmed");
        const pools = await client.state.getPoolsByConfig(new PublicKey(found.address));
        return addMeta(connection, pools.map((p) => poolView(p, found.account)));
      }, { skip: ["publicnode"] }),
    ]);
    const first = S.seen === null;
    if (first) {
      S.seen = new Set(coins.map((c) => c.mint));
      S.graduated = new Set(coins.filter((c) => c.graduated).map((c) => c.mint));
      saveState();
      return;
    }
    // Oldest first, at most 10 posts a minute (Telegram's limit for a channel is ~20/min)
    const fresh = coins.filter((c) => !S.seen.has(c.mint)).sort((a, b) => (a.launchedAt || 0) - (b.launchedAt || 0)).slice(0, 10);
    for (const c of fresh) {
      const mcap = c.mcapSol * solUsd;
      const caption =
        `🚀 <b>New coin on CreateCrypto</b>\n\n<b>${esc(c.name || c.symbol)}</b> ($${esc(c.symbol)})\n` +
        (mcap > 0 ? `Market cap: ${usd(mcap)}\n` : "") +
        (c.solToGraduate > 0 ? `Graduates after ${c.solToGraduate.toFixed(1)} SOL of buying (${Math.round((c.progress || 0) * 100)}% done)\n` : "") +
        `CA: <code>${c.mint}</code>`;
      try {
        await post(c, caption);
        S.sent++;
      } catch (e) {
        S.errors.push(`${new Date().toISOString()} ${e.message}`);
        // Bot not set up right: stop and retry every coin once it's fixed
        if (/chat not found|not enough rights|bot was kicked|Unauthorized/i.test(e.message)) break;
        if (!failed(c.mint)) continue;
      }
      S.seen.add(c.mint);
      if (c.graduated) S.graduated.add(c.mint);
    }
    for (const c of coins.filter((c) => c.graduated && !S.graduated.has(c.mint)).slice(0, 5)) {
      try {
        await post(c, `🎓 <b>${esc(c.name || c.symbol)}</b> ($${esc(c.symbol)}) graduated!\n\nIt now trades in its Meteora pool, liquidity locked forever.\nCA: <code>${c.mint}</code>`);
        S.sent++;
      } catch (e) {
        S.errors.push(`${new Date().toISOString()} ${e.message}`);
        if (/chat not found|not enough rights|bot was kicked|Unauthorized/i.test(e.message) || !failed(`g:${c.mint}`)) continue;
      }
      S.graduated.add(c.mint);
    }
    if (S.errors.length > 20) S.errors = S.errors.slice(-20);
    saveState();
  } catch (e) {
    S.errors.push(`${new Date().toISOString()} ${e?.message || e}`);
  } finally {
    S.last = new Date().toISOString();
    S.running = false;
  }
}

export function startLaunchAlerts() {
  if (S.started) return;
  S.started = true;
  setTimeout(() => runLaunchAlerts().catch(() => {}), 30_000);
  setInterval(() => runLaunchAlerts().catch(() => {}), EVERY_MS);
}
