import { fail } from '../errors.js';
import { assertStaff, canSeeTicket, isStaff } from '../domain/permissions.js';
import { presentTicket } from '../domain/sla.js';
import { dueForEscalation, filterTickets, nextPriority } from '../domain/queue.js';
import { validatePriority, validateScore, validateStatus, validateTag, validateText } from '../domain/validation.js';
import { slugify } from '../util/format.js';

const TITLE = { label: 'título', min: 3, max: 120 };
const CLOSED = id => fail('CONFLICT', 'chamado encerrado: ' + id);

export function createTicketHandlers({ users, tickets, notifier, now }) {
  const view = t => presentTicket(t, now());

  return {
    create(data) {
      data = data || {};
      const title = validateText(data.title, TITLE);
      let body = data.body;
      if (body === undefined) body = '';
      if (typeof body !== 'string') throw fail('VALIDATION', 'descrição inválida');
      const priority = validatePriority(data.priority ?? 'normal');
      const requester = users.get(data.requesterId);
      if (!requester.active) throw fail('FORBIDDEN', 'usuário inativo');
      const ts = now();
      const ticket = tickets.insert({
        title, body: body.trim(), priority, requesterId: data.requesterId, assigneeId: null, status: 'open',
        slug: slugify(title), createdAt: ts, updatedAt: ts, closedAt: null, resolution: null, tags: [], rating: null, escalated: 0,
      });
      notifier.enqueue(requester.id, 'Chamado ' + ticket.id + ' aberto', title);
      return view(ticket);
    },

    assign(id, agentId, actorId) {
      const actor = users.get(actorId);
      assertStaff(actor, 'atribuir: permitido só para atendentes');
      const agent = users.get(agentId);
      if (!isStaff(agent)) throw fail('VALIDATION', 'responsável precisa ser atendente');
      const t = tickets.get(id);
      if (t.status === 'closed') throw CLOSED(id);
      const updated = tickets.update(id, {
        assigneeId: agentId,
        status: t.status === 'open' ? 'in_progress' : t.status,
        updatedAt: now(),
      });
      notifier.enqueue(agentId, 'Chamado ' + id + ' atribuído a você', t.title + ' (prioridade ' + t.priority + ')');
      return view(updated);
    },

    changeStatus(id, status, actorId) {
      const actor = users.get(actorId);
      assertStaff(actor, 'mudar status: permitido só para atendentes');
      validateStatus(status);
      const t = tickets.get(id);
      if (t.status === 'closed') throw CLOSED(id);
      return view(tickets.update(id, { status, updatedAt: now() }));
    },

    close(id, actorId, resolution) {
      const actor = users.get(actorId);
      const t = tickets.get(id);
      if (!canSeeTicket(actor, t)) throw fail('FORBIDDEN', 'sem permissão para encerrar');
      if (t.status === 'closed') throw CLOSED(id);
      const res = String(resolution ?? '').trim();
      if (isStaff(actor) && !res) throw fail('VALIDATION', 'resolução obrigatória');
      const ts = now();
      const updated = tickets.update(id, { status: 'closed', closedAt: ts, updatedAt: ts, resolution: res || null });
      notifier.enqueue(t.requesterId, 'Chamado ' + id + ' encerrado', 'Resolução: ' + (updated.resolution || '(sem descrição)'));
      return view(updated);
    },

    addTag(id, tag, actorId) {
      const actor = users.get(actorId);
      assertStaff(actor, 'etiquetar: permitido só para atendentes');
      const tg = validateTag(tag);
      const t = tickets.get(id);
      if (t.status === 'closed') throw CLOSED(id);
      if (t.tags.includes(tg)) return view(t);
      if (t.tags.length >= 10) throw fail('VALIDATION', 'no máximo 10 etiquetas');
      return view(tickets.update(id, { tags: [...t.tags, tg].sort(), updatedAt: now() }));
    },

    removeTag(id, tag, actorId) {
      const actor = users.get(actorId);
      assertStaff(actor, 'etiquetar: permitido só para atendentes');
      const tg = validateTag(tag);
      const t = tickets.get(id);
      return view(tickets.update(id, { tags: t.tags.filter(x => x !== tg), updatedAt: now() }));
    },

    rate(id, actorId, score, comment) {
      const actor = users.get(actorId);
      const t = tickets.get(id);
      if (actor.id !== t.requesterId) throw fail('FORBIDDEN', 'só quem abriu o chamado pode avaliar');
      if (t.status !== 'closed') throw fail('CONFLICT', 'o chamado ainda não foi encerrado');
      if (t.rating) throw fail('CONFLICT', 'chamado já avaliado');
      validateScore(score);
      const c = typeof comment === 'string' ? comment.trim() : '';
      if (c.length > 500) throw fail('VALIDATION', 'comentário muito longo');
      return view(tickets.update(id, { rating: { score, comment: c, at: now() } }));
    },

    escalateOverdue(actorId, at) {
      const actor = users.get(actorId);
      assertStaff(actor, 'escalar: permitido só para atendentes');
      const ts = at === undefined ? now() : at;
      const due = dueForEscalation(tickets.list(), ts);
      for (const t of due) {
        const updated = tickets.update(t.id, {
          priority: nextPriority(t.priority),
          escalated: t.escalated + 1,
          updatedAt: ts,
        });
        if (updated.assigneeId) {
          notifier.enqueue(updated.assigneeId, 'Chamado ' + t.id + ' escalado para ' + updated.priority, updated.title);
        }
      }
      return due.map(t => t.id);
    },

    get: id => view(tickets.get(id)),

    list: filter => filterTickets(tickets.list(), filter).map(view),
  };
}
