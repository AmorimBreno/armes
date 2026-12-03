import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { render } = await import(pathToFileURL(process.cwd() + "/src/template.mjs"));
const c = [
  ["Hi {{a}} and {{b}}", { a: "x", b: "y" }, "Hi x and y"],
  ["{{a}}{{b}}", { a: "1", b: "2" }, "12"],
  ["{{ a }}-{{  b  }}", { a: "1", b: "2" }, "1-2"],
  ["Hello {{name}}", { name: "Cash $& Co" }, "Hello Cash $&amp; Co"],
  ["{{a}}", { a: "x$1y" }, "x$1y"],
  ["{{a}}", { a: "$`$'" }, "$`$'"],
  ["{{a}} {{b}}", { a: "{{b}}", b: "B" }, "{{b}} B"],
  ["{{a}} {{a}}", { a: "$$" }, "$$ $$"],
  ["{{h}}", { h: "<b>&" }, "&lt;b&gt;&amp;"],
  ["{{h}}", { h: '"q"' }, "&quot;q&quot;"],
  ["{{n}} {{f}}", { n: 0, f: false }, "0 false"],
  ["[{{x}}]", {}, "[]"],
  ["[{{x.y.z}}]", { x: null }, "[]"],
  ["{{ user.name }}", { user: { name: "Bia" } }, "Bia"],
  ["a\n{{x}}\n{{y}}", { x: 1, y: 2 }, "a\n1\n2"],
  ["sem placeholders", {}, "sem placeholders"],
  ["{{a}} }} {{b}}", { a: "1", b: "2" }, "1 }} 2"],
];
for (const [tpl, data, exp] of c) await t(JSON.stringify(tpl) + " " + JSON.stringify(data), () => assert.equal(render(tpl, data), exp));
await t("render repetido é determinístico", () => { assert.equal(render("{{a}}", { a: 1 }), "1"); assert.equal(render("{{a}}", { a: 2 }), "2"); });
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
