export function normalizePolicy(p = {}) {
  const max = Number.isInteger(p.max) && p.max >= 1 ? p.max : 1;
  const baseMs = Number.isFinite(p.baseMs) && p.baseMs >= 0 ? p.baseMs : 100;
  const capMs = Number.isFinite(p.capMs) && p.capMs >= 0 ? p.capMs : 30000;
  return { max, baseMs, capMs };
}

export function backoffMs(policy, attempt) {
  return Math.min(policy.capMs, policy.baseMs * 2 ** (attempt - 1));
}
