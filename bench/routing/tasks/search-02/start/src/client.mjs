import { DEFAULTS } from "./config/defaults.mjs";
import { MAX_RETRIES_HARD_CAP } from "./config/limits.mjs";
import { withRetry } from "./retry.mjs";
import { buildHeaders } from "./headers.mjs";

export function createClient(options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  cfg.retries = Math.min(cfg.retries, MAX_RETRIES_HARD_CAP);
  return {
    get: (path) => withRetry(() => fetch(cfg.baseUrl + path, { headers: buildHeaders(cfg) }), cfg),
  };
}
