import { PRIORITIES, isBreached } from './sla.js';

const NEXT_PRIORITY = { low: 'normal', normal: 'high', high: 'urgent' };

// Ordem da fila: prioridade, depois abertura, depois número do id.
export function compareQueue(a, b) {
  return PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority)
    || a.createdAt - b.createdAt
    || Number(a.id.slice(1)) - Number(b.id.slice(1));
}

export function nextPriority(priority) {
  return NEXT_PRIORITY[priority];
}

// Chamados abertos, fora da prioridade máxima e já estourados, na ordem da fila.
export function dueForEscalation(tickets, agora) {
  return tickets
    .filter(t => t.status !== 'closed' && t.priority !== 'urgent' && isBreached(t, agora))
    .sort(compareQueue);
}

// Aplica o filtro de listagem e ordena pela fila.
export function filterTickets(tickets, filter) {
  const f = filter || {};
  const q = f.q ? String(f.q).toLowerCase() : null;
  return tickets
    .filter(t => {
      if (f.status !== undefined && t.status !== f.status) return false;
      if (f.priority !== undefined && t.priority !== f.priority) return false;
      if (f.tag !== undefined && !t.tags.includes(f.tag)) return false;
      if (f.assigneeId !== undefined && t.assigneeId !== f.assigneeId) return false;
      if (f.requesterId !== undefined && t.requesterId !== f.requesterId) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.body.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort(compareQueue);
}
