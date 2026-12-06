import { fail } from '../errors.js';
import { canSeeTicket, isStaff } from '../domain/permissions.js';
import { validateText } from '../domain/validation.js';
import { formatDate, truncate } from '../util/format.js';

const COMMENT = { label: 'comentário', max: 2000 };

export function createCommentHandlers({ users, tickets, comments, notifier, now }) {
  return {
    add(ticketId, authorId, text, opts) {
      const internal = Boolean(opts && opts.internal);
      const author = users.get(authorId);
      const ticket = tickets.get(ticketId);
      const staff = isStaff(author);
      if (!canSeeTicket(author, ticket)) throw fail('FORBIDDEN', 'sem acesso ao chamado');
      if (ticket.status === 'closed') throw fail('CONFLICT', 'chamado encerrado: ' + ticketId);
      const body = validateText(text, COMMENT);
      if (internal && !staff) throw fail('FORBIDDEN', 'nota interna: permitido só para atendentes');
      const c = comments.insert({ ticketId, authorId, text: body, internal, createdAt: now() });
      if (!internal) {
        if (staff) {
          notifier.enqueue(ticket.requesterId, 'Nova resposta no chamado ' + ticketId, truncate(body, 80));
        } else if (ticket.assigneeId) {
          notifier.enqueue(ticket.assigneeId, 'Cliente respondeu o chamado ' + ticketId, truncate(body, 80));
        }
      }
      c.when = formatDate(c.createdAt);
      return c;
    },

    list(ticketId, viewerId) {
      const viewer = users.get(viewerId);
      const ticket = tickets.get(ticketId);
      if (!canSeeTicket(viewer, ticket)) throw fail('FORBIDDEN', 'sem acesso ao chamado');
      const staff = isStaff(viewer);
      return comments
        .listByTicket(ticketId)
        .filter(c => !(c.internal && !staff))
        .map(c => ({ ...c, when: formatDate(c.createdAt) }));
    },
  };
}
