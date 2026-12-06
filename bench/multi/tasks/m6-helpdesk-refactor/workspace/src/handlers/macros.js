import { db, nextId } from '../db.js';
import { err, clone, now, fmtDate, cut } from '../legacy.js';

export function createMacro(data, actorId) {
  data = data || {};
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  if (actor.role !== 'admin') throw err('FORBIDDEN', 'criar resposta pronta: permitido só para administradores');
  if (typeof data.name !== 'string' || !data.name.trim()) throw err('VALIDATION', 'nome obrigatório');
  const name = data.name.trim();
  if (name.length < 2) throw err('VALIDATION', 'nome muito curto');
  if (name.length > 40) throw err('VALIDATION', 'nome muito longo');
  if (typeof data.text !== 'string' || !data.text.trim()) throw err('VALIDATION', 'texto obrigatório');
  const text = data.text.trim();
  if (text.length > 2000) throw err('VALIDATION', 'texto muito longo');
  let setStatus = data.setStatus === undefined ? null : data.setStatus;
  if (setStatus !== null && !['open', 'in_progress', 'waiting'].includes(setStatus)) throw err('VALIDATION', 'status inválido: ' + setStatus);
  if (db.macros.find(m => m.name.toLowerCase() === name.toLowerCase())) throw err('CONFLICT', 'resposta pronta já existe: ' + name);
  const macro = { id: nextId('m'), name, text, setStatus };
  db.macros.push(macro);
  return clone(macro);
}

export function listMacros() {
  return db.macros.map(m => clone(m));
}

export function applyMacro(ticketId, macroId, actorId) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  if (actor.role !== 'agent' && actor.role !== 'admin') throw err('FORBIDDEN', 'aplicar resposta pronta: permitido só para atendentes');
  const macro = db.macros.find(m => m.id === macroId);
  if (!macro) throw err('NOT_FOUND', 'resposta pronta não encontrada: ' + macroId);
  const ticket = db.tickets.find(t => t.id === ticketId);
  if (!ticket) throw err('NOT_FOUND', 'chamado não encontrado: ' + ticketId);
  const requester = db.users.find(u => u.id === ticket.requesterId);
  const vars = { cliente: requester.name, chamado: ticket.id, atendente: actor.name };
  const text = macro.text.replace(/\{\{(\w+)\}\}/g, (all, k) => (Object.hasOwn(vars, k) ? vars[k] : all));
  // comentário público (mesmas regras do addComment)
  if (ticket.status === 'closed') throw err('CONFLICT', 'chamado encerrado: ' + ticketId);
  const body = text.trim();
  if (!body) throw err('VALIDATION', 'comentário obrigatório');
  if (body.length > 2000) throw err('VALIDATION', 'comentário muito longo');
  const c = { id: nextId('c'), ticketId, authorId: actorId, text: body, internal: false, createdAt: now() };
  db.comments.push(c);
  db.outbox.push({ id: nextId('n'), to: ticket.requesterId, subject: 'Nova resposta no chamado ' + ticketId, body: cut(body, 80), at: now() });
  const comment = clone(c);
  comment.when = fmtDate(c.createdAt);
  // muda o status se a macro pedir
  if (macro.setStatus) {
    ticket.status = macro.setStatus;
    ticket.updatedAt = now();
  }
  const out = clone(ticket);
  const hours = { urgent: 4, high: 8, normal: 24, low: 72 }[ticket.priority];
  out.slaDeadline = ticket.createdAt + hours * 3600000;
  out.breached = now() > out.slaDeadline;
  return { comment, ticket: out };
}
