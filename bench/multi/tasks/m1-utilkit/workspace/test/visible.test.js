import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, stringifyCSV, formatDate, formatDuration, parseDuration, nextRun, validate, render } from '../src/index.js';

test('csv', () => {
  assert.deepEqual(parseCSV('a,"b,c"\n1,"x ""y"""\n'), [['a', 'b,c'], ['1', 'x "y"']]);
  assert.equal(stringifyCSV([['a', 'b,c']]), 'a,"b,c"\n');
});
test('datas e durações', () => {
  assert.equal(formatDate(new Date(Date.UTC(2024, 0, 5, 9, 3)), 'DD/MM/YYYY HH:mm'), '05/01/2024 09:03');
  assert.equal(parseDuration('1h30m'), 5400000);
  assert.equal(formatDuration(5400000), '1h 30m');
});
test('cron', () => {
  assert.equal(nextRun('0 9 * * 1-5', new Date(Date.UTC(2024, 0, 6))).toISOString(), '2024-01-08T09:00:00.000Z');
});
test('schema', () => {
  const r = validate({ type: 'object', required: ['a'], properties: { b: { type: 'string' } } }, { b: 1 });
  assert.equal(r.valid, false);
  assert.deepEqual(r.errors.map(e => `${e.path}|${e.keyword}`).sort(), ['/b|type', '|required']);
});
test('template', () => {
  assert.equal(render('Olá, {{nome}}!{{#itens}} {{.}}{{/itens}}', { nome: '<Ana>', itens: [1, 2] }), 'Olá, &lt;Ana&gt;! 1 2');
});
