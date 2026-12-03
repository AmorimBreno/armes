import test from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../src/args.mjs";

test("positionals simples", () => {
  assert.deepEqual(parseArgs(["a", "b"]).positionals, ["a", "b"]);
});
