import test from 'node:test';
import assert from 'node:assert/strict';
import * as lib from '../src/index.js';
import * as ing from '../src/ingest.js';
import * as tr from '../src/transform.js';
import * as rep from '../src/report.js';

const { ingest, parseCLF, parseJSONLine, parseLogfmt, detectFormat, splitTarget, parseDurationMs, IngestError,
  getField, matches, where, normalizePath, bucket, aggregate, sortRows, sessionize, classifyUA, detectSpikes, formatValue, render, runPipeline } = lib;
const U = (...a) => Date.UTC(...a);
const base = { ts: null, ip: null, user: null, method: null, path: null, query: {}, status: null, bytes: 0, durationMs: null, referer: null, ua: null };
const R = o => ({ ...base, ...o });

test('camadas nos módulos certos', () => {
  assert.equal(lib.ingest, ing.ingest);
  assert.equal(lib.aggregate, tr.aggregate);
  assert.equal(lib.render, rep.render);
  assert.ok(new IngestError('x') instanceof Error);
});

// ---------- ingestão ----------
test('CLF combinado completo, com fuso e tempo de resposta', () => {
  const r = parseCLF('203.0.113.9 - ana [10/Oct/2024:13:55:36 -0300] "get /api/users/42?x=1&y=a+b%21 HTTP/1.1" 200 2326 "https://ex.com/" "Mozilla/5.0 \\"x\\"" 0.123');
  assert.deepEqual(r, R({ ts: U(2024, 9, 10, 16, 55, 36), ip: '203.0.113.9', user: 'ana', method: 'GET', path: '/api/users/42', query: { x: '1', y: 'a b!' },
    status: 200, bytes: 2326, durationMs: 123, referer: 'https://ex.com/', ua: 'Mozilla/5.0 "x"' }));
});
test('CLF comum, bytes "-", requisição "-", fuso positivo e HTTP/0.9', () => {
  assert.deepEqual(parseCLF('10.0.0.1 - - [01/Jan/2024:00:30:00 +0130] "-" 408 -'), R({ ts: U(2023, 11, 31, 23, 0), ip: '10.0.0.1', status: 408 }));
  assert.deepEqual(parseCLF('::1 - - [29/Feb/2024:23:59:59 +0000] "GET /" 304 0 "-" "-" 1.0005'), R({ ts: U(2024, 1, 29, 23, 59, 59), ip: '::1', method: 'GET', path: '/', status: 304, durationMs: 1000.5 }));
});
test('CLF inválido: data, requisição, status e forma', () => {
  const reason = l => { try { parseCLF(l); } catch (e) { assert.ok(e instanceof IngestError); return e.message; } return 'passou'; };
  assert.equal(reason('1.1.1.1 - - [30/Feb/2024:00:00:00 +0000] "GET / HTTP/1.1" 200 1'), 'data inválida');
  assert.equal(reason('1.1.1.1 - - [10/Foo/2024:00:00:00 +0000] "GET / HTTP/1.1" 200 1'), 'data inválida');
  assert.equal(reason('1.1.1.1 - - [10/Oct/2024:24:00:00 +0000] "GET / HTTP/1.1" 200 1'), 'data inválida');
  assert.equal(reason('1.1.1.1 - - [10/Oct/2024:00:00:00 +0000] "GET  / HTTP/1.1" 200 1'), 'requisição inválida');
  assert.equal(reason('1.1.1.1 - - [10/Oct/2024:00:00:00 +0000] "GET / HTTP/1.1 extra" 200 1'), 'requisição inválida');
  assert.equal(reason('1.1.1.1 - - [10/Oct/2024:00:00:00 +0000] "G3T / HTTP/1.1" 200 1'), 'método inválido');
  assert.equal(reason('1.1.1.1 - - [10/Oct/2024:00:00:00 +0000] "GET / HTTP/1.1" 099 1'), 'status inválido');
  assert.equal(reason('1.1.1.1 - - [10/Oct/2024:00:00:00 +0000] "GET / HTTP/1.1" 200'), 'linha CLF inválida');
});
test('splitTarget: URL absoluta, fragmento, decodificação tolerante e query', () => {
  assert.deepEqual(splitTarget('https://h.com:8080/a%20b/c?q=%E2%9C%93&q=2&flag&=x#frag'), { path: '/a b/c', query: { q: '2', flag: '' } });
  assert.deepEqual(splitTarget('/x%ZZ%41%C3?k%20=v%2'), { path: '/x%ZZA%C3', query: { 'k ': 'v%2' } });
  assert.deepEqual(splitTarget('?a=1'), { path: '/', query: { a: '1' } });
});
test('JSON por linha: apelidos, epoch em segundos e ms, ISO com fuso', () => {
  assert.deepEqual(parseJSONLine('{"time":"2024-03-01T10:00:00-03:00","remote_addr":"1.2.3.4","method":"post","url":"/api/x?id=7","code":"201","size":"512","duration":0.25,"user_agent":"curl","referrer":"r"}'),
    R({ ts: U(2024, 2, 1, 13), ip: '1.2.3.4', method: 'POST', path: '/api/x', query: { id: '7' }, status: 201, bytes: 512, durationMs: 250, ua: 'curl', referer: 'r' }));
  assert.equal(parseJSONLine('{"ts":1700000000}').ts, 1700000000000);
  assert.equal(parseJSONLine('{"ts":1700000000123}').ts, 1700000000123);
  assert.equal(parseJSONLine('{"timestamp":"1700000000.5"}').ts, 1700000000500);
  assert.equal(parseJSONLine('{"ts":1,"duration_ms":"12.5","latency":"9s"}').durationMs, 12.5);
  assert.equal(parseJSONLine('{"ts":1,"latency":"250us"}').durationMs, 0.25);
  assert.equal(parseJSONLine('{"ts":1,"time":null,"ip":7}').ip, '7');
});
test('JSON por linha: erros', () => {
  const reason = l => { try { parseJSONLine(l); } catch (e) { return e.message; } return 'passou'; };
  assert.equal(reason('{"time":'), 'JSON inválido');
  assert.equal(reason('[1]'), 'JSON não é objeto');
  assert.equal(reason('{"ip":"x"}'), 'sem timestamp');
  assert.equal(reason('{"ts":"ontem"}'), 'timestamp inválido');
  assert.equal(reason('{"ts":"2024-01-01T00:00:00"}'), 'timestamp inválido');
  assert.equal(reason('{"ts":1,"status":700}'), 'status inválido');
  assert.equal(reason('{"ts":1,"status":"20x"}'), 'status inválido');
  assert.equal(reason('{"ts":1,"bytes":-1}'), 'bytes inválido');
  assert.equal(reason('{"ts":1,"latency":"3h"}'), 'duração inválida');
  assert.equal(reason('{"ts":1,"method":"GE T"}'), 'método inválido');
});
test('logfmt: aspas, escapes, chave sem valor e unidades', () => {
  assert.deepEqual(parseLogfmt('ts=2024-05-05T05:05:05Z level=info ip=9.9.9.9 method=GET path="/busca?q=a b" status=404 bytes=0 dur=1.5s ua="Bot \\"x\\"" debug'),
    R({ ts: U(2024, 4, 5, 5, 5, 5), ip: '9.9.9.9', method: 'GET', path: '/busca', query: { q: 'a b' }, status: 404, durationMs: 1500, ua: 'Bot "x"' }));
  assert.equal(parseLogfmt('ts=5 latency=2m').durationMs, 120000);
  const reason = l => { try { parseLogfmt(l); } catch (e) { return e.message; } return 'passou'; };
  assert.equal(reason('ts=1 ua="aberto'), 'aspas não fechadas');
  assert.equal(reason('ts=1 ua="a"b'), 'logfmt inválido');
  assert.equal(reason('ts=1 =x'), 'logfmt inválido');
  assert.equal(reason('ts=1 a=b"c'), 'logfmt inválido');
  assert.equal(reason('level=info'), 'sem timestamp');
});
test('parseDurationMs', () => {
  assert.equal(parseDurationMs('15'), 15);
  assert.equal(parseDurationMs('0.5s'), 500);
  assert.equal(parseDurationMs('12µs'), 0.012);
  assert.equal(parseDurationMs(7), 7);
  assert.throws(() => parseDurationMs('1.5 h'), IngestError);
  assert.throws(() => parseDurationMs(-1), IngestError);
});
test('detectFormat e ingest com formato automático, comentários, linhas vazias e erros', () => {
  assert.equal(detectFormat('  {"a":1}'), 'json');
  assert.equal(detectFormat('1.1.1.1 - - [10/Oct/2024:00:00:00 +0000] "GET / HTTP/1.1" 200 1'), 'clf');
  assert.equal(detectFormat('ts=1 a=b'), 'logfmt');
  assert.equal(detectFormat('apenas texto'), null);
  const text = [
    '# cabeçalho',
    '1.1.1.1 - - [10/Oct/2024:00:00:00 +0000] "GET /a HTTP/1.1" 200 10',
    '',
    '   {"ts": 1728518400, "path": "/b", "status": 500}  ',
    'lixo sem formato',
    'ts=1728518401 path=/c status=abc',
    'ts=1728518402 path=/d\r',
  ].join('\n');
  const r = ingest(text);
  assert.deepEqual(r.records.map(x => [x.line, x.path, x.status]), [[2, '/a', 200], [4, '/b', 500], [7, '/d', null]]);
  assert.deepEqual(r.errors, [{ line: 5, reason: 'formato desconhecido' }, { line: 6, reason: 'status inválido' }]);
  const forced = ingest('ts=1 path=/x\n{"ts":1}', { format: 'json' });
  assert.deepEqual(forced.errors, [{ line: 1, reason: 'JSON inválido' }]);
  assert.throws(() => ingest('', { format: 'xml' }), RangeError);
  assert.deepEqual(ingest(''), { records: [], errors: [] });
});

// ---------- transformação ----------
const recs = [
  R({ ts: U(2024, 0, 1, 10, 5), ip: 'a', method: 'GET', path: '/api/users/1', status: 200, bytes: 100, durationMs: 10, query: { page: '2' } }),
  R({ ts: U(2024, 0, 1, 10, 20), ip: 'b', method: 'POST', path: '/api/users', status: 201, bytes: 0, durationMs: 50 }),
  R({ ts: U(2024, 0, 1, 11, 0), ip: 'a', method: 'GET', path: '/api/users/2', status: 500, bytes: 300, durationMs: 200 }),
  R({ ts: U(2024, 0, 1, 11, 59), ip: 'c', method: 'GET', path: '/static/app.js', status: 304, bytes: 0, durationMs: null }),
  R({ ts: U(2024, 0, 2, 0, 1), ip: 'a', method: 'DELETE', path: '/api/users/3', status: 503, bytes: 20, durationMs: 1000 }),
];

test('getField com caminho pontuado e propriedades herdadas ignoradas', () => {
  assert.equal(getField(recs[0], 'query.page'), '2');
  assert.equal(getField(recs[0], 'query.nada'), undefined);
  assert.equal(getField(recs[0], 'status.x'), undefined);
  assert.equal(getField({}, 'constructor'), undefined);
});
test('where: igualdade, operadores, combinadores e campos ausentes', () => {
  const paths = c => where(recs, c).map(r => r.path);
  assert.deepEqual(paths({ method: 'GET', status: { $gte: 300 } }), ['/api/users/2', '/static/app.js']);
  assert.deepEqual(paths({ $or: [{ status: 201 }, { 'query.page': '2' }] }), ['/api/users/1', '/api/users']);
  assert.deepEqual(paths({ $not: { path: { $prefix: '/api' } } }), ['/static/app.js']);
  assert.deepEqual(paths({ durationMs: { $exists: false } }), ['/static/app.js']);
  assert.deepEqual(paths({ durationMs: { $lt: 100 } }), ['/api/users/1', '/api/users']);
  assert.deepEqual(paths({ durationMs: { $ne: 10 }, method: { $nin: ['POST', 'DELETE'] } }), ['/api/users/2', '/static/app.js']);
  assert.deepEqual(paths({ path: { $regex: '/\\d+$' }, status: { $in: [200, 503] } }), ['/api/users/1', '/api/users/3']);
  assert.deepEqual(paths({ referer: null, 'query.page': { $gt: '1' } }), ['/api/users/1']);
  assert.deepEqual(paths({ status: { $gt: '200' } }), []);
  assert.deepEqual(paths({ $and: [{ ip: 'a' }, { bytes: { $gt: 50, $lte: 300 } }] }), ['/api/users/1', '/api/users/2']);
  assert.equal(where(recs).length, 5);
  assert.notEqual(where(recs), recs);
});
test('where: erros de condição', () => {
  assert.throws(() => where(recs, { status: { $foo: 1 } }), TypeError);
  assert.throws(() => where(recs, { status: { $in: 200 } }), TypeError);
  assert.throws(() => where(recs, { $xor: [] }), TypeError);
  assert.throws(() => where(recs, { status: { gt: 1 } }), TypeError);
  assert.throws(() => where(recs, { status: [200] }), TypeError);
  assert.equal(matches(recs[0], {}), true);
});
test('normalizePath', () => {
  assert.equal(normalizePath('/api/users/42/orders/'), '/api/users/:id/orders');
  assert.equal(normalizePath('//api//x/550E8400-e29b-41d4-a716-446655440000'), '/api/x/:uuid');
  assert.equal(normalizePath('/f/deadbeefdeadbeef1/g/deadbeefdeadbeef/h/abc123'), '/f/:hash/g/deadbeefdeadbeef/h/abc123');
  assert.equal(normalizePath('/'), '/');
  assert.equal(normalizePath(''), '/');
  assert.equal(normalizePath(null), null);
  assert.equal(normalizePath('/v2/12a'), '/v2/12a');
});
test('bucket: tamanhos nomeados, numéricos, semana ISO e mês', () => {
  const t = U(2024, 0, 3, 15, 47, 12, 500); // quarta-feira
  assert.equal(bucket(t, 'minute'), U(2024, 0, 3, 15, 47));
  assert.equal(bucket(t, 'hour'), U(2024, 0, 3, 15));
  assert.equal(bucket(t, 'day'), U(2024, 0, 3));
  assert.equal(bucket(t, 'week'), U(2024, 0, 1));
  assert.equal(bucket(U(2024, 0, 7, 23), 'week'), U(2024, 0, 1));
  assert.equal(bucket(U(2024, 0, 8), 'week'), U(2024, 0, 8));
  assert.equal(bucket(t, 'month'), U(2024, 0, 1));
  assert.equal(bucket(t, 900000), U(2024, 0, 3, 15, 45));
  assert.equal(bucket(-1, 1000), -1000);
  assert.equal(bucket(null, 'day'), null);
  assert.throws(() => bucket(t, 'year'), RangeError);
  assert.throws(() => bucket(t, 0), RangeError);
  assert.throws(() => bucket(t, 1.5), RangeError);
});
test('aggregate: grupos ordenados, métricas e nulos', () => {
  const rows = aggregate(recs, { groupBy: ['ip'], metrics: { n: 'count', bytes: 'sum:bytes', avg: 'avg:durationMs', max: 'max:durationMs', rotas: 'distinct:path', erros: { rate: { status: { $gte: 500 } } } } });
  assert.deepEqual(rows, [
    { ip: 'a', n: 3, bytes: 420, avg: 1210 / 3, max: 1000, rotas: 3, erros: 2 / 3 },
    { ip: 'b', n: 1, bytes: 0, avg: 50, max: 50, rotas: 1, erros: 0 },
    { ip: 'c', n: 1, bytes: 0, avg: null, max: null, rotas: 1, erros: 0 },
  ]);
});
test('aggregate: percentis por posição mais próxima', () => {
  const vals = [15, 20, 35, 40, 50].map((d, i) => R({ ts: i, durationMs: d }));
  const [row] = aggregate([...vals, R({ ts: 9, durationMs: null })], { metrics: { p30: 'p30:durationMs', p40: 'p40:durationMs', p50: 'p50:durationMs', p100: 'p100:durationMs', p1: 'p1:durationMs', p99_9: 'p99.9:durationMs', min: 'min:durationMs' } });
  assert.deepEqual(row, { p30: 20, p40: 20, p50: 35, p100: 50, p1: 15, p99_9: 50, min: 15 });
  assert.throws(() => aggregate(vals, { metrics: { x: 'p0:durationMs' } }), RangeError);
  assert.throws(() => aggregate(vals, { metrics: { x: 'p101:durationMs' } }), RangeError);
  assert.throws(() => aggregate(vals, { metrics: { x: 'mediana:durationMs' } }), TypeError);
});
test('aggregate: grupo com balde de tempo, vários campos e sem registros', () => {
  const rows = aggregate(recs, { groupBy: ['ts:hour', 'method'], metrics: { n: 'count' } });
  assert.deepEqual(rows, [
    { ts: U(2024, 0, 1, 10), method: 'GET', n: 1 }, { ts: U(2024, 0, 1, 10), method: 'POST', n: 1 },
    { ts: U(2024, 0, 1, 11), method: 'GET', n: 2 }, { ts: U(2024, 0, 2, 0), method: 'DELETE', n: 1 },
  ]);
  assert.deepEqual(aggregate(recs, { groupBy: ['ts:86400000'], metrics: { n: 'count' } }), [{ ts: U(2024, 0, 1), n: 4 }, { ts: U(2024, 0, 2), n: 1 }]);
  assert.deepEqual(aggregate([], { metrics: { n: 'count', s: 'sum:bytes', a: 'avg:bytes', r: { rate: { status: 200 } } } }), [{ n: 0, s: 0, a: null, r: null }]);
  assert.deepEqual(aggregate([], { groupBy: ['ip'], metrics: { n: 'count' } }), []);
  assert.deepEqual(aggregate(recs, { groupBy: ['referer'], metrics: { n: 'count' } }), [{ referer: null, n: 5 }]);
  assert.throws(() => aggregate(recs, { groupBy: ['ts:ano'] }), RangeError);
});
test('sortRows: múltiplas chaves, descendente, nulos sempre no fim, estável', () => {
  const rows = [{ k: 'b', v: 2 }, { k: 'a', v: null }, { k: 'c', v: 2 }, { k: 'a', v: 1 }, { k: null, v: 3 }];
  assert.deepEqual(sortRows(rows, ['-v', 'k']), [{ k: null, v: 3 }, { k: 'b', v: 2 }, { k: 'c', v: 2 }, { k: 'a', v: 1 }, { k: 'a', v: null }]);
  assert.deepEqual(sortRows(rows, ['+k']).map(r => r.v), [null, 1, 2, 2, 3]);
  assert.deepEqual(sortRows(rows, ['-k']).map(r => r.k), ['c', 'b', 'a', 'a', null]);
  assert.deepEqual(sortRows(rows).map(r => r.k), ['b', 'a', 'c', 'a', null]);
  assert.deepEqual(sortRows([{ x: '10' }, { x: 9 }, { x: true }]).length, 3);
  assert.deepEqual(sortRows([{ x: '10' }, { x: 9 }, { x: true }], ['x']).map(r => r.x), [true, 9, '10']);
});
test('sessionize: lacuna estrita, ordenação e rotas distintas', () => {
  const m = 60000;
  const evs = [
    R({ ts: 0, ip: 'x', path: '/a' }), R({ ts: 30 * m, ip: 'x', path: '/b' }), R({ ts: 60 * m + 1, ip: 'x', path: '/a' }),
    R({ ts: 10 * m, ip: 'y', path: '/a' }), R({ ts: 5 * m, ip: 'y', path: '/c' }), R({ ts: 1, ip: null, path: '/z' }), R({ ts: 60 * m + 1, ip: 'w', path: null }),
  ];
  assert.deepEqual(sessionize(evs), [
    { key: 'x', start: 0, end: 30 * m, count: 2, paths: ['/a', '/b'], durationMs: 30 * m },
    { key: 'y', start: 5 * m, end: 10 * m, count: 2, paths: ['/c', '/a'], durationMs: 5 * m },
    { key: 'w', start: 60 * m + 1, end: 60 * m + 1, count: 1, paths: [], durationMs: 0 },
    { key: 'x', start: 60 * m + 1, end: 60 * m + 1, count: 1, paths: ['/a'], durationMs: 0 },
  ]);
  assert.equal(sessionize(evs, { gapMs: 30 * m + 1 }).filter(s => s.key === 'x').length, 1);
  assert.deepEqual(sessionize(evs, { key: 'path', gapMs: 0 }).map(s => [s.key, s.count]), [['/a', 1], ['/z', 1], ['/c', 1], ['/a', 1], ['/b', 1], ['/a', 1]]);
});

test('classifyUA', () => {
  assert.equal(classifyUA('Mozilla/5.0 (compatible; Googlebot/2.1)'), 'bot');
  assert.equal(classifyUA('curl/8.0'), 'bot');
  assert.equal(classifyUA('Mozilla/5.0 (Linux; Android 14) Mobile Safari'), 'mobile');
  assert.equal(classifyUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), 'mobile');
  assert.equal(classifyUA('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');
  assert.equal(classifyUA('Mozilla/5.0 (X11; Ubuntu)'), 'desktop');
  assert.equal(classifyUA('mobile linux'), 'outro');
  assert.equal(classifyUA('TV'), 'outro');
  assert.equal(classifyUA(''), null);
  assert.equal(classifyUA(null), null);
});
test('detectSpikes: janela de valores numéricos anteriores', () => {
  const rows = [5, 5, 5, 11, null, 10, 40, 'x', 9].map((n, i) => ({ i, n }));
  assert.deepEqual(detectSpikes(rows, 'n').map(r => [r.baseline, r.spike]), [
    [null, false], [null, false], [null, false], [5, true], [7, false], [7, false], [26 / 3, true], [61 / 3, false], [61 / 3, false]]);
  assert.deepEqual(detectSpikes(rows, 'n', { window: 1, factor: 1.5 }).slice(0, 4).map(r => r.spike), [false, false, false, true]);
  assert.deepEqual(rows[3], { i: 3, n: 11 });
  assert.equal(detectSpikes(rows, 'n')[3].i, 3);
  assert.throws(() => detectSpikes(rows, 'n', { window: 0 }), RangeError);
  assert.throws(() => detectSpikes(rows, 'n', { factor: 0 }), RangeError);
});

// ---------- relatório ----------
test('formatValue: todos os formatos', () => {
  assert.equal(formatValue(1234567.6, 'int'), '1,234,568');
  assert.equal(formatValue(-1234.5, 'dec'), '-1,234.50');
  assert.equal(formatValue(-0.001, 'dec'), '0.00');
  assert.equal(formatValue(0.1234, 'pct'), '12.3%');
  assert.equal(formatValue(1, 'pct'), '100.0%');
  assert.equal(formatValue(340.4, 'ms'), '340 ms');
  assert.equal(formatValue(1234, 'ms'), '1.23 s');
  assert.equal(formatValue(125400, 'ms'), '2m 05s');
  assert.equal(formatValue(119600, 'ms'), '2m 00s');
  assert.equal(formatValue(1023, 'bytes'), '1023 B');
  assert.equal(formatValue(1536, 'bytes'), '1.5 KiB');
  assert.equal(formatValue(5 * 1024 ** 3, 'bytes'), '5.0 GiB');
  assert.equal(formatValue(3 * 1024 ** 5, 'bytes'), '3072.0 TiB');
  assert.equal(formatValue(U(2024, 1, 3, 4, 5, 6), 'date'), '2024-02-03 04:05');
  assert.equal(formatValue(U(2024, 1, 3, 4, 5, 6), 'day'), '2024-02-03');
  assert.equal(formatValue(null, 'int'), '-');
  assert.equal(formatValue(undefined), '-');
  assert.equal(formatValue('abc', 'int'), 'abc');
  assert.equal(formatValue({ a: [1] }), '{"a":[1]}');
  assert.equal(formatValue(true), 'true');
  assert.throws(() => formatValue(1, 'hex'), RangeError);
});
test('render texto: título, alinhamento automático, larguras e espaços finais', () => {
  const rows = [{ rota: '/api/users/:id', n: 1200, p95: 340, tx: 0.051 }, { rota: '/', n: 7, p95: null, tx: 0 }];
  const out = render(rows, { title: 'Rotas', columns: ['rota', { key: 'n', label: 'Requisições', format: 'int' }, { key: 'p95', format: 'ms' }, { key: 'tx', label: 'erros', format: 'pct' }] });
  assert.equal(out, [
    'Rotas', '=====',
    'rota            Requisições     p95  erros',
    '--------------  -----------  ------  -----',
    '/api/users/:id        1,200  340 ms   5.1%',
    '/                         7       -   0.0%', ''].join('\n'));
});
test('render texto: colunas padrão, alinhamento de raw numérico e sem dados', () => {
  assert.equal(render([{ a: 'x', b: 10 }, { a: 'yy', b: null }]), 'a    b\n--  --\nx   10\nyy   -\n');
  assert.equal(render([{ a: 1, b: 'x' }, { a: 'z', b: 'y' }]), 'a  b\n-  -\n1  x\nz  y\n');
  assert.equal(render([], { columns: [{ key: 'n', label: 'total' }] }), 'total\n-----\n(sem dados)\n');
  assert.equal(render([]), '(sem dados)\n');
  assert.equal(render([{ a: 'x' }], { columns: [{ key: 'a', align: 'right' }, { key: 'b', label: 'bbb' }] }), 'a  bbb\n-  ---\nx  -\n');
});
test('render markdown, csv e json', () => {
  const rows = [{ k: 'a|b', v: 1536, d: U(2024, 0, 1) }, { k: 'x,"y"', v: null }];
  const cols = [{ key: 'k', label: 'chave' }, { key: 'v', format: 'bytes' }, { key: 'd', format: 'day' }];
  assert.equal(render(rows, { format: 'markdown', columns: cols, title: 'T' }),
    '## T\n\n| chave | v | d |\n| :--- | ---: | :--- |\n| a\\|b | 1.5 KiB | 2024-01-01 |\n| x,"y" | - | - |\n');
  assert.equal(render(rows, { format: 'csv', columns: cols, title: 'ignorado' }), 'chave,v,d\na|b,1536,1704067200000\n"x,""y""",,\n');
  assert.equal(render(rows, { format: 'json', columns: ['k', 'v'] }), JSON.stringify([{ k: 'a|b', v: 1536 }, { k: 'x,"y"', v: null }], null, 2) + '\n');
  assert.throws(() => render(rows, { format: 'html' }), RangeError);
  assert.throws(() => render(rows, { columns: [{ key: 'k', align: 'center' }] }), RangeError);
});

// ---------- pipeline (integração) ----------
const LOG = [
  '# servidor web',
  '203.0.113.1 - - [01/Mar/2024:10:00:00 +0000] "GET /api/users/1 HTTP/1.1" 200 1000 "-" "ua" 0.050',
  '203.0.113.2 - - [01/Mar/2024:10:10:00 +0000] "GET /api/users/2 HTTP/1.1" 500 10 "-" "ua" 1.500',
  '{"time":"2024-03-01T10:20:00Z","ip":"203.0.113.1","method":"GET","path":"/api/users/3","status":200,"bytes":3000,"duration_ms":150}',
  'ts=2024-03-01T11:05:00Z ip=203.0.113.3 method=POST path=/api/orders status=201 bytes=200 dur=300ms',
  'ts=2024-03-01T11:06:00Z ip=203.0.113.1 method=GET path=/static/app.js status=304 bytes=0',
  'linha quebrada',
  '203.0.113.2 - - [01/Mar/2024:11:30:00 +0000] "GET /api/users/9 HTTP/1.1" 503 0 "-" "ua" 0.900',
].join('\n');

test('pipeline: rotas agrupadas, having, ordenação, limite e texto', () => {
  const r = runPipeline(LOG, {
    where: { path: { $prefix: '/api' } }, routes: true,
    groupBy: ['route'], metrics: { n: 'count', p50: 'p50:durationMs', erros: { rate: { status: { $gte: 500 } } }, bytes: 'sum:bytes' },
    having: { n: { $gte: 1 } }, sort: ['-n', 'route'], limit: 5,
    output: { columns: ['route', 'n', { key: 'p50', format: 'ms' }, { key: 'erros', format: 'pct' }, { key: 'bytes', format: 'bytes' }] },
  });
  assert.deepEqual(r.errors, [{ line: 7, reason: 'formato desconhecido' }]);
  assert.deepEqual(r.rows, [
    { route: '/api/users/:id', n: 4, p50: 150, erros: 0.5, bytes: 4010 },
    { route: '/api/orders', n: 1, p50: 300, erros: 0, bytes: 200 },
  ]);
  assert.equal(r.output, 'route           n     p50  erros    bytes\n--------------  -  ------  -----  -------\n/api/users/:id  4  150 ms  50.0%  3.9 KiB\n/api/orders     1  300 ms   0.0%    200 B\n');
});
test('pipeline: série por hora em CSV e sessões por IP', () => {
  const r = runPipeline(LOG, { groupBy: ['ts:hour'], metrics: { n: 'count', max: 'max:durationMs' }, output: { format: 'csv', columns: [{ key: 'ts', label: 'hora' }, 'n', 'max'] } });
  assert.equal(r.output, `hora,n,max\n${U(2024, 2, 1, 10)},3,1500\n${U(2024, 2, 1, 11)},3,900\n`);
  const s = runPipeline(LOG, { sessions: { key: 'ip', gapMs: 30 * 60000 }, sort: ['-count', 'key'], output: { format: 'json', columns: ['key', 'count', 'paths'] } });
  assert.deepEqual(JSON.parse(s.output), [
    { key: '203.0.113.1', count: 2, paths: ['/api/users/1', '/api/users/3'] },
    { key: '203.0.113.1', count: 1, paths: ['/static/app.js'] },
    { key: '203.0.113.2', count: 1, paths: ['/api/users/2'] },
    { key: '203.0.113.2', count: 1, paths: ['/api/users/9'] },
    { key: '203.0.113.3', count: 1, paths: ['/api/orders'] },
  ]);
  const agg = runPipeline(LOG, { sessions: true, metrics: { sessoes: 'count', media: 'avg:count' } });
  assert.deepEqual(agg.rows, [{ sessoes: 5, media: 6 / 5 }]);
});
test('pipeline: classe de cliente e picos por hora', () => {
  const lines = [];
  for (let h = 0; h < 5; h++) for (let k = 0; k < (h === 3 ? 9 : 2); k++)
    lines.push(`{"ts":${U(2024, 4, 1, h, k)},"ip":"10.0.0.${k}","path":"/p","status":200,"ua":"${k % 2 ? 'curl/8' : 'Mozilla/5.0 (Windows NT 10.0)'}"}`);
  const r = runPipeline(lines.join('\n'), { uaClass: true, groupBy: ['ts:hour'], metrics: { n: 'count', bots: { rate: { client: 'bot' } } }, spikes: { field: 'n', window: 2, factor: 2 }, sort: ['-spike', 'ts'], limit: 2 });
  assert.deepEqual(r.rows, [
    { ts: U(2024, 4, 1, 3), n: 9, bots: 4 / 9, baseline: 2, spike: true },
    { ts: U(2024, 4, 1, 0), n: 2, bots: 0.5, baseline: null, spike: false },
  ]);
});
test('pipeline: sem agregação devolve registros e respeita formato forçado', () => {
  const r = runPipeline(LOG, { format: 'clf', where: { status: { $gte: 500 } }, output: { columns: ['line', 'status', { key: 'ts', format: 'date' }] } });
  assert.deepEqual(r.rows.map(x => x.line), [3, 8]);
  assert.equal(r.errors.length, 4);
  assert.equal(r.output, 'line  status  ts\n----  ------  ----------------\n   3     500  2024-03-01 10:10\n   8     503  2024-03-01 11:30\n');
});
