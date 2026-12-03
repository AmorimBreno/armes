import { loadConfig } from "../config/load.mjs";

const cfg = await loadConfig();
const sessions = new Map();

export function createSession(userId, now = Date.now()) {
  const s = { userId, expiresAt: now + cfg.session.ttlSeconds * 1000 };
  sessions.set(userId, s);
  return s;
}

export function isValid(userId, now = Date.now()) {
  const s = sessions.get(userId);
  return !!s && s.expiresAt > now;
}
