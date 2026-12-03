import { DEFAULT_RETRIES, DEFAULT_BACKOFF_MS } from "./index.mjs";
import { capTimeout } from "./deadline.mjs";

export function createClient(config) {
  const http = config.http ?? {};
  const retries = http.retries ?? DEFAULT_RETRIES;
  const backoffMs = http.backoffMs ?? DEFAULT_BACKOFF_MS;
  const firstAttemptTimeoutMs = capTimeout(http.timeoutMs ?? 5000);
  return { retries, backoffMs, firstAttemptTimeoutMs };
}
