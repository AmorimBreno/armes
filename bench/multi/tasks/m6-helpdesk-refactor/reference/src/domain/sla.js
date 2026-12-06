// Prioridades e acordo de nível de serviço (prazo em horas corridas desde a abertura).
export const SLA_HOURS = { urgent: 4, high: 8, normal: 24, low: 72 };
export const PRIORITIES = Object.keys(SLA_HOURS);
const RANK = Object.fromEntries(PRIORITIES.map((p, i) => [p, i]));
const HOUR = 3600000;

export function slaDeadline(ticket) {
  return ticket.createdAt + SLA_HOURS[ticket.priority] * HOUR;
}

/** Aberto: estourou se `now` passou do prazo. Encerrado: se foi encerrado depois do prazo. */
export function isBreached(ticket, now) {
  const deadline = slaDeadline(ticket);
  return ticket.status === 'closed' ? ticket.closedAt > deadline : now > deadline;
}

/** Prioridade um nível acima (urgente continua urgente). */
export function escalate(priority) {
  const i = RANK[priority];
  return PRIORITIES[Math.max(0, i - 1)];
}

const seqOf = id => Number(String(id).replace(/\D/g, ''));

/** Ordem de fila: prioridade (urgente primeiro), depois abertura, depois número do chamado. */
export function compareTickets(a, b) {
  return RANK[a.priority] - RANK[b.priority] || a.createdAt - b.createdAt || seqOf(a.id) - seqOf(b.id);
}
