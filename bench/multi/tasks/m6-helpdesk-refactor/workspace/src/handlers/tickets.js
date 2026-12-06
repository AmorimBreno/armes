import { db, nextId } from '../db.js';
import { err, clone, now, slugify } from '../legacy.js';

// prazo do SLA em horas por prioridade
function calcSla(t) {
  const hours = { urgent: 4, high: 8, normal: 24, low: 72 }[t.priority];
  return t.createdAt + hours * 3600000;
}

function decorate(t) {
  const out = clone(t);
  out.slaDeadline = calcSla(t);
  if (t.status === 'closed') out.breached = t.closedAt > out.slaDeadline;
  else out.breached = now() > out.slaDeadline;
  return out;
}

function findTicket(id) {
  const t = db.tickets.find(x => x.id === id);
  if (!t) throw err('NOT_FOUND', 'chamado não encontrado: ' + id);
  return t;
}

export function createTicket(data) {
  data = data || {};
  if (typeof data.title !== 'string' || !data.title.trim()) throw err('VALIDATION', 'título obrigatório');
  const title = data.title.trim();
  if (title.length < 3) throw err('VALIDATION', 'título muito curto');
  if (title.length > 120) throw err('VALIDATION', 'título muito longo');
  let body = data.body;
  if (body === undefined) body = '';
  if (typeof body !== 'string') throw err('VALIDATION', 'descrição inválida');
  let priority = data.priority;
  if (priority === undefined || priority === null) priority = 'normal';
  if (!['urgent', 'high', 'normal', 'low'].includes(priority)) throw err('VALIDATION', 'prioridade inválida: ' + data.priority);
  const requester = db.users.find(u => u.id === data.requesterId);
  if (!requester) throw err('NOT_FOUND', 'usuário não encontrado: ' + data.requesterId);
  if (!requester.active) throw err('FORBIDDEN', 'usuário inativo');
  const ts = now();
  const ticket = {
    id: nextId('t'), title, body: body.trim(), priority, requesterId: data.requesterId, assigneeId: null, status: 'open',
    slug: slugify(title), createdAt: ts, updatedAt: ts, closedAt: null, resolution: null, tags: [], rating: null, escalated: 0,
  };
  db.tickets.push(ticket);
  db.outbox.push({ id: nextId('n'), to: requester.id, subject: 'Chamado ' + ticket.id + ' aberto', body: title, at: now() });
  return decorate(ticket);
}

export function assignTicket(id, agentId, actorId) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  if (actor.role !== 'agent' && actor.role !== 'admin') throw err('FORBIDDEN', 'atribuir: permitido só para atendentes');
  const agent = db.users.find(u => u.id === agentId);
  if (!agent) throw err('NOT_FOUND', 'usuário não encontrado: ' + agentId);
  if (agent.role !== 'agent' && agent.role !== 'admin') throw err('VALIDATION', 'responsável precisa ser atendente');
  const t = findTicket(id);
  if (t.status === 'closed') throw err('CONFLICT', 'chamado encerrado: ' + id);
  t.assigneeId = agentId;
  if (t.status === 'open') t.status = 'in_progress';
  t.updatedAt = now();
  db.outbox.push({ id: nextId('n'), to: agentId, subject: 'Chamado ' + id + ' atribuído a você', body: t.title + ' (prioridade ' + t.priority + ')', at: now() });
  return decorate(t);
}

export function changeStatus(id, status, actorId) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  if (actor.role !== 'agent' && actor.role !== 'admin') throw err('FORBIDDEN', 'mudar status: permitido só para atendentes');
  if (!['open', 'in_progress', 'waiting'].includes(status)) throw err('VALIDATION', 'status inválido: ' + status);
  const t = findTicket(id);
  if (t.status === 'closed') throw err('CONFLICT', 'chamado encerrado: ' + id);
  t.status = status;
  t.updatedAt = now();
  return decorate(t);
}

export function closeTicket(id, actorId, resolution) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  const t = findTicket(id);
  const staff = actor.role === 'agent' || actor.role === 'admin';
  if (!staff && actor.id !== t.requesterId) throw err('FORBIDDEN', 'sem permissão para encerrar');
  if (t.status === 'closed') throw err('CONFLICT', 'chamado encerrado: ' + id);
  const res = String(resolution ?? '').trim();
  if (staff && !res) throw err('VALIDATION', 'resolução obrigatória');
  const ts = now();
  t.status = 'closed';
  t.closedAt = ts;
  t.updatedAt = ts;
  t.resolution = res || null;
  db.outbox.push({ id: nextId('n'), to: t.requesterId, subject: 'Chamado ' + id + ' encerrado', body: 'Resolução: ' + (t.resolution || '(sem descrição)'), at: now() });
  return decorate(t);
}

export function addTag(id, tag, actorId) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  if (actor.role !== 'agent' && actor.role !== 'admin') throw err('FORBIDDEN', 'etiquetar: permitido só para atendentes');
  const tg = String(tag ?? '').trim().toLowerCase();
  if (!/^[a-z0-9-]{2,20}$/.test(tg)) throw err('VALIDATION', 'etiqueta inválida: ' + tag);
  const t = findTicket(id);
  if (t.status === 'closed') throw err('CONFLICT', 'chamado encerrado: ' + id);
  if (t.tags.includes(tg)) return decorate(t);
  if (t.tags.length >= 10) throw err('VALIDATION', 'no máximo 10 etiquetas');
  t.tags = [...t.tags, tg].sort();
  t.updatedAt = now();
  return decorate(t);
}

export function removeTag(id, tag, actorId) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  if (actor.role !== 'agent' && actor.role !== 'admin') throw err('FORBIDDEN', 'etiquetar: permitido só para atendentes');
  const tg = String(tag ?? '').trim().toLowerCase();
  if (!/^[a-z0-9-]{2,20}$/.test(tg)) throw err('VALIDATION', 'etiqueta inválida: ' + tag);
  const t = findTicket(id);
  t.tags = t.tags.filter(x => x !== tg);
  t.updatedAt = now();
  return decorate(t);
}

export function rateTicket(id, actorId, score, comment) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  const t = findTicket(id);
  if (actor.id !== t.requesterId) throw err('FORBIDDEN', 'só quem abriu o chamado pode avaliar');
  if (t.status !== 'closed') throw err('CONFLICT', 'o chamado ainda não foi encerrado');
  if (t.rating) throw err('CONFLICT', 'chamado já avaliado');
  if (!Number.isInteger(score) || score < 1 || score > 5) throw err('VALIDATION', 'nota deve ser inteiro de 1 a 5');
  const c = typeof comment === 'string' ? comment.trim() : '';
  if (c.length > 500) throw err('VALIDATION', 'comentário muito longo');
  t.rating = { score, comment: c, at: now() };
  return decorate(t);
}

function queueOrder(a, b) {
  const rank = { urgent: 0, high: 1, normal: 2, low: 3 };
  return rank[a.priority] - rank[b.priority] || a.createdAt - b.createdAt || Number(a.id.slice(1)) - Number(b.id.slice(1));
}

export function escalateOverdue(actorId, at) {
  const actor = db.users.find(u => u.id === actorId);
  if (!actor) throw err('NOT_FOUND', 'usuário não encontrado: ' + actorId);
  if (actor.role !== 'agent' && actor.role !== 'admin') throw err('FORBIDDEN', 'escalar: permitido só para atendentes');
  const ts = at === undefined ? now() : at;
  const due = [];
  for (const t of db.tickets) {
    if (t.status === 'closed' || t.priority === 'urgent') continue;
    const hours = { urgent: 4, high: 8, normal: 24, low: 72 }[t.priority];
    if (ts > t.createdAt + hours * 3600000) due.push(t);
  }
  due.sort(queueOrder);
  const up = { low: 'normal', normal: 'high', high: 'urgent' };
  for (const t of due) {
    t.priority = up[t.priority];
    t.escalated += 1;
    t.updatedAt = ts;
    if (t.assigneeId) db.outbox.push({ id: nextId('n'), to: t.assigneeId, subject: 'Chamado ' + t.id + ' escalado para ' + t.priority, body: t.title, at: now() });
  }
  return due.map(t => t.id);
}

export function getTicket(id) {
  return decorate(findTicket(id));
}

export function listTickets(filter) {
  const f = filter || {};
  const q = f.q ? String(f.q).toLowerCase() : null;
  const out = [];
  for (const t of db.tickets) {
    if (f.status !== undefined && t.status !== f.status) continue;
    if (f.priority !== undefined && t.priority !== f.priority) continue;
    if (f.tag !== undefined && !t.tags.includes(f.tag)) continue;
    if (f.assigneeId !== undefined && t.assigneeId !== f.assigneeId) continue;
    if (f.requesterId !== undefined && t.requesterId !== f.requesterId) continue;
    if (q && !t.title.toLowerCase().includes(q) && !t.body.toLowerCase().includes(q)) continue;
    out.push(t);
  }
  out.sort((a, b) => {
    const rank = { urgent: 0, high: 1, normal: 2, low: 3 };
    return rank[a.priority] - rank[b.priority] || a.createdAt - b.createdAt || Number(a.id.slice(1)) - Number(b.id.slice(1));
  });
  return out.map(decorate);
}
