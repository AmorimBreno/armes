// Validação de entrada compartilhada por todos os handlers.
import { validationError } from '../errors.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Devolve o e-mail aparado e em minúsculas, ou lança VALIDATION. */
export function validateEmail(email) {
  const e = String(email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(e)) throw validationError(`e-mail inválido: ${email}`);
  return e;
}

/** Texto obrigatório, aparado, com tamanho entre min e max. */
export function requireText(value, field, { min = 1, max = Infinity } = {}) {
  if (typeof value !== 'string' || !value.trim()) throw validationError(`${field} obrigatório`);
  const t = value.trim();
  if (t.length < min) throw validationError(`${field} muito curto`);
  if (t.length > max) throw validationError(`${field} muito longo`);
  return t;
}

export const TAG_RE = /^[a-z0-9-]{2,20}$/;

/** Etiqueta aparada e em minúsculas: 2 a 20 caracteres a-z, 0-9 ou "-". */
export function validateTag(tag) {
  const t = String(tag ?? '').trim().toLowerCase();
  if (!TAG_RE.test(t)) throw validationError(`etiqueta inválida: ${tag}`);
  return t;
}

/** Inteiro entre min e max (inclusive). */
export function requireInt(value, field, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw validationError(`${field} deve ser inteiro de ${min} a ${max}`);
  return value;
}

/** Valor dentro de uma lista; `undefined`/`null` usa `fallback` (se houver). */
export function oneOf(value, field, allowed, fallback) {
  const v = value === undefined || value === null ? fallback : value;
  if (!allowed.includes(v)) throw validationError(`${field} inválido: ${value}`);
  return v;
}
