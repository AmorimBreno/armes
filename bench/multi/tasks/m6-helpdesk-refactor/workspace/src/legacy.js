// Utilitários antigos usados por todo o código. TODO: organizar isto algum dia.

export class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export function err(code, message) {
  return new AppError(code, message);
}

// relógio global (createApp troca)
let clockFn = () => Date.now();
export function setClock(fn) {
  clockFn = fn;
}
export function now() {
  return clockFn();
}

export function clone(v) {
  return structuredClone(v);
}

function two(n) {
  return String(n).padStart(2, '0');
}

// ms -> "DD/MM/AAAA HH:MM" (UTC)
export function fmtDate(ms) {
  const d = new Date(ms);
  return two(d.getUTCDate()) + '/' + two(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + two(d.getUTCHours()) + ':' + two(d.getUTCMinutes());
}

export function slugify(text) {
  let s = String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  s = s.replace(/[^a-z0-9]+/g, '-');
  s = s.replace(/^-+|-+$/g, '');
  s = s.slice(0, 60);
  s = s.replace(/-+$/, '');
  return s;
}

export function cut(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + '…';
}

// usado pelos relatórios antigos
export function isEmpty(v) {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
}
