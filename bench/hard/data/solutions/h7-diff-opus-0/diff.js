// Diff mínimo de linhas (Myers O((N+M)·D), espaço linear), patch, invert e hunks.

export function diff(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) throw new TypeError('diff espera dois arrays');
  // Mapeia linhas para inteiros para comparar rápido.
  const ids = new Map();
  const toIds = (arr) => {
    const out = new Int32Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      let id = ids.get(arr[i]);
      if (id === undefined) { id = ids.size; ids.set(arr[i], id); }
      out[i] = id;
    }
    return out;
  };
  const A = toIds(a), B = toIds(b);
  const N = A.length, M = B.length;
  const size = 2 * (N + M) + 4;
  const off = N + M + 2;
  const Vf = new Int32Array(size);
  const Vb = new Int32Array(size);
  const ops = [];

  const emit = (aLo, aHi, bLo, bHi) => {
    for (let i = aLo; i < aHi; i++) ops.push({ type: 'delete', line: a[i] });
    for (let j = bLo; j < bHi; j++) ops.push({ type: 'insert', line: b[j] });
  };

  // Encontra um ponto (x, y) num caminho ótimo; devolve [x, y] em coordenadas absolutas.
  const midpoint = (aLo, aHi, bLo, bHi) => {
    const n = aHi - aLo, m = bHi - bLo;
    const delta = n - m;
    const odd = (delta & 1) !== 0;
    const maxD = (n + m + 1) >> 1;
    Vf[off + 1] = 0;
    Vb[off + delta + 1] = n + 1;
    for (let d = 0; d <= maxD; d++) {
      // Avanço.
      for (let k = -d; k <= d; k += 2) {
        let x;
        if (k === -d || (k !== d && Vf[off + k - 1] < Vf[off + k + 1])) x = Vf[off + k + 1];
        else x = Vf[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && A[aLo + x] === B[bLo + y]) { x++; y++; }
        Vf[off + k] = x;
        if (odd && k >= delta - (d - 1) && k <= delta + (d - 1) && x >= Vb[off + k]) {
          return [aLo + x, bLo + x - k];
        }
      }
      // Retrocesso (diagonais centradas em delta).
      for (let j = -d; j <= d; j += 2) {
        const k = delta + j;
        let x;
        if (j === -d || (j !== d && Vb[off + k + 1] - 1 <= Vb[off + k - 1])) x = Vb[off + k + 1] - 1;
        else x = Vb[off + k - 1];
        let y = x - k;
        while (x > 0 && y > 0 && A[aLo + x - 1] === B[bLo + y - 1]) { x--; y--; }
        Vb[off + k] = x;
        if (!odd && k >= -d && k <= d && Vf[off + k] >= x) {
          return [aLo + x, bLo + x - k];
        }
      }
    }
    throw new Error('diff: ponto médio não encontrado');
  };

  const rec = (aLo, aHi, bLo, bHi) => {
    // Prefixo comum.
    let pre = 0;
    while (aLo + pre < aHi && bLo + pre < bHi && A[aLo + pre] === B[bLo + pre]) pre++;
    for (let i = 0; i < pre; i++) ops.push({ type: 'equal', line: a[aLo + i] });
    aLo += pre; bLo += pre;
    // Sufixo comum.
    let suf = 0;
    while (aHi - suf > aLo && bHi - suf > bLo && A[aHi - suf - 1] === B[bHi - suf - 1]) suf++;
    const aEnd = aHi - suf, bEnd = bHi - suf;
    if (aLo === aEnd || bLo === bEnd) {
      emit(aLo, aEnd, bLo, bEnd);
    } else {
      const [x, y] = midpoint(aLo, aEnd, bLo, bEnd);
      rec(aLo, x, bLo, y);
      rec(x, aEnd, y, bEnd);
    }
    for (let i = aEnd; i < aHi; i++) ops.push({ type: 'equal', line: a[i] });
  };

  rec(0, N, 0, M);
  return ops;
}

export function patch(a, ops) {
  if (!Array.isArray(a) || !Array.isArray(ops)) throw new TypeError('patch espera arrays');
  const out = [];
  let i = 0;
  for (const op of ops) {
    if (!op || typeof op !== 'object') throw new Error('operação inválida');
    switch (op.type) {
      case 'equal':
        if (i >= a.length || a[i] !== op.line) throw new Error(`equal não casa na linha ${i + 1}`);
        out.push(a[i]); i++;
        break;
      case 'delete':
        if (i >= a.length || a[i] !== op.line) throw new Error(`delete não casa na linha ${i + 1}`);
        i++;
        break;
      case 'insert':
        out.push(op.line);
        break;
      default:
        throw new Error(`tipo de operação inválido: ${op.type}`);
    }
  }
  if (i !== a.length) throw new Error('operações não consomem todo o array de origem');
  return out;
}

export function invert(ops) {
  return ops.map((op) => {
    if (op.type === 'delete') return { type: 'insert', line: op.line };
    if (op.type === 'insert') return { type: 'delete', line: op.line };
    return { type: op.type, line: op.line };
  });
}

export function hunks(ops, context = 3) {
  if (!Number.isInteger(context) || context < 0) throw new RangeError('context inválido');
  const n = ops.length;
  // Posições (0-based) em a e b antes de cada operação.
  const aPos = new Array(n + 1), bPos = new Array(n + 1);
  aPos[0] = 0; bPos[0] = 0;
  for (let i = 0; i < n; i++) {
    const t = ops[i].type;
    aPos[i + 1] = aPos[i] + (t !== 'insert' ? 1 : 0);
    bPos[i + 1] = bPos[i] + (t !== 'delete' ? 1 : 0);
  }
  // Grupos de alterações [ini, fim) mesclados.
  const groups = [];
  let i = 0;
  while (i < n) {
    if (ops[i].type === 'equal') { i++; continue; }
    let j = i;
    while (j < n && ops[j].type !== 'equal') j++;
    const last = groups[groups.length - 1];
    if (last && i - last[1] <= 2 * context) last[1] = j;
    else groups.push([i, j]);
    i = j;
  }
  return groups.map(([s, e]) => {
    const start = Math.max(0, s - context);
    const end = Math.min(n, e + context);
    const hOps = ops.slice(start, end).map((o) => ({ type: o.type, line: o.line }));
    const aCount = aPos[end] - aPos[start];
    const bCount = bPos[end] - bPos[start];
    return {
      aStart: aCount > 0 ? aPos[start] + 1 : aPos[start],
      aCount,
      bStart: bCount > 0 ? bPos[start] + 1 : bPos[start],
      bCount,
      ops: hOps,
    };
  });
}
