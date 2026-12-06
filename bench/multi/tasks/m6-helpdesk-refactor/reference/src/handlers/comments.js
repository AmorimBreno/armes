// Casos de uso de comentários.
import { notFoundError, forbiddenError, conflictError } from '../errors.js';
import { requireText } from '../domain/validation.js';
import { isStaff, assertCanAccess, canSeeInternal } from '../domain/permissions.js';
import { formatDate } from '../util/format.js';

export function createCommentHandlers({ comments, tickets, users, notify, clock }) {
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
  const view = c => ({ ...c, when: formatDate(c.createdAt) });

  return {
    add(ticketId, authorId, text, { internal = false } = {}) {
      const author = mustUser(authorId);
      const ticket = mustTicket(ticketId);
      assertCanAccess(author, ticket);
      if (ticket.status === 'closed') throw conflictError(`chamado encerrado: ${ticketId}`);
      const body = requireText(text, 'comentário', { max: 2000 });
      if (internal && !isStaff(author)) throw forbiddenError('nota interna: permitido só para atendentes');
      const c = comments.insert({ ticketId, authorId, text: body, internal: Boolean(internal), createdAt: clock() });
      if (!internal) {
        if (isStaff(author)) notify.staffReplied(ticket, body);
        else notify.customerReplied(ticket, body);
      }
      return view(c);
    },
    list(ticketId, viewerId) {
      const viewer = mustUser(viewerId);
      const ticket = mustTicket(ticketId);
      assertCanAccess(viewer, ticket);
      return comments.byTicket(ticketId).filter(c => canSeeInternal(viewer) || !c.internal).map(view);
    },
  };
}
