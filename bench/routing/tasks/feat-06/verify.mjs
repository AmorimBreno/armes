import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
try {
  const { parseArgs } = await import(pathToFileURL(resolve("src/args.mjs")).href);
  const p = (...a) => parseArgs(a);
  assert.deepEqual(p("--verbose"), { flags: { verbose: true }, positionals: [] });
  assert.deepEqual(p("--no-color").flags, { color: false });
  assert.deepEqual(p("--out=dist/x.js").flags, { out: "dist/x.js" });
  assert.deepEqual(p("--out", "dist").flags, { out: "dist" });
  assert.deepEqual(p("--out", "--force").flags, { out: true, force: true });
  assert.deepEqual(p("-abc").flags, { a: true, b: true, c: true });
  assert.deepEqual(p("-n", "5").flags, { n: "5" });
  assert.deepEqual(p("--tag", "a", "--tag", "b", "--tag=c").flags, { tag: ["a", "b", "c"] });
  assert.deepEqual(p("x", "--", "--y", "-z", "w"), { flags: {}, positionals: ["x", "--y", "-z", "w"] });
  assert.deepEqual(p("-", "f"), { flags: {}, positionals: ["-", "f"] });
  assert.deepEqual(p("--n=5").flags, { n: "5" });
  assert.deepEqual(p("--eq=a=b").flags, { eq: "a=b" });
  assert.deepEqual(p(), { flags: {}, positionals: [] });
  assert.deepEqual(p("a", "--v", "b", "c"), { flags: { v: "b" }, positionals: ["a", "c"] });
  assert.deepEqual(p("--no-x", "--x").flags, { x: [false, true] });
} catch (e) { fail("check failed: " + e.message); }
