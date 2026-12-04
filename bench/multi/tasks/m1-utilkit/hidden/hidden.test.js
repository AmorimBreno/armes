import test from 'node:test';
import assert from 'node:assert/strict';
import * as lib from '../src/index.js';
import * as csvMod from '../src/csv.js';
import * as dtMod from '../src/datetime.js';
import * as cronMod from '../src/cron.js';
import * as schemaMod from '../src/schema.js';
import * as tplMod from '../src/template.js';

const { parseCSV, stringifyCSV, CsvError, formatDate, parseDuration, formatDuration, relativeTime,
  parseCron, matches, nextRun, nextRuns, validate, render, TemplateError } = lib;
const U = (...a) => new Date(Date.UTC(...a));
const iso = d => d && d.toISOString();
const errs = r => r.errors.map(e => `${e.path}|${e.keyword}`).sort();

// ---------- fachada e módulos ----------
test('fachada reexporta exatamente as mesmas funções dos módulos', () => {
  assert.equal(lib.parseCSV, csvMod.parseCSV);
  assert.equal(lib.formatDuration, dtMod.formatDuration);
  assert.equal(lib.nextRun, cronMod.nextRun);
  assert.equal(lib.validate, schemaMod.validate);
  assert.equal(lib.render, tplMod.render);
  assert.equal(lib.TemplateError, tplMod.TemplateError);
  assert.equal(lib.CsvError, csvMod.CsvError);
});

// ---------- CSV ----------
test('csv: aspas, aspas duplicadas, delimitador e quebra de linha dentro de aspas', () => {
  const t = 'a,"b,c","d ""e"" f"\r\n"multi\nlinha",2,3\n';
  assert.deepEqual(parseCSV(t), [['a', 'b,c', 'd "e" f'], ['multi\nlinha', '2', '3']]);
});
test('csv: terminadores \\r, \\n e \\r\\n; linha vazia; terminador final não cria registro', () => {
  assert.deepEqual(parseCSV('a\rb\r\nc\n\nd'), [['a'], ['b'], ['c'], [''], ['d']]);
  assert.deepEqual(parseCSV(''), []);
  assert.deepEqual(parseCSV('x,\n'), [['x', '']]);
  assert.deepEqual(parseCSV('a\n\n', { skipEmptyLines: true }), [['a']]);
  assert.deepEqual(parseCSV(',\n', { skipEmptyLines: true }), [['', '']]);
});
test('csv: BOM, aspas no meio de campo não citado, trim e comentários', () => {
  assert.deepEqual(parseCSV('﻿ab"c,d'), [['ab"c', 'd']]);
  assert.deepEqual(parseCSV('  a , "b" ,c  ', { trim: true }), [['a', 'b', 'c']]);
  assert.deepEqual(parseCSV('  a , "b" ', {}), [['  a ', ' "b" ']]);
  assert.deepEqual(parseCSV('#x,y\na,b\n#z', { comment: '#' }), [['a', 'b']]);
  assert.deepEqual(parseCSV('a;"b;c"', { delimiter: ';' }), [['a', 'b;c']]);
  assert.deepEqual(parseCSV("a,'b,''c'''", { quote: "'" }), [['a', "b,'c'"]]);
});
test('csv: cabeçalho com nomes repetidos, campos faltando e sobrando', () => {
  const r = parseCSV('id,nome,id\n1,ana,9,extra,mais\n2', { header: true });
  assert.deepEqual(r, [{ id: '1', nome: 'ana', id_2: '9', _extra: ['extra', 'mais'] }, { id: '2', nome: '', id_2: '' }]);
  assert.deepEqual(parseCSV('', { header: true }), []);
  assert.deepEqual(parseCSV('a,b\n', { header: true }), []);
});
test('csv: erros com linha e coluna', () => {
  let e = assert.throws(() => parseCSV('a,b\nc,"dd\ne'), CsvError);
  try { parseCSV('a,b\nc,"dd\ne'); } catch (x) { e = x; }
  assert.equal(e.line, 2); assert.equal(e.column, 3);
  try { parseCSV('a,"b"x,c'); } catch (x) { e = x; }
  assert.ok(e instanceof CsvError); assert.equal(e.line, 1); assert.equal(e.column, 6);
  try { parseCSV('a,b\n"x\ny",z\nq', { strict: true }); } catch (x) { e = x; }
  assert.ok(e instanceof CsvError); assert.equal(e.line, 4); assert.equal(e.column, 1);
  assert.throws(() => parseCSV('a', { delimiter: ';;' }), TypeError);
});
test('csv: stringify cita só quando precisa e faz ida e volta', () => {
  const rows = [['a', 'b,c', 'd"e', ' f', 'g\nh', null, 3, '']];
  const s = stringifyCSV(rows);
  assert.equal(s, 'a,"b,c","d""e"," f","g\nh",,3,\n');
  assert.deepEqual(parseCSV(s), [['a', 'b,c', 'd"e', ' f', 'g\nh', '', '3', '']]);
  assert.equal(stringifyCSV([]), '');
  assert.equal(stringifyCSV([{ x: 1, y: 'a;b' }, { x: 2 }], { delimiter: ';', eol: '\r\n' }), 'x;y\r\n1;"a;b"\r\n2;\r\n');
  assert.equal(stringifyCSV([{ x: 1, y: 2 }], { columns: ['y'] }), 'y\n2\n');
});

// ---------- datas e durações ----------
test('formatDate: tokens básicos, 12h e literais', () => {
  const d = U(2024, 1, 29, 0, 5, 9, 7);
  assert.equal(formatDate(d, 'YYYY-MM-DD HH:mm:ss.SSS'), '2024-02-29 00:05:09.007');
  assert.equal(formatDate(d, 'D/M/YY h:m:s A a'), '29/2/24 12:5:9 AM am');
  assert.equal(formatDate(U(2024, 0, 1, 13), 'hh A [às] H[h]'), '01 PM às 13h');
  assert.equal(formatDate(d.getTime(), '[YYYY] YYYY'), 'YYYY 2024');
});
test('formatDate: nomes em português, trimestre, dia do ano', () => {
  const d = U(2023, 2, 5);
  assert.equal(formatDate(d, 'dddd, D [de] MMMM'), 'domingo, 5 de março');
  assert.equal(formatDate(d, 'ddd MMM d Q'), 'dom mar 0 1');
  assert.equal(formatDate(U(2024, 11, 31), 'DDDD DDD Q'), '366 366 4');
  assert.equal(formatDate(U(2023, 0, 9), 'DDDD'), '009');
  assert.equal(formatDate(U(2023, 5, 3), 'ddd dddd'), 'sáb sábado');
});
test('formatDate: semana ISO e ano ISO nas viradas de ano', () => {
  assert.equal(formatDate(U(2021, 0, 3), 'GGGG-[W]WW'), '2020-W53');
  assert.equal(formatDate(U(2021, 0, 4), 'GGGG-[W]WW'), '2021-W01');
  assert.equal(formatDate(U(2024, 11, 30), 'GGGG-[W]W'), '2025-W1');
  assert.equal(formatDate(U(2026, 11, 31), 'GGGG W'), '2026 53');
  assert.throws(() => formatDate(new Date(NaN), 'YYYY'), RangeError);
});
test('parseDuration: componentes, decimais, espaços, sinal e erros', () => {
  assert.equal(parseDuration('1h30m'), 5400000);
  assert.equal(parseDuration(' 2d 4h '), 187200000);
  assert.equal(parseDuration('1.5h'), 5400000);
  assert.equal(parseDuration('250ms'), 250);
  assert.equal(parseDuration('1w1d'), 8 * 86400000);
  assert.equal(parseDuration('1500'), 1500);
  assert.equal(parseDuration('-1m 1s'), -61000);
  assert.equal(parseDuration('.5s'), 500);
  for (const bad of ['', '  ', '1h1h', '30m1h', '1x', '1h30', 'h', '1min', '1 h 2']) assert.throws(() => parseDuration(bad), SyntaxError, bad);
});
test('formatDuration: curto, longo e zero', () => {
  assert.equal(formatDuration(93784005), '1d 2h 3m 4s 5ms');
  assert.equal(formatDuration(3600000), '1h');
  assert.equal(formatDuration(0), '0ms');
  assert.equal(formatDuration(0.4), '0ms');
  assert.equal(formatDuration(-61000), '-1m 1s');
  assert.equal(formatDuration(93784005, { style: 'long' }), '1 dia, 2 horas, 3 minutos, 4 segundos e 5 milissegundos');
  assert.equal(formatDuration(7260000, { style: 'long' }), '2 horas e 1 minuto');
  assert.equal(formatDuration(1000, { style: 'long' }), '1 segundo');
  assert.equal(formatDuration(0, { style: 'long' }), '0 milissegundos');
});
test('formatDuration: largest arredonda a última unidade e propaga o transporte', () => {
  assert.equal(formatDuration(93784005, { largest: 2 }), '1d 2h');
  assert.equal(formatDuration(5430000, { largest: 1 }), '2h');
  assert.equal(formatDuration(5399999, { largest: 1 }), '1h');
  assert.equal(formatDuration(86399999, { largest: 2 }), '1d');
  assert.equal(formatDuration(59999, { largest: 1, style: 'long' }), '1 minuto');
  assert.equal(formatDuration(172769000, { largest: 3 }), '1d 23h 59m');
  assert.equal(formatDuration(172799000, { largest: 3 }), '2d');
  assert.equal(formatDuration(1500, { largest: 1 }), '2s');
  assert.throws(() => formatDuration(NaN), TypeError);
});
test('relativeTime: limites e plural', () => {
  const now = U(2024, 0, 10, 12);
  const s = n => new Date(now.getTime() + n * 1000);
  assert.equal(relativeTime(s(-44), now), 'agora');
  assert.equal(relativeTime(s(45), now), 'em 1 minuto');
  assert.equal(relativeTime(s(-150), now), 'há 3 minutos');
  assert.equal(relativeTime(s(-2699), now), 'há 45 minutos');
  assert.equal(relativeTime(s(2700), now), 'em 1 hora');
  assert.equal(relativeTime(s(-21.4 * 3600), now), 'há 21 horas');
  assert.equal(relativeTime(s(22 * 3600), now), 'em 1 dia');
  assert.equal(relativeTime(s(-25 * 86400), now), 'há 25 dias');
  assert.equal(relativeTime(s(26 * 86400), now), 'em 1 mês');
  assert.equal(relativeTime(s(-100 * 86400), now), 'há 3 meses');
  assert.equal(relativeTime(s(320 * 86400), now), 'em 1 ano');
  assert.equal(relativeTime(s(-800 * 86400), now), 'há 2 anos');
});

// ---------- cron ----------
test('parseCron: listas, intervalos, passos e nomes', () => {
  const c = parseCron('*/15 9-17/4 1,15 JAN-mar mon-FRI');
  assert.deepEqual(c.minutes, [0, 15, 30, 45]);
  assert.deepEqual(c.hours, [9, 13, 17]);
  assert.deepEqual(c.days, [1, 15]);
  assert.deepEqual(c.months, [1, 2, 3]);
  assert.deepEqual(c.weekdays, [1, 2, 3, 4, 5]);
  assert.equal(c.daysRestricted, true);
  assert.equal(c.weekdaysRestricted, true);
  const d = parseCron('5/20 0 */10 * 5-7');
  assert.deepEqual(d.minutes, [5, 25, 45]);
  assert.deepEqual(d.days, [1, 11, 21, 31]);
  assert.deepEqual(d.weekdays, [0, 5, 6]);
  assert.equal(d.daysRestricted, false);
  assert.deepEqual(parseCron('@weekly').weekdays, [0]);
  assert.deepEqual(parseCron('0 0 * * 7,0').weekdays, [0]);
});
test('parseCron: erros de sintaxe', () => {
  for (const bad of ['* * * *', '* * * * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '* * * 13 *', '* * * * 8',
    '5-1 * * * *', '*/0 * * * *', '1,,2 * * * *', 'a * * * *', '@reboot', '* * * FOO *', '1-2-3 * * * *', '*/2/3 * * * *'])
    assert.throws(() => parseCron(bad), SyntaxError, bad);
});
test('nextRun: estritamente depois de from, com segundos descartados', () => {
  assert.equal(iso(nextRun('*/15 * * * *', U(2024, 0, 1, 10, 15))), '2024-01-01T10:30:00.000Z');
  assert.equal(iso(nextRun('*/15 * * * *', U(2024, 0, 1, 10, 14, 59, 999))), '2024-01-01T10:15:00.000Z');
  assert.equal(iso(nextRun('0 0 * * *', U(2024, 11, 31, 23, 59, 30))), '2025-01-01T00:00:00.000Z');
  assert.equal(iso(nextRun('@hourly', U(2024, 1, 29, 23, 0).getTime())), '2024-03-01T00:00:00.000Z');
});
test('nextRun: dia do mês OU dia da semana quando os dois são restritos', () => {
  // 13 de qualquer mês OU sexta-feira
  const runs = nextRuns('0 12 13 * 5', U(2024, 8, 1), 4).map(iso);
  assert.deepEqual(runs, ['2024-09-06T12:00:00.000Z', '2024-09-13T12:00:00.000Z', '2024-09-20T12:00:00.000Z', '2024-09-27T12:00:00.000Z']);
  // */2 no dia do mês conta como "*" para essa regra: dia ímpar E segunda-feira
  const r2 = nextRuns('0 0 */2 * MON', U(2024, 0, 1), 3).map(iso);
  assert.deepEqual(r2, ['2024-01-15T00:00:00.000Z', '2024-01-29T00:00:00.000Z', '2024-02-05T00:00:00.000Z']);
});
test('nextRun: 29 de fevereiro, 31 inexistente e expressão impossível', () => {
  assert.equal(iso(nextRun('0 0 29 2 *', U(2024, 2, 1))), '2028-02-29T00:00:00.000Z');
  assert.equal(iso(nextRun('30 6 31 * *', U(2024, 3, 1))), '2024-05-31T06:30:00.000Z');
  assert.equal(nextRun('0 0 30 2 *', U(2024, 0, 1)), null);
  assert.equal(iso(nextRun('0 0 29 2 *', U(2096, 2, 1))), '2104-02-29T00:00:00.000Z');
});
test('matches e nextRuns', () => {
  assert.equal(matches('30 8 * * 1-5', U(2024, 0, 8, 8, 30, 45)), true);
  assert.equal(matches('30 8 * * 1-5', U(2024, 0, 7, 8, 30)), false);
  assert.equal(matches('0 0 1 * 0', U(2024, 8, 1)), true); // domingo 1º de setembro
  assert.equal(matches('0 0 1 * 0', U(2024, 8, 8)), true); // domingo (regra OU)
  assert.deepEqual(nextRuns('0 */6 * * *', U(2024, 0, 1, 1), 3).map(iso), ['2024-01-01T06:00:00.000Z', '2024-01-01T12:00:00.000Z', '2024-01-01T18:00:00.000Z']);
  assert.deepEqual(nextRuns('0 0 30 2 *', U(2024, 0, 1), 2), []);
  assert.deepEqual(nextRuns('* * * * *', U(2024, 0, 1), 0), []);
});

// ---------- JSON Schema ----------
test('schema: tipos, integer dentro de number, lista de tipos', () => {
  assert.equal(validate({ type: 'number' }, 3).valid, true);
  assert.equal(validate({ type: 'integer' }, 3.5).valid, false);
  assert.equal(validate({ type: 'integer' }, 2.0).valid, true);
  assert.equal(validate({ type: ['string', 'null'] }, null).valid, true);
  assert.deepEqual(errs(validate({ type: 'object' }, [])), ['|type']);
  assert.equal(validate(true, 1).valid, true);
  assert.deepEqual(errs(validate(false, 1)), ['|false']);
});
test('schema: palavras-chave só se aplicam ao tipo certo', () => {
  assert.equal(validate({ minLength: 3, minimum: 5, minItems: 2, required: ['a'] }, true).valid, true);
  assert.deepEqual(errs(validate({ type: 'string', minLength: 2 }, 5)), ['|type']);
});
test('schema: objetos, required, additionalProperties e patternProperties', () => {
  const s = { type: 'object', required: ['id', 'nome'], properties: { id: { type: 'integer', minimum: 1 }, nome: { type: 'string' } },
    patternProperties: { '^x-': { type: 'string' } }, additionalProperties: false };
  assert.equal(validate(s, { id: 1, nome: 'a', 'x-y': 'z' }).valid, true);
  assert.deepEqual(errs(validate(s, { id: 0, 'x-y': 2, outro: 1 })), ['/id|minimum', '/outro|additionalProperties', '/x-y|type', '|required']);
  assert.deepEqual(errs(validate({ additionalProperties: { type: 'number' }, properties: { a: {} } }, { a: 'x', b: 'y' })), ['/b|type']);
  assert.deepEqual(errs(validate({ minProperties: 2, maxProperties: 3 }, { a: 1 })), ['|minProperties']);
  assert.deepEqual(errs(validate({ dependentRequired: { cartao: ['cvv'] } }, { cartao: 1 })), ['|dependentRequired']);
});
test('schema: caminhos JSON Pointer com escape de ~ e /', () => {
  const s = { properties: { 'a/b': { properties: { 'c~d': { type: 'array', items: { type: 'string' } } } } } };
  assert.deepEqual(errs(validate(s, { 'a/b': { 'c~d': ['ok', 1, 'x', null] } })), ['/a~1b/c~0d/1|type', '/a~1b/c~0d/3|type']);
});
test('schema: números com exclusive*, multipleOf com decimais', () => {
  assert.deepEqual(errs(validate({ exclusiveMinimum: 0, exclusiveMaximum: 10 }, 10)), ['|exclusiveMaximum']);
  assert.deepEqual(errs(validate({ exclusiveMinimum: 0 }, 0)), ['|exclusiveMinimum']);
  assert.equal(validate({ multipleOf: 0.1 }, 0.3).valid, true);
  assert.equal(validate({ multipleOf: 0.01 }, 19.99).valid, true);
  assert.deepEqual(errs(validate({ multipleOf: 3 }, 10)), ['|multipleOf']);
  assert.deepEqual(errs(validate({ maximum: 5, minimum: 6 }, 5.5)), ['|maximum', '|minimum']);
});
test('schema: strings contam code points e pattern não é ancorado', () => {
  assert.equal(validate({ maxLength: 2 }, '😀😀').valid, true);
  assert.deepEqual(errs(validate({ minLength: 3 }, '😀😀')), ['|minLength']);
  assert.equal(validate({ pattern: 'b+' }, 'abbbc').valid, true);
  assert.equal(validate({ pattern: '^\\p{Lu}' }, 'Ébano').valid, true);
  assert.deepEqual(errs(validate({ pattern: '^a$' }, 'ab')), ['|pattern']);
});
test('schema: arrays com items, prefixItems, contains, uniqueItems por igualdade profunda', () => {
  assert.deepEqual(errs(validate({ uniqueItems: true }, [{ a: [1, 2] }, { a: [1, 2] }])), ['|uniqueItems']);
  assert.equal(validate({ uniqueItems: true }, [{ a: 1, b: 2 }, { a: 1 }, 1, '1']).valid, true);
  assert.equal(validate({ uniqueItems: true }, [{ a: 1, b: 2 }, { b: 2, a: 1 }]).valid, false);
  const t = { prefixItems: [{ type: 'string' }, { type: 'number' }], items: { type: 'boolean' } };
  assert.deepEqual(errs(validate(t, ['a', 'b', true, 1])), ['/1|type', '/3|type']);
  assert.equal(validate(t, ['a']).valid, true);
  assert.deepEqual(errs(validate({ contains: { const: 3 }, minItems: 1 }, [1, 2])), ['|contains']);
  assert.deepEqual(errs(validate({ maxItems: 1 }, [1, 2])), ['|maxItems']);
});
test('schema: enum e const com igualdade profunda', () => {
  assert.equal(validate({ enum: [1, 'a', { x: [1] }] }, { x: [1] }).valid, true);
  assert.deepEqual(errs(validate({ enum: [1, 'a'] }, '1')), ['|enum']);
  assert.equal(validate({ const: null }, null).valid, true);
  assert.deepEqual(errs(validate({ const: { a: 1 } }, { a: 1, b: 2 })), ['|const']);
});
test('schema: allOf propaga erros; anyOf, oneOf e not geram um erro no próprio caminho', () => {
  const s = { allOf: [{ type: 'number' }, { minimum: 3 }] };
  assert.deepEqual(errs(validate(s, 1)), ['|minimum']);
  assert.deepEqual(errs(validate({ properties: { v: { anyOf: [{ type: 'string' }, { minimum: 10 }] } } }, { v: 5 })), ['/v|anyOf']);
  assert.deepEqual(errs(validate({ oneOf: [{ type: 'integer' }, { minimum: 0 }] }, 5)), ['|oneOf']);
  assert.equal(validate({ oneOf: [{ type: 'integer' }, { minimum: 0 }] }, -5).valid, true);
  assert.deepEqual(errs(validate({ not: { type: 'string' } }, 'x')), ['|not']);
});
test('schema: if/then/else', () => {
  const s = { if: { properties: { pais: { const: 'BR' } } }, then: { required: ['cpf'] }, else: { required: ['passaporte'] } };
  assert.equal(validate(s, { pais: 'BR', cpf: '1' }).valid, true);
  assert.deepEqual(errs(validate(s, { pais: 'BR' })), ['|required']);
  assert.deepEqual(errs(validate(s, { pais: 'AR' })), ['|required']);
  assert.equal(validate({ if: { type: 'string' }, then: { minLength: 2 } }, 5).valid, true);
});
test('schema: $ref local e recursivo; ref inválida lança', () => {
  const tree = { $defs: { node: { type: 'object', required: ['v'], properties: { v: { type: 'number' }, kids: { type: 'array', items: { $ref: '#/$defs/node' } } } } }, $ref: '#/$defs/node' };
  assert.equal(validate(tree, { v: 1, kids: [{ v: 2, kids: [{ v: 3 }] }] }).valid, true);
  assert.deepEqual(errs(validate(tree, { v: 1, kids: [{ v: 2, kids: [{ v: 'x' }, {}] }] })), ['/kids/0/kids/0/v|type', '/kids/0/kids/1|required']);
  assert.equal(validate({ definitions: { 'a/b': { type: 'string' } }, items: { $ref: '#/definitions/a~1b' } }, ['x']).valid, true);
  const list = { type: 'object', properties: { next: { anyOf: [{ type: 'null' }, { $ref: '#' }] } } };
  assert.equal(validate(list, { next: { next: { next: null } } }).valid, true);
  assert.throws(() => validate({ $ref: '#/$defs/nada' }, 1), Error);
});

// ---------- templates ----------
test('template: escape HTML, triplo e &, nomes com pontos e funções', () => {
  const v = { a: '<b>"x" & \'y\'</b>', p: { q: { r: 7 } }, f() { return this.n * 2; }, n: 21 };
  assert.equal(render('{{a}}|{{{a}}}|{{& a}}|{{ p.q.r }}|{{f}}', v), '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;|<b>"x" & \'y\'</b>|<b>"x" & \'y\'</b>|7|42');
  assert.equal(render('[{{nada}}][{{p.x.y}}][{{z}}]', { p: {}, z: null }), '[][][]');
  assert.equal(render('{{n}} {{zero}} {{f2}}', { n: 1.5, zero: 0, f2: false }), '1.5 0 false');
});
test('template: seções com listas, objetos, booleanos e pilha de contexto', () => {
  const v = { nome: 'raiz', itens: [{ nome: 'a' }, { x: 1 }, 'c'], obj: { k: 'v' }, sim: true, vazio: [], zero: 0 };
  assert.equal(render('{{#itens}}[{{nome}}{{.}}]{{/itens}}', { ...v, itens: [{ nome: 'a' }, { x: 1 }] }), '[a[object Object]][raiz[object Object]]');
  assert.equal(render('{{#obj}}{{k}}-{{nome}}{{/obj}}', v), 'v-raiz');
  assert.equal(render('{{#sim}}S{{nome}}{{/sim}}{{#vazio}}X{{/vazio}}{{#zero}}Z{{/zero}}', v), 'Sraiz');
  assert.equal(render('{{#l}}{{.}},{{/l}}', { l: [1, 2, 3] }), '1,2,3,');
  assert.equal(render('{{#a.b}}{{c}}{{/a.b}}', { a: { b: { c: 'ok' } } }), 'ok');
});
test('template: nome com pontos não volta a procurar na pilha depois do primeiro segmento', () => {
  const v = { a: { b: {} }, c: 'fora', x: { c: 'dentro' } };
  assert.equal(render('{{#a}}{{b.c}}|{{c}}{{/a}}', v), '|fora');
  assert.equal(render('{{#x}}{{#a}}{{c}}{{/a}}{{/x}}', v), 'dentro');
});
test('template: seções invertidas e comentários', () => {
  assert.equal(render('{{^l}}vazia{{/l}}{{^n}}N{{/n}}{{^t}}T{{/t}}', { l: [], t: 'x' }), 'vaziaN');
  assert.equal(render('a{{! comentário\nem várias linhas }}b', {}), 'ab');
});
test('template: linhas isoladas (standalone) somem por inteiro', () => {
  const t = 'Lista:\n  {{#itens}}\n  - {{.}}\n  {{/itens}}\n{{! nota }}\nfim\n';
  assert.equal(render(t, { itens: ['a', 'b'] }), 'Lista:\n  - a\n  - b\nfim\n');
  assert.equal(render('| {{#b}}{{/b}} |\n', { b: true }), '|  |\n');
  assert.equal(render('x\r\n{{#b}}\r\ny\r\n{{/b}}\r\n', { b: true }), 'x\r\ny\r\n');
  assert.equal(render('a\n {{#b}}x{{/b}} \n', { b: true }), 'a\n x \n');
  assert.equal(render('#{{#b}}\n/\n  {{/b}}', { b: true }), '#\n/\n');
  assert.equal(render('{{#a}}{{/a}}\nX', {}), '\nX');
});
test('template: parciais com contexto atual e indentação de linha isolada', () => {
  const partials = { item: '<{{nome}}>', bloco: '|\n{{{conteudo}}}\n|\n' };
  assert.equal(render('{{#l}}{{> item}}{{/l}}', { l: [{ nome: 'a' }, { nome: 'b' }] }, partials), '<a><b>');
  assert.equal(render(' \\\n {{>bloco}}\n /\n', { conteudo: '<\n->' }, partials), ' \\\n |\n <\n->\n |\n /\n');
  assert.equal(render('[{{>nada}}]', {}, partials), '[]');
  const rec = { no: '{{v}}{{#filhos}}({{>no}}){{/filhos}}' };
  assert.equal(render('{{>no}}', { v: 1, filhos: [{ v: 2, filhos: [{ v: 3, filhos: [] }] }, { v: 4, filhos: [] }] }, rec), '1(2(3))(4)');
});
test('template: troca de delimitadores e seus efeitos', () => {
  assert.equal(render('{{=<% %>=}}<% a %>|{{a}}|<%{a}%>', { a: '<x>' }), '&lt;x&gt;|{{a}}|<x>');
  assert.equal(render('{{=| |=}}\n|#s||v||/s|\n|={{ }}=|\n{{v}}', { s: true, v: 1 }), '1\n1');
  assert.equal(render('{{=<% %>=}}<%>p%>', {}, { p: '{{v}}' }).length, 0);
  assert.equal(render('{{=<% %>=}}<%>p%>', { v: 9 }, { p: '{{v}}' }), '9');
});
test('template: erros de estrutura', () => {
  assert.throws(() => render('{{#a}}x', {}), TemplateError);
  assert.throws(() => render('{{#a}}{{/b}}', {}), TemplateError);
  assert.throws(() => render('x{{/a}}', {}), TemplateError);
  assert.throws(() => render('{{a', {}), TemplateError);
  assert.throws(() => render('{{}}', {}), TemplateError);
  assert.throws(() => render('{{=<%=}}', {}), TemplateError);
  assert.throws(() => render('{{#a}}{{#b}}{{/a}}{{/b}}', {}), TemplateError);
});
