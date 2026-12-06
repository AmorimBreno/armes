import { fail } from '../errors.js';
import { ROLES } from './permissions.js';
import { PRIORITIES } from './sla.js';

// Único lugar com a regex de e-mail.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TAG_RE = /^[a-z0-9-]{2,20}$/;
const SETTABLE_STATUSES = ['open', 'in_progress', 'waiting'];

// Devolve o e-mail normalizado (aparado, minúsculo).
export function validateEmail(email) {
  const e = String(email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(e)) throw fail('VALIDATION', 'e-mail inválido: ' + email);
  return e;
}

// Texto obrigatório, aparado, com limites opcionais. Devolve o texto aparado.
export function validateText(value, { label, min = 0, max = Infinity }) {
  if (typeof value !== 'string' || !value.trim()) throw fail('VALIDATION', label + ' obrigatório');
  const t = value.trim();
  if (t.length < min) throw fail('VALIDATION', label + ' muito curto');
  if (t.length > max) throw fail('VALIDATION', label + ' muito longo');
  return t;
}

export function validateRole(role) {
  if (!ROLES.includes(role)) throw fail('VALIDATION', 'papel inválido: ' + role);
  return role;
}

export function validatePriority(priority) {
  if (!PRIORITIES.includes(priority)) throw fail('VALIDATION', 'prioridade inválida: ' + priority);
  return priority;
}

export function validateStatus(status) {
  if (!SETTABLE_STATUSES.includes(status)) throw fail('VALIDATION', 'status inválido: ' + status);
  return status;
}

// Etiqueta: aparada e minúscula. Devolve a etiqueta normalizada.
export function validateTag(tag) {
  const tg = String(tag ?? '').trim().toLowerCase();
  if (!TAG_RE.test(tg)) throw fail('VALIDATION', 'etiqueta inválida: ' + tag);
  return tg;
}

export function validateScore(score) {
  if (!Number.isInteger(score) || score < 1 || score > 5) throw fail('VALIDATION', 'nota deve ser inteiro de 1 a 5');
  return score;
}
