// Casos de uso de chamados.
import { notFoundError, forbiddenError, conflictError, validationError } from '../errors.js';
import { requireText, oneOf, validateTag, requireInt } from '../domain/validation.js';
import { PRIORITIES, slaDeadline, isBreached, compareTickets, escalate } from '../domain/sla.js';
import { isStaff, assertStaff, canClose } from '../domain/permissions.js';
import { slugify } from '../util/format.js';

export const OPEN_STATUSES = ['open', 'in_progress', 'waiting'];
const MAX_TAGS = 10;

export function createTicketHandlers({ tickets, users, notify, clock }) {
  const mustUser = id => {
    const u = users.get(id);
    if (!u) throw notFoundError(`usuário não encontrado: ${id}`);
    return u;
  };
  const mustTicket = id => {
    const t = tickets.get(id);
    if (!t) throw notFoundError(`chamado não encontrado: ${id}`);
    return t;
  };
  const assertOpen = t => { if (t.status === 'closed') throw conflictError(`chamado encerrado: ${t.id}`); };
  const view = t => ({ ...t, slaDeadline: slaDeadline(t), breached: isBreached(t, clock()) });

  return {
    create({ title, body = '', priority, requesterId } = {}) {
      const t = requireText(title, 'título', { min: 3, max: 120 });
      if (typeof body !== 'string') throw validationError('descrição inválida');
      const p = oneOf(priority, 'prioridade', PRIORITIES, 'normal');
      const requester = mustUser(requesterId);
      if (!requester.active) throw forbiddenError('usuário inativo');
      const now = clock();
      const ticket = tickets.insert({
        title: t, body: body.trim(), priority: p, requesterId, assigneeId: null, status: 'open',
        slug: slugify(t), createdAt: now, updatedAt: now, closedAt: null, resolution: null,
        tags: [], rating: null, escalated: 0,
      });
      notify.ticketOpened(ticket);
      return view(ticket);
    },
    assign(id, agentId, actorId) {
      assertStaff(mustUser(actorId), 'atribuir');
      const agent = mustUser(agentId);
      if (!isStaff(agent)) throw validationError('responsável precisa ser atendente');
      const t = mustTicket(id);
      assertOpen(t);
      const updated = tickets.update(id, { assigneeId: agentId, status: t.status === 'open' ? 'in_progress' : t.status, updatedAt: clock() });
      notify.ticketAssigned(updated);
      return view(updated);
    },
    changeStatus(id, status, actorId) {
      assertStaff(mustUser(actorId), 'mudar status');
      const s = oneOf(status, 'status', OPEN_STATUSES);
      const t = mustTicket(id);
      assertOpen(t);
      return view(tickets.update(id, { status: s, updatedAt: clock() }));
    },
    close(id, actorId, resolution = '') {
      const actor = mustUser(actorId);
      const t = mustTicket(id);
      if (!canClose(actor, t)) throw forbiddenError('sem permissão para encerrar');
      assertOpen(t);
      const res = String(resolution ?? '').trim();
      if (isStaff(actor) && !res) throw validationError('resolução obrigatória');
      const now = clock();
      const updated = tickets.update(id, { status: 'closed', closedAt: now, updatedAt: now, resolution: res || null });
      notify.ticketClosed(updated);
      return view(updated);
    },
    addTag(id, tag, actorId) {
      assertStaff(mustUser(actorId), 'etiquetar');
      const tg = validateTag(tag);
      const t = mustTicket(id);
      assertOpen(t);
      if (t.tags.includes(tg)) return view(t);
      if (t.tags.length >= MAX_TAGS) throw validationError(`no máximo ${MAX_TAGS} etiquetas`);
      return view(tickets.update(id, { tags: [...t.tags, tg].sort(), updatedAt: clock() }));
    },
    removeTag(id, tag, actorId) {
      assertStaff(mustUser(actorId), 'etiquetar');
      const tg = validateTag(tag);
      const t = mustTicket(id);
      return view(tickets.update(id, { tags: t.tags.filter(x => x !== tg), updatedAt: clock() }));
    },
    /** Pesquisa de satisfação: só quem abriu, só depois de encerrado, uma vez. */
    rate(id, actorId, score, comment = '') {
      const actor = mustUser(actorId);
      const t = mustTicket(id);
      if (actor.id !== t.requesterId) throw forbiddenError('só quem abriu o chamado pode avaliar');
      if (t.status !== 'closed') throw conflictError('o chamado ainda não foi encerrado');
      if (t.rating) throw conflictError('chamado já avaliado');
      const s = requireInt(score, 'nota', 1, 5);
      const c = typeof comment === 'string' ? comment.trim() : '';
      if (c.length > 500) throw validationError('comentário muito longo');
      return view(tickets.update(id, { rating: { score: s, comment: c, at: clock() } }));
    },
    /** Sobe um nível a prioridade dos chamados não encerrados com SLA estourado; devolve os ids na ordem da fila. */
    escalateOverdue(actorId, now = clock()) {
      assertStaff(mustUser(actorId), 'escalar');
      const due = tickets.list().filter(t => t.status !== 'closed' && t.priority !== 'urgent' && isBreached(t, now)).sort(compareTickets);
      for (const t of due) {
        const updated = tickets.update(t.id, { priority: escalate(t.priority), escalated: t.escalated + 1, updatedAt: now });
        notify.ticketEscalated(updated);
      }
      return due.map(t => t.id);
    },
    get(id) {
      return view(mustTicket(id));
    },
    list({ status, priority, assigneeId, requesterId, tag, q } = {}) {
      const needle = q ? String(q).toLowerCase() : null;
      return tickets.list()
        .filter(t => (status === undefined || t.status === status)
          && (priority === undefined || t.priority === priority)
          && (tag === undefined || t.tags.includes(tag))
          && (assigneeId === undefined || t.assigneeId === assigneeId)
          && (requesterId === undefined || t.requesterId === requesterId)
          && (!needle || t.title.toLowerCase().includes(needle) || t.body.toLowerCase().includes(needle)))
        .sort(compareTickets)
        .map(view);
    },
  };
}
