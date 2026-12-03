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
const O = await import("data:text/javascript;base64,Y29uc3QgTElNID0gW1swLCA1OV0sIFswLCAyM10sIFsxLCAzMV0sIFsxLCAxMl0sIFswLCA3XV07CmNvbnN0IE1PTiA9IFsiSkFOIiwgIkZFQiIsICJNQVIiLCAiQVBSIiwgIk1BWSIsICJKVU4iLCAiSlVMIiwgIkFVRyIsICJTRVAiLCAiT0NUIiwgIk5PViIsICJERUMiXTsKY29uc3QgRE9XID0gWyJTVU4iLCAiTU9OIiwgIlRVRSIsICJXRUQiLCAiVEhVIiwgIkZSSSIsICJTQVQiXTsKCmZ1bmN0aW9uIHZhbCh0b2ssIGkpIHsKICBsZXQgbjsKICBpZiAoL15cZCskLy50ZXN0KHRvaykpIG4gPSBOdW1iZXIodG9rKTsKICBlbHNlIGlmIChpID09PSAzICYmIE1PTi5pbmNsdWRlcyh0b2sudG9VcHBlckNhc2UoKSkpIG4gPSBNT04uaW5kZXhPZih0b2sudG9VcHBlckNhc2UoKSkgKyAxOwogIGVsc2UgaWYgKGkgPT09IDQgJiYgRE9XLmluY2x1ZGVzKHRvay50b1VwcGVyQ2FzZSgpKSkgbiA9IERPVy5pbmRleE9mKHRvay50b1VwcGVyQ2FzZSgpKTsKICBlbHNlIHRocm93IG5ldyBFcnJvcigidmFsb3IgaW52w6FsaWRvOiAiICsgdG9rKTsKICBpZiAobiA8IExJTVtpXVswXSB8fCBuID4gTElNW2ldWzFdKSB0aHJvdyBuZXcgRXJyb3IoImZvcmEgZG8gbGltaXRlOiAiICsgdG9rKTsKICByZXR1cm4gbjsKfQoKZnVuY3Rpb24gZmllbGQoc3JjLCBpKSB7CiAgY29uc3QgW2xvLCBoaV0gPSBMSU1baV07CiAgY29uc3Qgc2V0ID0gbmV3IFNldCgpOwogIGZvciAoY29uc3QgaXRlbSBvZiBzcmMuc3BsaXQoIiwiKSkgewogICAgY29uc3QgbSA9IC9eKFteL10rKSg/OlwvKFxkKykpPyQvLmV4ZWMoaXRlbSk7CiAgICBpZiAoIW0pIHRocm93IG5ldyBFcnJvcigiaXRlbSBpbnbDoWxpZG86ICIgKyBpdGVtKTsKICAgIGNvbnN0IHN0ZXAgPSBtWzJdID09PSB1bmRlZmluZWQgPyAxIDogTnVtYmVyKG1bMl0pOwogICAgaWYgKHN0ZXAgPCAxKSB0aHJvdyBuZXcgRXJyb3IoInBhc3NvIGludsOhbGlkbyIpOwogICAgbGV0IGEsIGI7CiAgICBpZiAobVsxXSA9PT0gIioiKSB7IGEgPSBsbzsgYiA9IGkgPT09IDQgPyA2IDogaGk7IH0KICAgIGVsc2UgaWYgKG1bMV0uaW5jbHVkZXMoIi0iKSkgewogICAgICBjb25zdCBwID0gbVsxXS5zcGxpdCgiLSIpOwogICAgICBpZiAocC5sZW5ndGggIT09IDIpIHRocm93IG5ldyBFcnJvcigiZmFpeGEgaW52w6FsaWRhIik7CiAgICAgIGEgPSB2YWwocFswXSwgaSk7IGIgPSB2YWwocFsxXSwgaSk7CiAgICAgIGlmIChhID4gYikgdGhyb3cgbmV3IEVycm9yKCJmYWl4YSBpbnZlcnRpZGEiKTsKICAgIH0gZWxzZSB7CiAgICAgIGEgPSB2YWwobVsxXSwgaSk7CiAgICAgIGIgPSBtWzJdID09PSB1bmRlZmluZWQgPyBhIDogaGk7CiAgICB9CiAgICBmb3IgKGxldCB2ID0gYTsgdiA8PSBiOyB2ICs9IHN0ZXApIHNldC5hZGQoaSA9PT0gNCA/IHYgJSA3IDogdik7CiAgfQogIHJldHVybiBzZXQ7Cn0KCmV4cG9ydCBmdW5jdGlvbiBwYXJzZUNyb24oZXhwcikgewogIGlmICh0eXBlb2YgZXhwciAhPT0gInN0cmluZyIpIHRocm93IG5ldyBFcnJvcigiZXhwciIpOwogIGNvbnN0IHBhcnRzID0gZXhwci50cmltKCkuc3BsaXQoL1xzKy8pOwogIGlmIChwYXJ0cy5sZW5ndGggIT09IDUpIHRocm93IG5ldyBFcnJvcigicHJlY2lzYSBkZSA1IGNhbXBvcyIpOwogIGNvbnN0IHNldHMgPSBwYXJ0cy5tYXAoKHAsIGkpID0+IGZpZWxkKHAsIGkpKTsKICByZXR1cm4geyBtaW46IHNldHNbMF0sIGhvdXI6IHNldHNbMV0sIGRvbTogc2V0c1syXSwgbW9uOiBzZXRzWzNdLCBkb3c6IHNldHNbNF0sIGRvbVN0YXI6IHBhcnRzWzJdLnN0YXJ0c1dpdGgoIioiKSwgZG93U3RhcjogcGFydHNbNF0uc3RhcnRzV2l0aCgiKiIpIH07Cn0KCmV4cG9ydCBmdW5jdGlvbiBkYXlNYXRjaGVzKGMsIHksIG1vLCBkLCB3ZCkgewogIGlmICghYy5tb24uaGFzKG1vKSkgcmV0dXJuIGZhbHNlOwogIGNvbnN0IGEgPSBjLmRvbS5oYXMoZCksIGIgPSBjLmRvdy5oYXMod2QpOwogIHJldHVybiBjLmRvbVN0YXIgfHwgYy5kb3dTdGFyID8gYSAmJiBiIDogYSB8fCBiOwp9CgpleHBvcnQgZnVuY3Rpb24gbmV4dFJ1bihleHByLCBmcm9tKSB7CiAgY29uc3QgYyA9IHBhcnNlQ3JvbihleHByKTsKICBsZXQgdCA9IE1hdGguZmxvb3IoZnJvbS5nZXRUaW1lKCkgLyA2MDAwMCkgKiA2MDAwMCArIDYwMDAwOwogIGNvbnN0IGVuZCA9IERhdGUuVVRDKGZyb20uZ2V0VVRDRnVsbFllYXIoKSArIDEwLCBmcm9tLmdldFVUQ01vbnRoKCksIGZyb20uZ2V0VVRDRGF0ZSgpLCAyMywgNTkpOwogIHdoaWxlICh0IDw9IGVuZCkgewogICAgY29uc3QgZCA9IG5ldyBEYXRlKHQpOwogICAgaWYgKCFkYXlNYXRjaGVzKGMsIDAsIGQuZ2V0VVRDTW9udGgoKSArIDEsIGQuZ2V0VVRDRGF0ZSgpLCBkLmdldFVUQ0RheSgpKSkgeyB0ID0gRGF0ZS5VVEMoZC5nZXRVVENGdWxsWWVhcigpLCBkLmdldFVUQ01vbnRoKCksIGQuZ2V0VVRDRGF0ZSgpICsgMSk7IGNvbnRpbnVlOyB9CiAgICBpZiAoYy5ob3VyLmhhcyhkLmdldFVUQ0hvdXJzKCkpICYmIGMubWluLmhhcyhkLmdldFVUQ01pbnV0ZXMoKSkpIHJldHVybiBuZXcgRGF0ZSh0KTsKICAgIHQgKz0gNjAwMDA7CiAgfQogIHJldHVybiBudWxsOwp9Cg==");
let S;
try { S = await load("src/cron.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const run = (m, e, f) => { try { const r = m.nextRun(e, new Date(f)); return r === null ? null : r.toISOString(); } catch (x) { return "ERR"; } };
const hand = [
  ["*/15 * * * *", "2024-03-10T10:07:00Z", "2024-03-10T10:15:00.000Z"],
  ["*/15 * * * *", "2024-03-10T10:15:00Z", "2024-03-10T10:30:00.000Z"],
  ["*/15 * * * *", "2024-03-10T10:45:59.999Z", "2024-03-10T11:00:00.000Z"],
  ["0 3 * * *", "2024-03-10T10:07:00Z", "2024-03-11T03:00:00.000Z"],
  ["30 23 31 * *", "2024-04-01T00:00:00Z", "2024-05-31T23:30:00.000Z"],
  ["0 0 29 2 *", "2024-03-01T00:00:00Z", "2028-02-29T00:00:00.000Z"],
  ["0 0 29 2 *", "2096-03-01T00:00:00Z", "2104-02-29T00:00:00.000Z"],
  ["0 0 29 2 *", "2023-01-01T00:00:00Z", "2024-02-29T00:00:00.000Z"],
  ["0 12 28 2 *", "2024-02-28T12:00:00Z", "2025-02-28T12:00:00.000Z"],
  ["0 0 30 2 *", "2024-01-01T00:00:00Z", null],
  ["0 0 31 4,6,9,11 *", "2024-01-01T00:00:00Z", null],
  ["0 0 31 4,6 1", "2024-01-01T00:00:00Z", "2024-04-01T00:00:00.000Z"],
  ["0 9 1 * MON", "2024-01-02T00:00:00Z", "2024-01-08T09:00:00.000Z"],
  ["0 9 1 * MON", "2024-01-08T09:00:00Z", "2024-01-15T09:00:00.000Z"],
  ["0 9 1,15 * MON", "2024-01-09T00:00:00Z", "2024-01-15T09:00:00.000Z"],
  ["0 9 */2 * MON", "2024-01-02T00:00:00Z", "2024-01-03T09:00:00.000Z"].slice(0, 2).concat(["2024-01-15T09:00:00.000Z"]),
  ["0 9 * * MON-FRI", "2024-03-08T09:00:00Z", "2024-03-11T09:00:00.000Z"],
  ["0 9 * * mon-fri", "2024-03-09T09:00:00Z", "2024-03-11T09:00:00.000Z"],
  ["0 0 * * 7", "2024-03-10T00:00:00Z", "2024-03-17T00:00:00.000Z"],
  ["0 0 * * 0", "2024-03-10T00:00:00Z", "2024-03-17T00:00:00.000Z"],
  ["0 0 * * 5-7", "2024-03-09T12:00:00Z", "2024-03-10T00:00:00.000Z"],
  ["0 0 * * 5-7", "2024-03-10T12:00:00Z", "2024-03-15T00:00:00.000Z"],
  ["0 0 * * */2", "2024-03-10T12:00:00Z", "2024-03-11T00:00:00.000Z"].slice(0, 2).concat(["2024-03-12T00:00:00.000Z"]),
  ["0 0 1 JAN,jul *", "2024-02-01T00:00:00Z", "2024-07-01T00:00:00.000Z"],
  ["0 0 1 mar-may *", "2024-05-01T00:00:00Z", "2025-03-01T00:00:00.000Z"],
  ["5/20 * * * *", "2024-03-10T10:07:00Z", "2024-03-10T10:25:00.000Z"],
  ["5/20 * * * *", "2024-03-10T10:46:00Z", "2024-03-10T11:05:00.000Z"],
  ["10-40/10 2 * * *", "2024-03-10T02:30:00Z", "2024-03-10T02:40:00.000Z"],
  ["10-40/10 2 * * *", "2024-03-10T02:40:00Z", "2024-03-11T02:10:00.000Z"],
  ["0,30 8-10 * * *", "2024-12-31T10:30:00Z", "2025-01-01T08:00:00.000Z"],
  ["59 23 31 12 *", "2024-12-31T23:59:00Z", "2025-12-31T23:59:00.000Z"],
  ["0 0 1 1 *", "2099-12-31T23:59:59Z", "2100-01-01T00:00:00.000Z"],
  ["0 0 29 2 *", "2100-01-01T00:00:00Z", "2104-02-29T00:00:00.000Z"],
  ["0 0 29 2 *", "2096-02-29T00:00:00Z", "2104-02-29T00:00:00.000Z"],
  ["0 0 * * 1", "2024-02-28T00:00:00Z", "2024-03-04T00:00:00.000Z"],
  ["*  *\t* * *", "2024-03-10T10:07:30Z", "2024-03-10T10:08:00.000Z"],
  [" 0 0 1 * * ", "2024-03-10T10:07:30Z", "2024-04-01T00:00:00.000Z"],
  ["* * * * *", "2024-12-31T23:59:59Z", "2025-01-01T00:00:00.000Z"],
  ["0 0 1 */3 *", "2024-02-01T00:00:00Z", "2024-04-01T00:00:00.000Z"],
  ["0 0 */10 * *", "2024-01-31T00:00:00Z", "2024-02-01T00:00:00.000Z"],
  ["0 0 31 */2 *", "2024-01-31T00:00:00Z", "2024-03-31T00:00:00.000Z"],
];
for (const [e, f, x] of hand) {
  check(`nextRun(${JSON.stringify(e)}, ${f}) esperado ${x}`, () => assert.equal(run(S, e, f), x));
  check(`[oráculo] ${e} ${f}`, () => assert.equal(run(O, e, f), x));
}
for (const bad of ["* * * *", "* * * * * *", "", "60 * * * *", "* 24 * * *", "* * 0 * *", "* * 32 * *", "* * * 0 *", "* * * 13 *", "* * * * 8", "5-1 * * * *", "*/0 * * * *", "a * * * *", "1,,2 * * * *", "1- * * * *", "*/ * * * *", "* * * FOO *", "* * * * FUNDAY", "1-2-3 * * * *", "-5 * * * *", "* * * JAN-FOO *", "1.5 * * * *", "@daily", "* * ? * *", "0 0 L * *", "MON * * * *", "* * * * JAN"]) {
  check("throws " + JSON.stringify(bad), () => assert.equal(run(S, bad, "2024-01-01T00:00:00Z"), "ERR"));
}
check("não muta from", () => { const d = new Date("2024-03-10T10:07:00Z"); const t = d.getTime(); S.nextRun("* * * * *", d); assert.equal(d.getTime(), t); });
check("retorna Date", () => assert.ok(S.nextRun("* * * * *", new Date(0)) instanceof Date));
// fuzz
const fld = (lo, hi, names) => {
  const one = () => { const k = ri(6); const v = () => (names && ri(3) === 0 ? pick(names) : String(lo + ri(hi - lo + 1)));
    if (k === 0) return "*"; if (k === 1) return "*/" + (1 + ri(Math.max(1, Math.min(hi, 20)))); if (k === 2) return v();
    if (k === 3) { const a = lo + ri(hi - lo + 1), b = a + ri(hi - a + 1); return `${a}-${b}`; }
    if (k === 4) { const a = lo + ri(hi - lo + 1), b = a + ri(hi - a + 1); return `${a}-${b}/${1 + ri(7)}`; }
    return `${lo + ri(hi - lo + 1)}/${1 + ri(15)}`; };
  return Array.from({ length: 1 + (ri(4) === 0 ? ri(3) : 0) }, one).join(",");
};
const MONS = ["JAN", "feb", "MAR", "Apr", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], DOWS = ["SUN", "MON", "tue", "WED", "THU", "FRI", "sat"];
const gen = () => [fld(0, 59), fld(0, 23), ri(3) ? "*" : fld(1, 31), ri(3) ? "*" : fld(1, 12, MONS), ri(3) ? "*" : fld(0, 7, DOWS)].join(" ");
const froms = ["2024-02-28T23:59:30Z", "2024-02-29T00:00:00Z", "2023-12-31T23:59:59.999Z", "2100-02-27T12:00:00Z", "2099-12-31T23:59:00Z", "2096-02-29T10:10:10Z", "2024-03-10T10:07:00Z", "2025-06-15T00:00:00Z", "2024-10-31T23:00:00Z"];
let nf = 0;
for (let i = 0; i < 400; i++) {
  const e = gen(), f = ri(3) ? pick(froms) : new Date(Date.UTC(2020 + ri(12), ri(12), 1 + ri(31), ri(24), ri(60), ri(60))).toISOString();
  const exp = run(O, e, f), got = run(S, e, f);
  if (got !== exp && nf++ < 5) fails.push(`fuzz nextRun(${JSON.stringify(e)}, ${f}) esperado ${exp}, veio ${got}`);
}

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
