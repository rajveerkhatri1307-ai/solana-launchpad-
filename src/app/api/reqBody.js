// Request bodies with a size limit. Next's route handlers read whatever a caller sends, so one huge upload could
// fill the server's memory and get the process killed. Every POST route reads its body through these: the read
// stops (and throws) as soon as the body passes its limit, before it is held in memory.
export class BodyTooBig extends Error {
  constructor() {
    super("Request too big");
    this.status = 413;
  }
}

export async function bodyText(req, max = 256 * 1024) {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > max) throw new BodyTooBig();
  const reader = req.body?.getReader?.();
  if (!reader) return "";
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) {
      reader.cancel().catch(() => {});
      throw new BodyTooBig();
    }
    parts.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  return Buffer.concat(parts).toString("utf8");
}

/** The body as JSON (null when empty); throws on a body over `max` bytes or one that isn't JSON, like req.json(). */
export async function bodyJson(req, max = 256 * 1024) {
  const t = await bodyText(req, max);
  return t ? JSON.parse(t) : null;
}
