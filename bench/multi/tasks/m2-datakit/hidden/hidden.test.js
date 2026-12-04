import test from 'node:test';
import assert from 'node:assert/strict';
import * as lib from '../src/index.js';
import * as qsMod from '../src/qs.js';
import * as mdMod from '../src/markdown.js';

const { parsePointer, getPointer, applyPatch, diff, PatchError, parseQuery, stringifyQuery, renderMarkdown, renderInline,
  parseMoney, formatMoney, allocate, splitEven, applyRate, stringWidth, truncate, wrap, pad, table } = lib;

test('fachada usa os módulos', () => {
  assert.equal(parseQuery, qsMod.parse);
  assert.equal(stringifyQuery, qsMod.stringify);
  assert.equal(renderMarkdown, mdMod.render);
});

// ---------- JSON Pointer / Patch ----------
test('ponteiro: escapes, índices e ausentes', () => {
  const doc = { 'a/b': { 'm~n': [10, 20] }, '': 1, arr: [{ x: 0 }] };
  assert.deepEqual(parsePointer('/a~1b/m~0n/1'), ['a/b', 'm~n', '1']);
  assert.deepEqual(parsePointer(''), []);
  assert.equal(getPointer(doc, '/a~1b/m~0n/1'), 20);
  assert.equal(getPointer(doc, '/'), 1);
  assert.equal(getPointer(doc, '/arr/0/x'), 0);
  assert.equal(getPointer(doc, '/arr/01'), undefined);
  assert.equal(getPointer(doc, '/arr/-'), undefined);
  assert.equal(getPointer(doc, '/arr/5'), undefined);
  assert.equal(getPointer(doc, '/nada/x'), undefined);
  assert.equal(getPointer(doc, ''), doc);
  assert.throws(() => parsePointer('a/b'), SyntaxError);
  assert.throws(() => parsePointer('/a~2'), SyntaxError);
});
test('patch: add em objeto e array, com "-" e índice igual ao tamanho', () => {
  const doc = { l: [1, 2], o: {} };
  const r = applyPatch(doc, [
    { op: 'add', path: '/l/0', value: 0 }, { op: 'add', path: '/l/-', value: 3 }, { op: 'add', path: '/l/4', value: 4 },
    { op: 'add', path: '/o/k', value: { z: 1 } }, { op: 'add', path: '/o/k', value: 'trocado' },
  ]);
  assert.deepEqual(r, { l: [0, 1, 2, 3, 4], o: { k: 'trocado' } });
  assert.deepEqual(doc, { l: [1, 2], o: {} }, 'não muta a entrada');
});
test('patch: remove, replace, raiz', () => {
  assert.deepEqual(applyPatch({ a: [1, 2, 3], b: 1 }, [{ op: 'remove', path: '/a/1' }, { op: 'remove', path: '/b' }, { op: 'replace', path: '/a/0', value: 'x' }]), { a: ['x', 3] });
  assert.deepEqual(applyPatch({ a: 1 }, [{ op: 'replace', path: '', value: [1] }]), [1]);
  assert.deepEqual(applyPatch({ a: 1 }, [{ op: 'add', path: '', value: null }]), null);
  assert.deepEqual(applyPatch({ a: null }, [{ op: 'replace', path: '/a', value: 0 }]), { a: 0 });
});
test('patch: move e copy, inclusive dentro de arrays', () => {
  const r = applyPatch({ a: { b: [1, 2, 3] }, c: {} }, [
    { op: 'move', from: '/a/b/0', path: '/a/b/2' }, { op: 'copy', from: '/a/b', path: '/c/copia' }, { op: 'move', from: '/a', path: '/z' },
  ]);
  assert.deepEqual(r, { c: { copia: [2, 3, 1] }, z: { b: [2, 3, 1] } });
  const src = { a: { v: [1] } };
  const r2 = applyPatch(src, [{ op: 'copy', from: '/a', path: '/b' }, { op: 'add', path: '/b/v/-', value: 2 }]);
  assert.deepEqual(r2, { a: { v: [1] }, b: { v: [1, 2] } }, 'copy é cópia profunda');
  assert.deepEqual(applyPatch({ a: 1 }, [{ op: 'move', from: '/a', path: '/a' }]), { a: 1 });
});
test('patch: test com igualdade profunda', () => {
  assert.deepEqual(applyPatch({ a: { x: [1, { y: 2 }] } }, [{ op: 'test', path: '/a', value: { x: [1, { y: 2 }] } }]), { a: { x: [1, { y: 2 }] } });
  assert.deepEqual(applyPatch({ a: null }, [{ op: 'test', path: '/a', value: null }]), { a: null });
  assert.throws(() => applyPatch({ a: 1 }, [{ op: 'test', path: '/a', value: '1' }]), PatchError);
  assert.throws(() => applyPatch({ a: [1, 2] }, [{ op: 'test', path: '/a', value: [2, 1] }]), PatchError);
});
test('patch: erros com índice da operação e atomicidade', () => {
  const doc = { a: [1], b: { c: 1 } };
  const cases = [
    [{ op: 'remove', path: '/x' }, 0], [{ op: 'add', path: '/a/3', value: 1 }, 0], [{ op: 'add', path: '/n/x', value: 1 }, 0],
    [{ op: 'replace', path: '/z', value: 1 }, 0], [{ op: 'move', from: '/b', path: '/b/c/d' }, 0], [{ op: 'copy', from: '/q', path: '/r' }, 0],
    [{ op: 'nada', path: '/a' }, 0], [{ op: 'add', path: '/a' }, 0], [{ op: 'remove', path: '' }, 0], [{ op: 'add', path: '/a/01', value: 1 }, 0],
  ];
  for (const [op] of cases) {
    let e;
    try { applyPatch(doc, [{ op: 'add', path: '/ok', value: 1 }, op]); } catch (x) { e = x; }
    assert.ok(e instanceof PatchError, JSON.stringify(op));
    assert.equal(e.index, 1, JSON.stringify(op));
  }
  assert.deepEqual(doc, { a: [1], b: { c: 1 } });
});
test('diff: saída exata para objetos e arrays', () => {
  assert.deepEqual(diff({ a: 1, b: 2, c: { d: 1 } }, { b: 3, c: { d: 1, e: 2 }, f: [1] }), [
    { op: 'remove', path: '/a' }, { op: 'replace', path: '/b', value: 3 }, { op: 'add', path: '/c/e', value: 2 }, { op: 'add', path: '/f', value: [1] },
  ]);
  assert.deepEqual(diff([1, 2, 3, 4], [1, 9]), [{ op: 'replace', path: '/1', value: 9 }, { op: 'remove', path: '/3' }, { op: 'remove', path: '/2' }]);
  assert.deepEqual(diff([1], [1, 2, 3]), [{ op: 'add', path: '/1', value: 2 }, { op: 'add', path: '/2', value: 3 }]);
  assert.deepEqual(diff({ 'a/b': 1 }, { 'a/b': 2 }), [{ op: 'replace', path: '/a~1b', value: 2 }]);
  assert.deepEqual(diff({ a: [1] }, { a: { 0: 1 } }), [{ op: 'replace', path: '/a', value: { 0: 1 } }]);
  assert.deepEqual(diff(1, 'x'), [{ op: 'replace', path: '', value: 'x' }]);
  assert.deepEqual(diff({ x: [1, { y: 1 }] }, { x: [1, { y: 1 }] }), []);
});
test('diff + applyPatch: ida e volta em documentos aleatórios', () => {
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const gen = d => {
    const k = rnd(d > 2 ? 4 : 7);
    if (k === 0) return rnd(5);
    if (k === 1) return ['a', 'b~', 'c/d'][rnd(3)];
    if (k === 2) return null;
    if (k === 3) return rnd(2) === 0;
    if (k === 4 || k === 5) return Array.from({ length: rnd(4) }, () => gen(d + 1));
    const o = {}; for (let i = rnd(4); i > 0; i--) o[['p', 'q', 'r/s', 't~u'][rnd(4)]] = gen(d + 1); return o;
  };
  for (let i = 0; i < 300; i++) {
    const a = gen(0), b = gen(0);
    assert.deepEqual(applyPatch(a, diff(a, b)), b);
  }
});

// ---------- query string ----------
test('qs: básico, +, percent-encoding malformado e chaves vazias', () => {
  assert.deepEqual(parseQuery('?a=1&b=x+y&c=%C3%A9&d&e=&=z&&f=%ZZ%41'), { a: '1', b: 'x y', c: 'é', d: '', e: '', f: '%ZZA' });
  assert.deepEqual(parseQuery(''), {});
  assert.deepEqual(parseQuery('a=1&a=2&a=3'), { a: ['1', '2', '3'] });
  assert.deepEqual(parseQuery('a=b=c'), { a: 'b=c' });
});
test('qs: aninhamento, [] e índices', () => {
  assert.deepEqual(parseQuery('u[nome]=Ana&u[end][cidade]=Rio&tags[]=x&tags[]=y'), { u: { nome: 'Ana', end: { cidade: 'Rio' } }, tags: ['x', 'y'] });
  assert.deepEqual(parseQuery('a[1]=b&a[0]=c'), { a: ['c', 'b'] });
  assert.deepEqual(parseQuery('a[2]=x&a[7]=y'), { a: ['x', 'y'] });
  assert.deepEqual(parseQuery('a[0]=x&a[b]=y'), { a: { 0: 'x', b: 'y' } });
  assert.deepEqual(parseQuery('a[21]=x'), { a: { 21: 'x' } });
  assert.deepEqual(parseQuery('a[21]=x', { arrayLimit: 30 }), { a: ['x'] });
  assert.deepEqual(parseQuery('a[01]=x'), { a: { '01': 'x' } });
  assert.deepEqual(parseQuery('p[][n]=1&p[][n]=2'), { p: [{ n: '1' }, { n: '2' }] });
  assert.deepEqual(parseQuery('a%5Bb%5D=1'), { a: { b: '1' } });
});
test('qs: conflitos, chaves malformadas e profundidade', () => {
  assert.deepEqual(parseQuery('a=1&a[b]=2'), { a: '1' });
  assert.deepEqual(parseQuery('a[b]=2&a=1'), { a: { b: '2' } });
  assert.deepEqual(parseQuery('a[0]=1&a[0]=2'), { a: [['1', '2']] });
  assert.deepEqual(parseQuery('a[b=1&c]d=2&[x]=3'), { 'a[b': '1', 'c]d': '2', '[x]': '3' });
  assert.deepEqual(parseQuery('a[b][c][d][e][f][g]=1'), { a: { b: { c: { d: { e: { f: { '[g]': '1' } } } } } } });
  assert.deepEqual(parseQuery('a[b][c]=1', { depth: 1 }), { a: { b: { '[c]': '1' } } });
  assert.deepEqual(parseQuery('a.b.c=1&a.d[e]=2', { allowDots: true }), { a: { b: { c: '1' }, d: { e: '2' } } });
  assert.deepEqual(parseQuery('a.b=1'), { 'a.b': '1' });
});
test('qs: chaves perigosas são ignoradas', () => {
  const r = parseQuery('__proto__[x]=1&a[constructor][prototype][y]=2&a[__proto__]=3&ok=1');
  assert.deepEqual(r, { ok: '1' });
  assert.equal(({}).x, undefined);
  assert.equal(({}).y, undefined);
});
test('qs: stringify com formatos de array e codificação', () => {
  const o = { a: 'x y', b: [1, 2], c: { d: 'é', e: null, f: undefined }, g: true, h: [], 'k&': '=' };
  assert.equal(stringifyQuery(o), 'a=x%20y&b[0]=1&b[1]=2&c[d]=%C3%A9&c[e]=&g=true&k%26=%3D');
  assert.equal(stringifyQuery({ b: [1, 2] }, { arrayFormat: 'brackets' }), 'b[]=1&b[]=2');
  assert.equal(stringifyQuery({ b: [1, 2] }, { arrayFormat: 'repeat' }), 'b=1&b=2');
  assert.equal(stringifyQuery({ p: [{ n: 1 }, { n: 2 }] }), 'p[0][n]=1&p[1][n]=2');
  assert.equal(stringifyQuery({ d: new Date(Date.UTC(2024, 0, 2)) }, { addQueryPrefix: true }), '?d=2024-01-02T00%3A00%3A00.000Z');
  assert.equal(stringifyQuery({}, { addQueryPrefix: true }), '');
  assert.deepEqual(parseQuery(stringifyQuery({ u: { n: 'a&b', l: ['x', 'y'] } })), { u: { n: 'a&b', l: ['x', 'y'] } });
});

// ---------- markdown ----------
test('markdown: títulos e parágrafos', () => {
  assert.equal(renderMarkdown('# Título #\n\n###### seis\n####### sete\n#hashtag'), '<h1>Título</h1>\n<h6>seis</h6>\n<p>####### sete\n#hashtag</p>\n');
  assert.equal(renderMarkdown('linha 1\n  linha 2  \nlinha 3   \n\n\nnovo'), '<p>linha 1\nlinha 2<br>\nlinha 3</p>\n<p>novo</p>\n');
  assert.equal(renderMarkdown('# foo#'), '<h1>foo#</h1>\n');
  assert.equal(renderMarkdown(''), '');
});
test('markdown: blocos de código não processam inline e escapam HTML', () => {
  assert.equal(renderMarkdown('```js\nconst a = 1 < 2 && **x**;\n\n```\ntexto'), '<pre><code class="language-js">const a = 1 &lt; 2 &amp;&amp; **x**;\n\n</code></pre>\n<p>texto</p>\n');
  assert.equal(renderMarkdown('```\nsem fim'), '<pre><code>sem fim\n</code></pre>\n');
  assert.equal(renderMarkdown('```\n```'), '<pre><code></code></pre>\n');
});
test('markdown: régua horizontal interrompe parágrafo e não vira lista', () => {
  assert.equal(renderMarkdown('a\n---\n* * *\n- - -\n___'), '<p>a</p>\n<hr>\n<hr>\n<hr>\n<hr>\n');
});
test('markdown: listas simples, ordenadas com start e troca de marcador', () => {
  assert.equal(renderMarkdown('- a\n- b\n+ c'), '<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n<ul>\n<li>c</li>\n</ul>\n');
  assert.equal(renderMarkdown('3. x\n4. y\n\n1) z'), '<ol start="3">\n<li>x</li>\n<li>y</li>\n</ol>\n<ol>\n<li>z</li>\n</ol>\n');
  assert.equal(renderMarkdown('texto\n- item'), '<p>texto</p>\n<ul>\n<li>item</li>\n</ul>\n');
});
test('markdown: listas aninhadas e continuação', () => {
  assert.equal(renderMarkdown('- a\n  - b\n  - c\n- d\ncontinua'), '<ul>\n<li>a\n<ul>\n<li>b</li>\n<li>c</li>\n</ul>\n</li>\n<li>d\ncontinua</li>\n</ul>\n');
  assert.equal(renderMarkdown('1. um\n   ```\n   código\n   ```'), '<ol>\n<li>um\n<pre><code>código\n</code></pre>\n</li>\n</ol>\n');
});
test('markdown: citações com blocos dentro', () => {
  assert.equal(renderMarkdown('> # T\n> texto\n>\n> - i\nfora'), '<blockquote>\n<h1>T</h1>\n<p>texto</p>\n<ul>\n<li>i</li>\n</ul>\n</blockquote>\n<p>fora</p>\n');
});
test('markdown inline: ênfase, forte e sublinhado dentro de palavra', () => {
  assert.equal(renderInline('**forte** e *ênfase* e __f2__ e _e2_'), '<strong>forte</strong> e <em>ênfase</em> e <strong>f2</strong> e <em>e2</em>');
  assert.equal(renderInline('nome_de_variavel e 2 * 3 * 4 e * solto'), 'nome_de_variavel e 2 * 3 * 4 e * solto');
  assert.equal(renderInline('**negrito com *itálico* dentro**'), '<strong>negrito com <em>itálico</em> dentro</strong>');
  assert.equal(renderInline('a*b*c'), 'a<em>b</em>c');
});
test('markdown inline: código, escapes e HTML', () => {
  assert.equal(renderInline('use `a < b` e ``x ` y`` e `` `z` ``'), 'use <code>a &lt; b</code> e <code>x ` y</code> e <code>`z`</code>');
  assert.equal(renderInline('\\*não\\* e \\_x\\_ e \\a e <b> & "q"'), '*não* e _x_ e \\a e &lt;b&gt; &amp; &quot;q&quot;');
  assert.equal(renderInline('`**não**` e `aberto'), '<code>**não**</code> e `aberto');
});
test('markdown inline: links, imagens e autolinks', () => {
  assert.equal(renderInline('[site *bom*](https://x.com/a?b=1&c=2 "Título \'x\'") e ![foto <1>](i.png)'),
    '<a href="https://x.com/a?b=1&amp;c=2" title="Título \'x\'">site <em>bom</em></a> e <img src="i.png" alt="foto &lt;1&gt;">');
  assert.equal(renderInline('<https://exemplo.org/x?y=1&z=2> e <nao link>'), '<a href="https://exemplo.org/x?y=1&amp;z=2">https://exemplo.org/x?y=1&amp;z=2</a> e &lt;nao link&gt;');
  assert.equal(renderInline('[sem url] e [a](b c)'), '[sem url] e [a](b c)');
});

// ---------- dinheiro ----------
test('money: parse pt-BR e en-US', () => {
  assert.equal(parseMoney('R$ 1.234,56'), 123456);
  assert.equal(parseMoney('-R$ 0,5'), -50);
  assert.equal(parseMoney('R$ -10'), -1000);
  assert.equal(parseMoney('1234,5'), 123450);
  assert.equal(parseMoney('R$ 1.000.000'), 100000000);
  assert.equal(parseMoney('$1,234.56', { locale: 'en-US' }), 123456);
  assert.equal(parseMoney('($1,234.56)', { locale: 'en-US' }), -123456);
  assert.equal(parseMoney('-0,00'), 0);
  for (const bad of ['', 'R$', '1.23,45', '12,345', '1,234.56', 'abc', '--1', '(-1)', '1.2345,00'])
    assert.throws(() => parseMoney(bad), SyntaxError, bad);
  assert.throws(() => parseMoney('1', { locale: 'fr-FR' }), RangeError);
});
test('money: format', () => {
  assert.equal(formatMoney(123456), 'R$ 1.234,56');
  assert.equal(formatMoney(-5), '-R$ 0,05');
  assert.equal(formatMoney(0), 'R$ 0,00');
  assert.equal(formatMoney(100000000, { symbol: false }), '1.000.000,00');
  assert.equal(formatMoney(-123456, { locale: 'en-US' }), '-$1,234.56');
  assert.equal(formatMoney(-123456, { locale: 'en-US', accounting: true }), '($1,234.56)');
  assert.equal(formatMoney(-100, { accounting: true }), '(R$ 1,00)');
  assert.throws(() => formatMoney(1.5), TypeError);
});
test('money: applyRate com aritmética decimal exata e modos', () => {
  assert.equal(applyRate(105, 0.1), 10);
  assert.equal(applyRate(115, 0.1), 12);
  assert.equal(applyRate(105, 0.1, 'half-up'), 11);
  assert.equal(applyRate(-105, 0.1, 'half-up'), -11);
  assert.equal(applyRate(-105, 0.1, 'half-down'), -10);
  assert.equal(applyRate(-101, 0.1, 'floor'), -11);
  assert.equal(applyRate(-101, 0.1, 'ceil'), -10);
  assert.equal(applyRate(-109, 0.1, 'trunc'), -10);
  assert.equal(applyRate(1999, '0.075'), 150);
  assert.equal(applyRate(10000, 1e-7, 'ceil'), 1);
  assert.equal(applyRate(333, '1.5'), 500);
  assert.equal(applyRate(-5, 0.1), 0);
  assert.throws(() => applyRate(1, 0.1, 'banker'), RangeError);
});
test('money: allocate pelo maior resto com desempate por índice', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(5, [3, 7]), [2, 3]);
  assert.deepEqual(allocate(7, [3, 7]), [2, 5]);
  assert.deepEqual(allocate(100, [0.1, 0.2, 0.7]), [10, 20, 70]);
  assert.deepEqual(allocate(1, [0, 1, 1]), [0, 1, 0]);
  assert.deepEqual(allocate(-100, [1, 2]), [-33, -67]);
  assert.deepEqual(allocate(0, [1, 2]), [0, 0]);
  assert.deepEqual(splitEven(1001, 4), [251, 250, 250, 250]);
  assert.deepEqual(allocate(10, [0.3333, 0.3333, 0.3334]), [3, 3, 4]);
  assert.throws(() => allocate(10, [0, 0]), RangeError);
  assert.throws(() => allocate(10, [-1, 2]), RangeError);
  assert.throws(() => splitEven(10, 0), RangeError);
});

// ---------- texto ----------
test('text: largura com largos, combinantes, zero-width e ANSI', () => {
  assert.equal(stringWidth('abc'), 3);
  assert.equal(stringWidth('日本語'), 6);
  assert.equal(stringWidth('é'), 1);
  assert.equal(stringWidth('a​b'), 2);
  assert.equal(stringWidth('\x1b[31mred\x1b[0m'), 3);
  assert.equal(stringWidth('😀x'), 3);
  assert.equal(stringWidth('한글'), 4);
  assert.equal(stringWidth('ｈｉ'), 4);
});
test('text: truncate respeita largura e não quebra caractere largo nem combinante', () => {
  assert.equal(truncate('abcdef', 4), 'abc…');
  assert.equal(truncate('abc', 3), 'abc');
  assert.equal(truncate('日本語テキスト', 6), '日本…');
  assert.equal(truncate('café com leite', 5), 'café…');
  assert.equal(truncate('abcdef', 4, '...'), 'a...');
  assert.equal(truncate('abcdef', 2, '...'), '');
  assert.equal(truncate('\x1b[1mabcdef', 3), '\x1b[1mab…');
});
test('text: wrap guloso, palavras longas e hard', () => {
  assert.equal(wrap('o rato roeu a roupa do rei de roma', 10), 'o rato\nroeu a\nroupa do\nrei de\nroma');
  assert.equal(wrap('a   b\n\nc', 10), 'a b\n\nc');
  assert.equal(wrap('curto supercalifragilistico fim', 8), 'curto\nsupercalifragilistico\nfim');
  assert.equal(wrap('curto supercalifragilistico fim', 8, { hard: true }), 'curto\nsupercal\nifragili\nstico\nfim');
  assert.equal(wrap('ab abcdefgh xy', 4, { hard: true }), 'ab\nabcd\nefgh\nxy');
  assert.equal(wrap('um dois três quatro', 10, { indent: '> ' }), '> um dois\n> três\n> quatro');
  assert.equal(wrap('日本語 日本語', 7), '日本語\n日本語');
  assert.equal(wrap('日本語', 3, { hard: true }), '日\n本\n語');
  assert.throws(() => wrap('x', 2, { indent: '  ' }), RangeError);
});
test('text: pad e table', () => {
  assert.equal(pad('ab', 5, 'center'), ' ab  ');
  assert.equal(pad('日本', 6, 'right'), '  日本');
  assert.equal(pad('longo', 2), 'longo');
  const t = table([['nome', 'qtd', 'obs'], ['café', 12, null], ['日本', 3]], { align: ['left', 'right', 'center'] });
  assert.equal(t, 'nome | qtd | obs\n-----|-----|----\ncafé |  12 |    \n日本 |   3 |    ');
  assert.equal(table([['a', 'b']], { header: false }), 'a | b');
  assert.equal(table([]), '');
  assert.equal(table([[''], ['']], {}), ' \n-\n ');
});
