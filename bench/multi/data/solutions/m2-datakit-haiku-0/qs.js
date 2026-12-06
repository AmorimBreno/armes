const IDX = /^(0|[1-9]\d*)$/;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const FORMATS = new Set(['indices', 'brackets', 'repeat']);

// '+' vira espaço; sequências %XX válidas são decodificadas; o resto fica literal.
function decode(s) {
  const spaced = s.replace(/\+/g, ' ');
  return spaced.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return Buffer.from(run.replace(/%/g, ''), 'hex').toString('utf8');
    }
  });
}

// Converte a chave em segmentos; null se a chave deve ser ignorada.
function splitKey(key, depth, allowDots) {
  let k = key;
  if (allowDots) {
    const p = k.indexOf('[');
    const base = p < 0 ? k : k.slice(0, p);
    k = base.replace(/\.([^.]+)/g, '[$1]') + (p < 0 ? '' : k.slice(p));
  }
  const m = /^([^\[\]]+)((?:\[[^\[\]]*\])*)$/.exec(k);
  if (!m) return [k]; // chave literal
  const segs = [m[1]];
  const rest = m[2];
  const re = /\[([^\[\]]*)\]/y;
  let pos = 0;
  while (pos < rest.length && segs.length - 1 < depth) {
    re.lastIndex = pos;
    const g = re.exec(rest);
    segs.push(g[1]);
    pos = re.lastIndex;
  }
  if (pos < rest.length) segs.push(rest.slice(pos));
  return segs;
}

function nextIndex(obj) {
  let max = -1;
  for (const k of Object.keys(obj)) if (IDX.test(k)) max = Math.max(max, Number(k));
  return String(max + 1);
}

function insert(root, segs, value) {
  let cur = root;
  for (let i = 0; i < segs.length - 1; i++) {
    const key = segs[i] === '' ? nextIndex(cur) : segs[i];
    let next = hasOwn(cur, key) ? cur[key] : undefined;
    if (next === undefined) {
      next = {};
      cur[key] = next;
    } else if (typeof next !== 'object' || Array.isArray(next)) {
      return; // string ou lista de repetidos no caminho: ignora
    }
    cur = next;
  }
  const last = segs[segs.length - 1];
  const key = last === '' ? nextIndex(cur) : last;
  if (!hasOwn(cur, key)) {
    cur[key] = value;
  } else {
    const ex = cur[key];
    if (typeof ex === 'string') cur[key] = [ex, value];
    else if (Array.isArray(ex)) ex.push(value);
    // contêiner existente: ignora
  }
}

function finalize(v, arrayLimit) {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;
  const keys = Object.keys(v);
  for (const k of keys) v[k] = finalize(v[k], arrayLimit);
  if (keys.length && keys.every((k) => IDX.test(k) && Number(k) <= arrayLimit)) {
    return keys.map(Number).sort((a, b) => a - b).map((i) => v[i]);
  }
  return v;
}

export function parse(str, { depth = 5, arrayLimit = 20, allowDots = false } = {}) {
  let s = String(str ?? '');
  if (s[0] === '?') s = s.slice(1);
  const root = {};
  for (const piece of s.split('&')) {
    if (piece === '') continue;
    const eq = piece.indexOf('=');
    const rawKey = eq < 0 ? piece : piece.slice(0, eq);
    const rawVal = eq < 0 ? '' : piece.slice(eq + 1);
    const key = decode(rawKey);
    if (key === '') continue;
    const segs = splitKey(key, depth, allowDots);
    if (segs.some((seg) => FORBIDDEN.has(seg))) continue;
    insert(root, segs, decode(rawVal));
  }
  for (const k of Object.keys(root)) root[k] = finalize(root[k], arrayLimit);
  return root;
}

export function stringify(obj, { arrayFormat = 'indices', addQueryPrefix = false } = {}) {
  if (!FORMATS.has(arrayFormat)) throw new RangeError(`arrayFormat inválido: ${arrayFormat}`);
  const enc = encodeURIComponent;
  const parts = [];
  const walk = (prefix, v) => {
    if (v === undefined || typeof v === 'function') return;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (arrayFormat === 'indices') walk(`${prefix}[${i}]`, item);
        else if (arrayFormat === 'brackets') walk(`${prefix}[]`, item);
        else walk(prefix, item);
      });
      return;
    }
    if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
      for (const k of Object.keys(v)) walk(`${prefix}[${enc(k)}]`, v[k]);
      return;
    }
    let text;
    if (v === null) text = '';
    else if (v instanceof Date) text = enc(v.toISOString());
    else text = enc(String(v));
    parts.push(`${prefix}=${text}`);
  };
  for (const k of Object.keys(obj)) walk(enc(k), obj[k]);
  const out = parts.join('&');
  return addQueryPrefix && out !== '' ? `?${out}` : out;
}
