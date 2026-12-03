// Diff mínimo (Myers O(ND)) por linhas, com patch, invert e hunks.

/**
 * Script mínimo entre a e b (Myers). Aparar prefixo/sufixo comuns reduz o trabalho.
 * Tempo O((n+m)·D), memória O(D²) para o traço (D = número de inserções + deleções).
 */
export function diff(a, b) {
  const n = a.length, m = b.length;

  let pre = 0;
  while (pre < n && pre < m && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;

  const ops = [];
  for (let i = 0; i < pre; i++) ops.push({ type: 'equal', line: a[i] });
  const mid = myers(a, pre, n - suf, b, pre, m - suf);
  for (const op of mid) ops.push(op);
  for (let i = n - suf; i < n; i++) ops.push({ type: 'equal', line: a[i] });
  return ops;
}

function myers(a, a0, a1, b, b0, b1) {
  const N = a1 - a0, M = b1 - b0;
  const max = N + M;
  if (max === 0) return [];

  const off = max + 1;
  const V = new Int32Array(2 * max + 3);
  const trace = [];
  V[off + 1] = 0;

  for (let d = 0; d <= max; d++) {
    // Snapshot de V (faixa k ∈ [-d, d]) no início da iteração d.
    trace.push(V.slice(off - d, off + d + 1));
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && V[off + k - 1] < V[off + k + 1])) {
        x = V[off + k + 1]; // desce: inserção de b
      } else {
        x = V[off + k - 1] + 1; // direita: deleção de a
      }
      let y = x - k;
      while (x < N && y < M && a[a0 + x] === b[b0 + y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) return backtrack(a, a0, b, b0, trace, d, N, M);
    }
  }
  throw new Error('diff: fim inesperado');
}

function backtrack(a, a0, b, b0, trace, D, N, M) {
  const rev = [];
  let x = N, y = M;
  for (let d = D; d > 0; d--) {
    const snap = trace[d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && snap[k - 1 + d] < snap[k + 1 + d])) prevK = k + 1;
    else prevK = k - 1;
    const prevX = snap[prevK + d];
    const prevY = prevX - prevK;
    const midX = prevK === k + 1 ? prevX : prevX + 1;
    const midY = prevK === k + 1 ? prevY + 1 : prevY;
    while (x > midX && y > midY) {
      rev.push({ type: 'equal', line: a[a0 + x - 1] });
      x--; y--;
    }
    if (prevK === k + 1) rev.push({ type: 'insert', line: b[b0 + prevY] });
    else rev.push({ type: 'delete', line: a[a0 + prevX] });
    x = prevX; y = prevY;
  }
  // d = 0: diagonal inicial, tudo igual.
  while (x > 0 && y > 0) {
    rev.push({ type: 'equal', line: a[a0 + x - 1] });
    x--; y--;
  }
  return rev.reverse();
}

/** Aplica o script a `a` e devolve `b`. Lança Error se não casar com `a`. */
export function patch(a, ops) {
  const out = [];
  let i = 0;
  for (const op of ops) {
    switch (op.type) {
      case 'equal':
        if (i >= a.length || a[i] !== op.line) throw new Error(`patch: equal não casa na linha ${i + 1} de a`);
        out.push(op.line); i++;
        break;
      case 'delete':
        if (i >= a.length || a[i] !== op.line) throw new Error(`patch: delete não casa na linha ${i + 1} de a`);
        i++;
        break;
      case 'insert':
        out.push(op.line);
        break;
      default:
        throw new Error(`patch: tipo de operação inválido: ${op.type}`);
    }
  }
  if (i !== a.length) throw new Error(`patch: operações consomem ${i} de ${a.length} linhas de a`);
  return out;
}

/** Troca delete por insert e vice-versa. */
export function invert(ops) {
  return ops.map(op => ({
    type: op.type === 'delete' ? 'insert' : op.type === 'insert' ? 'delete' : 'equal',
    line: op.line,
  }));
}

/**
 * Agrupa operações em hunks no estilo unificado. Dois grupos de alterações
 * entram no mesmo hunk quando há no máximo 2·context linhas iguais entre eles.
 */
export function hunks(ops, context = 3) {
  const changes = [];
  for (let i = 0; i < ops.length; i++) if (ops[i].type !== 'equal') changes.push(i);
  if (changes.length === 0) return [];

  // Contadores: quantas linhas de a/b foram consumidas antes da op i.
  const aBefore = new Array(ops.length + 1), bBefore = new Array(ops.length + 1);
  aBefore[0] = 0; bBefore[0] = 0;
  for (let i = 0; i < ops.length; i++) {
    const t = ops[i].type;
    aBefore[i + 1] = aBefore[i] + (t === 'insert' ? 0 : 1);
    bBefore[i + 1] = bBefore[i] + (t === 'delete' ? 0 : 1);
  }

  // Particiona as alterações em grupos.
  const groups = [];
  let first = changes[0], last = changes[0];
  for (let j = 1; j < changes.length; j++) {
    const c = changes[j];
    const gap = c - last - 1;
    if (gap <= 2 * context) {
      last = c;
    } else {
      groups.push([first, last]);
      first = c; last = c;
    }
  }
  groups.push([first, last]);

  return groups.map(([f, l]) => {
    const start = Math.max(0, f - context);
    const end = Math.min(ops.length - 1, l + context);
    const hops = ops.slice(start, end + 1);
    const aCount = aBefore[end + 1] - aBefore[start];
    const bCount = bBefore[end + 1] - bBefore[start];
    const aStart = aCount > 0 ? aBefore[start] + 1 : aBefore[start];
    const bStart = bCount > 0 ? bBefore[start] + 1 : bBefore[start];
    return { aStart, aCount, bStart, bCount, ops: hops };
  });
}
