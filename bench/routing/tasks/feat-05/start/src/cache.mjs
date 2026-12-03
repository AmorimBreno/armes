export class TTLCache {
  constructor({ maxSize, ttlMs, now = Date.now } = {}) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    this.now = now;
  }
}
