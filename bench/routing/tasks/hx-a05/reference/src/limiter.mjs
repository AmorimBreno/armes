export class Limiter {
  constructor({ bucket, sleep }) {
    this.bucket = bucket;
    this.sleep = sleep;
    this.queue = [];
    this.running = false;
  }

  get pending() {
    return this.queue.length;
  }

  acquire(n = 1) {
    if (!Number.isInteger(n) || n < 1 || n > this.bucket.capacity) {
      return Promise.reject(new RangeError("invalid cost: " + n));
    }
    return new Promise((resolve) => {
      this.queue.push({ n, resolve });
      this._pump();
    });
  }

  async _pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const head = this.queue[0];
        const wait = this.bucket.msUntil(head.n);
        if (wait === 0 && this.bucket.tryTake(head.n)) {
          this.queue.shift();
          head.resolve();
        } else {
          await this.sleep(Math.max(1, wait));
        }
      }
    } finally {
      this.running = false;
    }
  }
}
