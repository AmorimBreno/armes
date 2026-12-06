import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createApp, AppError } from '../src/index.js';

const T0 = Date.UTC(2024, 4, 6, 12);
const H = 3600000;

function setup() {
  let now = T0;
  const app = createApp({ clock: () => now });
  app.users.create({ name: 'Ada', email: 'ada@ex.com', role: 'admin' });
  app.users.create({ name: 'Beto', email: 'beto@ex.com', role: 'agent' });
  app.users.create({ name: 'Carla', email: 'carla@ex.com' });
  return { app, tick: ms => { now += ms; } };
}

test('comportamento: chamado, comentário e encerramento', () => {
  const { app, tick } = setup();
  const t = app.tickets.create({ title: 'Sem acesso ao e-mail', priority: 'high', requesterId: 'u3' });
  assert.deepEqual([t.id, t.status, t.slug, t.slaDeadline], ['t1', 'open', 'sem-acesso-ao-e-mail', T0 + 8 * H]);
  tick(H);
  const c = app.comments.add('t1', 'u2', 'Verificando');
  assert.equal(c.when, '06/05/2024 13:00');
  const closed = app.tickets.close('t1', 'u2', 'Senha redefinida');
  assert.deepEqual([closed.status, closed.closedAt], ['closed', T0 + H]);
  assert.deepEqual(app.outbox().map(n => n.subject), ['Chamado t1 aberto', 'Nova resposta no chamado t1', 'Chamado t1 encerrado']);
});

test('comportamento: erros tipados', () => {
  const { app } = setup();
  assert.throws(() => app.users.create({ name: 'Zé', email: 'ze@ex' }), e => e instanceof AppError && e.code === 'VALIDATION');
  assert.throws(() => app.tickets.create({ title: 'abc', requesterId: 'u9' }), e => e instanceof AppError && e.code === 'NOT_FOUND');
});

test('estrutura: legacy.js removido e handlers sem acesso direto ao banco', () => {
  const src = new URL('../src/', import.meta.url);
  assert.equal(fs.existsSync(new URL('legacy.js', src)), false, 'src/legacy.js ainda existe');
  for (const f of fs.readdirSync(new URL('handlers/', src))) {
    const text = fs.readFileSync(new URL(`handlers/${f}`, src), 'utf8');
    assert.doesNotMatch(text, /from\s+['"]\.\.\/db\.js['"]/, `handlers/${f} importa db.js`);
  }
});
