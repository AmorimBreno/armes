export class TokenBucket {
  constructor({ capacity, refillPerSec, now = Date.now, initial = capacity }) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.now = now;
    this.tokens = Math.min(initial, capacity);
    this.last = now();
  }

  _refill() {
    if (this.tokens >= this.capacity) return;
    const t = this.now();
    const dt = Math.max(0, t - this.last);
    this.tokens = Math.min(this.capacity, this.tokens + (dt * this.refillPerSec) / 1000);
    this.last = t;
  }

  available() {
    this._refill();
    return this.tokens;
  }

  tryTake(n = 1) {
    this._refill();
    const whole = Math.floor(this.tokens + 1e-9);
    if (n > this.capacity || whole < n) return false;
    this.tokens = whole - n;
    return true;
  }

  msUntil(n = 1) {
    this._refill();
    if (n > this.capacity) return Infinity;
    const whole = Math.floor(this.tokens + 1e-9);
    if (whole >= n) return 0;
    return Math.ceil(((n - this.tokens) * 1000) / this.refillPerSec - 1e-9);
  }
}
