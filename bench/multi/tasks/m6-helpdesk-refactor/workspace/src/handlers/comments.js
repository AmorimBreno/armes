import { db, nextId } from '../db.js';
import { err, clone, now, fmtDate, cut } from '../legacy.js';

export function addComment(ticketId, authorId, text, opts) {
  const internal = opts && opts.internal ? true : false;
  const author = db.users.find(u => u.id === authorId);
  if (!author) throw err('NOT_FOUND', 'usuário não encontrado: ' + authorId);
  const ticket = db.tickets.find(t => t.id === ticketId);
  if (!ticket) throw err('NOT_FOUND', 'chamado não encontrado: ' + ticketId);
  const staff = author.role === 'agent' || author.role === 'admin';
  if (!staff && author.id !== ticket.requesterId) throw err('FORBIDDEN', 'sem acesso ao chamado');
  if (ticket.status === 'closed') throw err('CONFLICT', 'chamado encerrado: ' + ticketId);
  if (typeof text !== 'string' || !text.trim()) throw err('VALIDATION', 'comentário obrigatório');
  const body = text.trim();
  if (body.length > 2000) throw err('VALIDATION', 'comentário muito longo');
  if (internal && !staff) throw err('FORBIDDEN', 'nota interna: permitido só para atendentes');
  const c = { id: nextId('c'), ticketId, authorId, text: body, internal, createdAt: now() };
  db.comments.push(c);
  if (!internal) {
    if (staff) {
      db.outbox.push({ id: nextId('n'), to: ticket.requesterId, subject: 'Nova resposta no chamado ' + ticketId, body: cut(body, 80), at: now() });
    } else if (ticket.assigneeId) {
      db.outbox.push({ id: nextId('n'), to: ticket.assigneeId, subject: 'Cliente respondeu o chamado ' + ticketId, body: cut(body, 80), at: now() });
    }
  }
  const out = clone(c);
  out.when = fmtDate(c.createdAt);
  return out;
}

export function listComments(ticketId, viewerId) {
  const viewer = db.users.find(u => u.id === viewerId);
  if (!viewer) throw err('NOT_FOUND', 'usuário não encontrado: ' + viewerId);
  const ticket = db.tickets.find(t => t.id === ticketId);
  if (!ticket) throw err('NOT_FOUND', 'chamado não encontrado: ' + ticketId);
  const staff = viewer.role === 'agent' || viewer.role === 'admin';
  if (!staff && viewer.id !== ticket.requesterId) throw err('FORBIDDEN', 'sem acesso ao chamado');
  const out = [];
  for (const c of db.comments) {
    if (c.ticketId !== ticketId) continue;
    if (c.internal && !staff) continue;
    const v = clone(c);
    v.when = fmtDate(c.createdAt);
    out.push(v);
  }
  return out;
}
