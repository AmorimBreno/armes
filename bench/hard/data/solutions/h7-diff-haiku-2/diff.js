// Diff de linhas: Myers O((N+M)·D) com script mínimo, patch, invert e hunks no estilo unificado.

/**
 * Script mínimo de edição (Myers, 1986), com trilha de V por d para recuperar o caminho.
 * Memória O(D²) no pior caso; para arquivos com poucas alterações, é quase linear.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {{type: 'equal'|'delete'|'insert', line: string}[]}
 */
export function diff(a, b) {
  const N = a.length;
  const M = b.length;
  const max = N + M;
  if (max === 0) return [];

  const off = max + 1;
  const V = new Int32Array(2 * max + 3);
  const trace = []; // trace[d] = cópia de V para k ∈ [-d, d], após a iteração d
  let D = -1;

  outer:
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && V[off + k - 1] < V[off + k + 1])) {
        x = V[off + k + 1]; // desce: insert de b
      } else {
        x = V[off + k - 1] + 1; // direita: delete de a
      }
      let y = x - k;
      while (x < N && y < M && a[x] === b[y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) {
        D = d;
        trace.push(V.slice(off - d, off + d + 1));
        break outer;
      }
    }
    trace.push(V.slice(off - d, off + d + 1));
  }

  // Retrocesso: monta as operações do fim para o início.
  const rev = [];
  const prevV = (d, k) => trace[d][k + d]; // trace[d] cobre k ∈ [-d, d]
  let x = N;
  let y = M;
  for (let d = D; d >= 1; d--) {
    const k = x - y;
    const down = k === -d || (k !== d && prevV(d - 1, k - 1) < prevV(d - 1, k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = prevV(d - 1, prevK);
    const prevY = prevX - prevK;
    const midX = down ? prevX : prevX + 1;
    const midY = down ? prevY + 1 : prevY;
    while (x > midX && y > midY) {
      rev.push({ type: 'equal', line: a[x - 1] });
      x--; y--;
    }
    if (down) rev.push({ type: 'insert', line: b[prevY] });
    else rev.push({ type: 'delete', line: a[prevX] });
    x = prevX;
    y = prevY;
  }
  // d = 0: serpente inicial.
  while (x > 0 && y > 0) {
    rev.push({ type: 'equal', line: a[x - 1] });
    x--; y--;
  }

  rev.reverse();
  return rev;
}

/**
 * Aplica o script a `a` e devolve `b`. Lança Error se o script não casa com `a`.
 * @param {string[]} a
 * @param {{type: string, line: string}[]} ops
 * @returns {string[]}
 */
export function patch(a, ops) {
  const out = [];
  let ai = 0;
  for (const op of ops) {
    switch (op.type) {
      case 'equal':
        if (ai >= a.length) throw new Error(`patch: 'equal' além do fim de a (linha ${ai + 1})`);
        if (a[ai] !== op.line) throw new Error(`patch: 'equal' não casa em a[${ai}]`);
        out.push(op.line);
        ai++;
        break;
      case 'delete':
        if (ai >= a.length) throw new Error(`patch: 'delete' além do fim de a (linha ${ai + 1})`);
        if (a[ai] !== op.line) throw new Error(`patch: 'delete' não casa em a[${ai}]`);
        ai++;
        break;
      case 'insert':
        out.push(op.line);
        break;
      default:
        throw new Error(`patch: tipo de operação desconhecido: ${op.type}`);
    }
  }
  if (ai !== a.length) throw new Error(`patch: sobraram ${a.length - ai} linhas de a sem consumir`);
  return out;
}

/**
 * Inverte o script: delete ↔ insert.
 * @param {{type: string, line: string}[]} ops
 */
export function invert(ops) {
  return ops.map(op => ({
    type: op.type === 'delete' ? 'insert' : op.type === 'insert' ? 'delete' : op.type,
    line: op.line,
  }));
}

/**
 * Agrupa o script em hunks no estilo do diff unificado.
 * @param {{type: string, line: string}[]} ops
 * @param {number} [context=3]
 * @returns {{aStart: number, aCount: number, bStart: number, bCount: number, ops: object[]}[]}
 */
export function hunks(ops, context = 3) {
  // Grupos: execuções maximais de operações não-equal, como intervalos [início, fim) em ops.
  const groups = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].type === 'equal') { i++; continue; }
    let j = i;
    while (j < ops.length && ops[j].type !== 'equal') j++;
    groups.push([i, j]);
    i = j;
  }
  if (groups.length === 0) return [];

  // Prefixos: quantas linhas de a e de b foram consumidas antes de cada índice.
  const prefA = new Int32Array(ops.length + 1);
  const prefB = new Int32Array(ops.length + 1);
  for (let t = 0; t < ops.length; t++) {
    const type = ops[t].type;
    prefA[t + 1] = prefA[t] + (type !== 'insert' ? 1 : 0);
    prefB[t + 1] = prefB[t] + (type !== 'delete' ? 1 : 0);
  }

  const result = [];
  let g = 0;
  while (g < groups.length) {
    const first = g;
    let e = groups[g][1];
    // Funde grupos enquanto o trecho de iguais entre eles tiver no máximo 2·context linhas.
    while (g + 1 < groups.length && groups[g + 1][0] - e <= 2 * context) {
      g++;
      e = groups[g][1];
    }
    g++;

    const s = groups[first][0];
    const prevEnd = first === 0 ? 0 : groups[first - 1][1];
    const nextStart = g < groups.length ? groups[g][0] : ops.length;
    const hs = s - Math.min(context, s - prevEnd);
    const he = e + Math.min(context, nextStart - e);

    const aCount = prefA[he] - prefA[hs];
    const bCount = prefB[he] - prefB[hs];
    result.push({
      aStart: aCount > 0 ? prefA[hs] + 1 : prefA[hs],
      aCount,
      bStart: bCount > 0 ? prefB[hs] + 1 : prefB[hs],
      bCount,
      ops: ops.slice(hs, he),
    });
  }
  return result;
}
