// Diff por linhas baseado no algoritmo O(ND) de Myers (script mínimo de inserções/remoções).
// Memória: guarda um snapshot do vetor V por passo d (O(D²) no total), sem tabela O(n·m).

/**
 * Calcula um script mínimo de edição entre `a` e `b`.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {{type: 'equal'|'delete'|'insert', line: string}[]}
 */
export function diff(a, b) {
  const N = a.length;
  const M = b.length;
  const MAX = N + M;
  if (MAX === 0) return [];

  const off = MAX + 1;
  const v = new Int32Array(2 * MAX + 3);
  const trace = []; // trace[d] = snapshot de V antes do passo d, índices k em [-d-1, d+1]
  let found = -1;

  for (let d = 0; d <= MAX && found < 0; d++) {
    const snap = new Int32Array(2 * d + 3);
    for (let k = -d - 1; k <= d + 1; k++) snap[k + d + 1] = v[off + k];
    trace.push(snap);

    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) {
        x = v[off + k + 1]; // desce: inserção de b
      } else {
        x = v[off + k - 1] + 1; // direita: remoção de a
      }
      let y = x - k;
      while (x < N && y < M && a[x] === b[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= N && y >= M) { found = d; break; }
    }
  }

  // Retrocesso.
  const out = [];
  let x = N;
  let y = M;
  for (let d = found; d >= 1; d--) {
    const snap = trace[d];
    const k = x - y;
    const at = (kk) => snap[kk + d + 1];
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    const midX = down ? prevX : prevX + 1;
    const midY = down ? prevY + 1 : prevY;

    while (x > midX && y > midY) {
      out.push({ type: 'equal', line: a[x - 1] });
      x--; y--;
    }
    if (down) {
      out.push({ type: 'insert', line: b[y - 1] });
      y--;
    } else {
      out.push({ type: 'delete', line: a[x - 1] });
      x--;
    }
  }
  while (x > 0 && y > 0) {
    out.push({ type: 'equal', line: a[x - 1] });
    x--; y--;
  }

  return out.reverse();
}

/**
 * Aplica o script `ops` a `a` e devolve `b`. Lança Error se não casar com `a`.
 * @param {string[]} a
 * @param {{type: string, line: string}[]} ops
 * @returns {string[]}
 */
export function patch(a, ops) {
  const result = [];
  let ia = 0;
  for (const op of ops) {
    switch (op.type) {
      case 'equal':
        if (ia >= a.length || a[ia] !== op.line) {
          throw new Error(`patch: 'equal' não casa com a linha ${ia + 1} de a`);
        }
        result.push(a[ia]);
        ia++;
        break;
      case 'delete':
        if (ia >= a.length || a[ia] !== op.line) {
          throw new Error(`patch: 'delete' não casa com a linha ${ia + 1} de a`);
        }
        ia++;
        break;
      case 'insert':
        result.push(op.line);
        break;
      default:
        throw new Error(`patch: tipo de operação inválido: ${op.type}`);
    }
  }
  if (ia !== a.length) {
    throw new Error(`patch: operações consumem ${ia} linhas de a, mas a tem ${a.length}`);
  }
  return result;
}

/**
 * Inverte o script: delete <-> insert.
 * @param {{type: string, line: string}[]} ops
 */
export function invert(ops) {
  return ops.map(op => ({
    type: op.type === 'delete' ? 'insert' : op.type === 'insert' ? 'delete' : op.type,
    line: op.line,
  }));
}

/**
 * Agrupa operações em hunks no estilo do diff unificado.
 * @param {{type: string, line: string}[]} ops
 * @param {number} [context=3]
 * @returns {{aStart: number, aCount: number, bStart: number, bCount: number, ops: object[]}[]}
 */
export function hunks(ops, context = 3) {
  const n = ops.length;
  const aBefore = new Array(n);
  const bBefore = new Array(n);
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    aBefore[i] = a;
    bBefore[i] = b;
    if (ops[i].type !== 'insert') a++;
    if (ops[i].type !== 'delete') b++;
  }

  const changes = [];
  for (let i = 0; i < n; i++) if (ops[i].type !== 'equal') changes.push(i);
  if (changes.length === 0) return [];

  // Agrupa alterações cujo trecho de linhas iguais entre elas tem no máximo 2*context.
  const groups = [];
  let first = changes[0];
  let last = changes[0];
  for (let j = 1; j < changes.length; j++) {
    const c = changes[j];
    const gap = c - last - 1; // todas as ops entre `last` e `c` são 'equal'
    if (gap <= 2 * context) {
      last = c;
    } else {
      groups.push([first, last]);
      first = c;
      last = c;
    }
  }
  groups.push([first, last]);

  return groups.map(([f, l]) => {
    const s = Math.max(0, f - context);
    const e = Math.min(n - 1, l + context);
    const slice = ops.slice(s, e + 1);
    let aCount = 0;
    let bCount = 0;
    for (const op of slice) {
      if (op.type !== 'insert') aCount++;
      if (op.type !== 'delete') bCount++;
    }
    return {
      aStart: aCount > 0 ? aBefore[s] + 1 : aBefore[s],
      aCount,
      bStart: bCount > 0 ? bBefore[s] + 1 : bBefore[s],
      bCount,
      ops: slice,
    };
  });
}
