// Papéis e regras de acesso.
import { forbiddenError } from '../errors.js';

export const ROLES = ['customer', 'agent', 'admin'];
const STAFF = new Set(['agent', 'admin']);

export const isStaff = user => Boolean(user) && STAFF.has(user.role);

export function assertStaff(user, action) {
  if (!isStaff(user)) throw forbiddenError(`${action}: permitido só para atendentes`);
}

/** Atendentes veem qualquer chamado; clientes só os que abriram. */
export function assertCanAccess(user, ticket) {
  if (!isStaff(user) && user.id !== ticket.requesterId) throw forbiddenError('sem acesso ao chamado');
}

export function assertAdmin(user, action) {
  if (!user || user.role !== 'admin') throw forbiddenError(`${action}: permitido só para administradores`);
}

export const canClose = (user, ticket) => isStaff(user) || user.id === ticket.requesterId;
export const canSeeInternal = user => isStaff(user);
