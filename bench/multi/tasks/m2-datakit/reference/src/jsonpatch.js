// JSON Pointer (RFC 6901), JSON Patch (RFC 6902) e geração de patch por diferença.

export class PatchError extends Error {
  constructor(message, index, op) {
    super(message);
    this.name = 'PatchError';
    this.index = index;
    this.op = op;
  }
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

const clone = v => (v === undefined ? undefined : structuredClone(v));

export function parsePointer(ptr) {
  if (typeof ptr !== 'string') throw new SyntaxError('ponteiro deve ser string');
  if (ptr === '') return [];
  if (ptr[0] !== '/') throw new SyntaxError(`ponteiro inválido: ${ptr}`);
  return ptr.slice(1).split('/').map(tok => {
    if (/~(?![01])/.test(tok)) throw new SyntaxError(`escape inválido em ${ptr}`);
    return tok.replace(/~1/g, '/').replace(/~0/g, '~');
  });
}

export const escapeToken = t => String(t).replace(/~/g, '~0').replace(/\//g, '~1');
export const compilePointer = tokens => tokens.map(t => '/' + escapeToken(t)).join('');

const isIndex = t => /^(0|[1-9]\d*)$/.test(t);

export function getPointer(doc, ptr) {
  let cur = doc;
  for (const t of parsePointer(ptr)) {
    if (Array.isArray(cur)) {
      if (!isIndex(t) || Number(t) >= cur.length) return undefined;
      cur = cur[Number(t)];
    } else if (isObject(cur)) {
      if (!Object.prototype.hasOwnProperty.call(cur, t)) return undefined;
      cur = cur[t];
    } else return undefined;
  }
  return cur;
}

function locate(doc, tokens, fail) {
  let parent = doc;
  for (let i = 0; i < tokens.length - 1; i++) {
    const t = tokens[i];
    if (Array.isArray(parent) && isIndex(t) && Number(t) < parent.length) parent = parent[Number(t)];
    else if (isObject(parent) && Object.prototype.hasOwnProperty.call(parent, t)) parent = parent[t];
    else fail('caminho inexistente');
  }
  if (!Array.isArray(parent) && !isObject(parent)) fail('o pai do caminho não é um contêiner');
  return { parent, key: tokens[tokens.length - 1] };
}

function exists(parent, key) {
  if (Array.isArray(parent)) return isIndex(key) && Number(key) < parent.length;
  return Object.prototype.hasOwnProperty.call(parent, key);
}

export function applyPatch(doc, patch) {
  if (!Array.isArray(patch)) throw new PatchError('patch deve ser um array', -1, null);
  let root = clone(doc);
  patch.forEach((op, index) => {
    const fail = msg => { throw new PatchError(`operação ${index} (${op && op.op}): ${msg}`, index, op); };
    if (!isObject(op) || typeof op.op !== 'string') fail('operação inválida');
    if (typeof op.path !== 'string') fail('falta path');
    let path;
    try { path = parsePointer(op.path); } catch (e) { fail(e.message); }
    const needValue = () => { if (!Object.prototype.hasOwnProperty.call(op, 'value')) fail('falta value'); };
    const getFrom = () => {
      if (typeof op.from !== 'string') fail('falta from');
      try { return parsePointer(op.from); } catch (e) { fail(e.message); }
    };
    const add = (tokens, value) => {
      if (!tokens.length) { root = value; return; }
      const { parent, key } = locate(root, tokens, fail);
      if (Array.isArray(parent)) {
        if (key === '-') parent.push(value);
        else if (isIndex(key) && Number(key) <= parent.length) parent.splice(Number(key), 0, value);
        else fail('índice de array inválido');
      } else parent[key] = value;
    };
    const remove = tokens => {
      if (!tokens.length) fail('não é possível remover a raiz');
      const { parent, key } = locate(root, tokens, fail);
      if (!exists(parent, key)) fail('caminho inexistente');
      const old = parent[key];
      if (Array.isArray(parent)) parent.splice(Number(key), 1); else delete parent[key];
      return old;
    };
    switch (op.op) {
      case 'add': needValue(); add(path, clone(op.value)); break;
      case 'remove': remove(path); break;
      case 'replace': {
        needValue();
        if (!path.length) { root = clone(op.value); break; }
        const { parent, key } = locate(root, path, fail);
        if (!exists(parent, key)) fail('caminho inexistente');
        parent[Array.isArray(parent) ? Number(key) : key] = clone(op.value);
        break;
      }
      case 'move': {
        const from = getFrom();
        if (op.from === op.path) { if (getPointer(root, op.from) === undefined) fail('from inexistente'); break; }
        if (op.path.startsWith(op.from + '/')) fail('não é possível mover para dentro de si mesmo');
        const value = remove(from);
        add(path, value);
        break;
      }
      case 'copy': {
        const from = getFrom();
        const value = getPointer(root, op.from);
        if (value === undefined) fail('from inexistente');
        add(path, clone(value));
        break;
      }
      case 'test': {
        needValue();
        const value = getPointer(root, op.path);
        if (value === undefined || !deepEqual(value, op.value)) fail('teste falhou');
        break;
      }
      default: fail(`operação desconhecida: ${op.op}`);
    }
  });
  return root;
}

export function diff(a, b, base = '') {
  if (deepEqual(a, b)) return [];
  const out = [];
  if (isObject(a) && isObject(b)) {
    for (const k of Object.keys(a)) {
      const p = `${base}/${escapeToken(k)}`;
      if (!Object.prototype.hasOwnProperty.call(b, k)) out.push({ op: 'remove', path: p });
      else out.push(...diff(a[k], b[k], p));
    }
    for (const k of Object.keys(b)) {
      if (!Object.prototype.hasOwnProperty.call(a, k)) out.push({ op: 'add', path: `${base}/${escapeToken(k)}`, value: clone(b[k]) });
    }
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) out.push(...diff(a[i], b[i], `${base}/${i}`));
    for (let i = n; i < b.length; i++) out.push({ op: 'add', path: `${base}/${i}`, value: clone(b[i]) });
    for (let i = a.length - 1; i >= b.length; i--) out.push({ op: 'remove', path: `${base}/${i}` });
    return out;
  }
  return [{ op: 'replace', path: base, value: clone(b) }];
}
