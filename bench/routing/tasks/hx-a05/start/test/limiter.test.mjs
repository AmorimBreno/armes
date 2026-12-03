import test from "node:test";
import assert from "node:assert/strict";
import { TokenBucket } from "../src/bucket.mjs";
import { Limiter } from "../src/limiter.mjs";

test("balde esvazia e recarrega", () => {
  let t = 0;
  const b = new TokenBucket({ capacity: 5, refillPerSec: 5, now: () => t });
  for (let i = 0; i < 5; i++) assert.equal(b.tryTake(), true);
  assert.equal(b.tryTake(), false);
  t = 1000;
  assert.equal(b.tryTake(5), true);
});

test("msUntil", () => {
  let t = 0;
  const b = new TokenBucket({ capacity: 4, refillPerSec: 2, now: () => t, initial: 0 });
  assert.equal(b.msUntil(1), 500);
});

test("limiter enfileira", async () => {
  let t = 0;
  const b = new TokenBucket({ capacity: 1, refillPerSec: 1, now: () => t });
  const sleep = (ms) => new Promise((r) => setImmediate(() => { t += ms; r(); }));
  const l = new Limiter({ bucket: b, sleep });
  await l.acquire();
  await l.acquire();
  assert.equal(t, 1000);
});
