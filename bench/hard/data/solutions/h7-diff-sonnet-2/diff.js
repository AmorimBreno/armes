export function diff(a, b) {
  const ids = new Map();
  const id = (s) => { let v = ids.get(s); if (v === undefined) { v = ids.size; ids.set(s, v); } return v; };
  const A = a.map(id), B = b.map(id);
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const n = A.length - pre - suf, m = B.length - pre - suf;
  const ops = [];
  for (let i = 0; i < pre; i++) ops.push({ type: 'equal', line: a[i] });
  const mid = [];
  if (n === 0) for (let j = 0; j < m; j++) mid.push({ type: 'insert', line: b[pre + j] });
  else if (m === 0) for (let i = 0; i < n; i++) mid.push({ type: 'delete', line: a[pre + i] });
  else {
    const off = n + m + 1;
    const v = new Int32Array(2 * off + 2);
    const trace = [];
    let found = false;
    for (let d = 0; d <= n + m && !found; d++) {
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x;
        if (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) x = v[off + k + 1];
        else x = v[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && A[pre + x] === B[pre + y]) { x++; y++; }
        v[off + k] = x;
        if (x >= n && y >= m) { found = true; break; }
      }
    }
    let x = n, y = m;
    const rev = [];
    for (let d = trace.length - 1; d >= 0; d--) {
      const t = trace[d]; // index of k: k + d + 1
      const g = (k) => t[k + d + 1];
      const k = x - y;
      let pk;
      if (k === -d || (k !== d && g(k - 1) < g(k + 1))) pk = k + 1; else pk = k - 1;
      if (d === 0) pk = 0;
      const px = d === 0 ? 0 : g(pk), py = px - pk;
      const sx = d === 0 ? 0 : (pk === k + 1 ? px : px + 1);
      while (x > sx && y > (sx - k)) { x--; y--; rev.push({ type: 'equal', line: a[pre + x] }); }
      if (d > 0) {
        if (pk === k + 1) { y--; rev.push({ type: 'insert', line: b[pre + y] }); }
        else { x--; rev.push({ type: 'delete', line: a[pre + x] }); }
      }
    }
    for (let i = rev.length - 1; i >= 0; i--) mid.push(rev[i]);
  }
  for (const o of mid) ops.push(o);
  for (let i = suf; i > 0; i--) ops.push({ type: 'equal', line: a[a.length - i] });
  return ops;
}

export function patch(a, ops) {
  const out = [];
  let i = 0;
  for (const op of ops) {
    if (op.type === 'insert') out.push(op.line);
    else if (op.type === 'equal' || op.type === 'delete') {
      if (i >= a.length || a[i] !== op.line) throw new Error('operação não casa com a');
      if (op.type === 'equal') out.push(op.line);
      i++;
    } else throw new Error('tipo inválido');
  }
  if (i !== a.length) throw new Error('a não consumido por completo');
  return out;
}

export function invert(ops) {
  return ops.map((o) => ({ type: o.type === 'delete' ? 'insert' : o.type === 'insert' ? 'delete' : o.type, line: o.line }));
}

export function hunks(ops, context = 3) {
  const changes = [];
  for (let i = 0; i < ops.length; i++) if (ops[i].type !== 'equal') changes.push(i);
  if (!changes.length) return [];
  const aPos = new Array(ops.length + 1), bPos = new Array(ops.length + 1);
  let ai = 0, bi = 0;
  for (let i = 0; i < ops.length; i++) {
    aPos[i] = ai; bPos[i] = bi;
    if (ops[i].type !== 'insert') ai++;
    if (ops[i].type !== 'delete') bi++;
  }
  const groups = [];
  let s = changes[0], e = changes[0];
  for (let c = 1; c < changes.length; c++) {
    const idx = changes[c];
    if (idx - e - 1 <= 2 * context) e = idx;
    else { groups.push([s, e]); s = e = idx; }
  }
  groups.push([s, e]);
  return groups.map(([gs, ge]) => {
    const start = Math.max(0, gs - context);
    const end = Math.min(ops.length, ge + 1 + context);
    const hops = ops.slice(start, end);
    let aCount = 0, bCount = 0;
    for (const o of hops) { if (o.type !== 'insert') aCount++; if (o.type !== 'delete') bCount++; }
    return {
      aStart: aCount ? aPos[start] + 1 : aPos[start],
      aCount,
      bStart: bCount ? bPos[start] + 1 : bPos[start],
      bCount,
      ops: hops,
    };
  });
}
