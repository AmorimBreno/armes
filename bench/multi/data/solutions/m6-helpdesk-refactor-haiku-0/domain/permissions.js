import { fail } from '../errors.js';

// Regras de papel. Todo o resto do sistema consulta estas funções.
export const ROLES = ['customer', 'agent', 'admin'];

export function isStaff(user) {
  return user.role === 'agent' || user.role === 'admin';
}

export function isAdmin(user) {
  return user.role === 'admin';
}

// Atendentes veem todo chamado; o cliente, só os que abriu.
export function canSeeTicket(user, ticket) {
  return isStaff(user) || user.id === ticket.requesterId;
}

export function assertStaff(actor, message) {
  if (!isStaff(actor)) throw fail('FORBIDDEN', message);
}

export function assertAdmin(actor, message) {
  if (!isAdmin(actor)) throw fail('FORBIDDEN', message);
}
