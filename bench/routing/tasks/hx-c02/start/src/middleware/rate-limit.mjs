import { clock } from "../lib/clock.mjs";

const hits = new Map();

export function resetRateLimit() { hits.clear(); }
export function seedHits(key, n) { hits.set(key, { n, start: clock.now() }); }

export async function rateLimit(req, res, next, state) {
  const { max, windowSec } = state.config.rateLimit;
  const fwd = req.headers?.["x-forwarded-for"]?.split(",")[0].trim();
  const key = state.config.trustProxy && fwd ? fwd : req.socketIp;
  const now = clock.now();
  let e = hits.get(key);
  if (!e || now - e.start >= windowSec * 1000) e = { n: 0, start: now };
  e.n += 1;
  hits.set(key, e);
  if (e.n > max) {
    res.status = 429;
    res.set("retry-after", String(Math.ceil((e.start + windowSec * 1000 - now) / 1000)));
    res.body = { error: "too many requests" };
    return;
  }
  await next();
}
