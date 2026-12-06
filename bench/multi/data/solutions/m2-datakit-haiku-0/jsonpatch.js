export class PatchError extends Error {
  constructor(message, index = -1, op = undefined) {
    super(message);
    this.name = 'PatchError';
    this.index = index;
    this.op = op;
  }
}

const IDX = /^(0|[1-9]\d*)$/;
const MISSING = Symbol('missing');
const isContainer = (v) => v !== null && typeof v === 'object';
const isObj = (v) => isContainer(v) && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function setOwn(obj, key, value) {
  Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
}

function clone(v) {
  if (Array.isArray(v)) return v.map(clone);
  if (isObj(v)) {
    const o = {};
    for (const k of Object.keys(v)) setOwn(o, k, clone(v[k]));
    return o;
  }
  return v;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => deepEqual(x, b[i]));
  }
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    return ka.every((k) => hasOwn(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

// Um filho direto; MISSING se não existe.
function child(cur, tok) {
  if (Array.isArray(cur)) {
    if (!IDX.test(tok) || Number(tok) >= cur.length) return MISSING;
    return cur[Number(tok)];
  }
  if (isObj(cur) && hasOwn(cur, tok)) return cur[tok];
  return MISSING;
}

function walk(doc, tokens) {
  let cur = doc;
  for (const tok of tokens) {
    cur = child(cur, tok);
    if (cur === MISSING) return MISSING;
  }
  return cur;
}

const escapeKey = (k) => k.replace(/~/g, '~0').replace(/\//g, '~1');

export function parsePointer(ptr) {
  if (typeof ptr !== 'string') throw new SyntaxError('ponteiro deve ser string');
  if (ptr === '') return [];
  if (ptr[0] !== '/') throw new SyntaxError(`ponteiro JSON inválido: ${ptr}`);
  return ptr.slice(1).split('/').map((tok) => {
    if (/~(?![01])/.test(tok)) throw new SyntaxError(`escape inválido em ponteiro: ${ptr}`);
    return tok.replace(/~1/g, '/').replace(/~0/g, '~');
  });
}

export function getPointer(doc, ptr) {
  const r = walk(doc, parsePointer(ptr));
  return r === MISSING ? undefined : r;
}

function parentOf(root, tokens) {
  const p = walk(root, tokens.slice(0, -1));
  if (p === MISSING || !isContainer(p)) throw new Error('pai inexistente');
  return p;
}

function add(root, tokens, v) {
  if (tokens.length === 0) return v;
  const parent = parentOf(root, tokens);
  const key = tokens[tokens.length - 1];
  if (Array.isArray(parent)) {
    if (key === '-') parent.push(v);
    else if (IDX.test(key) && Number(key) <= parent.length) parent.splice(Number(key), 0, v);
    else throw new Error('índice de array inválido');
  } else {
    setOwn(parent, key, v);
  }
  return root;
}

function remove(root, tokens) {
  if (tokens.length === 0) throw new Error('não é possível remover a raiz');
  const parent = parentOf(root, tokens);
  const key = tokens[tokens.length - 1];
  if (child(parent, key) === MISSING) throw new Error('alvo de remove inexistente');
  if (Array.isArray(parent)) parent.splice(Number(key), 1);
  else delete parent[key];
  return root;
}

function replaceAt(root, tokens, v) {
  if (tokens.length === 0) return v;
  const parent = parentOf(root, tokens);
  const key = tokens[tokens.length - 1];
  if (child(parent, key) === MISSING) throw new Error('alvo de replace inexistente');
  if (Array.isArray(parent)) parent[Number(key)] = v;
  else setOwn(parent, key, v);
  return root;
}

function fromTokens(from) {
  if (typeof from !== 'string') throw new Error('"from" ausente');
  return parsePointer(from);
}

function applyOne(root, op) {
  if (!isObj(op)) throw new Error('operação inválida');
  const { op: name, path, from, value } = op;
  if (typeof path !== 'string') throw new Error('"path" ausente');
  const tokens = parsePointer(path);
  const needValue = () => {
    if (!hasOwn(op, 'value')) throw new Error(`"value" ausente em ${name}`);
  };
  switch (name) {
    case 'add':
      needValue();
      return add(root, tokens, clone(value));
    case 'remove':
      return remove(root, tokens);
    case 'replace':
      needValue();
      return replaceAt(root, tokens, clone(value));
    case 'move': {
      const src = fromTokens(from);
      if (walk(root, src) === MISSING) throw new Error('"from" inexistente');
      if (from === path) return root;
      if (path.startsWith(from + '/')) throw new Error('move para dentro de si mesmo');
      const v = walk(root, src);
      root = remove(root, src);
      return add(root, tokens, v);
    }
    case 'copy': {
      const src = fromTokens(from);
      const v = walk(root, src);
      if (v === MISSING) throw new Error('"from" inexistente');
      return add(root, tokens, clone(v));
    }
    case 'test': {
      needValue();
      const v = walk(root, tokens);
      if (v === MISSING) throw new Error('alvo de test inexistente');
      if (!deepEqual(v, value)) throw new Error('test falhou');
      return root;
    }
    default:
      throw new Error(`operação desconhecida: ${name}`);
  }
}

export function applyPatch(doc, patch) {
  if (!Array.isArray(patch)) throw new PatchError('patch deve ser um array', -1);
  let root = clone(doc);
  for (let i = 0; i < patch.length; i++) {
    const op = patch[i];
    try {
      root = applyOne(root, op);
    } catch (e) {
      throw new PatchError(e.message, i, op);
    }
  }
  return root;
}

function diffAt(a, b, path, out) {
  if (deepEqual(a, b)) return;
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(a)) {
      const p = path + '/' + escapeKey(k);
      if (!hasOwn(b, k)) out.push({ op: 'remove', path: p });
      else diffAt(a[k], b[k], p, out);
    }
    for (const k of Object.keys(b)) {
      if (!hasOwn(a, k)) out.push({ op: 'add', path: path + '/' + escapeKey(k), value: clone(b[k]) });
    }
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) diffAt(a[i], b[i], `${path}/${i}`, out);
    for (let i = a.length; i < b.length; i++) {
      out.push({ op: 'add', path: `${path}/${i}`, value: clone(b[i]) });
    }
    for (let i = a.length - 1; i >= b.length; i--) {
      out.push({ op: 'remove', path: `${path}/${i}` });
    }
    return;
  }
  out.push({ op: 'replace', path, value: clone(b) });
}

export function diff(a, b) {
  const out = [];
  diffAt(a, b, '', out);
  return out;
}
