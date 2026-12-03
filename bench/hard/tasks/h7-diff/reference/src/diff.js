export function diff(a, b) {
  let pre = 0; while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0; while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf), B = b.slice(pre, b.length - suf);
  const out = [];
  for (let i = 0; i < pre; i++) out.push({ type: 'equal', line: a[i] });
  for (const o of myers(A, B)) out.push(o);
  for (let i = a.length - suf; i < a.length; i++) out.push({ type: 'equal', line: a[i] });
  return out;
}
function myers(A, B) {
  const N = A.length, M = B.length;
  if (!N && !M) return [];
  const max = N + M, off = max + 1, V = new Int32Array(2 * max + 3), trace = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(V.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = (k === -d || (k !== d && V[off + k - 1] < V[off + k + 1])) ? V[off + k + 1] : V[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) { found = d; break; }
    }
  }
  const res = []; let x = N, y = M;
  for (let d = found; d > 0; d--) {
    const v = trace[d], k = x - y, g = kk => v[kk + d + 1];
    const pk = (k === -d || (k !== d && g(k - 1) < g(k + 1))) ? k + 1 : k - 1;
    const px = g(pk), py = px - pk;
    const mx = pk === k + 1 ? px : px + 1, my = pk === k + 1 ? py + 1 : py;
    while (x > mx && y > my) { x--; y--; res.push({ type: 'equal', line: A[x] }); }
    if (pk === k + 1) { y--; res.push({ type: 'insert', line: B[y] }); } else { x--; res.push({ type: 'delete', line: A[x] }); }
  }
  while (x > 0 && y > 0) { x--; y--; res.push({ type: 'equal', line: A[x] }); }
  return res.reverse();
}
export function patch(a, ops) {
  const out = []; let i = 0;
  for (const o of ops) {
    if (o.type === 'insert') out.push(o.line);
    else { if (i >= a.length || a[i] !== o.line) throw new Error('patch não casa na linha ' + i); i++; if (o.type === 'equal') out.push(o.line); }
  }
  if (i !== a.length) throw new Error('patch não consumiu tudo');
  return out;
}
export const invert = ops => ops.map(o => ({ type: o.type === 'insert' ? 'delete' : o.type === 'delete' ? 'insert' : 'equal', line: o.line }));
export function hunks(ops, context = 3) {
  const idx = []; ops.forEach((o, i) => { if (o.type !== 'equal') idx.push(i); });
  if (!idx.length) return [];
  const groups = []; let s = idx[0], e = idx[0];
  for (let j = 1; j < idx.length; j++) { if (idx[j] - e - 1 <= 2 * context) e = idx[j]; else { groups.push([s, e]); s = e = idx[j]; } }
  groups.push([s, e]);
  // posição de cada op em a e b (0-based, antes da op)
  const ap = [], bp = []; let ai = 0, bi = 0;
  for (const o of ops) { ap.push(ai); bp.push(bi); if (o.type !== 'insert') ai++; if (o.type !== 'delete') bi++; }
  return groups.map(([s, e]) => {
    const from = Math.max(0, s - context), to = Math.min(ops.length - 1, e + context);
    const hops = ops.slice(from, to + 1);
    const aCount = hops.filter(o => o.type !== 'insert').length, bCount = hops.filter(o => o.type !== 'delete').length;
    return { aStart: aCount ? ap[from] + 1 : ap[from], aCount, bStart: bCount ? bp[from] + 1 : bp[from], bCount, ops: hops };
  });
}
