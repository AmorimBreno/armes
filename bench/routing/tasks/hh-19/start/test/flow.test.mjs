import test from "node:test";
import assert from "node:assert/strict";
import { mapLimit, retry, series } from "../src/index.mjs";

test("mapLimit mantém a ordem e respeita o limite", (t, done) => {
  let running = 0, max = 0;
  mapLimit([5, 1, 3, 2], 2, (x, i, cb) => {
    running++; max = Math.max(max, running);
    setTimeout(() => { running--; cb(null, x * 10); }, x);
  }, (err, res) => {
    assert.equal(err, null);
    assert.deepEqual(res, [50, 10, 30, 20]);
    assert.equal(max, 2);
    done();
  });
});

test("mapLimit propaga o primeiro erro", (t, done) => {
  mapLimit([1, 2, 3], 1, (x, i, cb) => cb(x === 2 ? new Error("x") : null, x), (err) => {
    assert.equal(err.message, "x");
    done();
  });
});

test("series", (t, done) => {
  const order = [];
  series([(cb) => { order.push(1); cb(null, "a"); }, (cb) => { order.push(2); cb(null, "b"); }], (err, res) => {
    assert.deepEqual(res, ["a", "b"]);
    assert.deepEqual(order, [1, 2]);
    done();
  });
});

test("retry tenta de novo erros retryable", (t, done) => {
  let n = 0;
  retry({ delay: 1 }, (attempt, cb) => { n++; cb(n < 3 ? Object.assign(new Error("e"), { retryable: true }) : null, "ok"); }, (err, v) => {
    assert.equal(v, "ok");
    assert.equal(n, 3);
    done();
  });
});
