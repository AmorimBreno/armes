import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, parse, run, evaluate, formatValue, LumeError, LexError, ParseError, RuntimeError } from '../src/index.js';
import * as lexerMod from '../src/lexer.js';
import * as parserMod from '../src/parser.js';
import * as interpMod from '../src/interpreter.js';

const tv = src => tokenize(src).map(t => [t.type, t.value]);
const strip = n => {
  if (Array.isArray(n)) return n.map(strip);
  if (n && typeof n === 'object') { const o = {}; for (const [k, v] of Object.entries(n)) if (k !== 'line') o[k] = strip(v); return o; }
  return n;
};
const expr = src => strip(parse(src).body[0].expr);
const N = v => ({ type: 'Num', value: v }), I = n => ({ type: 'Ident', name: n });
const B = (op, left, right) => ({ type: 'Binary', op, left, right });
const out = src => run(src).output;
const val = src => run(src).value;
function throwsAt(fn, Cls, line, col, re) {
  let e;
  try { fn(); } catch (x) { e = x; }
  assert.ok(e instanceof Cls, `esperado ${Cls.name}, veio ${e && e.name}: ${e && e.message}`);
  assert.ok(e instanceof LumeError);
  if (line !== undefined) assert.equal(e.line, line, `linha (${e.message})`);
  if (col !== undefined) assert.equal(e.col, col, `coluna (${e.message})`);
  if (re) assert.match(e.message, re);
  return e;
}

test('camadas exportadas pelos módulos certos', () => {
  assert.equal(typeof lexerMod.tokenize, 'function');
  assert.equal(typeof parserMod.parse, 'function');
  assert.equal(typeof interpMod.run, 'function');
  assert.equal(typeof interpMod.evaluate, 'function');
  assert.ok(new LexError('x', 1, 2) instanceof LumeError);
  assert.ok(new RuntimeError('x', 1, 2) instanceof Error);
});

// ---------- lexer ----------
test('lexer: números em várias bases e com separador', () => {
  assert.deepEqual(tv('let x = 1_000 + 0x1F * 0b101 - 2.5e-3 + 1E3'), [
    ['keyword', 'let'], ['ident', 'x'], ['op', '='], ['number', 1000], ['op', '+'], ['number', 31], ['op', '*'], ['number', 5],
    ['op', '-'], ['number', 0.0025], ['op', '+'], ['number', 1000], ['eof', null]]);
});
test('lexer: ponto decimal só antes de dígito (intervalos e membros)', () => {
  assert.deepEqual(tv('1..5 1.5 x.y 3.foo'), [['number', 1], ['op', '..'], ['number', 5], ['number', 1.5], ['ident', 'x'], ['op', '.'], ['ident', 'y'], ['number', 3], ['op', '.'], ['ident', 'foo'], ['eof', null]]);
});
test('lexer: strings com escapes e aspas simples', () => {
  const t = tokenize(`"a\\n\\t\\\\\\"b" 'c\\'d"' "\\u{1F600}\\u00e9\\0"`);
  assert.deepEqual(t.slice(0, 3).map(x => x.value), ['a\n\t\\"b', `c'd"`, '😀é\0']);
  assert.ok(t.slice(0, 3).every(x => x.type === 'string'));
});
test('lexer: palavras-chave, identificadores unicode e operadores mais longos', () => {
  assert.deepEqual(tv('not nota and_x ação nil'), [['keyword', 'not'], ['ident', 'nota'], ['ident', 'and_x'], ['ident', 'ação'], ['keyword', 'nil'], ['eof', null]]);
  assert.deepEqual(tv('a**b<=c!=d??e+=1;f%=2').filter(t => t[0] === 'op').map(t => t[1]), ['**', '<=', '!=', '??', '+=', ';', '%=']);
});
test('lexer: posições com comentários e quebras', () => {
  const t = tokenize('# comentário\nlet a = 1 # fim\n  a += "x"\n');
  assert.deepEqual(t.map(x => [x.value, x.line, x.col]), [['let', 2, 1], ['a', 2, 5], ['=', 2, 7], [1, 2, 9], ['a', 3, 3], ['+=', 3, 5], ['x', 3, 8], [null, 4, 1]]);
});
test('lexer: erros com linha e coluna', () => {
  throwsAt(() => tokenize('let s = "abc'), LexError, 1, 9);
  throwsAt(() => tokenize('x\n  "a\nb"'), LexError, 2, 3);
  throwsAt(() => tokenize('a @ b'), LexError, 1, 3);
  throwsAt(() => tokenize('1_'), LexError, 1, 1);
  throwsAt(() => tokenize('1__0'), LexError, 1, 1);
  throwsAt(() => tokenize('\n12abc'), LexError, 2, 1);
  throwsAt(() => tokenize('"\\q"'), LexError, 1, 1);
  throwsAt(() => tokenize('a ! b'), LexError, 1, 3);
  throwsAt(() => tokenize('1e'), LexError, 1, 1);
});

// ---------- parser ----------
test('parser: precedência aritmética e potência', () => {
  assert.deepEqual(expr('1 + 2 * 3 ** 2'), B('+', N(1), B('*', N(2), B('**', N(3), N(2)))));
  assert.deepEqual(expr('-2 ** 2'), { type: 'Unary', op: '-', arg: B('**', N(2), N(2)) });
  assert.deepEqual(expr('2 ** -1'), B('**', N(2), { type: 'Unary', op: '-', arg: N(1) }));
  assert.deepEqual(expr('2 ** 3 ** 2'), B('**', N(2), B('**', N(3), N(2))));
  assert.deepEqual(expr('a - b - c'), B('-', B('-', I('a'), I('b')), I('c')));
  assert.deepEqual(expr('(a - b) * c % d'), B('%', B('*', B('-', I('a'), I('b')), I('c')), I('d')));
});
test('parser: not abaixo da comparação; ?? abaixo de or; intervalo acima da comparação', () => {
  assert.deepEqual(expr('not a == b and c'), { type: 'Logical', op: 'and', left: { type: 'Unary', op: 'not', arg: B('==', I('a'), I('b')) }, right: I('c') });
  assert.deepEqual(expr('a ?? b or c'), { type: 'Logical', op: '??', left: I('a'), right: { type: 'Logical', op: 'or', left: I('b'), right: I('c') } });
  assert.deepEqual(expr('a or b and c'), { type: 'Logical', op: 'or', left: I('a'), right: { type: 'Logical', op: 'and', left: I('b'), right: I('c') } });
  assert.deepEqual(expr('x == 0..n + 1'), B('==', I('x'), B('..', N(0), B('+', I('n'), N(1)))));
});
test('parser: atribuição, ternário e alvos compostos', () => {
  assert.deepEqual(expr('x = a ? b : c ? d : e'), { type: 'Assign', op: '=', target: I('x'), value: { type: 'Cond', test: I('a'), then: I('b'), else: { type: 'Cond', test: I('c'), then: I('d'), else: I('e') } } });
  assert.deepEqual(expr('a.b[c] += 1'), { type: 'Assign', op: '+=', target: { type: 'Index', object: { type: 'Member', object: I('a'), name: 'b' }, index: I('c') }, value: N(1) });
  assert.deepEqual(expr('a = b = 2'), { type: 'Assign', op: '=', target: I('a'), value: { type: 'Assign', op: '=', target: I('b'), value: N(2) } });
});
test('parser: chamadas encadeadas, vírgula final, listas, mapas e lambdas', () => {
  assert.deepEqual(expr('f(1, 2,)(3)[0].k'), { type: 'Member', name: 'k', object: { type: 'Index', index: N(0), object: { type: 'Call', args: [N(3)], callee: { type: 'Call', callee: I('f'), args: [N(1), N(2)] } } } });
  assert.deepEqual(expr('[1, [2], {},]'), { type: 'List', items: [N(1), { type: 'List', items: [N(2)] }, { type: 'Map', entries: [] }] });
  assert.deepEqual(expr('x = {a: 1, "b c": 2, [k]: 3,}').value, { type: 'Map', entries: [
    { key: { type: 'Str', value: 'a' }, value: N(1) }, { key: { type: 'Str', value: 'b c' }, value: N(2) }, { key: I('k'), value: N(3) }] });
  assert.deepEqual(expr('fn(a, b) { return a }'), { type: 'Lambda', params: ['a', 'b'], body: { type: 'Block', body: [{ type: 'Return', value: I('a') }] } });
  assert.deepEqual(expr('nil ?? true'), { type: 'Logical', op: '??', left: { type: 'Nil' }, right: { type: 'Bool', value: true } });
});
test('parser: comandos', () => {
  const p = strip(parse('let a; let b = 1;; fn f(x) { if x { return } else if y { break_ = 1 } else { } }\nwhile a { continue } for k in m { break } { let c = 2 }'));
  assert.deepEqual(p, { type: 'Program', body: [
    { type: 'Let', name: 'a', init: null },
    { type: 'Let', name: 'b', init: N(1) },
    { type: 'FnDecl', name: 'f', params: ['x'], body: { type: 'Block', body: [
      { type: 'If', test: I('x'), then: { type: 'Block', body: [{ type: 'Return', value: null }] },
        else: { type: 'If', test: I('y'), then: { type: 'Block', body: [{ type: 'ExprStmt', expr: { type: 'Assign', op: '=', target: I('break_'), value: N(1) } }] }, else: { type: 'Block', body: [] } } }] } },
    { type: 'While', test: I('a'), body: { type: 'Block', body: [{ type: 'Continue' }] } },
    { type: 'For', name: 'k', iter: I('m'), body: { type: 'Block', body: [{ type: 'Break' }] } },
    { type: 'Block', body: [{ type: 'Let', name: 'c', init: N(2) }] },
  ] });
});
test('parser: linhas dos nós', () => {
  const p = parse('let a =\n  1 +\n  2\n\nf(\n x)\nfn g() {\n  return 3\n}');
  assert.equal(p.line, 1);
  assert.equal(p.body[0].line, 1);
  assert.equal(p.body[0].init.line, 2);
  assert.equal(p.body[0].init.right.line, 3);
  assert.equal(p.body[1].line, 5);
  assert.equal(p.body[1].expr.args[0].line, 6);
  assert.equal(p.body[2].body.line, 7);
  assert.equal(p.body[2].body.body[0].line, 8);
});
test('parser: aceita lista de tokens', () => {
  const src = 'let x = [1, 2]\nprint(x[0] + 1)';
  assert.deepEqual(parse(tokenize(src)), parse(src));
});
test('parser: erros', () => {
  throwsAt(() => parse('a < b < c'), ParseError, 1, 7);
  throwsAt(() => parse('1..2..3'), ParseError, 1, 5);
  throwsAt(() => parse('1 = 2'), ParseError, 1, 3);
  throwsAt(() => parse('f() = 2'), ParseError);
  throwsAt(() => parse('x = 1\nbreak'), ParseError, 2, 1);
  throwsAt(() => parse('return 1'), ParseError, 1, 1);
  throwsAt(() => parse('while x { fn g() { continue } }'), ParseError, 1, 20);
  throwsAt(() => parse('fn f(a, a) {}'), ParseError, 1, 9);
  throwsAt(() => parse('let = 1'), ParseError, 1, 5);
  throwsAt(() => parse('if x {\n  y()\n'), ParseError, 3, 1);
  throwsAt(() => parse('(1'), ParseError, 1, 3);
  throwsAt(() => parse('{1: 2}'), ParseError);
  throwsAt(() => parse('x = {1: 2}'), ParseError, 1, 6);
  throwsAt(() => parse('for x of y {}'), ParseError, 1, 7);
  throwsAt(() => parse('a.1'), ParseError);
  assert.doesNotThrow(() => parse('fn f() { while 1 { if 2 { break } } return }'));
});

// ---------- interpretador ----------
test('interp: aritmética, módulo com sinal do divisor e potência', () => {
  assert.deepEqual(out('print(-7 % 3, 7 % -3, 7.5 % 2, 2 ** 3 ** 2, -2 ** 2, 10 / 4, 1 - 2 - 3)'), ['2 -2 1.5 512 -4 2.5 -4']);
  throwsAt(() => run('let a = 1\nlet b = a / (a - 1)'), RuntimeError, 2, undefined, /divisão por zero/);
  throwsAt(() => run('5 % 0'), RuntimeError, 1, undefined, /divisão por zero/);
  throwsAt(() => run('-"a"'), RuntimeError, 1);
});
test('interp: veracidade (0 e "" são verdadeiros) e curto-circuito com valores', () => {
  assert.deepEqual(out('print(0 and "sim", "" or 1, nil or 5, false or nil, 0 ?? 1, nil ?? 1, false ?? 2, not 0, not nil)'), ['sim  5 nil 0 1 false false true']);
  assert.deepEqual(out('print(false and naoexiste, true or naoexiste, 1 ?? naoexiste)'), ['false true 1']);
  assert.deepEqual(out('if 0 { print("zero") } if "" { print("vazio") } if nil { print("nunca") } else { print("nil") }'), ['zero', 'vazio', 'nil']);
});
test('interp: + com strings, listas e erros de tipo', () => {
  assert.equal(val('"a" + 1 + nil'), 'a1nil');
  assert.equal(val('1 + 2 + "x"'), '3x');
  assert.equal(val('"x" + [1, "a", nil]'), 'x[1, "a", nil]');
  assert.deepEqual(val('[1] + [2, 3]'), [1, 2, 3]);
  assert.equal(val('"ab" * 3'), 'ababab');
  assert.deepEqual(val('[0, 1] * 2'), [0, 1, 0, 1]);
  throwsAt(() => run('[1] + 1'), RuntimeError, 1, undefined, /\+/);
  throwsAt(() => run('"a" * -1'), RuntimeError);
  throwsAt(() => run('"a" * 1.5'), RuntimeError);
  throwsAt(() => run('\n1 < "2"'), RuntimeError, 2);
  assert.equal(val('"abc" < "abd"'), true);
});
test('interp: formatação de valores (str/print)', () => {
  assert.equal(val('str([1, "a", nil, true, 2.5, [], {}])'), '[1, "a", nil, true, 2.5, [], {}]');
  assert.equal(val('str({nome: "Ana", "com espaço": [1], ação: nil})'), '{nome: "Ana", "com espaço": [1], ação: nil}');
  assert.deepEqual(out('fn f() {}\nprint(f, fn() {}, len, "texto", -0)'), ['<fn f> <fn> <builtin len> texto 0']);
  assert.equal(val('let l = [1]\npush(l, l)\nstr(l)'), '[1, [...]]');
  assert.equal(val('str("a\\"b")'), 'a"b');
  assert.equal(val('str(["a\\"b\\n"])'), '["a\\"b\\n"]');
  assert.equal(formatValue(new Map([['k', [1, 'x']]])), '{k: [1, "x"]}');
});
test('interp: igualdade estrutural', () => {
  assert.deepEqual(out('print([1, [2]] == [1, [2]], {a: 1, b: 2} == {b: 2, a: 1}, 1 == "1", nil == false, [1] != [1, 2], {a: [1]} == {a: [1]})'), ['true true false false true true']);
  assert.deepEqual(out('let f = fn() {}\nlet g = f\nprint(f == g, f == fn() {})'), ['true false']);
});
test('interp: intervalos e for sobre listas, strings e mapas', () => {
  assert.equal(val('let s = 0\nfor i in 0..5 { s += i }\ns'), 10);
  assert.deepEqual(val('5..2'), []);
  assert.deepEqual(val('-2..1'), [-2, -1, 0]);
  assert.deepEqual(out('for c in "a😀b" { print(c) }'), ['a', '😀', 'b']);
  assert.deepEqual(out('let m = {z: 1, a: 2}\nm.k = 3\nfor k in m { print(k, m[k]) }'), ['z 1', 'a 2', 'k 3']);
  assert.deepEqual(out('let l = [1, 2]\nfor x in l { push(l, x) }\nprint(l)'), ['[1, 2, 1, 2]']);
  throwsAt(() => run('1..2.5'), RuntimeError);
  throwsAt(() => run('\nfor x in 5 {}'), RuntimeError, 2);
});
test('interp: closures e ligação nova por iteração', () => {
  assert.deepEqual(val('let fs = []\nfor i in 0..3 { push(fs, fn() { return i * 10 }) }\nmap(fs, fn(f) { return f() })'), [0, 10, 20]);
  assert.deepEqual(out(`
fn contador() {
  let n = 0
  return fn() { n += 1; return n }
}
let a = contador()
let b = contador()
a() a()
print(a(), b())`), ['3 1']);
});
test('interp: recursão e funções como valores', () => {
  assert.equal(val('fn fib(n) { if n < 2 { return n } return fib(n - 1) + fib(n - 2) }\nfib(20)'), 6765);
  assert.equal(val('fn compose(f, g) { return fn(x) { return f(g(x)) } }\ncompose(fn(x) { return x + 1 }, fn(x) { return x * 2 })(5)'), 11);
});
test('interp: escopo de bloco, sombra, redeclaração e não declarada', () => {
  assert.deepEqual(out('let x = 1\n{ let x = 2\n print(x) }\nprint(x)\nif true { x = 3 }\nprint(x)'), ['2', '1', '3']);
  throwsAt(() => run('let x = 1\nlet x = 2'), RuntimeError, 2, undefined, /já declarada: x/);
  throwsAt(() => run('\ny = 1'), RuntimeError, 2, undefined, /não declarada: y/);
  throwsAt(() => run('print(z)'), RuntimeError, 1, undefined, /não declarada: z/);
  throwsAt(() => run('fn f(a) { let a = 1 }\nf(2)'), RuntimeError, 1, undefined, /já declarada/);
  assert.equal(val('fn f(a) { { let a = 5 } return a }\nf(2)'), 2);
  assert.equal(val('let print = 7\nprint'), 7);
  assert.equal(val('let len = fn(x) { return 42 }\nlen([1])'), 42);
});
test('interp: laços com break/continue aninhados', () => {
  assert.deepEqual(out(`
let i = 0
while true {
  i += 1
  if i % 2 == 0 { continue }
  if i > 7 { break }
  for j in 0..10 { if j == 2 { break } print(i, j) }
}`), ['1 0', '1 1', '3 0', '3 1', '5 0', '5 1', '7 0', '7 1']);
});
test('interp: retorno, argumentos faltando e sobrando', () => {
  assert.deepEqual(out('fn f(a, b) { print(a, b) }\nprint(f(1))\nfn g() { return }\nprint(g())'), ['1 nil', 'nil', 'nil']);
  throwsAt(() => run('fn f(a) {}\n\nf(1, 2)'), RuntimeError, 3, undefined, /argumentos demais/);
  throwsAt(() => run('let x = 1\nx(2)'), RuntimeError, 2, undefined, /não é função/);
});
test('interp: índices negativos, fora do intervalo, strings imutáveis', () => {
  assert.deepEqual(out('let l = [1, 2, 3]\nprint(l[-1], l[3], l[-4], "a😀c"[1], "abc"[-1], "abc"[9])'), ['3 nil nil 😀 c nil']);
  assert.deepEqual(val('let l = [1, 2, 3]\nl[-1] = 9\nl[0] *= 5\nl'), [5, 2, 9]);
  throwsAt(() => run('let l = [1]\nl[1] = 2'), RuntimeError, 2, undefined, /fora do intervalo/);
  throwsAt(() => run('let s = "ab"\ns[0] = "x"'), RuntimeError, 2, undefined, /imutáveis/);
  throwsAt(() => run('[1][0.5]'), RuntimeError);
  throwsAt(() => run('let m = {a: 1}\nm[1]'), RuntimeError, 2);
  assert.throws(() => run('{a: 1}'), ParseError);
  throwsAt(() => run('nil[0]'), RuntimeError);
});
test('interp: mapas, membros e atribuição composta', () => {
  assert.deepEqual(out('let m = {a: {b: 1}}\nm.a.b += 1\nm["c"] = m.a.b * 10\nm.d = m.x ?? "padrão"\nprint(m)'), ['{a: {b: 2}, c: 20, d: "padrão"}']);
  assert.equal(val('let k = "x"\nlet m = {[k + "y"]: 1, xy: 2}\nm.xy'), 2);
  throwsAt(() => run('let m = {}\nm.n += 1'), RuntimeError, 2);
  throwsAt(() => run('[1].a'), RuntimeError, 1, undefined, /membro/);
  throwsAt(() => run('{[1]: 2}'), ParseError);
  throwsAt(() => run('let m = {[1]: 2}'), RuntimeError, 1, undefined, /string/);
  let s = 'let x = 1\nx += 2\nx -= 1\nx *= 6\nx /= 4\nx %= 2\nx';
  assert.equal(val(s), 1);
  assert.equal(val('let s = "a"\ns += 1\ns'), 'a1');
});
test('interp: embutidas de lista e mapa', () => {
  assert.deepEqual(out('let l = [3, 1]\nprint(push(l, 2, 5), pop(l), len(l), pop([]))'), ['[3, 1, 2] 5 3 nil']);
  assert.deepEqual(out('let m = {a: 1, b: 2}\nprint(keys(m), has(m, "a"), del(m, "a"), del(m, "zz"), m, len(m))'), ['["a", "b"] true 1 nil {b: 2} 1']);
  assert.deepEqual(val('filter(map(0..6, fn(x) { return x * x }), fn(x) { return x % 2 })'), [0, 1, 4, 9, 16, 25]);
  assert.deepEqual(val('filter([1, nil, false, 0, ""], fn(x) { return x })'), [1, 0, '']);
  assert.equal(val('reduce([1, 2, 3, 4], fn(a, b) { return a * b })'), 24);
  assert.equal(val('reduce([], fn(a, b) { return a + b }, 10)'), 10);
  throwsAt(() => run('\nreduce([], fn(a, b) { return a })'), RuntimeError, 2, undefined, /vazia/);
  throwsAt(() => run('\n\npush(1, 2)'), RuntimeError, 3, undefined, /push/);
});
test('interp: embutidas de texto e números', () => {
  assert.deepEqual(out('print(len("a😀"), num("  12.5 "), num("1e3"), num("abc"), num(""), num("0x10"), num(nil), type(1), type("a"), type(nil), type([]), type({}), type(print), type(true))'),
    ['2 12.5 1000 nil nil nil nil number string nil list map function bool']);
  assert.deepEqual(out('print(join([1, "a", nil], "-"), join(["x"]), split("a,b,,c", ","), split("a😀", ""), upper("ação"), lower("ABC"), abs(-3), floor(-2.5))'),
    ['1-a-nil x ["a", "b", "", "c"] ["a", "😀"] AÇÃO abc 3 -3']);
});
test('interp: sort padrão, com comparador estável e erros', () => {
  assert.deepEqual(val('sort([3, 1, 10, 2])'), [1, 2, 3, 10]);
  assert.deepEqual(val('sort(["b", "B", "a"])'), ['B', 'a', 'b']);
  assert.deepEqual(val('let l = [3, 1]\nlet s = sort(l)\nlet r = [l, s]\nr'), [[3, 1], [1, 3]]);
  assert.throws(() => run('let s = sort([1])\n[1, 2]'), ParseError);
  assert.deepEqual(val('sort([[2, "a"], [1, "b"], [2, "c"], [1, "d"]], fn(x, y) { return x[0] - y[0] })'), [[1, 'b'], [1, 'd'], [2, 'a'], [2, 'c']]);
  throwsAt(() => run('sort([1, "a"])'), RuntimeError);
});
test('interp: saída, callback print e valor final', () => {
  const lines = [];
  const r = run('print("a", 1)\nprint()\nlet x = 2\nx * 21', { print: l => lines.push(l) });
  assert.deepEqual(r.output, ['a 1', '']);
  assert.deepEqual(lines, ['a 1', '']);
  assert.equal(r.value, 42);
  assert.equal(run('1\nlet y = 2').value, null);
  assert.deepEqual(evaluate(parse('[1, {a: 2}]')).value, [1, new Map([['a', 2]])]);
});
test('interp: limites de pilha e de passos, com saída parcial no erro', () => {
  const e = throwsAt(() => run('print("antes")\nfn f(n) { return f(n + 1) }\nf(0)'), RuntimeError, undefined, undefined, /pilha excedida/);
  assert.deepEqual(e.output, ['antes']);
  throwsAt(() => run('while true { }', { maxSteps: 1000 }), RuntimeError, 1, undefined, /limite de passos/);
  assert.doesNotThrow(() => run('fn f(n) { if n == 0 { return 0 } return f(n - 1) }\nf(150)'));
  throwsAt(() => run('fn f(n) { if n == 0 { return 0 } return f(n - 1) }\nf(5)', { maxDepth: 3 }), RuntimeError, undefined, undefined, /pilha/);
});
test('interp: programa de integração (frequência de palavras)', () => {
  const src = `
fn contar(texto) {
  let freq = {}
  for p in split(lower(texto), " ") {
    if p == "" { continue }
    freq[p] = (freq[p] ?? 0) + 1
  }
  return freq
}
let f = contar("o rato roeu  a roupa do Rei de roma O rei")
let pares = map(keys(f), fn(k) { return [k, f[k]] })
let ord = sort(pares, fn(a, b) { if a[1] != b[1] { return b[1] - a[1] } return a[0] < b[0] ? -1 : 1 })
for par in ord[0..3] { print(par[0] + "=" + par[1]) }
`;
  assert.throws(() => run(src), RuntimeError);
  const src2 = src.replace('ord[0..3]', 'map(0..3, fn(i) { return ord[i] })');
  assert.deepEqual(run(src2).output, ['o=2', 'rei=2', 'a=1']);
});
test('interp: ternário, comparações e encadeamento de mapas e listas', () => {
  assert.deepEqual(out(`
let tab = [{n: "a", v: 3}, {n: "b", v: 1}]
for r in tab { print(r.n, r.v > 2 ? "alto" : r.v > 0 ? "baixo" : "zero") }
tab[1].v = -1
print(tab[-1].v >= 0 ? "ok" : "neg", len(tab[0]))`), ['a alto', 'b baixo', 'neg 2']);
});
