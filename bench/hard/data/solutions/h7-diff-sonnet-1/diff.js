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
  if (n === 0) return b.map(line => ({ type: 'insert', line }));
  if (m === 0) return a.map(line => ({ type: 'delete', line }));
  const max = n + m, off = max + 1;
  let v = new Int32Array(2 * max + 3);
  const trace = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2)); // state before round d
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) x = v[off + k + 1];
      else x = v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { found = d; break; }
    }
  }
  const res = [];
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const t = trace[d]; // v before round d, index k -> t[k + d + 1]
    const k = x - y;
    const get = kk => t[kk + d + 1];
    let pk;
    if (k === -d || (k !== d && get(k - 1) < get(k + 1))) pk = k + 1; else pk = k - 1;
    const px = get(pk), py = px - pk;
    const mx = pk === k + 1 ? px : px + 1;
    while (x > mx) { x--; y--; res.push({ type: 'equal', line: a[x] }); }
    if (pk === k + 1) { y--; res.push({ type: 'insert', line: b[y] }); }
    else { x--; res.push({ type: 'delete', line: a[x] }); }
  }
  while (x > 0 && y > 0) { x--; y--; res.push({ type: 'equal', line: a[x] }); }
  return res.reverse();
}

export function patch(a, ops) {
  const out = [];
  let i = 0;
  for (const { type, line } of ops) {
    if (type === 'insert') { out.push(line); continue; }
    if (type !== 'equal' && type !== 'delete') throw new Error('operação inválida');
    if (i >= a.length) throw new Error('a consumido a mais');
    if (a[i] !== line) throw new Error('linha não confere');
    if (type === 'equal') out.push(line);
    i++;
  }
  if (i !== a.length) throw new Error('a consumido a menos');
  return out;
}

export function invert(ops) {
  return ops.map(({ type, line }) => ({
    type: type === 'delete' ? 'insert' : type === 'insert' ? 'delete' : type, line,
  }));
}

export function hunks(ops, context = 3) {
  const changes = [];
  ops.forEach((o, i) => { if (o.type !== 'equal') changes.push(i); });
  if (!changes.length) return [];
  const groups = [];
  let gs = changes[0], ge = changes[0];
  for (let c = 1; c < changes.length; c++) {
    const i = changes[c];
    if (i - ge - 1 <= 2 * context) ge = i;
    else { groups.push([gs, ge]); gs = ge = i; }
  }
  groups.push([gs, ge]);
  // prefix positions
  const aPos = new Int32Array(ops.length + 1), bPos = new Int32Array(ops.length + 1);
  for (let i = 0; i < ops.length; i++) {
    aPos[i + 1] = aPos[i] + (ops[i].type !== 'insert' ? 1 : 0);
    bPos[i + 1] = bPos[i] + (ops[i].type !== 'delete' ? 1 : 0);
  }
  return groups.map(([s, e]) => {
    const from = Math.max(0, s - context), to = Math.min(ops.length, e + 1 + context);
    const aCount = aPos[to] - aPos[from], bCount = bPos[to] - bPos[from];
    return {
      aStart: aCount ? aPos[from] + 1 : aPos[from],
      aCount,
      bStart: bCount ? bPos[from] + 1 : bPos[from],
      bCount,
      ops: ops.slice(from, to),
    };
  });
}
