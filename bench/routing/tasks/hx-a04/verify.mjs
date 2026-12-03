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
let S;
try { S = await load("src/diff.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const toks = (s) => { if (s === "") return []; const p = s.split("\n"); const last = p.pop(); const o = p.map((t) => ({ t, nl: true })); if (last !== "") o.push({ t: last, nl: false }); return o; };
const key = (x) => x.t + (x.nl ? "\n" : "");
const lcsLen = (A, B) => { const a = A.map(key), b = B.map(key); let prev = new Array(b.length + 1).fill(0); for (let i = 1; i <= a.length; i++) { const cur = [0]; for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]); prev = cur; } return prev[b.length]; };
const rng2 = (s, n) => (n === 1 ? String(s) : `${s},${n}`);
// valida a saída do aluno; devolve null ou mensagem
function validate(a, b, out, ctx, an, bn) {
  if (typeof out !== "string") return "não devolveu string";
  if (a === b) return out === "" ? null : "textos iguais deveriam dar string vazia";
  const A = toks(a), B = toks(b);
  const head = `--- ${an}\n+++ ${bn}\n`;
  if (!out.startsWith(head)) return "cabeçalho --- / +++ errado";
  if (!out.endsWith("\n")) return "saída não termina em \\n";
  const lines = out.slice(head.length, -1).split("\n");
  const ops = []; // {k, x}
  let ai = 0, bi = 0, li = 0, nh = 0;
  const pushEq = (n) => { for (let q = 0; q < n; q++) { if (ai >= A.length || bi >= B.length || key(A[ai]) !== key(B[bi])) return "linhas não-listadas fora de hunk não são iguais"; ops.push({ k: " ", x: A[ai] }); ai++; bi++; } return null; };
  while (li < lines.length) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@$/.exec(lines[li]);
    if (!m) return `esperava cabeçalho de hunk, veio ${JSON.stringify(lines[li])}`;
    if (m[2] === "1" || m[4] === "1") return "contagem 1 deve ser omitida";
    const sa = +m[1], na = m[2] === undefined ? 1 : +m[2], sb = +m[3], nb = m[4] === undefined ? 1 : +m[4];
    li++; nh++;
    const a0 = na === 0 ? sa : sa - 1, b0 = nb === 0 ? sb : sb - 1;
    if (a0 < ai || b0 < bi) return "hunks fora de ordem ou sobrepostos";
    if (a0 - ai !== b0 - bi) return `posições inconsistentes no cabeçalho ${lines[li - 1]}`;
    const e = pushEq(a0 - ai); if (e) return e;
    let ca = 0, cb = 0;
    while (li < lines.length && !lines[li].startsWith("@@")) {
      const l = lines[li], k = l[0], txt = l.slice(1);
      if (k !== " " && k !== "-" && k !== "+") return `linha de hunk inválida ${JSON.stringify(l)}`;
      let nl = true;
      if (lines[li + 1] !== undefined && lines[li + 1].startsWith("\\")) { if (lines[li + 1] !== "\\ No newline at end of file") return "marcador no-newline errado"; nl = false; li++; }
      li++;
      const tk = { t: txt, nl };
      if (k !== "+") { if (ai >= A.length || key(A[ai]) !== key(tk)) return `linha ${JSON.stringify(l)} não bate com a (linha ${ai + 1})`; ai++; ca++; }
      if (k !== "-") { if (bi >= B.length || key(B[bi]) !== key(tk)) return `linha ${JSON.stringify(l)} não bate com b (linha ${bi + 1})`; bi++; cb++; }
      ops.push({ k, x: tk });
    }
    if (ca !== na || cb !== nb) return `contagens do cabeçalho (${na},${nb}) != reais (${ca},${cb})`;
  }
  const e = pushEq(A.length - ai); if (e) return e;
  if (ai !== A.length || bi !== B.length) return "o diff não cobre a/b inteiros";
  const dels = ops.filter((o) => o.k === "-").length, inss = ops.filter((o) => o.k === "+").length;
  if (dels + inss !== A.length + B.length - 2 * lcsLen(A, B)) return `diff não é mínimo: ${dels + inss} linhas +/- (mínimo ${A.length + B.length - 2 * lcsLen(A, B)})`;
  for (let i = 1; i < ops.length; i++) if (ops[i].k === "-" && ops[i - 1].k === "+") return "dentro de um bloco de mudanças, '-' deve vir antes de '+'";
  // formato canônico dos hunks para o script de edição escolhido
  const idx = []; ops.forEach((o, i) => { if (o.k !== " ") idx.push(i); });
  const groups = []; for (const i of idx) { const g = groups[groups.length - 1]; if (g && i - g.end - 1 <= 2 * ctx) g.end = i; else groups.push({ start: i, end: i }); }
  const aB = [], bB = []; let x = 0, y = 0; ops.forEach((o, i) => { aB[i] = x; bB[i] = y; if (o.k !== "+") x++; if (o.k !== "-") y++; });
  let canon = head;
  for (const g of groups) {
    const lo = Math.max(0, g.start - ctx), hi = Math.min(ops.length - 1, g.end + ctx), seg = ops.slice(lo, hi + 1);
    const na = seg.filter((o) => o.k !== "+").length, nb = seg.filter((o) => o.k !== "-").length;
    canon += `@@ -${rng2(na === 0 ? aB[lo] : aB[lo] + 1, na)} +${rng2(nb === 0 ? bB[lo] : bB[lo] + 1, nb)} @@\n`;
    for (const o of seg) { canon += o.k + o.x.t + "\n"; if (!o.x.nl) canon += "\\ No newline at end of file\n"; }
  }
  if (canon !== out) {
    const cl = canon.split("\n"), ol = out.split("\n"); let q = 0; while (q < cl.length && cl[q] === ol[q]) q++;
    return `formato/hunks fora do padrão (contexto ${ctx}) perto de: esperado ${JSON.stringify(cl[q])}, veio ${JSON.stringify(ol[q])}`;
  }
  return null;
}
const call = (a, b, o) => { try { return S.unifiedDiff(a, b, o); } catch (e) { return "THROW " + e.message; } };
const L = (n, f = (i) => "l" + i) => Array.from({ length: n }, (_, i) => f(i + 1)).join("\n") + "\n";
// exatos (script mínimo único)
const exact = [
  ["a\nb\nc\n", "a\nX\nc\n", {}, "--- a\n+++ b\n@@ -1,3 +1,3 @@\n a\n-b\n+X\n c\n"],
  ["a\nb\nc\n", "a\nb\nc\n", {}, ""],
  ["", "x\n", {}, "--- a\n+++ b\n@@ -0,0 +1 @@\n+x\n"],
  ["x\ny\n", "", {}, "--- a\n+++ b\n@@ -1,2 +0,0 @@\n-x\n-y\n"],
  ["", "", {}, ""],
  ["a\nb\n", "a\nb", {}, "--- a\n+++ b\n@@ -1,2 +1,2 @@\n a\n-b\n+b\n\\ No newline at end of file\n"],
  ["a\nb", "a\nc", {}, "--- a\n+++ b\n@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+c\n\\ No newline at end of file\n"],
  ["a\nb", "x\nb", { aName: "old.txt", bName: "new.txt" }, "--- old.txt\n+++ new.txt\n@@ -1,2 +1,2 @@\n-a\n+x\n b\n\\ No newline at end of file\n"],
  [L(10), L(10).replace("l5\n", "L5\n"), {}, "--- a\n+++ b\n@@ -2,7 +2,7 @@\n l2\n l3\n l4\n-l5\n+L5\n l6\n l7\n l8\n"],
  [L(20), L(20).replace("l3\n", "L3\n").replace("l18\n", "L18\n"), {}, "--- a\n+++ b\n@@ -1,6 +1,6 @@\n l1\n l2\n-l3\n+L3\n l4\n l5\n l6\n@@ -15,6 +15,6 @@\n l15\n l16\n l17\n-l18\n+L18\n l19\n l20\n"],
  [L(20), L(20).replace("l3\n", "L3\n").replace("l10\n", "L10\n"), {}, "--- a\n+++ b\n@@ -1,13 +1,13 @@\n l1\n l2\n-l3\n+L3\n l4\n l5\n l6\n l7\n l8\n l9\n-l10\n+L10\n l11\n l12\n l13\n"],
  [L(20), L(20).replace("l3\n", "L3\n").replace("l11\n", "L11\n"), {}, "--- a\n+++ b\n@@ -1,6 +1,6 @@\n l1\n l2\n-l3\n+L3\n l4\n l5\n l6\n@@ -8,7 +8,7 @@\n l8\n l9\n l10\n-l11\n+L11\n l12\n l13\n l14\n"],
  [L(5), L(5).replace("l3\n", "L3\n"), { context: 1 }, "--- a\n+++ b\n@@ -2,3 +2,3 @@\n l2\n-l3\n+L3\n l4\n"],
  [L(5), L(5).replace("l3\n", "L3\n"), { context: 0 }, "--- a\n+++ b\n@@ -3 +3 @@\n-l3\n+L3\n"],
  ["a\nb\n", "a\nx\nb\n", { context: 0 }, "--- a\n+++ b\n@@ -1,0 +2 @@\n+x\n"],
  ["a\nx\nb\n", "a\nb\n", { context: 0 }, "--- a\n+++ b\n@@ -2 +1,0 @@\n-x\n"],
  ["a\nb\n", "x\na\nb\n", {}, "--- a\n+++ b\n@@ -0,0 +1 @@\n+x\n@@ -1,2 +2,2 @@\n a\n b\n"].slice(0, 3).concat(["--- a\n+++ b\n@@ -1,2 +1,3 @@\n+x\n a\n b\n"]),
];
for (const [a, b, o, e] of exact) check(`exato ${JSON.stringify(a).slice(0, 30)}→${JSON.stringify(b).slice(0, 30)} ${JSON.stringify(o)}`, () => assert.equal(call(a, b, o), e));
// propriedades
const WORDS = ["a", "b", "c", "d", "", "x y", "}", "{", "  ", "dup", "dup", "end"];
const rtext = (n, alpha) => { const ls = Array.from({ length: n }, () => alpha[ri(alpha.length)]); return ls.join("\n") + (ls.length && ri(5) ? "\n" : ""); };
const mutate = (t) => { const ls = t.split("\n"); const trail = ls[ls.length - 1] === ""; if (trail) ls.pop(); const k = ri(6); for (let i = 0; i < k; i++) { const p = ri(ls.length + 1); const w = ri(3); if (w === 0) ls.splice(p, 0, pick(WORDS)); else if (w === 1) ls.splice(p, 1 + ri(3)); else if (p < ls.length) ls[p] = pick(WORDS); } return ls.join("\n") + (ls.length && (trail || ri(8) === 0) ? "\n" : ""); };
let nf = 0;
const prop = (a, b, o, tag) => { const ctx = o.context ?? 3, out = call(a, b, o); const err = out.startsWith("THROW") ? out : validate(a, b, out, ctx, o.aName ?? "a", o.bName ?? "b"); if (err && nf++ < 5) fails.push(`${tag} ${JSON.stringify({ a: a.slice(0, 80), b: b.slice(0, 80), o })}: ${err}`); };
for (let i = 0; i < 150; i++) { const a = rtext(ri(14), WORDS), b = rtext(ri(14), WORDS); prop(a, b, ri(4) === 0 ? { context: ri(4) } : {}, "aleatório-curto"); }
for (let i = 0; i < 250; i++) { const a = rtext(5 + ri(60), WORDS.slice(0, 8).concat(Array.from({ length: 30 }, (_, k) => "u" + k))); const b = mutate(a); prop(a, b, ri(3) === 0 ? { context: ri(5), aName: "x/y.js", bName: "x/y.js" } : {}, "mutação"); }
for (let i = 0; i < 20; i++) { const a = rtext(300 + ri(300), Array.from({ length: 40 }, (_, k) => "w" + k)); prop(a, mutate(a), {}, "longo"); }
for (let i = 0; i < 40; i++) { const a = L(8 + ri(20)), b = ri(2) ? mutate(a) : a.slice(0, a.length - 1 - ri(3)); prop(a, b, {}, "sem-newline-final"); }
check("tempo: 1500 linhas", () => { const t = Date.now(); const a = L(1500), b = mutate(a); const o = call(a, b, {}); assert.equal(validate(a, b, o, 3, "a", "b"), null); assert.ok(Date.now() - t < 8000, "lento demais"); });

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
