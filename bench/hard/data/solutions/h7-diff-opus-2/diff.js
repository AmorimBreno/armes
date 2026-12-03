// Diff mínimo de linhas (Myers O(ND)), patch, invert e hunks no estilo unificado.

function myers(A, B) {
  // A, B: Int32Array. Devolve lista de ops com índices (sem prefixo/sufixo comum).
  const n = A.length, m = B.length;
  const max = n + m;
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = [];
  let found = -1;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2)); // snapshot antes do passo d (índices -d-1..d+1)
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) x = v[off + k + 1];
      else x = v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { found = d; break outer; }
    }
  }
  // Backtrack
  const out = [];
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const snap = trace[d]; // valores após passo d-1; índice local = k + d + 1
    const get = (k) => snap[k + d + 1];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && get(k - 1) < get(k + 1))) prevK = k + 1;
    else prevK = k - 1;
    const prevX = get(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { x--; y--; out.push(0, x, y); }
    if (prevK === k + 1) { y--; out.push(2, x, y); } // insert B[y]
    else { x--; out.push(1, x, y); } // delete A[x]
  }
  while (x > 0 && y > 0) { x--; y--; out.push(0, x, y); }
  return out; // em ordem reversa, triplas (tipo, i, j)
}

export function diff(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) throw new TypeError('diff espera arrays');
  const ops = [];
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre &&
         a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  for (let i = 0; i < pre; i++) ops.push({ type: 'equal', line: a[i] });
  const aEnd = a.length - suf, bEnd = b.length - suf;
  const n = aEnd - pre, m = bEnd - pre;
  if (n === 0) {
    for (let j = pre; j < bEnd; j++) ops.push({ type: 'insert', line: b[j] });
  } else if (m === 0) {
    for (let i = pre; i < aEnd; i++) ops.push({ type: 'delete', line: a[i] });
  } else {
    const ids = new Map();
    const id = (s) => { let r = ids.get(s); if (r === undefined) { r = ids.size; ids.set(s, r); } return r; };
    const A = new Int32Array(n), B = new Int32Array(m);
    for (let i = 0; i < n; i++) A[i] = id(a[pre + i]);
    for (let j = 0; j < m; j++) B[j] = id(b[pre + j]);
    const r = myers(A, B);
    for (let p = r.length - 3; p >= 0; p -= 3) {
      const t = r[p], i = r[p + 1], j = r[p + 2];
      if (t === 0) ops.push({ type: 'equal', line: a[pre + i] });
      else if (t === 1) ops.push({ type: 'delete', line: a[pre + i] });
      else ops.push({ type: 'insert', line: b[pre + j] });
    }
  }
  for (let i = aEnd; i < a.length; i++) ops.push({ type: 'equal', line: a[i] });
  return ops;
}

export function patch(a, ops) {
  if (!Array.isArray(a) || !Array.isArray(ops)) throw new Error('patch espera arrays');
  const out = [];
  let i = 0;
  for (const op of ops) {
    if (!op || typeof op !== 'object') throw new Error('operação inválida');
    if (op.type === 'equal' || op.type === 'delete') {
      if (i >= a.length) throw new Error(`operação ${op.type} além do fim de a`);
      if (a[i] !== op.line) throw new Error(`linha ${i + 1} não confere`);
      if (op.type === 'equal') out.push(a[i]);
      i++;
    } else if (op.type === 'insert') {
      out.push(op.line);
    } else {
      throw new Error(`tipo de operação inválido: ${op.type}`);
    }
  }
  if (i !== a.length) throw new Error('operações não consomem todo o a');
  return out;
}

export function invert(ops) {
  return ops.map((op) => ({
    type: op.type === 'delete' ? 'insert' : op.type === 'insert' ? 'delete' : op.type,
    line: op.line,
  }));
}

export function hunks(ops, context = 3) {
  if (!Number.isInteger(context) || context < 0) throw new Error('context inválido');
  const n = ops.length;
  // posições (antes de cada op) em a e b
  const ai = new Array(n + 1), bi = new Array(n + 1);
  ai[0] = 0; bi[0] = 0;
  for (let p = 0; p < n; p++) {
    const t = ops[p].type;
    ai[p + 1] = ai[p] + (t !== 'insert' ? 1 : 0);
    bi[p + 1] = bi[p] + (t !== 'delete' ? 1 : 0);
  }
  // grupos de alterações: [início, fim) em índices de ops
  const groups = [];
  let p = 0;
  while (p < n) {
    if (ops[p].type === 'equal') { p++; continue; }
    const s = p;
    while (p < n && ops[p].type !== 'equal') p++;
    groups.push([s, p]);
  }
  if (!groups.length) return [];
  const result = [];
  let g = 0;
  while (g < groups.length) {
    let first = g, last = g;
    while (last + 1 < groups.length && groups[last + 1][0] - groups[last][1] <= 2 * context) last++;
    let start = groups[first][0], end = groups[last][1];
    let cs = 0; while (cs < context && start - 1 >= 0 && ops[start - 1].type === 'equal') { start--; cs++; }
    let ce = 0; while (ce < context && end < n && ops[end].type === 'equal') { end++; ce++; }
    const aCount = ai[end] - ai[start], bCount = bi[end] - bi[start];
    result.push({
      aStart: aCount === 0 ? ai[start] : ai[start] + 1,
      aCount,
      bStart: bCount === 0 ? bi[start] : bi[start] + 1,
      bCount,
      ops: ops.slice(start, end),
    });
    g = last + 1;
  }
  return result;
}
