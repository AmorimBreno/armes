const EPS = 1e-9;

export class TokenBucket {
  constructor({ capacity, refillPerSec, now = Date.now, initial = capacity }) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.now = now;
    this.tokens = Math.min(initial, capacity);
    this.last = now();
  }

  _refill() {
    const t = this.now();
    if (t <= this.last) return;
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) * this.refillPerSec) / 1000);
    this.last = t;
  }

  available() {
    this._refill();
    return this.tokens;
  }

  tryTake(n = 1) {
    this._refill();
    if (n > this.capacity) return false;
    if (this.tokens + EPS >= n) {
      this.tokens = Math.max(0, this.tokens - n);
      return true;
    }
    return false;
  }

  msUntil(n = 1) {
    this._refill();
    if (n > this.capacity) return Infinity;
    if (this.tokens + EPS >= n) return 0;
    return Math.max(1, Math.ceil(((n - this.tokens) * 1000) / this.refillPerSec - EPS));
  }
}
