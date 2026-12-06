// Respostas prontas: um administrador cadastra; um atendente aplica num chamado.
import { notFoundError, conflictError } from '../errors.js';
import { requireText, oneOf } from '../domain/validation.js';
import { assertAdmin, assertStaff } from '../domain/permissions.js';
import { OPEN_STATUSES } from './tickets.js';

export function renderMacro(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (all, k) => (Object.hasOwn(vars, k) ? vars[k] : all));
}

export function createMacroHandlers({ macros, users, tickets, comments }) {
  const mustUser = id => {
    const u = users.get(id);
    if (!u) throw notFoundError(`usuário não encontrado: ${id}`);
    return u;
  };

  return {
    create({ name, text, setStatus = null } = {}, actorId) {
      assertAdmin(mustUser(actorId), 'criar resposta pronta');
      const n = requireText(name, 'nome', { min: 2, max: 40 });
      const body = requireText(text, 'texto', { max: 2000 });
      const status = setStatus === null ? null : oneOf(setStatus, 'status', OPEN_STATUSES);
      if (macros.byName(n)) throw conflictError(`resposta pronta já existe: ${n}`);
      return macros.insert({ name: n, text: body, setStatus: status });
    },
    list() {
      return macros.list();
    },
    /** Comenta (público) com o texto renderizado e, se a macro mandar, muda o status. */
    apply(ticketId, macroId, actorId) {
      const actor = mustUser(actorId);
      assertStaff(actor, 'aplicar resposta pronta');
      const macro = macros.get(macroId);
      if (!macro) throw notFoundError(`resposta pronta não encontrada: ${macroId}`);
      const ticket = tickets.get(ticketId);
      const requester = users.get(ticket.requesterId);
      const text = renderMacro(macro.text, { cliente: requester.name, chamado: ticket.id, atendente: actor.name });
      const comment = comments.add(ticketId, actorId, text);
      const after = macro.setStatus ? tickets.changeStatus(ticketId, macro.setStatus, actorId) : tickets.get(ticketId);
      return { comment, ticket: after };
    },
  };
}
