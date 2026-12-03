export function diff(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const ops = [];
  for (let i = 0; i < s; i++) ops.push({ type: 'equal', line: a[i] });
  const mid = myers(a.slice(s, ea), b.slice(s, eb));
  for (const o of mid) ops.push(o);
  for (let i = ea; i < a.length; i++) ops.push({ type: 'equal', line: a[i] });
  return ops;
}

function myers(a, b) {
  const n = a.length, m = b.length;
  const ids = new Map();
  const id = (x) => { let v = ids.get(x); if (v === undefined) { v = ids.size; ids.set(x, v); } return v; };
  const A = Int32Array.from(a, id), B = Int32Array.from(b, id);
  if (n === 0) return b.map((line) => ({ type: 'insert', line }));
  if (m === 0) return a.map((line) => ({ type: 'delete', line }));
  const max = n + m;
  const v = new Int32Array(2 * max + 3);
  const off = max + 1;
  const trace = [];
  let D = -1;
  for (let d = 0; d <= max && D < 0; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { D = d; break; }
    }
    const snap = new Int32Array(d + 1);
    for (let k = -d, i = 0; k <= d; k += 2, i++) snap[i] = v[off + k];
    trace.push(snap);
  }
  // backtrack; snapshot d indexed (k+d)/2
  const out = [];
  let x = n, y = m;
  for (let d = D; d > 0; d--) {
    const k = x - y;
    const p = trace[d - 1];
    const get = (kk) => p[(kk + d - 1) >> 1];
    let pk;
    if (k === -d || (k !== d && get(k - 1) < get(k + 1))) pk = k + 1; else pk = k - 1;
    const px = get(pk), py = px - pk;
    const down = pk === k + 1;
    const mx = down ? px : px + 1, my = down ? py + 1 : py;
    while (x > mx && y > my) { x--; y--; out.push({ type: 'equal', line: a[x] }); }
    if (down) { y--; out.push({ type: 'insert', line: b[y] }); }
    else { x--; out.push({ type: 'delete', line: a[x] }); }
  }
  while (x > 0 && y > 0) { x--; y--; out.push({ type: 'equal', line: a[x] }); }
  return out.reverse();
}

export function patch(a, ops) {
  const r = [];
  let i = 0;
  for (const o of ops) {
    if (o.type === 'insert') { r.push(o.line); continue; }
    if (o.type !== 'equal' && o.type !== 'delete') throw new Error('operação inválida');
    if (i >= a.length) throw new Error('a consumido a mais');
    if (a[i] !== o.line) throw new Error('linha não confere');
    if (o.type === 'equal') r.push(o.line);
    i++;
  }
  if (i !== a.length) throw new Error('a consumido a menos');
  return r;
}

export function invert(ops) {
  return ops.map((o) => o.type === 'equal' ? { ...o }
    : { type: o.type === 'delete' ? 'insert' : 'delete', line: o.line });
}

export function hunks(ops, context = 3) {
  const idx = [];
  ops.forEach((o, i) => { if (o.type !== 'equal') idx.push(i); });
  if (!idx.length) return [];
  const groups = [];
  let gs = idx[0], ge = idx[0];
  for (let j = 1; j < idx.length; j++) {
    if (idx[j] - ge - 1 <= 2 * context) ge = idx[j];
    else { groups.push([gs, ge]); gs = ge = idx[j]; }
  }
  groups.push([gs, ge]);
  const pa = [0], pb = [0];
  for (const o of ops) {
    pa.push(pa.at(-1) + (o.type !== 'insert' ? 1 : 0));
    pb.push(pb.at(-1) + (o.type !== 'delete' ? 1 : 0));
  }
  return groups.map(([f, l]) => {
    const s = Math.max(0, f - context), e = Math.min(ops.length, l + 1 + context);
    const aCount = pa[e] - pa[s], bCount = pb[e] - pb[s];
    return {
      aStart: aCount === 0 ? pa[s] : pa[s] + 1,
      aCount,
      bStart: bCount === 0 ? pb[s] : pb[s] + 1,
      bCount,
      ops: ops.slice(s, e),
    };
  });
}
