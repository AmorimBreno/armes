// Valores, igualdade e formatação. Ver TASK.md, seção 4.1.
import { KEYWORDS } from './lexer.js';

export class LumeFunction {
  constructor(name, params, body, closure) {
    this.name = name; // null para lambdas
    this.params = params;
    this.body = body;
    this.closure = closure;
  }
}

export class Builtin {
  constructor(name, fn) {
    this.name = name;
    this.fn = fn;
  }
}

const IDENT_OK = /^[\p{L}_][\p{L}\p{N}_]*$/u;

export function isTruthy(v) {
  return v !== null && v !== undefined && v !== false;
}

export function typeOf(v) {
  if (v === null || v === undefined) return 'nil';
  switch (typeof v) {
    case 'boolean': return 'bool';
    case 'number': return 'number';
    case 'string': return 'string';
    default: break;
  }
  if (Array.isArray(v)) return 'list';
  if (v instanceof Map) return 'map';
  if (v instanceof LumeFunction || v instanceof Builtin) return 'function';
  return 'unknown';
}

export function lumeEq(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!lumeEq(a[i], b[i])) return false;
    return true;
  }
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) {
      if (!b.has(k) || !lumeEq(v, b.get(k))) return false;
    }
    return true;
  }
  return false;
}

function formatKey(k) {
  return IDENT_OK.test(k) && !KEYWORDS.has(k) ? k : JSON.stringify(k);
}

function fmt(v, top, stack) {
  if (v === null || v === undefined) return 'nil';
  switch (typeof v) {
    case 'boolean': return String(v);
    case 'number': return String(v);
    case 'string': return top ? v : JSON.stringify(v);
    default: break;
  }
  if (v instanceof LumeFunction) return v.name ? `<fn ${v.name}>` : '<fn>';
  if (v instanceof Builtin) return `<builtin ${v.name}>`;
  if (Array.isArray(v)) {
    if (stack.includes(v)) return '[...]';
    const s = [...stack, v];
    return '[' + v.map(x => fmt(x, false, s)).join(', ') + ']';
  }
  if (v instanceof Map) {
    if (stack.includes(v)) return '{...}';
    const s = [...stack, v];
    const parts = [];
    for (const [k, x] of v) parts.push(`${formatKey(k)}: ${fmt(x, false, s)}`);
    return '{' + parts.join(', ') + '}';
  }
  return String(v);
}

export function formatValue(v) {
  return fmt(v, true, []);
}
