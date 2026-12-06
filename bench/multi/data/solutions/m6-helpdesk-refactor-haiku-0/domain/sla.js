import { clone } from '../util/clone.js';

// Prazo do SLA em horas por prioridade (única tabela do sistema).
export const SLA_HOURS = { urgent: 4, high: 8, normal: 24, low: 72 };
export const PRIORITIES = Object.keys(SLA_HOURS);
const HOUR_MS = 3600000;

export function slaDeadline(ticket) {
  return ticket.createdAt + SLA_HOURS[ticket.priority] * HOUR_MS;
}

// Encerrado: estourou se foi fechado após o prazo.
// Aberto: estourou se `agora` já passou do prazo.
export function isBreached(ticket, agora) {
  const deadline = slaDeadline(ticket);
  return ticket.status === 'closed' ? ticket.closedAt > deadline : agora > deadline;
}

// Cópia do chamado com os campos calculados de SLA.
export function presentTicket(ticket, agora) {
  const out = clone(ticket);
  out.slaDeadline = slaDeadline(ticket);
  out.breached = isBreached(ticket, agora);
  return out;
}
