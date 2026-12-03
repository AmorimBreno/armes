import { Emitter } from "./emitter.mjs";

function derive(src) {
  const out = new Emitter();
  out.start = () => src.start();
  out.pause = () => src.pause();
  out.resume = () => src.resume();
  out.close = () => src.close();
  return out;
}

export function map(src, fn, { concurrency = 1 } = {}) {
  const out = derive(src);
  const queue = [];
  let inflight = 0;
  let ended = false;
  let draining = false;
  let dead = false;

  async function drain() {
    if (draining) return;
    draining = true;
    while (queue.length && !dead) {
      const p = queue.shift();
      try {
        const v = await p;
        if (!dead) out.emit("data", v);
      } catch (e) {
        dead = true;
        src.close();
        out.emit("error", e);
        return;
      }
    }
    draining = false;
    if (ended && !queue.length && !dead) out.emit("end");
  }

  src.on("data", (v) => {
    if (dead) return;
    inflight++;
    const p = Promise.resolve().then(() => fn(v));
    p.then(
      () => { inflight--; if (inflight < concurrency) src.resume(); },
      () => { inflight--; },
    );
    queue.push(p);
    if (inflight >= concurrency) src.pause();
    drain();
  });
  src.on("end", () => { ended = true; drain(); });
  src.on("error", (e) => { if (!dead) { dead = true; out.emit("error", e); } });
  return out;
}

export function filter(src, pred) {
  const out = derive(src);
  src.on("data", (v) => { if (pred(v)) out.emit("data", v); });
  src.on("end", () => out.emit("end"));
  src.on("error", (e) => out.emit("error", e));
  return out;
}

export function batch(src, size) {
  const out = derive(src);
  let buf = [];
  src.on("data", (v) => {
    buf.push(v);
    if (buf.length >= size) { const b = buf; buf = []; out.emit("data", b); }
  });
  src.on("end", () => { if (buf.length) out.emit("data", buf); out.emit("end"); });
  src.on("error", (e) => out.emit("error", e));
  return out;
}

export function take(src, n) {
  const out = derive(src);
  let seen = 0;
  let done = false;
  if (n <= 0) { src.on("data", () => {}); }
  src.on("data", (v) => {
    if (done) return;
    if (seen >= n) return;
    seen++;
    out.emit("data", v);
    if (seen >= n) { done = true; src.close(); out.emit("end"); }
  });
  src.on("end", () => { if (!done) out.emit("end"); });
  src.on("error", (e) => { if (!done) out.emit("error", e); });
  return out;
}
