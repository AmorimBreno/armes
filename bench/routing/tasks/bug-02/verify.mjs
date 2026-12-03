import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { slugify } = await import(pathToFileURL(process.cwd() + "/src/slugify.mjs"));
const cases = [
  ["Hello World", "hello-world"],
  ["  Hello   World! ", "hello-world"],
  ["Café au lait", "cafe-au-lait"],
  ["Ação & Reação", "acao-reacao"],
  ["a--b", "a-b"],
  ["--x--", "x"],
  ["Node.js 22 rocks", "node-js-22-rocks"],
  ["", ""],
  ["!!!", ""],
  ["UPPER_case Mix", "upper-case-mix"],
];
for (const [i, o] of cases) await t(JSON.stringify(i), () => assert.equal(slugify(i), o));
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
