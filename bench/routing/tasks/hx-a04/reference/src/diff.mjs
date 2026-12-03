function toks(s) {
  if (s === "") return [];
  const p = s.split("\n");
  const last = p.pop();
  const out = p.map((t) => ({ t, nl: true }));
  if (last !== "") out.push({ t: last, nl: false });
  return out;
}
const key = (x) => x.t + (x.nl ? "\n" : "");

function ops(A, B) {
  let s = 0;
  while (s < A.length && s < B.length && key(A[s]) === key(B[s])) s++;
  let ea = A.length, eb = B.length;
  while (ea > s && eb > s && key(A[ea - 1]) === key(B[eb - 1])) { ea--; eb--; }
  const a = A.slice(s, ea).map(key), b = B.slice(s, eb).map(key);
  const n = a.length, m = b.length, W = m + 1;
  const L = new Uint32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i * W + j] = a[i] === b[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
  const out = [];
  for (let i = 0; i < s; i++) out.push({ k: " ", x: A[i] });
  let i = 0, j = 0, dels = [], inss = [];
  const flush = () => { out.push(...dels, ...inss); dels = []; inss = []; };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { flush(); out.push({ k: " ", x: A[s + i] }); i++; j++; }
    else if (i < n && (j >= m || L[(i + 1) * W + j] >= L[i * W + j + 1])) { dels.push({ k: "-", x: A[s + i] }); i++; }
    else { inss.push({ k: "+", x: B[s + j] }); j++; }
  }
  flush();
  for (let q = ea; q < A.length; q++) out.push({ k: " ", x: A[q] });
  return out;
}

const rng = (s, n) => (n === 1 ? String(s) : `${s},${n}`);

export function unifiedDiff(a, b, { context = 3, aName = "a", bName = "b" } = {}) {
  if (a === b) return "";
  const all = ops(toks(a), toks(b));
  const idx = [];
  all.forEach((o, i) => { if (o.k !== " ") idx.push(i); });
  if (!idx.length) return "";
  const groups = [];
  for (const i of idx) {
    const g = groups[groups.length - 1];
    if (g && i - g.end - 1 <= 2 * context) g.end = i; else groups.push({ start: i, end: i });
  }
  let out = `--- ${aName}\n+++ ${bName}\n`;
  const aBefore = new Array(all.length + 1), bBefore = new Array(all.length + 1);
  let ca = 0, cb = 0;
  all.forEach((o, i) => { aBefore[i] = ca; bBefore[i] = cb; if (o.k !== "+") ca++; if (o.k !== "-") cb++; });
  for (const g of groups) {
    const lo = Math.max(0, g.start - context), hi = Math.min(all.length - 1, g.end + context);
    const seg = all.slice(lo, hi + 1);
    const na = seg.filter((o) => o.k !== "+").length, nb = seg.filter((o) => o.k !== "-").length;
    const sa = na === 0 ? aBefore[lo] : aBefore[lo] + 1, sb = nb === 0 ? bBefore[lo] : bBefore[lo] + 1;
    out += `@@ -${rng(sa, na)} +${rng(sb, nb)} @@\n`;
    for (const o of seg) {
      out += o.k + o.x.t + "\n";
      if (!o.x.nl) out += "\\ No newline at end of file\n";
    }
  }
  return out;
}
