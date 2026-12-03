import test from "node:test";
import assert from "node:assert/strict";
import { compile } from "../rx.mjs";

test("literal e grupo", () => {
  const m = compile("a(b+)c").exec("xxabbbc");
  assert.deepEqual([m.index, m.match, m.groups], [2, "abbbc", ["bbb"]]);
});
test("preguiçoso", () => assert.equal(compile("<.+?>").exec("<a><b>").match, "<a>"));
test("inválido", () => assert.throws(() => compile("(a"), SyntaxError));
