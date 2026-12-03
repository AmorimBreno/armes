export class TimeoutError extends Error { constructor(ms) { super(`timeout após ${ms}ms`); this.name = "TimeoutError"; } }
export class CancelError extends Error { constructor(id) { super(`job ${id} cancelado`); this.name = "CancelError"; } }

export class JobQueue {
  constructor({ concurrency = 2, retries = 0, backoffMs = () => 0, timeoutMs = 0 } = {}) {
    this.opt = { concurrency, retries, backoffMs, timeoutMs };
    this.pending = [];
    this.running = new Map();
    this.waiting = new Map();
    this.seq = 0;
    this.nextId = 1;
    this.stat = { done: 0, failed: 0, cancelled: 0 };
    this.idleWaiters = [];
  }

  add(fn, o = {}) {
    const id = o.id ?? `j${this.nextId++}`;
    return new Promise((resolve, reject) => {
      const job = { id, fn, priority: o.priority ?? 0, retries: o.retries ?? this.opt.retries, timeoutMs: o.timeoutMs ?? this.opt.timeoutMs, seq: this.seq++, attempt: 0, resolve, reject };
      this.pending.push(job);
      this.pump();
    });
  }

  pump() {
    while (this.running.size < this.opt.concurrency && this.pending.length) {
      let bi = 0;
      for (let i = 1; i < this.pending.length; i++) {
        const a = this.pending[i], b = this.pending[bi];
        if (a.priority > b.priority || (a.priority === b.priority && a.seq < b.seq)) bi = i;
      }
      const [job] = this.pending.splice(bi, 1);
      this.start(job);
    }
    this.checkIdle();
  }

  start(job) {
    job.attempt++;
    const ctrl = new AbortController();
    const run = { job, ctrl, settled: false, timer: null };
    this.running.set(job.id, run);
    const finish = (ok, value) => {
      if (run.settled) return;
      run.settled = true;
      clearTimeout(run.timer);
      this.running.delete(job.id);
      if (ok) { this.stat.done++; job.resolve(value); }
      else if (job.attempt <= job.retries) this.retryLater(job);
      else { this.stat.failed++; job.reject(value); }
      this.pump();
    };
    if (job.timeoutMs > 0) run.timer = setTimeout(() => { ctrl.abort(); finish(false, new TimeoutError(job.timeoutMs)); }, job.timeoutMs);
    let p;
    try { p = Promise.resolve(job.fn({ attempt: job.attempt, signal: ctrl.signal })); }
    catch (e) { finish(false, e); return; }
    p.then((v) => finish(true, v), (e) => finish(false, e));
  }

  retryLater(job) {
    const wait = this.opt.backoffMs(job.attempt);
    const timer = setTimeout(() => { this.waiting.delete(job.id); this.pending.push(job); this.pump(); }, wait);
    this.waiting.set(job.id, { job, timer });
  }

  cancel(id) {
    const pi = this.pending.findIndex((j) => j.id === id);
    if (pi >= 0) { const [job] = this.pending.splice(pi, 1); this.stat.cancelled++; job.reject(new CancelError(id)); this.checkIdle(); return true; }
    const w = this.waiting.get(id);
    if (w) { clearTimeout(w.timer); this.waiting.delete(id); this.stat.cancelled++; w.job.reject(new CancelError(id)); this.checkIdle(); return true; }
    const r = this.running.get(id);
    if (r) { r.settled = true; clearTimeout(r.timer); r.ctrl.abort(); this.running.delete(id); this.stat.cancelled++; r.job.reject(new CancelError(id)); this.pump(); return true; }
    return false;
  }

  isIdle() { return this.running.size === 0 && this.pending.length === 0 && this.waiting.size === 0; }
  checkIdle() { if (this.isIdle()) { const w = this.idleWaiters; this.idleWaiters = []; for (const f of w) f(); } }
  drain() { return new Promise((res) => { if (this.isIdle()) res(); else this.idleWaiters.push(res); }); }
  stats() { return { pending: this.pending.length, running: this.running.size, waiting: this.waiting.size, ...this.stat }; }
}
