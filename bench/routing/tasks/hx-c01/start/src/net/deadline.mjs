import { MAX_TIMEOUT_MS } from "./constants.mjs";

export function capTimeout(ms) {
  return Math.min(ms, MAX_TIMEOUT_MS);
}
