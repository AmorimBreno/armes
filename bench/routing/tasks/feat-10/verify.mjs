import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
// implementação independente do hash esperado
const fnv = (s) => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(s)) { h = (h ^ b) >>> 0; h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const bk = (f, u) => (fnv(`${f}:${u}`) % 10000) / 100;
try {
  const { bucket } = await imp("src/hash.mjs");
  const { parseConfig, stringifyConfig } = await imp("src/config.mjs");
  const { isEnabled } = await imp("src/evaluate.mjs");
  const { validateConfig } = await imp("src/schema.mjs");
  const { run } = await imp("src/cli.mjs");

  for (const [f, u] of [["a", "1"], ["new-checkout", "u1"], ["x", "ação-ü-😀"], ["f", ""], ["flag", "user-12345"]]) assert.equal(bucket(f, u), bk(f, u), `bucket(${f},${u})`);
  assert.equal(bucket("a", 7), bk("a", 7), "userId numérico");

  const cfg = (flags) => ({ flags });
  // validação
  const bad = (flag, re) => { const e = validateConfig(cfg({ f: flag })); assert.ok(e.length >= 1 && e.every((m) => m.startsWith("f:") || m.includes("f")) && e.some((m) => re.test(m)), JSON.stringify(flag) + " -> " + e); };
  bad({ enabled: true, rollout: -1 }, /rollout/);
  bad({ enabled: true, rollout: 101 }, /rollout/);
  bad({ enabled: true, rollout: "50" }, /rollout/);
  bad({ enabled: true, rollout: NaN }, /rollout/);
  bad({ enabled: true, rollout: null }, /rollout/);
  bad({ enabled: true, overrides: [] }, /overrides/);
  bad({ enabled: true, overrides: { users: { a: "yes" } } }, /overrides\.users\.a|users/);
  bad({ enabled: true, overrides: { groups: [true] } }, /groups/);
  bad({ enabled: true, overrides: { teams: {} } }, /teams/);
  bad({ enabled: true, extra: 1 }, /extra/);
  bad({}, /enabled/);
  for (const ok of [{ enabled: true, rollout: 0 }, { enabled: false, rollout: 100 }, { enabled: true, rollout: 12.5, overrides: { users: { u: true }, groups: { g: false } } }, { enabled: true, overrides: {} }]) assert.deepEqual(validateConfig(cfg({ f: ok })), [], JSON.stringify(ok));
  assert.throws(() => parseConfig('{"flags":{"a":{"enabled":true,"rollout":500},"b":{"enabled":1}}}'), (e) => /a:/.test(e.message) && /b:/.test(e.message));

  // avaliação
  const c = cfg({
    off: { enabled: false, overrides: { users: { u1: true } }, rollout: 100 },
    on: { enabled: true },
    ov: { enabled: true, rollout: 0, overrides: { users: { vip: true, blocked: false }, groups: { beta: true, banned: false } } },
    half: { enabled: true, rollout: 50 },
    zero: { enabled: true, rollout: 0 },
    full: { enabled: true, rollout: 100 },
    frac: { enabled: true, rollout: 12.5 },
  });
  assert.equal(isEnabled(c, "nope", { userId: "u" }), false);
  assert.equal(isEnabled(c, "off", { userId: "u1" }), false, "kill switch");
  assert.equal(isEnabled(c, "on"), true);
  assert.equal(isEnabled(c, "on", { userId: "x", groups: ["a"] }), true);
  assert.equal(isEnabled(c, "ov", { userId: "vip" }), true);
  assert.equal(isEnabled(c, "ov", { userId: "vip", groups: ["banned"] }), true, "user override vence grupo");
  assert.equal(isEnabled(c, "ov", { userId: "blocked", groups: ["beta"] }), false);
  assert.equal(isEnabled(c, "ov", { userId: "z", groups: ["beta"] }), true);
  assert.equal(isEnabled(c, "ov", { userId: "z", groups: ["beta", "banned"] }), false, "deny wins");
  assert.equal(isEnabled(c, "ov", { userId: "z", groups: ["other"] }), false, "rollout 0");
  assert.equal(isEnabled(c, "ov", { groups: ["beta"] }), true, "grupo sem userId");
  assert.equal(isEnabled(c, "half"), false, "sem userId com rollout");
  assert.equal(isEnabled(c, "full"), true, "rollout 100 sem userId");
  assert.equal(isEnabled(c, "zero", { userId: "any" }), false);
  assert.equal(isEnabled(c, "full", { userId: "any" }), true);
  assert.equal(isEnabled(c, "half", { groups: ["beta"] }), false);
  let inHalf = 0, inFrac = 0, expHalf = 0, expFrac = 0;
  for (let i = 0; i < 3000; i++) {
    const u = "user-" + i;
    const h = isEnabled(c, "half", { userId: u }), f = isEnabled(c, "frac", { userId: u });
    assert.equal(h, bk("half", u) < 50, u);
    assert.equal(f, bk("frac", u) < 12.5, u);
    if (h) inHalf++; if (f) inFrac++; if (bk("half", u) < 50) expHalf++; if (bk("frac", u) < 12.5) expFrac++;
  }
  assert.equal(inHalf, expHalf); assert.equal(inFrac, expFrac);
  assert.ok(inHalf > 1300 && inHalf < 1700);
  assert.equal(isEnabled(c, "half", { userId: 42 }), bk("half", 42) < 50, "userId numérico");

  // dump estável
  const messy = parseConfig(JSON.stringify({ flags: {
    zed: { overrides: { groups: { b: true, a: false }, users: { y: true, x: false } }, rollout: 5, enabled: true },
    alpha: { enabled: false },
  } }));
  const out = stringifyConfig(messy);
  assert.equal(out, JSON.stringify({ flags: {
    alpha: { enabled: false },
    zed: { enabled: true, rollout: 5, overrides: { users: { x: false, y: true }, groups: { a: false, b: true } } },
  } }, null, 2) + "\n");
  assert.deepEqual(parseConfig(out), messy);
  assert.equal(stringifyConfig(parseConfig(out)), out);
  assert.equal(stringifyConfig(parseConfig('{"flags":{"r":{"enabled":true,"rollout":0}}}')).includes('"rollout": 0'), true, "rollout 0 não pode sumir");

  // CLI
  const text = JSON.stringify({ flags: c.flags });
  assert.equal(run(["eval", "on"], text), "true");
  assert.equal(run(["eval", "nope"], text), "false");
  assert.equal(run(["eval", "ov", "--user", "vip"], text), "true");
  assert.equal(run(["eval", "ov", "--group", "beta", "--group", "banned"], text), "false");
  assert.equal(run(["eval", "ov", "--user", "z", "--group", "beta"], text), "true");
  assert.equal(run(["eval", "half", "--user", "user-1"], text), String(bk("half", "user-1") < 50));
  assert.equal(run(["eval", "half"], text), "false");
  assert.equal(run(["dump"], text), stringifyConfig(parseConfig(text)));
  assert.throws(() => run(["eval", "on"], '{"flags":{"on":{"enabled":true,"rollout":999}}}'), /rollout/);

  const t = spawnSync("node", ["--test", ...readdirSync("test").filter((f) => f.endsWith(".mjs")).map((f) => "test/" + f)], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("tests in test/ failing");
} catch (e) { fail("check failed: " + e.message.split("\n").slice(0, 5).join(" ")); }
