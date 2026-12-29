// One reader of the site bot's messages (TELEGRAM_BOT_TOKEN). Telegram hands each message out once, to whoever asks
// getUpdates first, so every part that listens to the bot (group setup in tgGroups.js, price alerts in tgAlerts.js) registers
// here and gets every message; whichever of them is waiting asks for them.
const U = (globalThis.__prTgUpdates ||= { offset: 0, handlers: new Map(), running: null, errors: 0, lastAt: 0 });
const API = () => (process.env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/+$/, "");
const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN || "";

export const botOn = () => Boolean(TOKEN());

export async function tgCall(method, body) {
  const r = await fetch(`${API()}/bot${TOKEN()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) {
    const e = new Error(j.description || `Telegram HTTP ${r.status}`);
    e.code = j.error_code || r.status;
    e.migrate = j.parameters?.migrate_to_chat_id || null;
    throw e;
  }
  return j.result;
}

/** handler(message) is called for every message the bot receives. */
export function listen(name, handler) {
  U.handlers.set(name, handler);
}

/** Reads the bot's new messages once and hands each to every listener (a call while one runs waits for that one). */
export function pull() {
  if (!TOKEN()) return Promise.resolve();
  if (U.running) return U.running;
  U.running = (async () => {
    try {
      const ups = await tgCall("getUpdates", { offset: U.offset, timeout: 0, limit: 50, allowed_updates: ["message"] });
      U.lastAt = Date.now();
      for (const u of ups || []) {
        U.offset = Math.max(U.offset, u.update_id + 1);
        if (!u.message) continue;
        for (const h of U.handlers.values()) await Promise.resolve(h(u.message)).catch(() => {});
      }
    } catch {
      U.errors++;
    } finally {
      U.running = null;
    }
  })();
  return U.running;
}
