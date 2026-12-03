import test from "node:test";
import assert from "node:assert/strict";
import { createTodo } from "../src/todo.mjs";
import { validateTodo } from "../src/validate.mjs";
import { serialize, deserialize } from "../src/serialize.mjs";
import { run } from "../src/cli.mjs";

test("createTodo", () => {
  assert.deepEqual(createTodo({ id: 1, title: "x" }), { id: 1, title: "x", done: false, priority: "normal" });
});

test("validate", () => {
  assert.ok(validateTodo({ id: 0, title: "", done: 1 }).length >= 3);
});

test("roundtrip", () => {
  const s = { nextId: 2, todos: [createTodo({ id: 1, title: "x" })] };
  assert.deepEqual(deserialize(serialize(s)), s);
});

test("cli add + list", () => {
  let r = run(["add", "write docs"]);
  r = run(["list"], r.json);
  assert.equal(r.out, "1. [ ] write docs (normal)");
});
