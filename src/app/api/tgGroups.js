// Telegram group in one tap (the launch form's "Make my Telegram group"): the creator taps a t.me link that adds the site's bot
// (TELEGRAM_BOT_TOKEN, the same bot as the launch alerts) to a group of theirs as an admin with the rights it needs
// (?startgroup=<code>&admin=change_info+pin_messages+invite_users+delete_messages). Telegram then sends the bot "/start@bot <code>"
// in that group (core.telegram.org/bots/features#deep-linking, /api/links), and the bot sets the group up for the coin: its name
// ("Name ($TICKER)"), the coin's logo as the group photo, a description, a pinned welcome post, and an invite link that goes into
// the form's Telegram field. After the launch the form sends the coin's address and the bot pins it with a Buy button.
// Telegram lets only people create groups (a bot can't), so the creator picks or makes the group in Telegram; everything after
// that is done for them. "/setup <code>" in the group does the same if Telegram's start message didn't arrive.
// Codes are random and kept in memory (2 h unused, 24 h after setup); nothing about the creator is stored.
import crypto from "crypto";
import { publicFetch } from "./publicFetch";
import { wordsFlag } from "../site/siteWords";

const S = (globalThis.__prTgGroups ||= { jobs: new Map(), offset: 0, bot: null, running: false, timer: null, ips: new Map(), stats: { made: 0, done: 0, failed: 0 } });
const API = () => (process.env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/+$/, "");
const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN || "";
const site = () => (process.env.SITE_URL || "https://createcrypto.in").replace(/\/+$/, "");
export const RIGHTS = "change_info+pin_messages+invite_users+delete_messages";
const PENDING_TTL = 2 * 3600e3;
const DONE_TTL = 24 * 3600e3;

export const tgGroupsOn = () => Boolean(TOKEN());

async function tg(method, body, file) {
  let init;
  if (file) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(body)) fd.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    fd.append(file.field, new Blob([file.buf], { type: file.type }), file.name);
    init = { method: "POST", body: fd };
  } else init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) };
  const r = await fetch(`${API()}/bot${TOKEN()}/${method}`, { ...init, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) {
    const e = new Error(j.description || `Telegram HTTP ${r.status}`);
    e.migrate = j.parameters?.migrate_to_chat_id || null;
    throw e;
  }
  return j.result;
}

export async function botInfo() {
  if (S.bot && Date.now() - S.bot.at < 3600e3) return S.bot;
  const me = await tg("getMe");
  S.bot = { id: me.id, username: me.username, at: Date.now() };
  return S.bot;
}

function prune() {
  const now = Date.now();
  for (const [k, j] of S.jobs) if (now - j.at > (j.state === "done" ? DONE_TTL : PENDING_TTL)) S.jobs.delete(k);
  for (const [ip, t] of S.ips) if (now - t[t.length - 1] > 3600e3) S.ips.delete(ip);
}

async function logoBuf(logo) {
  const s = String(logo || "");
  let buf = null;
  const m = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(s);
  if (m) buf = Buffer.from(m[2], "base64");
  else if (/^https:\/\//.test(s)) {
    const r = await publicFetch(s, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (r?.ok) buf = Buffer.from(await r.arrayBuffer());
  }
  if (!buf || buf.length > 4e6) return null;
  try {
    const sharp = (await import("sharp")).default;
    sharp.cache(false);
    sharp.concurrency(1);
    return await sharp(buf, { animated: false, limitInputPixels: 40e6 }).resize(640, 640, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer();
  } catch {
    return null;
  }
}

/** a new setup code for a coin about to launch -> { code, link } or { error } */
export async function newGroupJob({ name, symbol, about, logo, ip }) {
  prune();
  name = String(name || "").replace(/\s+/g, " ").trim().slice(0, 60);
  symbol = String(symbol || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 12).toUpperCase();
  about = String(about || "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (!name || !symbol) return { error: "Fill in the coin's name and ticker first." };
  if (wordsFlag(`${name} ${symbol} ${about}`)) return { error: "This coin's name or description can't get a group from CreateCrypto." };
  const times = (S.ips.get(ip) || []).filter((t) => Date.now() - t < 3600e3);
  if (times.length >= 8) return { error: "Too many groups asked for in the last hour. Try again later." };
  S.ips.set(ip, [...times, Date.now()]);
  const bot = await botInfo();
  const code = crypto.randomBytes(18).toString("base64url");
  S.jobs.set(code, { name, symbol, about, logo: await logoBuf(logo), at: Date.now(), state: "wait", steps: [], chat: null, invite: null, title: null, mint: null, need: null });
  S.stats.made++;
  ensureLoop();
  return { code, bot: bot.username, link: `https://t.me/${bot.username}?startgroup=${code}&admin=${RIGHTS}` };
}

export function groupJob(code) {
  const j = S.jobs.get(String(code || ""));
  if (!j) return null;
  return { state: j.state, invite: j.invite, title: j.title, steps: j.steps, need: j.need, mint: j.mint };
}

/** the coin's address after launch: pinned in its group with a Buy button */
export async function groupLaunched(code, mint) {
  const j = S.jobs.get(String(code || ""));
  if (!j || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(mint || ""))) return false;
  j.mint = String(mint);
  j.at = Date.now();
  if (j.state === "done" && j.chat) await postAddress(j).catch(() => {});
  return true;
}

const esc = (t) => String(t || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

// one step; a group Telegram turned into a supergroup on the way gets its new id and the step is done again
async function step(j, label, fn) {
  try {
    await fn(j.chat);
    j.steps.push(label);
    return true;
  } catch (e) {
    if (e.migrate) {
      j.chat = e.migrate;
      try {
        await fn(j.chat);
        j.steps.push(label);
        return true;
      } catch {}
    }
    j.errs = [...(j.errs || []), `${label}: ${String(e.message).slice(0, 120)}`].slice(-6);
    return false;
  }
}

async function postAddress(j) {
  const text =
    `🚀 <b>${esc(j.name)} ($${esc(j.symbol)}) is live</b>\n\nContract address:\n<code>${j.mint}</code>\n\n` +
    `Buy and follow it on CreateCrypto. Memecoins are risky: only put in what you can lose.`;
  const msg = await tg("sendMessage", {
    chat_id: j.chat,
    text,
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: "Buy on CreateCrypto", url: `${site()}/c/${j.mint}` }]] },
    link_preview_options: { is_disabled: true },
  });
  await tg("pinChatMessage", { chat_id: j.chat, message_id: msg.message_id, disable_notification: true }).catch(() => {});
  j.steps.push("address pinned");
}

async function setUp(j, chat) {
  j.chat = chat.id;
  j.state = "working";
  j.steps = [];
  j.errs = [];
  const bot = await botInfo();
  const me = await tg("getChatMember", { chat_id: j.chat, user_id: bot.id }).catch(() => null);
  const can = (k) => me?.status === "creator" || Boolean(me?.[k]);
  const missing = [["can_change_info", "Change group info"], ["can_pin_messages", "Pin messages"], ["can_invite_users", "Invite users via link"]]
    .filter(([k]) => !can(k))
    .map(([, w]) => w);
  if (me?.status !== "administrator" || missing.length) {
    j.state = "need";
    j.need = me?.status === "administrator" ? missing : ["Make the bot an admin"].concat(missing);
    await tg("sendMessage", {
      chat_id: j.chat,
      text: `To set this group up for ${j.name}, make me an admin with: ${j.need.join(", ")}. Then send /setup here.`,
    }).catch(() => {});
    return;
  }
  const title = `${j.name} ($${j.symbol})`.slice(0, 128);
  if (await step(j, "name", (id) => tg("setChatTitle", { chat_id: id, title }))) j.title = title;
  if (j.logo) await step(j, "photo", (id) => tg("setChatPhoto", { chat_id: id }, { field: "photo", buf: j.logo, type: "image/jpeg", name: "logo.jpg" }));
  const desc = `${j.about ? `${j.about.slice(0, 170)}\n\n` : ""}${j.name} ($${j.symbol}) launches on CreateCrypto: ${site()}`.slice(0, 255);
  await step(j, "description", (id) => tg("setChatDescription", { chat_id: id, description: desc }));
  const welcome =
    `👋 <b>Welcome to the official ${esc(j.name)} ($${esc(j.symbol)}) group</b>\n\n` +
    (j.about ? `${esc(j.about.slice(0, 300))}\n\n` : "") +
    (j.mint ? "" : "The coin is launching on CreateCrypto: its contract address will be pinned here the moment it is live.\n\n") +
    `Only trust the address pinned in this group. Memecoins are risky: only put in what you can lose.`;
  await step(j, "welcome", async (id) => {
    const msg = await tg("sendMessage", { chat_id: id, text: welcome, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    await tg("pinChatMessage", { chat_id: id, message_id: msg.message_id, disable_notification: true });
  });
  await step(j, "invite link", async (id) => {
    j.invite = await tg("exportChatInviteLink", { chat_id: id });
  });
  if (j.mint) await postAddress(j).catch(() => {});
  j.state = j.invite ? "done" : "failed";
  j.need = null;
  j.at = Date.now();
  S.stats[j.invite ? "done" : "failed"]++;
}

async function poll() {
  if (S.running || !TOKEN()) return;
  S.running = true;
  try {
    const ups = await tg("getUpdates", { offset: S.offset, timeout: 0, limit: 50, allowed_updates: ["message"] });
    for (const u of ups || []) {
      S.offset = Math.max(S.offset, u.update_id + 1);
      const m = u.message;
      if (!m?.text || !["group", "supergroup"].includes(m.chat?.type)) continue;
      const hit = /^\/(?:start|setup)(?:@\w+)?(?:\s+([A-Za-z0-9_-]{16,64}))?\s*$/.exec(m.text.trim());
      if (!hit) continue;
      // "/setup" alone in a group the bot was already asked to set up = try again after the rights were given
      let j = hit[1] ? S.jobs.get(hit[1]) : [...S.jobs.values()].find((x) => x.chat === m.chat.id && x.state === "need");
      if (!j) continue;
      await setUp(j, m.chat).catch((e) => {
        j.state = "failed";
        j.errs = [...(j.errs || []), String(e.message).slice(0, 120)];
        S.stats.failed++;
      });
    }
  } catch {}
  S.running = false;
}

function ensureLoop() {
  if (S.timer) return;
  const tick = async () => {
    prune();
    const waiting = [...S.jobs.values()].some((j) => j.state === "wait" || j.state === "need" || j.state === "working");
    if (waiting) await poll();
    S.timer = setTimeout(tick, waiting ? 2000 : 15000);
  };
  S.timer = setTimeout(tick, 500);
}

export function tgGroupStats() {
  return { on: tgGroupsOn(), bot: S.bot?.username || null, open: S.jobs.size, ...S.stats };
}
