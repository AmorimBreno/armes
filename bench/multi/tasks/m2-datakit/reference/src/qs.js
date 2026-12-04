// Query strings com aninhamento por colchetes (parse e stringify).

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const CANON_INDEX = /^(0|[1-9]\d*)$/;

function decode(s) {
  const plus = s.replace(/\+/g, ' ');
  try { return decodeURIComponent(plus); } catch {
    return plus.replace(/%[0-9a-fA-F]{2}/g, m => { try { return decodeURIComponent(m); } catch { return m; } });
  }
}

function splitKey(key, depth, allowDots) {
  if (allowDots) key = key.replace(/\.([^.[\]]+)/g, '[$1]');
  if (!/^[^[\]]+(\[[^[\]]*\])*$/.test(key)) return [key];
  const root = key.slice(0, key.indexOf('[') < 0 ? key.length : key.indexOf('['));
  const groups = key.slice(root.length).match(/\[[^[\]]*\]/g) || [];
  const segs = [root, ...groups.slice(0, depth).map(g => g.slice(1, -1))];
  if (groups.length > depth) segs.push(groups.slice(depth).join(''));
  return segs;
}

const CONTAINER = Symbol('container');
const newContainer = () => { const c = Object.create(null); Object.defineProperty(c, CONTAINER, { value: { next: 0 } }); return c; };
const isContainer = v => v !== null && typeof v === 'object' && v[CONTAINER] !== undefined;

function nextIndex(c) {
  const keys = Object.keys(c).filter(k => CANON_INDEX.test(k)).map(Number);
  return keys.length ? Math.max(...keys) + 1 : 0;
}

function finalize(c, arrayLimit) {
  const keys = Object.keys(c);
  for (const k of keys) if (isContainer(c[k])) c[k] = finalize(c[k], arrayLimit);
  if (keys.length && keys.every(k => CANON_INDEX.test(k) && Number(k) <= arrayLimit)) {
    return keys.map(Number).sort((a, b) => a - b).map(k => c[String(k)]);
  }
  const obj = {};
  for (const k of keys) obj[k] = c[k];
  return obj;
}

export function parse(str, options = {}) {
  const depth = options.depth ?? 5, arrayLimit = options.arrayLimit ?? 20, allowDots = !!options.allowDots;
  if (typeof str !== 'string') throw new TypeError('query deve ser string');
  const root = newContainer();
  const s = str.startsWith('?') ? str.slice(1) : str;
  for (const piece of s.split('&')) {
    if (!piece) continue;
    const eq = piece.indexOf('=');
    const rawKey = eq < 0 ? piece : piece.slice(0, eq);
    const value = eq < 0 ? '' : decode(piece.slice(eq + 1));
    const key = decode(rawKey);
    if (!key) continue;
    const segs = splitKey(key, depth, allowDots);
    if (segs.some(sg => FORBIDDEN.has(sg))) continue;
    let cur = root;
    let ok = true;
    for (let i = 0; i < segs.length - 1 && ok; i++) {
      const k = segs[i] === '' && i > 0 ? String(nextIndex(cur)) : segs[i];
      if (cur[k] === undefined) cur[k] = newContainer();
      if (!isContainer(cur[k])) ok = false; else cur = cur[k];
    }
    if (!ok) continue;
    const last = segs[segs.length - 1];
    const k = last === '' && segs.length > 1 ? String(nextIndex(cur)) : last;
    const existing = cur[k];
    if (existing === undefined) cur[k] = value;
    else if (isContainer(existing)) continue;
    else if (Array.isArray(existing)) existing.push(value);
    else cur[k] = [existing, value];
  }
  const out = {};
  for (const k of Object.keys(root)) out[k] = isContainer(root[k]) ? finalize(root[k], arrayLimit) : root[k];
  return out;
}

const enc = s => encodeURIComponent(s);

export function stringify(obj, options = {}) {
  const arrayFormat = options.arrayFormat ?? 'indices';
  if (!['indices', 'brackets', 'repeat'].includes(arrayFormat)) throw new RangeError('arrayFormat inválido');
  const parts = [];
  const walk = (prefix, value) => {
    if (value === undefined || typeof value === 'function') return;
    if (value === null) { parts.push(`${prefix}=`); return; }
    if (value instanceof Date) { parts.push(`${prefix}=${enc(value.toISOString())}`); return; }
    if (Array.isArray(value)) {
      value.forEach((v, i) => {
        const p = arrayFormat === 'indices' ? `${prefix}[${i}]` : arrayFormat === 'brackets' ? `${prefix}[]` : prefix;
        walk(p, v);
      });
      return;
    }
    if (typeof value === 'object') {
      for (const k of Object.keys(value)) walk(`${prefix}[${enc(k)}]`, value[k]);
      return;
    }
    parts.push(`${prefix}=${enc(String(value))}`);
  };
  if (obj !== null && typeof obj === 'object') for (const k of Object.keys(obj)) walk(enc(k), obj[k]);
  const q = parts.join('&');
  return options.addQueryPrefix && q ? '?' + q : q;
}
