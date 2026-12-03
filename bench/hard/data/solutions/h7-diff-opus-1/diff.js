// Diff mínimo de linhas (Myers O((N+M)·D), espaço linear via "middle snake").

function bisect(A, aLo, aHi, B, bLo, bHi) {
  const n = aHi - aLo, m = bHi - bLo;
  const maxD = Math.ceil((n + m) / 2);
  const off = maxD, len = 2 * maxD + 2;
  const v1 = new Int32Array(len).fill(-1);
  const v2 = new Int32Array(len).fill(-1);
  v1[off + 1] = 0;
  v2[off + 1] = 0;
  const delta = n - m;
  const front = (delta & 1) !== 0;
  let k1s = 0, k1e = 0, k2s = 0, k2e = 0;
  for (let d = 0; d < maxD; d++) {
    for (let k1 = -d + k1s; k1 <= d - k1e; k1 += 2) {
      const o = off + k1;
      let x1 = (k1 === -d || (k1 !== d && v1[o - 1] < v1[o + 1])) ? v1[o + 1] : v1[o - 1] + 1;
      let y1 = x1 - k1;
      while (x1 < n && y1 < m && A[aLo + x1] === B[bLo + y1]) { x1++; y1++; }
      v1[o] = x1;
      if (x1 > n) k1e += 2;
      else if (y1 > m) k1s += 2;
      else if (front) {
        const o2 = off + delta - k1;
        if (o2 >= 0 && o2 < len && v2[o2] !== -1 && x1 >= n - v2[o2]) return [x1, y1];
      }
    }
    for (let k2 = -d + k2s; k2 <= d - k2e; k2 += 2) {
      const o = off + k2;
      let x2 = (k2 === -d || (k2 !== d && v2[o - 1] < v2[o + 1])) ? v2[o + 1] : v2[o - 1] + 1;
      let y2 = x2 - k2;
      while (x2 < n && y2 < m && A[aHi - 1 - x2] === B[bHi - 1 - y2]) { x2++; y2++; }
      v2[o] = x2;
      if (x2 > n) k2e += 2;
      else if (y2 > m) k2s += 2;
      else if (!front) {
        const o1 = off + delta - k2;
        if (o1 >= 0 && o1 < len && v1[o1] !== -1) {
          const x1 = v1[o1], y1 = x1 - (o1 - off);
          if (x1 >= n - x2) return [x1, y1];
        }
      }
    }
  }
  return null; // não deve ocorrer
}

export function diff(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) throw new TypeError('diff espera arrays');
  // Mapeia linhas para inteiros para comparação rápida.
  const ids = new Map();
  const toId = (s) => { let v = ids.get(s); if (v === undefined) { v = ids.size; ids.set(s, v); } return v; };
  const A = Int32Array.from(a, toId), B = Int32Array.from(b, toId);
  const ops = [];
  const rec = (aLo, aHi, bLo, bHi) => {
    while (aLo < aHi && bLo < bHi && A[aLo] === B[bLo]) { ops.push({ type: 'equal', line: a[aLo] }); aLo++; bLo++; }
    let sa = aHi, sb = bHi;
    while (sa > aLo && sb > bLo && A[sa - 1] === B[sb - 1]) { sa--; sb--; }
    if (aLo === sa) for (let j = bLo; j < sb; j++) ops.push({ type: 'insert', line: b[j] });
    else if (bLo === sb) for (let i = aLo; i < sa; i++) ops.push({ type: 'delete', line: a[i] });
    else {
      const r = bisect(A, aLo, sa, B, bLo, sb);
      if (!r) {
        for (let i = aLo; i < sa; i++) ops.push({ type: 'delete', line: a[i] });
        for (let j = bLo; j < sb; j++) ops.push({ type: 'insert', line: b[j] });
      } else {
        rec(aLo, aLo + r[0], bLo, bLo + r[1]);
        rec(aLo + r[0], sa, bLo + r[1], sb);
      }
    }
    for (let i = sa; i < aHi; i++) ops.push({ type: 'equal', line: a[i] });
  };
  rec(0, a.length, 0, b.length);
  return ops;
}

export function patch(a, ops) {
  const out = [];
  let i = 0;
  for (const op of ops) {
    if (op.type === 'equal' || op.type === 'delete') {
      if (i >= a.length) throw new Error(`patch: operação ${op.type} além do fim de a`);
      if (a[i] !== op.line) throw new Error(`patch: linha ${i + 1} não confere`);
      if (op.type === 'equal') out.push(a[i]);
      i++;
    } else if (op.type === 'insert') {
      out.push(op.line);
    } else {
      throw new Error(`patch: tipo de operação inválido: ${op.type}`);
    }
  }
  if (i !== a.length) throw new Error('patch: operações não consomem todo o a');
  return out;
}

export function invert(ops) {
  return ops.map((op) => ({
    type: op.type === 'delete' ? 'insert' : op.type === 'insert' ? 'delete' : op.type,
    line: op.line,
  }));
}

export function hunks(ops, context = 3) {
  const c = Math.max(0, context | 0);
  const n = ops.length;
  // Posições (quantas linhas de a/b antes de cada op).
  const aPos = new Array(n + 1), bPos = new Array(n + 1);
  let ai = 0, bi = 0;
  const changes = [];
  for (let k = 0; k < n; k++) {
    aPos[k] = ai; bPos[k] = bi;
    const t = ops[k].type;
    if (t !== 'insert') ai++;
    if (t !== 'delete') bi++;
    if (t !== 'equal') changes.push(k);
  }
  aPos[n] = ai; bPos[n] = bi;
  if (changes.length === 0) return [];
  const groups = [];
  let gs = changes[0], ge = changes[0];
  for (let x = 1; x < changes.length; x++) {
    const k = changes[x];
    if (k - ge - 1 > 2 * c) { groups.push([gs, ge]); gs = k; }
    ge = k;
  }
  groups.push([gs, ge]);
  return groups.map(([s, e]) => {
    const start = Math.max(0, s - c), end = Math.min(n, e + 1 + c); // [start, end)
    const aCount = aPos[end] - aPos[start], bCount = bPos[end] - bPos[start];
    return {
      aStart: aCount ? aPos[start] + 1 : aPos[start],
      aCount,
      bStart: bCount ? bPos[start] + 1 : bPos[start],
      bCount,
      ops: ops.slice(start, end),
    };
  });
}
