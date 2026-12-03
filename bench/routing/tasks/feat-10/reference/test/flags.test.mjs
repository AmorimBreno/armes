import test from "node:test";
import assert from "node:assert/strict";
import { parseConfig, stringifyConfig } from "../src/config.mjs";
import { isEnabled } from "../src/evaluate.mjs";
import { run } from "../src/cli.mjs";

const text = JSON.stringify({ flags: { b: { enabled: false }, a: { enabled: true } } });

test("parse + stringify", () => {
  const c = parseConfig(text);
  assert.equal(stringifyConfig(c), '{\n  "flags": {\n    "a": {\n      "enabled": true\n    },\n    "b": {\n      "enabled": false\n    }\n  }\n}\n');
});

test("isEnabled", () => {
  const c = parseConfig(text);
  assert.equal(isEnabled(c, "a"), true);
  assert.equal(isEnabled(c, "b"), false);
  assert.equal(isEnabled(c, "zzz"), false);
});

test("cli eval", () => assert.equal(run(["eval", "a"], text), "true"));
test("rejects bad", () => assert.throws(() => parseConfig('{"flags":{"a":{}}}'), /enabled/));

test("rollout is deterministic", () => {
  const c = parseConfig('{"flags":{"x":{"enabled":true,"rollout":50}}}');
  assert.equal(isEnabled(c, "x", { userId: "u1" }), isEnabled(c, "x", { userId: "u1" }));
});
