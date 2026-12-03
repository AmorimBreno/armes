import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
try {
  const { createTodo } = await imp("src/todo.mjs");
  const { validateTodo } = await imp("src/validate.mjs");
  const { serialize, deserialize } = await imp("src/serialize.mjs");
  const { run } = await imp("src/cli.mjs");
  assert.equal(createTodo({ id: 1, title: "x" }).priority, "normal");
  assert.equal(createTodo({ id: 1, title: "x", priority: "high" }).priority, "high");
  assert.deepEqual(validateTodo(createTodo({ id: 1, title: "x", priority: "low" })), []);
  const errs = validateTodo({ id: 1, title: "x", done: false, priority: "urgent" });
  assert.ok(errs.length === 1 && /priority/.test(errs[0]), "validate priority");
  // serialization
  const st = { nextId: 3, todos: [createTodo({ id: 1, title: "a", priority: "high" }), createTodo({ id: 2, title: "b" })] };
  assert.deepEqual(deserialize(serialize(st)), st);
  assert.match(serialize(st), /"priority":"high"/);
  const legacy = JSON.stringify({ version: 1, nextId: 2, todos: [{ id: 1, title: "old", done: true }] });
  const lg = deserialize(legacy);
  assert.equal(lg.todos[0].priority, "normal");
  assert.equal(lg.todos[0].done, true);
  assert.throws(() => deserialize(JSON.stringify({ version: 1, nextId: 2, todos: [{ id: 1, title: "x", done: false, priority: "meh" }] })), /priority|invalid/i);
  // CLI
  let r = run(["add", "low one", "--priority", "low"]);
  r = run(["add", "normal one"], r.json);
  r = run(["add", "high one", "--priority", "high"], r.json);
  r = run(["add", "high two", "--priority", "high"], r.json);
  r = run(["done", "3"], r.json);
  assert.equal(r.out, "done 3");
  r = run(["list"], r.json);
  assert.equal(r.out, ["3. [x] high one (high)", "4. [ ] high two (high)", "2. [ ] normal one (normal)", "1. [ ] low one (low)"].join("\n"));
  assert.throws(() => run(["add", "x", "--priority", "urgent"]), /priority/);
  // legacy file through the CLI
  const l2 = run(["list"], legacy);
  assert.equal(l2.out, "1. [x] old (normal)");
  const l3 = run(["add", "new"], legacy);
  assert.equal(l3.out, "added 2");
  // visible tests must pass (they were updated)
  const t = spawnSync("node", ["--test", ...readdirSync("test").filter((f) => f.endsWith(".mjs")).map((f) => "test/" + f)], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("tests in test/ failing");
} catch (e) { fail("check failed: " + e.message); }
