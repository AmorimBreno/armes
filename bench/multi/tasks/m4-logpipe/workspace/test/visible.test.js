import test from 'node:test';
import assert from 'node:assert/strict';
import { ingest, aggregate, render, runPipeline } from '../src/index.js';

const LOG = '1.1.1.1 - - [01/Mar/2024:10:00:00 +0000] "GET /a/1 HTTP/1.1" 200 100\n{"ts":1709287800,"ip":"2.2.2.2","path":"/a/2","status":500,"duration_ms":20}';

test('ingestão', () => {
  const { records, errors } = ingest(LOG);
  assert.deepEqual(errors, []);
  assert.deepEqual(records.map(r => [r.line, r.ip, r.path, r.status, r.ts]), [[1, '1.1.1.1', '/a/1', 200, Date.UTC(2024, 2, 1, 10)], [2, '2.2.2.2', '/a/2', 500, 1709287800000]]);
});
test('agregação', () => {
  const { records } = ingest(LOG);
  assert.deepEqual(aggregate(records, { groupBy: ['ip'], metrics: { n: 'count' } }), [{ ip: '1.1.1.1', n: 1 }, { ip: '2.2.2.2', n: 1 }]);
});
test('relatório', () => {
  assert.equal(render([{ a: 'x', n: 5 }]), 'a  n\n-  -\nx  5\n');
});
test('pipeline', () => {
  const r = runPipeline(LOG, { routes: true, groupBy: ['route'], metrics: { n: 'count' } });
  assert.deepEqual(r.rows, [{ route: '/a/:id', n: 2 }]);
});
