import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp, AppError, formatDate, slugify } from '../src/index.js';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const T0 = Date.UTC(2024, 4, 6, 12);
const H = 3600000, MIN = 60000;

function setup() {
  let now = T0;
  const app = createApp({ clock: () => now });
  const env = { app, tick: ms => { now += ms; }, at: t => { now = t; } };
  app.users.create({ name: 'Ada', email: 'ADA@ex.com', role: 'admin' }); // u1
  app.users.create({ name: 'Beto', email: 'beto@ex.com', role: 'agent' }); // u2
  app.users.create({ name: 'Carla', email: 'carla@ex.com' }); // u3
  app.users.create({ name: 'Davi', email: 'davi@ex.com' }); // u4
  return env;
}
const code = fn => {
  try { fn(); } catch (e) { assert.ok(e instanceof AppError, `não é AppError: ${e}`); return e.code; }
  return 'ok';
};

// ---------------- comportamento (igual antes e depois da refatoração) ----------------
test('usuários: criação, validação, conflito, atualização e listagem', () => {
  const { app } = setup();
  assert.deepEqual(app.users.get('u1'), { id: 'u1', name: 'Ada', email: 'ada@ex.com', role: 'admin', active: true });
  assert.equal(code(() => app.users.create({ name: 'X', email: 'x@ex.com' })), 'VALIDATION');
  assert.equal(code(() => app.users.create({ name: 'Xavier', email: 'x@ex' })), 'VALIDATION');
  assert.equal(code(() => app.users.create({ name: 'Xavier', email: 'x@ex.com', role: 'root' })), 'VALIDATION');
  assert.equal(code(() => app.users.create({ name: 'Outra Ada', email: ' ada@EX.com ' })), 'CONFLICT');
  assert.equal(code(() => app.users.update('u3', { email: 'beto@ex.com' })), 'CONFLICT');
  assert.equal(code(() => app.users.update('u9', { name: 'Nome' })), 'NOT_FOUND');
  assert.equal(code(() => app.users.update('u3', { role: undefined })), 'VALIDATION');
  assert.deepEqual(app.users.update('u3', { name: ' Carla Dias ', email: 'CARLA@ex.com', active: 0, foo: 1 }), { id: 'u3', name: 'Carla Dias', email: 'carla@ex.com', role: 'customer', active: false });
  assert.deepEqual(app.users.list({ role: 'customer' }).map(u => u.id), ['u3', 'u4']);
  assert.equal(app.users.list().length, 4);
  assert.equal(code(() => app.users.list({ role: 'chefe' })), 'VALIDATION');
  const u = app.users.get('u1');
  u.name = 'mudado';
  assert.equal(app.users.get('u1').name, 'Ada');
});
test('chamados: criação com padrões, slug, prazo e notificação', () => {
  const { app } = setup();
  const t = app.tickets.create({ title: '  Impressora não liga!  ', requesterId: 'u3' });
  assert.deepEqual(t, {
    id: 't1', title: 'Impressora não liga!', body: '', priority: 'normal', requesterId: 'u3', assigneeId: null, status: 'open',
    slug: 'impressora-nao-liga', createdAt: T0, updatedAt: T0, closedAt: null, resolution: null, tags: [], rating: null, escalated: 0,
    slaDeadline: T0 + 24 * H, breached: false,
  });
  assert.deepEqual(app.outbox(), [{ id: 'n1', to: 'u3', subject: 'Chamado t1 aberto', body: 'Impressora não liga!', at: T0 }]);
});
test('chamados: validações na criação', () => {
  const { app } = setup();
  assert.equal(code(() => app.tickets.create({ title: 'ab', requesterId: 'u3' })), 'VALIDATION');
  assert.equal(code(() => app.tickets.create({ title: 'x'.repeat(121), requesterId: 'u3' })), 'VALIDATION');
  assert.equal(code(() => app.tickets.create({ title: 'abc', priority: 'alta', requesterId: 'u3' })), 'VALIDATION');
  assert.equal(code(() => app.tickets.create({ title: 'abc', body: 5, requesterId: 'u3' })), 'VALIDATION');
  assert.equal(code(() => app.tickets.create({ title: 'abc', requesterId: 'u99' })), 'NOT_FOUND');
  app.users.update('u4', { active: false });
  assert.equal(code(() => app.tickets.create({ title: 'abc', requesterId: 'u4' })), 'FORBIDDEN');
  assert.equal(app.outbox().length, 0);
  assert.equal(app.tickets.create({ title: 'abc', body: '  corpo ', priority: 'low', requesterId: 'u3' }).body, 'corpo');
});
test('atribuição: permissões, responsável atendente e status', () => {
  const { app, tick } = setup();
  app.tickets.create({ title: 'Sem rede', requesterId: 'u3', priority: 'high' });
  tick(5 * MIN);
  assert.equal(code(() => app.tickets.assign('t1', 'u2', 'u3')), 'FORBIDDEN');
  assert.equal(code(() => app.tickets.assign('t1', 'u4', 'u2')), 'VALIDATION');
  assert.equal(code(() => app.tickets.assign('t9', 'u2', 'u2')), 'NOT_FOUND');
  const t = app.tickets.assign('t1', 'u2', 'u1');
  assert.deepEqual([t.assigneeId, t.status, t.updatedAt], ['u2', 'in_progress', T0 + 5 * MIN]);
  app.tickets.changeStatus('t1', 'waiting', 'u2');
  assert.equal(app.tickets.assign('t1', 'u1', 'u2').status, 'waiting');
  assert.deepEqual(app.outbox().slice(1).map(n => [n.to, n.subject, n.body]), [['u2', 'Chamado t1 atribuído a você', 'Sem rede (prioridade high)'], ['u1', 'Chamado t1 atribuído a você', 'Sem rede (prioridade high)']]);
});
test('mudança de status e encerramento', () => {
  const { app, tick } = setup();
  app.tickets.create({ title: 'Erro 500', requesterId: 'u3' });
  app.tickets.create({ title: 'Senha', requesterId: 'u3' });
  assert.equal(code(() => app.tickets.changeStatus('t1', 'closed', 'u2')), 'VALIDATION');
  assert.equal(code(() => app.tickets.changeStatus('t1', 'waiting', 'u3')), 'FORBIDDEN');
  assert.equal(code(() => app.tickets.close('t1', 'u4', 'x')), 'FORBIDDEN');
  assert.equal(code(() => app.tickets.close('t1', 'u2', '   ')), 'VALIDATION');
  tick(H);
  const c = app.tickets.close('t1', 'u2', '  Reiniciado o servidor ');
  assert.deepEqual([c.status, c.closedAt, c.resolution, c.updatedAt], ['closed', T0 + H, 'Reiniciado o servidor', T0 + H]);
  const d = app.tickets.close('t2', 'u3');
  assert.equal(d.resolution, null);
  assert.equal(code(() => app.tickets.close('t2', 'u3')), 'CONFLICT');
  assert.equal(code(() => app.tickets.changeStatus('t2', 'open', 'u2')), 'CONFLICT');
  assert.equal(code(() => app.tickets.assign('t2', 'u2', 'u2')), 'CONFLICT');
  assert.deepEqual(app.outbox().slice(2).map(n => [n.to, n.subject, n.body]), [['u3', 'Chamado t1 encerrado', 'Resolução: Reiniciado o servidor'], ['u3', 'Chamado t2 encerrado', 'Resolução: (sem descrição)']]);
});
test('listagem: filtros, busca e ordem da fila', () => {
  const { app, tick } = setup();
  for (let i = 0; i < 10; i++) app.tickets.create({ title: `Chamado ${i}`, requesterId: i % 2 ? 'u3' : 'u4' });
  tick(MIN);
  app.tickets.create({ title: 'Servidor fora do ar', body: 'URGENTE produção', priority: 'urgent', requesterId: 'u3' });
  app.tickets.create({ title: 'Dúvida', priority: 'low', requesterId: 'u3' });
  app.tickets.create({ title: 'VPN', priority: 'urgent', requesterId: 'u4' });
  app.tickets.assign('t2', 'u2', 'u2');
  assert.deepEqual(app.tickets.list().map(t => t.id), ['t11', 't13', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't12']);
  assert.deepEqual(app.tickets.list({ q: 'produção' }).map(t => t.id), ['t11']);
  assert.deepEqual(app.tickets.list({ q: 'CHAMADO 1' }).map(t => t.id), ['t2']);
  assert.deepEqual(app.tickets.list({ priority: 'urgent', requesterId: 'u4' }).map(t => t.id), ['t13']);
  assert.deepEqual(app.tickets.list({ assigneeId: 'u2' }).map(t => t.id), ['t2']);
  assert.equal(app.tickets.list({ assigneeId: null }).length, 12);
  assert.deepEqual(app.tickets.list({ status: 'in_progress' }).map(t => t.id), ['t2']);
});
test('SLA: prazo por prioridade, estouro aberto e encerrado, relatório', () => {
  const { app, at } = setup();
  app.tickets.create({ title: 'urgente', priority: 'urgent', requesterId: 'u3' });
  app.tickets.create({ title: 'normal', requesterId: 'u3' });
  app.tickets.create({ title: 'baixa', priority: 'low', requesterId: 'u3' });
  app.tickets.create({ title: 'alta', priority: 'high', requesterId: 'u3' });
  assert.deepEqual(app.tickets.list().map(t => t.slaDeadline - T0), [4 * H, 8 * H, 24 * H, 72 * H]);
  at(T0 + 4 * H);
  assert.equal(app.tickets.get('t1').breached, false);
  at(T0 + 4 * H + 1);
  assert.equal(app.tickets.get('t1').breached, true);
  at(T0 + 5 * H);
  app.tickets.close('t1', 'u2', 'ok');
  app.tickets.close('t2', 'u2', 'ok');
  at(T0 + 100 * H);
  assert.equal(app.tickets.get('t1').breached, true);
  assert.equal(app.tickets.get('t2').breached, false);
  assert.deepEqual(app.reports.sla(T0 + 30 * H), {
    total: 4, breached: 2,
    byPriority: { urgent: { total: 1, breached: 1 }, high: { total: 1, breached: 1 }, normal: { total: 1, breached: 0 }, low: { total: 1, breached: 0 } },
  });
  assert.equal(app.reports.sla().breached, 3);
});
test('comentários: acesso, notas internas, notificações e data formatada', () => {
  const { app, tick } = setup();
  app.tickets.create({ title: 'Acesso', requesterId: 'u3' });
  tick(90 * MIN);
  const long = 'a'.repeat(100);
  const c1 = app.comments.add('t1', 'u3', '  primeira mensagem ');
  assert.deepEqual(c1, { id: 'c1', ticketId: 't1', authorId: 'u3', text: 'primeira mensagem', internal: false, createdAt: T0 + 90 * MIN, when: '06/05/2024 13:30' });
  app.comments.add('t1', 'u2', long);
  app.comments.add('t1', 'u2', 'nota só para a equipe', { internal: true });
  app.tickets.assign('t1', 'u2', 'u1');
  app.comments.add('t1', 'u3', 'alguma novidade?');
  assert.equal(code(() => app.comments.add('t1', 'u4', 'intrometido')), 'FORBIDDEN');
  assert.equal(code(() => app.comments.add('t1', 'u3', 'x', { internal: true })), 'FORBIDDEN');
  assert.equal(code(() => app.comments.add('t1', 'u3', '   ')), 'VALIDATION');
  assert.equal(code(() => app.comments.add('t1', 'u3', 'b'.repeat(2001))), 'VALIDATION');
  assert.equal(code(() => app.comments.add('t7', 'u3', 'x')), 'NOT_FOUND');
  assert.deepEqual(app.comments.list('t1', 'u3').map(c => c.id), ['c1', 'c2', 'c4']);
  assert.deepEqual(app.comments.list('t1', 'u1').map(c => c.id), ['c1', 'c2', 'c3', 'c4']);
  assert.equal(code(() => app.comments.list('t1', 'u4')), 'FORBIDDEN');
  assert.deepEqual(app.outbox().map(n => [n.to, n.subject, n.body]), [
    ['u3', 'Chamado t1 aberto', 'Acesso'],
    ['u3', 'Nova resposta no chamado t1', 'a'.repeat(79) + '…'],
    ['u2', 'Chamado t1 atribuído a você', 'Acesso (prioridade normal)'],
    ['u2', 'Cliente respondeu o chamado t1', 'alguma novidade?'],
  ]);
  app.tickets.close('t1', 'u3');
  assert.equal(code(() => app.comments.add('t1', 'u2', 'depois')), 'CONFLICT');
});
test('etiquetas', () => {
  const { app, tick } = setup();
  app.tickets.create({ title: 'Etiquetas', requesterId: 'u3' });
  tick(MIN);
  assert.deepEqual(app.tickets.addTag('t1', ' Rede ', 'u2').tags, ['rede']);
  app.tickets.addTag('t1', 'vpn', 'u2');
  assert.deepEqual(app.tickets.addTag('t1', 'acesso-remoto', 'u2').tags, ['acesso-remoto', 'rede', 'vpn']);
  tick(MIN);
  assert.equal(app.tickets.addTag('t1', 'rede', 'u2').updatedAt, T0 + MIN);
  assert.equal(code(() => app.tickets.addTag('t1', 'x', 'u2')), 'VALIDATION');
  assert.equal(code(() => app.tickets.addTag('t1', 'com espaço', 'u2')), 'VALIDATION');
  assert.equal(code(() => app.tickets.addTag('t1', 'ok', 'u3')), 'FORBIDDEN');
  for (let i = 0; i < 7; i++) app.tickets.addTag('t1', `t${i}x`, 'u2');
  assert.equal(code(() => app.tickets.addTag('t1', 'demais', 'u2')), 'VALIDATION');
  assert.deepEqual(app.tickets.list({ tag: 'vpn' }).map(t => t.id), ['t1']);
  const removed = app.tickets.removeTag('t1', 'VPN', 'u2');
  assert.equal(removed.tags.length, 9);
  assert.equal(removed.updatedAt, T0 + 2 * MIN);
  assert.deepEqual(app.tickets.list({ tag: 'vpn' }), []);
  app.tickets.close('t1', 'u2', 'feito');
  assert.equal(code(() => app.tickets.addTag('t1', 'novo', 'u2')), 'CONFLICT');
  assert.equal(app.tickets.removeTag('t1', 'rede', 'u2').tags.includes('rede'), false);
});
test('avaliação de satisfação e relatório', () => {
  const { app, tick } = setup();
  for (const r of ['u3', 'u3', 'u4']) app.tickets.create({ title: 'Problema', requesterId: r });
  assert.equal(code(() => app.tickets.rate('t1', 'u3', 5)), 'CONFLICT');
  app.tickets.close('t1', 'u2', 'ok');
  app.tickets.close('t2', 'u3');
  app.tickets.close('t3', 'u2', 'ok');
  assert.equal(code(() => app.tickets.rate('t1', 'u4', 5)), 'FORBIDDEN');
  assert.equal(code(() => app.tickets.rate('t1', 'u2', 5)), 'FORBIDDEN');
  assert.equal(code(() => app.tickets.rate('t1', 'u3', 6)), 'VALIDATION');
  assert.equal(code(() => app.tickets.rate('t1', 'u3', 4.5)), 'VALIDATION');
  assert.equal(code(() => app.tickets.rate('t1', 'u3', 3, 'z'.repeat(501))), 'VALIDATION');
  tick(MIN);
  assert.deepEqual(app.tickets.rate('t1', 'u3', 5, '  ótimo ').rating, { score: 5, comment: 'ótimo', at: T0 + MIN });
  assert.equal(code(() => app.tickets.rate('t1', 'u3', 4)), 'CONFLICT');
  app.tickets.rate('t2', 'u3', 2);
  assert.equal(app.tickets.get('t2').rating.comment, '');
  app.tickets.rate('t3', 'u4', 4);
  assert.deepEqual(app.reports.csat(), { responses: 3, average: 3.67, distribution: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 } });
});
test('escalonamento de chamados com SLA estourado', () => {
  const { app } = setup();
  app.tickets.create({ title: 'baixa', priority: 'low', requesterId: 'u3' });
  app.tickets.create({ title: 'normal', requesterId: 'u3' });
  app.tickets.create({ title: 'urgente', priority: 'urgent', requesterId: 'u3' });
  app.tickets.create({ title: 'alta', priority: 'high', requesterId: 'u3' });
  app.tickets.create({ title: 'normal 2', requesterId: 'u4' });
  app.tickets.close('t4', 'u2', 'ok');
  app.tickets.assign('t2', 'u2', 'u2');
  assert.equal(code(() => app.tickets.escalateOverdue('u3', T0 + 25 * H)), 'FORBIDDEN');
  assert.deepEqual(app.tickets.escalateOverdue('u1', T0 + 25 * H), ['t2', 't5']);
  assert.deepEqual([app.tickets.get('t2').priority, app.tickets.get('t2').escalated, app.tickets.get('t2').updatedAt], ['high', 1, T0 + 25 * H]);
  assert.deepEqual(app.tickets.escalateOverdue('u1', T0 + 25 * H), ['t2', 't5']);
  assert.deepEqual(app.tickets.escalateOverdue('u1', T0 + 25 * H), []);
  assert.deepEqual(app.tickets.escalateOverdue('u1', T0 + 73 * H), ['t1']);
  assert.equal(app.tickets.get('t1').priority, 'normal');
  assert.equal(app.tickets.get('t4').priority, 'high');
  assert.deepEqual(app.outbox().filter(n => n.subject.includes('escalado')).map(n => [n.to, n.subject, n.body, n.at]), [
    ['u2', 'Chamado t2 escalado para high', 'normal', T0], ['u2', 'Chamado t2 escalado para urgent', 'normal', T0],
  ]);
});
test('respostas prontas: cadastro e aplicação', () => {
  const { app, tick } = setup();
  app.tickets.create({ title: 'Tela azul', requesterId: 'u3' });
  const text = 'Olá {{cliente}}, envie um print do erro no chamado {{chamado}}. {{x}} Att, {{atendente}}';
  assert.equal(code(() => app.macros.create({ name: 'Print', text }, 'u2')), 'FORBIDDEN');
  const m = app.macros.create({ name: ' Pedir print ', text, setStatus: 'waiting' }, 'u1');
  assert.deepEqual(m, { id: 'm1', name: 'Pedir print', text, setStatus: 'waiting' });
  assert.equal(code(() => app.macros.create({ name: 'pedir PRINT', text: 'x' }, 'u1')), 'CONFLICT');
  assert.equal(code(() => app.macros.create({ name: 'Fechar', text: 'x', setStatus: 'closed' }, 'u1')), 'VALIDATION');
  assert.equal(code(() => app.macros.create({ name: 'F', text: 'x' }, 'u1')), 'VALIDATION');
  app.macros.create({ name: 'Obrigado', text: 'Obrigado, {{cliente}}!' }, 'u1');
  assert.deepEqual(app.macros.list().map(x => x.id), ['m1', 'm2']);
  tick(MIN);
  assert.equal(code(() => app.macros.apply('t1', 'm1', 'u3')), 'FORBIDDEN');
  assert.equal(code(() => app.macros.apply('t1', 'm9', 'u2')), 'NOT_FOUND');
  assert.equal(code(() => app.macros.apply('t9', 'm1', 'u2')), 'NOT_FOUND');
  const r = app.macros.apply('t1', 'm1', 'u2');
  assert.deepEqual(r.comment, { id: 'c1', ticketId: 't1', authorId: 'u2', text: 'Olá Carla, envie um print do erro no chamado t1. {{x}} Att, Beto', internal: false, createdAt: T0 + MIN, when: '06/05/2024 12:01' });
  assert.deepEqual([r.ticket.status, r.ticket.updatedAt, r.ticket.slaDeadline], ['waiting', T0 + MIN, T0 + 24 * H]);
  const r2 = app.macros.apply('t1', 'm2', 'u1');
  assert.deepEqual([r2.comment.text, r2.ticket.status, r2.ticket.updatedAt], ['Obrigado, Carla!', 'waiting', T0 + MIN]);
  assert.deepEqual(app.outbox().slice(1).map(n => [n.to, n.subject, n.body]), [
    ['u3', 'Nova resposta no chamado t1', 'Olá Carla, envie um print do erro no chamado t1. {{x}} Att, Beto'],
    ['u3', 'Nova resposta no chamado t1', 'Obrigado, Carla!'],
  ]);
  app.tickets.close('t1', 'u2', 'ok');
  assert.equal(code(() => app.macros.apply('t1', 'm2', 'u2')), 'CONFLICT');
  assert.equal(app.comments.list('t1', 'u3').length, 2);
});
test('backlog por responsável', () => {
  const { app } = setup();
  for (let i = 0; i < 5; i++) app.tickets.create({ title: `Item ${i}`, requesterId: 'u3' });
  app.tickets.assign('t1', 'u2', 'u2');
  app.tickets.assign('t2', 'u2', 'u2');
  app.tickets.changeStatus('t2', 'waiting', 'u2');
  app.tickets.assign('t4', 'u1', 'u1');
  app.tickets.assign('t5', 'u1', 'u1');
  app.tickets.close('t5', 'u1', 'ok');
  assert.deepEqual(app.reports.backlog(), [
    { assigneeId: 'u2', open: 0, in_progress: 1, waiting: 1, total: 2 },
    { assigneeId: 'u1', open: 0, in_progress: 1, waiting: 0, total: 1 },
    { assigneeId: null, open: 1, in_progress: 0, waiting: 0, total: 1 },
  ]);
});
test('casos de borda: relatórios vazios, papel alterado, validações de resposta pronta', () => {
  const { app } = setup();
  assert.deepEqual(app.reports.csat(), { responses: 0, average: null, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  assert.deepEqual(app.reports.backlog(), []);
  assert.equal(app.reports.sla().total, 0);
  app.tickets.create({ title: 'Borda', requesterId: 'u3' });
  assert.equal(code(() => app.tickets.assign('t1', 'u4', 'u4')), 'FORBIDDEN');
  app.users.update('u4', { role: 'agent' });
  assert.equal(app.tickets.assign('t1', 'u4', 'u4').assigneeId, 'u4');
  assert.equal(code(() => app.tickets.get('t9')), 'NOT_FOUND');
  assert.equal(code(() => app.comments.list('t9', 'u1')), 'NOT_FOUND');
  assert.equal(code(() => app.macros.create({ name: 'n'.repeat(41), text: 'x' }, 'u1')), 'VALIDATION');
  assert.equal(code(() => app.macros.create({ name: 'Longa', text: 'x'.repeat(2001) }, 'u1')), 'VALIDATION');
  assert.equal(code(() => app.macros.create({ name: 'Vazia', text: '  ' }, 'u1')), 'VALIDATION');
  assert.equal(app.macros.create({ name: 'Nula', text: 'oi', setStatus: null }, 'u1').setStatus, null);
});
test('utilitários exportados e cópias defensivas', () => {
  assert.equal(formatDate(Date.UTC(2024, 0, 2, 3, 4)), '02/01/2024 03:04');
  assert.equal(slugify('  Ação & Reação: nº 1!! '), 'acao-reacao-n-1');
  assert.equal(slugify('x'.repeat(59) + ' yz'), 'x'.repeat(59));
  const { app } = setup();
  const t = app.tickets.create({ title: 'Cópia', requesterId: 'u3' });
  t.tags.push('hack');
  t.title = 'mudado';
  assert.deepEqual(app.tickets.get('t1').tags, []);
  assert.equal(app.tickets.get('t1').title, 'Cópia');
  app.outbox()[0].to = 'ninguém';
  assert.equal(app.outbox()[0].to, 'u3');
});

// ---------------- critérios estruturais da refatoração ----------------
function walk(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, rel));
    else if (e.name.endsWith('.js')) out.push(rel);
  }
  return out.sort();
}
const files = () => walk(SRC);
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const IMPORT_RE = /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
function importsOf(f) {
  const out = [];
  for (const m of read(f).matchAll(IMPORT_RE)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (!spec.startsWith('.')) continue;
    out.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), spec)));
  }
  return out;
}
const mod = f => import(pathToFileURL(path.join(SRC, f)).href);

test('estrutura: legacy.js removido; util/format.js com as funções de formatação', async () => {
  assert.equal(fs.existsSync(path.join(SRC, 'legacy.js')), false);
  const fmt = await mod('util/format.js');
  for (const name of ['formatDate', 'slugify', 'truncate']) assert.equal(typeof fmt[name], 'function', name);
  assert.equal(fmt.truncate('abcdef', 4), 'abc…');
  assert.equal(formatDate, fmt.formatDate);
});
test('estrutura: handlers não importam db.js; só repo/ e index.js importam', () => {
  const importers = files().filter(f => importsOf(f).includes('db.js'));
  assert.ok(importers.length > 0);
  for (const f of importers) assert.ok(f.startsWith('repo/') || f === 'index.js', `${f} importa db.js`);
});
test('estrutura: só repo/ acessa as tabelas do banco', () => {
  const offenders = files().filter(f => f !== 'db.js' && !f.startsWith('repo/') && /\bdb\.(users|tickets|comments|outbox|macros|seq)\b/.test(read(f)));
  assert.deepEqual(offenders, []);
  for (const r of ['repo/users.js', 'repo/tickets.js', 'repo/comments.js', 'repo/outbox.js', 'repo/macros.js']) assert.ok(fs.existsSync(path.join(SRC, r)), r);
});
test('estrutura: tabela de SLA e prioridades só em domain/sla.js', async () => {
  const sla = await mod('domain/sla.js');
  assert.deepEqual(sla.SLA_HOURS, { urgent: 4, high: 8, normal: 24, low: 72 });
  assert.equal(sla.slaDeadline({ createdAt: 0, priority: 'high' }), 8 * H);
  assert.equal(sla.isBreached({ createdAt: 0, priority: 'urgent', status: 'open' }, 4 * H + 1), true);
  assert.equal(sla.isBreached({ createdAt: 0, priority: 'urgent', status: 'closed', closedAt: H }, 99 * H), false);
  const offenders = files().filter(f => f !== 'domain/sla.js' && /\burgent\s*:/.test(read(f)));
  assert.deepEqual(offenders, []);
});
test('estrutura: regex de e-mail só em domain/validation.js', async () => {
  const withRegex = files().filter(f => read(f).includes('[^\\s@]+@'));
  assert.deepEqual(withRegex, ['domain/validation.js']);
  const v = await mod('domain/validation.js');
  assert.equal(v.validateEmail('  A@B.com '), 'a@b.com');
  assert.throws(() => v.validateEmail('a@b'), e => e instanceof AppError && e.code === 'VALIDATION');
});
test('estrutura: notificações só por notify.js', async () => {
  const offenders = files().filter(f => f.startsWith('handlers/') && /outbox/.test(read(f)));
  assert.deepEqual(offenders, []);
  assert.equal(typeof (await mod('notify.js')).createNotifier, 'function');
});
test('estrutura: sem estado global; cada app é isolado', async () => {
  const dbm = await mod('db.js');
  assert.equal(typeof dbm.createDb, 'function');
  assert.equal('db' in dbm, false);
  assert.equal('resetDb' in dbm, false);
  const a = createApp({ clock: () => 1000 });
  a.users.create({ name: 'Ana', email: 'ana@ex.com' });
  const b = createApp({ clock: () => 2000 });
  b.users.create({ name: 'Bia', email: 'bia@ex.com' });
  assert.deepEqual(a.users.list().map(u => u.name), ['Ana']);
  assert.deepEqual(b.users.list().map(u => [u.id, u.name]), [['u1', 'Bia']]);
  assert.equal(a.tickets.create({ title: 'abc', requesterId: 'u1' }).createdAt, 1000);
  assert.equal(b.tickets.create({ title: 'abc', requesterId: 'u1' }).createdAt, 2000);
});
test('estrutura: domain/ é puro (só importa domain/, errors.js e util/)', () => {
  const dom = files().filter(f => f.startsWith('domain/'));
  assert.ok(dom.includes('domain/permissions.js'));
  for (const f of dom) for (const i of importsOf(f)) assert.ok(i.startsWith('domain/') || i === 'errors.js' || i.startsWith('util/'), `${f} importa ${i}`);
});
test('estrutura: camadas sem dependência invertida (repo/ e notify.js não importam handlers/)', () => {
  const lower = files().filter(f => f.startsWith('repo/') || f === 'notify.js' || f === 'db.js');
  assert.ok(lower.filter(f => f.startsWith('repo/')).length >= 5);
  for (const f of lower) for (const i of importsOf(f)) assert.ok(!i.startsWith('handlers/') && i !== 'index.js', `${f} importa ${i}`);
  for (const f of files().filter(x => x.startsWith('handlers/'))) assert.ok(!importsOf(f).includes('index.js'), `${f} importa index.js`);
});
test('estrutura: nomes antigos eliminados e handlers enxutos', () => {
  const old = files().filter(f => /\b(calcSla|checkEmail|fmtDate|decorate|setClock|queueOrder)\b/.test(read(f)));
  assert.deepEqual(old, []);
  for (const f of files().filter(x => x.startsWith('handlers/'))) assert.ok(read(f).split('\n').length <= 160, `${f} tem mais de 160 linhas`);
});
test('estrutura: nenhum módulo morto e AppError vem de errors.js', async () => {
  const seen = new Set();
  const visit = f => { if (seen.has(f)) return; seen.add(f); for (const i of importsOf(f)) visit(i); };
  visit('index.js');
  assert.deepEqual(files().filter(f => !seen.has(f)), []);
  assert.equal((await mod('errors.js')).AppError, AppError);
});
