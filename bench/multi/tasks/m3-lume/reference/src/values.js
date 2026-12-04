// Representação dos valores, igualdade, tipo e formatação (str).

export class LumeFunction {
  constructor(name, params, body, env) { this.name = name; this.params = params; this.body = body; this.env = env; }
}
export class Builtin {
  constructor(name, fn) { this.name = name; this.fn = fn; }
}

export const isMap = v => v instanceof Map;
export const isCallable = v => v instanceof LumeFunction || v instanceof Builtin;
export const truthy = v => v !== null && v !== false;

export function typeName(v) {
  if (v === null) return 'nil';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'bool';
  if (Array.isArray(v)) return 'list';
  if (isMap(v)) return 'map';
  if (isCallable(v)) return 'function';
  return 'desconhecido';
}

export function equals(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equals(x, b[i]));
  if (isMap(a) && isMap(b)) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !equals(v, b.get(k))) return false;
    return true;
  }
  return false;
}

const IDENT = /^[\p{L}_][\p{L}\p{N}_]*$/u;

function formatNumber(n) {
  if (Object.is(n, -0)) return '0';
  return String(n);
}

export function formatValue(v, nested = false, seen = new Set()) {
  if (v === null) return 'nil';
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'number') return formatNumber(v);
  if (typeof v === 'string') return nested ? JSON.stringify(v) : v;
  if (v instanceof LumeFunction) return v.name ? `<fn ${v.name}>` : '<fn>';
  if (v instanceof Builtin) return `<builtin ${v.name}>`;
  if (seen.has(v)) return Array.isArray(v) ? '[...]' : '{...}';
  seen.add(v);
  let out;
  if (Array.isArray(v)) out = '[' + v.map(x => formatValue(x, true, seen)).join(', ') + ']';
  else out = '{' + [...v].map(([k, x]) => `${IDENT.test(k) ? k : JSON.stringify(k)}: ${formatValue(x, true, seen)}`).join(', ') + '}';
  seen.delete(v);
  return out;
}
