// The site's own data routes for the tools: asked with fetch in a browser, and by the server itself
// (api/speedGuard.js) when the tools robot or another route runs the same code there.
export async function siteJson(path, { method = "GET", body = null, ms = 20000 } = {}) {
  let status = 0;
  let json = null;
  if (typeof window === "undefined") {
    const ask = globalThis.__prAskSelf;
    if (!ask) throw new Error("The server is still starting.");
    const a = await ask(path, { method, body, timeoutMs: ms });
    status = a.status;
    json = a.json;
  } else {
    const r = await fetch(path, {
      method,
      cache: "no-store",
      signal: AbortSignal.timeout(ms),
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    status = r.status;
    json = await r.json().catch(() => null);
  }
  if (status < 200 || status >= 300 || !json) throw new Error(json?.error || "The site's data is busy right now. Try again in a minute.");
  return json;
}
