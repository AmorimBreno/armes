import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const check = (n, f) => { try { f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
const checkA = async (n, f) => { try { await f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20240607);
const ri = (n) => Math.floor(R() * n);
const pick = (a) => a[ri(a.length)];
const load = (p) => import(pathToFileURL(process.cwd() + "/" + p).href + "?t=" + Math.random());
const O = await import("data:text/javascript;base64,Y29uc3QgVlJFID0gL152PyhcZCspXC4oXGQrKVwuKFxkKykoPzotKFswLTlBLVphLXotXSsoPzpcLlswLTlBLVphLXotXSspKikpPyg/OlwrWzAtOUEtWmEtei1dKyg/OlwuWzAtOUEtWmEtei1dKykqKT8kLzsKY29uc3QgUFJFID0gL15bMC05QS1aYS16LV0rKD86XC5bMC05QS1aYS16LV0rKSokLzsKCmZ1bmN0aW9uIHBhcnNlKHMpIHsKICBpZiAodHlwZW9mIHMgIT09ICJzdHJpbmciKSByZXR1cm4gbnVsbDsKICBjb25zdCBtID0gVlJFLmV4ZWMocy50cmltKCkpOwogIGlmICghbSkgcmV0dXJuIG51bGw7CiAgcmV0dXJuIHsgTTogK21bMV0sIG06ICttWzJdLCBwOiArbVszXSwgcHJlOiBtWzRdID8gbVs0XS5zcGxpdCgiLiIpIDogW10gfTsKfQoKZnVuY3Rpb24gY21wSWQoYSwgYikgewogIGNvbnN0IGFuID0gL15cZCskLy50ZXN0KGEpLCBibiA9IC9eXGQrJC8udGVzdChiKTsKICBpZiAoYW4gJiYgYm4pIHJldHVybiBNYXRoLnNpZ24oTnVtYmVyKGEpIC0gTnVtYmVyKGIpKTsKICBpZiAoYW4pIHJldHVybiAtMTsKICBpZiAoYm4pIHJldHVybiAxOwogIHJldHVybiBhIDwgYiA/IC0xIDogYSA+IGIgPyAxIDogMDsKfQoKZnVuY3Rpb24gY21wKGEsIGIpIHsKICBmb3IgKGNvbnN0IGsgb2YgWyJNIiwgIm0iLCAicCJdKSBpZiAoYVtrXSAhPT0gYltrXSkgcmV0dXJuIGFba10gPCBiW2tdID8gLTEgOiAxOwogIGlmICghYS5wcmUubGVuZ3RoICYmICFiLnByZS5sZW5ndGgpIHJldHVybiAwOwogIGlmICghYS5wcmUubGVuZ3RoKSByZXR1cm4gMTsKICBpZiAoIWIucHJlLmxlbmd0aCkgcmV0dXJuIC0xOwogIGZvciAobGV0IGkgPSAwOyBpIDwgTWF0aC5tYXgoYS5wcmUubGVuZ3RoLCBiLnByZS5sZW5ndGgpOyBpKyspIHsKICAgIGlmIChhLnByZVtpXSA9PT0gdW5kZWZpbmVkKSByZXR1cm4gLTE7CiAgICBpZiAoYi5wcmVbaV0gPT09IHVuZGVmaW5lZCkgcmV0dXJuIDE7CiAgICBjb25zdCBjID0gY21wSWQoYS5wcmVbaV0sIGIucHJlW2ldKTsKICAgIGlmIChjKSByZXR1cm4gYzsKICB9CiAgcmV0dXJuIDA7Cn0KCmNvbnN0IGlzWCA9IChzKSA9PiBzID09PSB1bmRlZmluZWQgfHwgcyA9PT0gIiIgfHwgcyA9PT0gIngiIHx8IHMgPT09ICJYIiB8fCBzID09PSAiKiI7CmNvbnN0IFYgPSAoTSwgbSwgcCwgcHJlID0gW10pID0+ICh7IE0sIG0sIHAsIHByZSB9KTsKY29uc3QgWiA9IFsiMCJdOyAvLyBwcmVyZWxlYXNlICItMCIKCmNvbnN0IFBBUlQgPSAiKFxcZCt8W3hYKl0pIjsKY29uc3QgUEFSVElBTCA9IG5ldyBSZWdFeHAoYF52PyR7UEFSVH0oPzpcXC4ke1BBUlR9KD86XFwuJHtQQVJUfSg/Oi0oWzAtOUEtWmEtei4tXSspKT8oPzpcXCtbMC05QS1aYS16Li1dKyk/KT8pPyRgKTsKCmZ1bmN0aW9uIHBhcnRpYWwocykgewogIGNvbnN0IG0gPSBQQVJUSUFMLmV4ZWMocyk7CiAgaWYgKCFtKSByZXR1cm4gbnVsbDsKICBsZXQgWywgTSwgbWksIHAsIHByXSA9IG07CiAgaWYgKGlzWChNKSkgbWkgPSBwID0gdW5kZWZpbmVkOwogIGlmIChpc1gobWkpKSBwID0gdW5kZWZpbmVkOwogIGlmIChwciAhPT0gdW5kZWZpbmVkICYmICFQUkUudGVzdChwcikpIHJldHVybiBudWxsOwogIHJldHVybiB7IE06IGlzWChNKSA/IG51bGwgOiArTSwgbTogaXNYKG1pKSA/IG51bGwgOiArbWksIHA6IGlzWChwKSA/IG51bGwgOiArcCwgcHJlOiBwciA/IHByLnNwbGl0KCIuIikgOiBbXSB9Owp9CgovLyBkZXZvbHZlIGxpc3RhIGRlIGNvbXBhcmFkb3JlcyBbb3AsIHZlcnPDo29dCmZ1bmN0aW9uIGRlc3VnYXIob3AsIHMpIHsKICBjb25zdCB4ID0gcGFydGlhbChzKTsKICBpZiAoIXgpIHJldHVybiBudWxsOwogIGNvbnN0IHsgTSwgbSwgcCwgcHJlIH0gPSB4OwogIGlmIChvcCA9PT0gIn4iIHx8IG9wID09PSAifj4iKSB7CiAgICBpZiAoTSA9PT0gbnVsbCkgcmV0dXJuIFtdOwogICAgaWYgKG0gPT09IG51bGwpIHJldHVybiBbWyI+PSIsIFYoTSwgMCwgMCldLCBbIjwiLCBWKE0gKyAxLCAwLCAwLCBaKV1dOwogICAgaWYgKHAgPT09IG51bGwpIHJldHVybiBbWyI+PSIsIFYoTSwgbSwgMCldLCBbIjwiLCBWKE0sIG0gKyAxLCAwLCBaKV1dOwogICAgcmV0dXJuIFtbIj49IiwgVihNLCBtLCBwLCBwcmUpXSwgWyI8IiwgVihNLCBtICsgMSwgMCwgWildXTsKICB9CiAgaWYgKG9wID09PSAiXiIpIHsKICAgIGlmIChNID09PSBudWxsKSByZXR1cm4gW107CiAgICBpZiAobSA9PT0gbnVsbCkgcmV0dXJuIFtbIj49IiwgVihNLCAwLCAwKV0sIFsiPCIsIFYoTSArIDEsIDAsIDAsIFopXV07CiAgICBpZiAocCA9PT0gbnVsbCkgcmV0dXJuIFtbIj49IiwgVihNLCBtLCAwKV0sIFsiPCIsIE0gPT09IDAgPyBWKE0sIG0gKyAxLCAwLCBaKSA6IFYoTSArIDEsIDAsIDAsIFopXV07CiAgICBjb25zdCBsbyA9IFsiPj0iLCBWKE0sIG0sIHAsIHByZSldOwogICAgaWYgKE0gIT09IDApIHJldHVybiBbbG8sIFsiPCIsIFYoTSArIDEsIDAsIDAsIFopXV07CiAgICBpZiAobSAhPT0gMCkgcmV0dXJuIFtsbywgWyI8IiwgVihNLCBtICsgMSwgMCwgWildXTsKICAgIHJldHVybiBbbG8sIFsiPCIsIFYoTSwgbSwgcCArIDEsIFopXV07CiAgfQogIGlmIChvcCA9PT0gIj0iIHx8IG9wID09PSAiIikgewogICAgaWYgKE0gPT09IG51bGwpIHJldHVybiBbXTsKICAgIGlmIChtID09PSBudWxsKSByZXR1cm4gW1siPj0iLCBWKE0sIDAsIDApXSwgWyI8IiwgVihNICsgMSwgMCwgMCwgWildXTsKICAgIGlmIChwID09PSBudWxsKSByZXR1cm4gW1siPj0iLCBWKE0sIG0sIDApXSwgWyI8IiwgVihNLCBtICsgMSwgMCwgWildXTsKICAgIHJldHVybiBbWyI9IiwgVihNLCBtLCBwLCBwcmUpXV07CiAgfQogIC8vID4gPj0gPCA8PQogIGlmIChNID09PSBudWxsKSByZXR1cm4gb3AgPT09ICI+IiB8fCBvcCA9PT0gIjwiID8gW1siPCIsIFYoMCwgMCwgMCwgWildXSA6IFtdOwogIGlmIChtICE9PSBudWxsICYmIHAgIT09IG51bGwpIHJldHVybiBbW29wLCBWKE0sIG0sIHAsIHByZSldXTsKICBpZiAob3AgPT09ICI+IikgcmV0dXJuIG0gPT09IG51bGwgPyBbWyI+PSIsIFYoTSArIDEsIDAsIDApXV0gOiBbWyI+PSIsIFYoTSwgbSArIDEsIDApXV07CiAgaWYgKG9wID09PSAiPj0iKSByZXR1cm4gW1siPj0iLCBWKE0sIG0gPz8gMCwgMCldXTsKICBpZiAob3AgPT09ICI8IikgcmV0dXJuIFtbIjwiLCBWKE0sIG0gPz8gMCwgMCwgWildXTsKICAvKiA8PSAqLyByZXR1cm4gbSA9PT0gbnVsbCA/IFtbIjwiLCBWKE0gKyAxLCAwLCAwLCBaKV1dIDogW1siPCIsIFYoTSwgbSArIDEsIDAsIFopXV07Cn0KCmZ1bmN0aW9uIHBhcnNlU2V0KHN0cikgewogIHN0ciA9IHN0ci50cmltKCk7CiAgY29uc3QgaCA9IC9eKFxTKylccystXHMrKFxTKykkLy5leGVjKHN0cik7CiAgaWYgKGgpIHsKICAgIGNvbnN0IGEgPSBwYXJ0aWFsKGhbMV0pLCBiID0gcGFydGlhbChoWzJdKTsKICAgIGlmICghYSB8fCAhYikgcmV0dXJuIG51bGw7CiAgICBjb25zdCBvdXQgPSBbXTsKICAgIGlmIChhLk0gIT09IG51bGwpIG91dC5wdXNoKFsiPj0iLCBhLm0gPT09IG51bGwgPyBWKGEuTSwgMCwgMCkgOiBhLnAgPT09IG51bGwgPyBWKGEuTSwgYS5tLCAwKSA6IFYoYS5NLCBhLm0sIGEucCwgYS5wcmUpXSk7CiAgICBpZiAoYi5NICE9PSBudWxsKSB7CiAgICAgIGlmIChiLm0gPT09IG51bGwpIG91dC5wdXNoKFsiPCIsIFYoYi5NICsgMSwgMCwgMCwgWildKTsKICAgICAgZWxzZSBpZiAoYi5wID09PSBudWxsKSBvdXQucHVzaChbIjwiLCBWKGIuTSwgYi5tICsgMSwgMCwgWildKTsKICAgICAgZWxzZSBvdXQucHVzaChbIjw9IiwgVihiLk0sIGIubSwgYi5wLCBiLnByZSldKTsKICAgIH0KICAgIHJldHVybiBvdXQ7CiAgfQogIHN0ciA9IHN0ci5yZXBsYWNlKC8ofj4/fFxefD49fDw9fD58PHw9KVxzKy9nLCAiJDEiKTsKICBjb25zdCBvdXQgPSBbXTsKICBmb3IgKGNvbnN0IHRvayBvZiBzdHIuc3BsaXQoL1xzKy8pLmZpbHRlcihCb29sZWFuKSkgewogICAgY29uc3QgbSA9IC9eKH4+P3xcXnw+PXw8PXw+fDx8PSk/KC4qKSQvLmV4ZWModG9rKTsKICAgIGNvbnN0IGQgPSBkZXN1Z2FyKG1bMV0gPz8gIiIsIG1bMl0pOwogICAgaWYgKCFkKSByZXR1cm4gbnVsbDsKICAgIG91dC5wdXNoKC4uLmQpOwogIH0KICByZXR1cm4gb3V0Owp9CgpmdW5jdGlvbiBwYXJzZVJhbmdlKHJhbmdlKSB7CiAgaWYgKHR5cGVvZiByYW5nZSAhPT0gInN0cmluZyIpIHJldHVybiBudWxsOwogIGNvbnN0IHNldHMgPSBbXTsKICBmb3IgKGNvbnN0IHBhcnQgb2YgcmFuZ2Uuc3BsaXQoInx8IikpIHsKICAgIGNvbnN0IHMgPSBwYXJzZVNldChwYXJ0KTsKICAgIGlmICghcykgcmV0dXJuIG51bGw7CiAgICBzZXRzLnB1c2gocyk7CiAgfQogIHJldHVybiBzZXRzOwp9CgpmdW5jdGlvbiB0ZXN0KGMsIHYpIHsKICBjb25zdCByID0gY21wKHYsIGNbMV0pOwogIHN3aXRjaCAoY1swXSkgewogICAgY2FzZSAiPSI6IHJldHVybiByID09PSAwOwogICAgY2FzZSAiPiI6IHJldHVybiByID4gMDsKICAgIGNhc2UgIj49IjogcmV0dXJuIHIgPj0gMDsKICAgIGNhc2UgIjwiOiByZXR1cm4gciA8IDA7CiAgICBjYXNlICI8PSI6IHJldHVybiByIDw9IDA7CiAgfQp9CgpmdW5jdGlvbiBzZXRNYXRjaGVzKHNldCwgdikgewogIGlmICghc2V0LmV2ZXJ5KChjKSA9PiB0ZXN0KGMsIHYpKSkgcmV0dXJuIGZhbHNlOwogIGlmICh2LnByZS5sZW5ndGgpIHsKICAgIHJldHVybiBzZXQuc29tZSgoYykgPT4gY1sxXS5wcmUubGVuZ3RoICYmIGNbMV0uTSA9PT0gdi5NICYmIGNbMV0ubSA9PT0gdi5tICYmIGNbMV0ucCA9PT0gdi5wKTsKICB9CiAgcmV0dXJuIHRydWU7Cn0KCmZ1bmN0aW9uIG1hdGNoKHYsIHNldHMpIHsKICByZXR1cm4gc2V0cy5zb21lKChzKSA9PiBzZXRNYXRjaGVzKHMsIHYpKTsKfQoKZXhwb3J0IGZ1bmN0aW9uIHNhdGlzZmllcyh2ZXJzaW9uLCByYW5nZSkgewogIGNvbnN0IHYgPSBwYXJzZSh2ZXJzaW9uKTsKICBjb25zdCBzZXRzID0gcGFyc2VSYW5nZShyYW5nZSk7CiAgaWYgKCF2IHx8ICFzZXRzKSByZXR1cm4gZmFsc2U7CiAgcmV0dXJuIG1hdGNoKHYsIHNldHMpOwp9CgpleHBvcnQgZnVuY3Rpb24gbWF4U2F0aXNmeWluZyh2ZXJzaW9ucywgcmFuZ2UpIHsKICBjb25zdCBzZXRzID0gcGFyc2VSYW5nZShyYW5nZSk7CiAgaWYgKCFzZXRzKSByZXR1cm4gbnVsbDsKICBsZXQgYmVzdCA9IG51bGwsIGJlc3RWID0gbnVsbDsKICBmb3IgKGNvbnN0IHMgb2YgdmVyc2lvbnMpIHsKICAgIGNvbnN0IHYgPSBwYXJzZShzKTsKICAgIGlmICghdiB8fCAhbWF0Y2godiwgc2V0cykpIGNvbnRpbnVlOwogICAgaWYgKCFiZXN0ViB8fCBjbXAoYmVzdFYsIHYpIDwgMCkgeyBiZXN0ID0gczsgYmVzdFYgPSB2OyB9CiAgfQogIHJldHVybiBiZXN0Owp9Cg==");
let S;
try { S = await load("src/semver.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const hand = [
  ["1.2.3", "^1.2.3", true], ["1.9.9", "^1.2.3", true], ["2.0.0", "^1.2.3", false], ["1.2.2", "^1.2.3", false],
  ["0.2.9", "^0.2.3", true], ["0.3.0", "^0.2.3", false], ["0.0.3", "^0.0.3", true], ["0.0.4", "^0.0.3", false],
  ["0.0.9", "^0.0.x", true], ["0.1.0", "^0.0.x", false], ["0.9.9", "^0.x", true], ["1.0.0", "^0.x", false],
  ["1.2.9", "~1.2.3", true], ["1.3.0", "~1.2.3", false], ["1.9.0", "~1", true], ["2.0.0", "~1", false], ["0.2.9", "~0.2.3", true],
  ["1.2.3", "1.2.x", true], ["1.3.0", "1.2.x", false], ["1.99.0", "1.x", true], ["2.0.0", "1.x", false], ["5.5.5", "*", true], ["5.5.5", "", true],
  ["1.3.0", ">1.2", true], ["1.2.9", ">1.2", false], ["2.0.0", ">1", true], ["1.9.9", ">1", false], ["1.2.0", ">=1.2", true], ["1.1.9", ">=1.2", false],
  ["1.1.9", "<1.2", true], ["1.2.0", "<1.2", false], ["1.2.99", "<=1.2", true], ["1.3.0", "<=1.2", false], ["1.99.0", "<=1", true], ["2.0.0", "<=1", false],
  ["1.2.3", "1.2.3 - 2.3.4", true], ["2.3.4", "1.2.3 - 2.3.4", true], ["2.3.5", "1.2.3 - 2.3.4", false], ["2.3.9", "1.2.3 - 2.3", true], ["2.4.0", "1.2.3 - 2.3", false],
  ["2.9.9", "1.2.3 - 2", true], ["3.0.0", "1.2.3 - 2", false], ["1.2.0", "1.2 - 2.0.0", true], ["1.1.9", "1.2 - 2.0.0", false],
  ["3.0.0", "1.x || 3.x", true], ["2.0.0", "1.x || 3.x", false], ["1.0.0", "<1.0.0 || >=1.0.0", true],
  ["1.2.3-beta.2", ">=1.2.3-beta.1", true], ["1.2.3-beta.2", ">=1.0.0", false], ["1.2.4-beta.2", ">=1.2.3-beta.1", false],
  ["1.2.3-beta.2", "^1.2.3-beta.1", true], ["1.2.4-beta.2", "^1.2.3-beta.1", false], ["1.3.0", "^1.2.3-beta.1", true],
  ["1.0.0-alpha", "*", false], ["1.0.0-alpha", "1.x", false], ["2.0.0-0", "^1.2.3", false], ["2.0.0-rc.1", "<2.0.0", false],
  ["1.2.3-rc.1", "1.2.3-rc.1 || >=5", true], ["3.0.0-rc.1", "^1.0.0 || >=3.0.0-rc.0", true], ["3.0.1-rc.1", "^1.0.0 || >=3.0.0-rc.0", false],
  ["1.2.3-1", ">=1.2.3-alpha", false], ["1.2.3-alpha", ">=1.2.3-1", true], ["1.2.3-alpha.1", ">1.2.3-alpha", true], ["1.2.3-alpha", ">1.2.3-alpha.1", false],
  ["1.2.3-beta.2", ">1.2.3-beta.11", false], ["1.2.3-beta.11", ">1.2.3-beta.2", true],
  ["1.2.3+build.5", "1.2.3", true], ["1.2.3+x", ">1.2.3", false], ["v1.2.3", "=v1.2.3", true], ["1.2.3", ">= 1.2.3", true], ["1.2.3", ">=1.0.0 <1.2.3", false],
  ["1.2.3", "^ 1.2.0", true], ["1.2.3", "~> 1.2.0", true], ["1.2.3", " 1.2.3 ", true], ["1.2.3", "1.2.3 || ", true],
  ["1.2.3", "1.x.3", true], ["1.3.0", "1.x.3", true], ["2.0.0", "1.x.3", false], ["1.0.0", ">*", false], ["0.0.0", ">=*", true],
  ["10.0.0", ">9", true], ["10.0.0", "^9", false], ["1.0.0", "^1.0.0-0", true], ["not-a-version", "*", false], ["1.2", "*", false],
  ["1.2.3", "foo", false], ["1.2.3", "^", false], ["1.2.3", ">=1.2.3 <", false], ["1.2.3", "1.2.3 - ", false],
];
for (const [v, r, e] of hand) {
  check(`satisfies(${JSON.stringify(v)}, ${JSON.stringify(r)}) esperado ${e}`, () => assert.equal(S.satisfies(v, r), e));
  check(`[oráculo] ${v} ${r}`, () => assert.equal(O.satisfies(v, r), e));
}
const maxHand = [
  [["1.0.0", "1.2.0", "2.0.0", "1.10.0", "1.9.0"], "^1.0.0", "1.10.0"],
  [["1.0.0", "2.0.0-beta.1"], "*", "1.0.0"],
  [["2.0.0-beta.1", "2.0.0-beta.2", "2.0.0-alpha"], ">=2.0.0-alpha <2.0.0", "2.0.0-beta.2"],
  [["2.0.0-beta.1", "1.9.0"], "^1.0.0", "1.9.0"],
  [["1.2.3+a", "1.2.3+b"], "1.2.3", "1.2.3+a"],
  [["bad", "1.0.0", "v1.1.0", "1.2"], "1.x", "v1.1.0"],
  [["1.0.0"], "garbage", null], [[], "*", null], [["3.0.0"], "^1.0.0", null],
  [["1.2.3", "1.2.4", "1.3.0", "2.0.0"], "~1.2.0 || >=2", "2.0.0"],
  [["0.0.1", "0.0.2", "0.0.3"], "^0.0.2", "0.0.2"],
];
for (const [vs, r, e] of maxHand) {
  check(`maxSatisfying(${JSON.stringify(vs)}, ${JSON.stringify(r)})`, () => assert.equal(S.maxSatisfying(vs, r), e));
  check(`[oráculo] max ${r}`, () => assert.equal(O.maxSatisfying(vs, r), e));
}
// fuzz
const num = () => pick([0, 0, 1, 1, 2, 3, 10]);
const pres = ["alpha", "beta", "beta.1", "beta.2", "rc.1", "0", "1", "alpha.1", "x-y", "beta.11"];
const ver = () => `${num()}.${num()}.${num()}` + (ri(3) === 0 ? "-" + pick(pres) : "") + (ri(12) === 0 ? "+b" + ri(3) : "");
const part = () => { const k = ri(5); const M = pick(["0", "1", "2", "x", "*"]); if (k === 0) return M; const m = pick(["0", "1", "2", "x", "*"]); if (k === 1) return `${M}.${m}`; return `${M}.${m}.${pick(["0", "1", "3", "x"])}` + (ri(5) === 0 && !"x*".includes(M) && !"x*".includes(m) ? "-" + pick(pres) : ""); };
const cmpr = () => pick(["", "", "^", "~", ">=", "<=", ">", "<", "="]) + (ri(6) === 0 ? " " : "") + (ri(2) ? part() : ver());
const set = () => ri(6) === 0 ? `${part()} - ${part()}` : Array.from({ length: 1 + ri(3) }, cmpr).join(" ");
const range = () => Array.from({ length: 1 + (ri(4) === 0 ? 1 + ri(2) : 0) }, set).join(" || ");
let bad = 0;
for (let i = 0; i < 4000; i++) {
  const r = range(), v = ver();
  let got; try { got = S.satisfies(v, r); } catch (e) { got = "THROW " + e.message; }
  const exp = O.satisfies(v, r);
  if (got !== exp && bad++ < 5) fails.push(`fuzz satisfies(${JSON.stringify(v)}, ${JSON.stringify(r)}) esperado ${exp}, veio ${got}`);
}
for (let i = 0; i < 800; i++) {
  const r = range(), vs = Array.from({ length: 8 }, ver);
  let got; try { got = S.maxSatisfying(vs, r); } catch (e) { got = "THROW " + e.message; }
  const exp = O.maxSatisfying(vs, r);
  if (got !== exp && bad++ < 8) fails.push(`fuzz maxSatisfying(${JSON.stringify(vs)}, ${JSON.stringify(r)}) esperado ${exp}, veio ${got}`);
}

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
