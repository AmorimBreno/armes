import { fail } from '../errors.js';
import { assertAdmin, assertStaff } from '../domain/permissions.js';
import { presentTicket } from '../domain/sla.js';
import { renderTemplate } from '../domain/templates.js';
import { validateStatus, validateText } from '../domain/validation.js';
import { formatDate, truncate } from '../util/format.js';

export function createMacroHandlers({ users, tickets, comments, macros, notifier, now }) {
  return {
    create(data, actorId) {
      data = data || {};
      const actor = users.get(actorId);
      assertAdmin(actor, 'criar resposta pronta: permitido só para administradores');
      const name = validateText(data.name, { label: 'nome', min: 2, max: 40 });
      const text = validateText(data.text, { label: 'texto', max: 2000 });
      const setStatus = data.setStatus === undefined ? null : data.setStatus;
      if (setStatus !== null) validateStatus(setStatus);
      if (macros.findByName(name)) throw fail('CONFLICT', 'resposta pronta já existe: ' + name);
      return macros.insert({ name, text, setStatus });
    },

    list: () => macros.list(),

    apply(ticketId, macroId, actorId) {
      const actor = users.get(actorId);
      assertStaff(actor, 'aplicar resposta pronta: permitido só para atendentes');
      const macro = macros.get(macroId);
      const ticket = tickets.get(ticketId);
      const requester = users.get(ticket.requesterId);
      const rendered = renderTemplate(macro.text, {
        cliente: requester.name,
        chamado: ticket.id,
        atendente: actor.name,
      });
      if (ticket.status === 'closed') throw fail('CONFLICT', 'chamado encerrado: ' + ticketId);
      const body = validateText(rendered, { label: 'comentário', max: 2000 });
      const c = comments.insert({ ticketId, authorId: actorId, text: body, internal: false, createdAt: now() });
      notifier.enqueue(ticket.requesterId, 'Nova resposta no chamado ' + ticketId, truncate(body, 80));
      c.when = formatDate(c.createdAt);
      const current = macro.setStatus
        ? tickets.update(ticketId, { status: macro.setStatus, updatedAt: now() })
        : ticket;
      return { comment: c, ticket: presentTicket(current, now()) };
    },
  };
}
