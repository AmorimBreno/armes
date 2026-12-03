import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/regex.js';

function check(p, f, s, start = 0) {
  const re = new RegExp(p, f + 'g'); re.lastIndex = start;
  const want = re.exec(s);
  const got = compile(p, f).exec(s, start);
  const w = want && { index: want.index, end: want.index + want[0].length, captures: Array.from(want) };
  assert.deepEqual(got && { index: got.index, end: got.end, captures: Array.from(got.captures) }, w, `/${p}/${f} em ${JSON.stringify(s)} (start ${start})`);
}

const cases = [
  ['a|ab', 'abc'], ['(a|ab)(c|bcd)(d*)', 'abcd'], ['a*?b', 'aaab'], ['a+?', 'aaa'], ['(a*)*', 'b'], ['(a*)+', 'b'],
  ['(z)((a+)?(b+)?(c))*', 'zaacbbbcac'], ['(a*)b\\1+', 'baaaac'], ['(?=(a+))a*b\\1', 'baaabac'], ['(?=(a+))', 'baaabac'],
  ['(.*?)a(?!(a+)b\\2c)\\2(.*)', 'baaabaac'], ['(a)|b', 'b'], ['(?:(a)|b)*', 'ab'], ['(?:(a)|(b))+', 'ab'],
  ['^abc$', 'abc'], ['\\bfoo\\b', 'a foo b'], ['\\Boo', 'foo'], ['[^abc]+', 'abcxyzabc'], ['[a-c-e]+', 'a-e'],
  ['[\\d-]+', '12-34'], ['[\\w.]+@[\\w.]+', 'mail me: x.y@z.com now'], ['\\s+', 'a \t\n b'], ['\\u00e9+', 'caféé'],
  ['x{2,3}', 'xxxxx'], ['x{2,3}?', 'xxxxx'], ['x{0}y', 'xy'], ['(ab){2}', 'ababab'],
  ['(?:a|b)*?c', 'abababc'], ['(a?)*?b', 'aab'], ['(a|)+b', 'aab'], ['(a?){3}', 'aa'], ['(?:a*)*?b', 'aaab'],
  ['^(?:(a)|b)*$', 'ab'], ['\\1(a)', 'aa'], ['(a)\\1', 'aa'], ['(?!a)\\w', 'ab'], ['(?!(a))\\w\\1', 'ba'],
  ['a.c', 'a\nc'], ['a$', 'a\nb'], ['.', ' '], ['\\0', 'a\0b'], ['\\x41\\u0042', 'AB'], ['[\\b]', 'a\bb'], ['\\.\\*\\(', 'a.*(b'],
  ['(((a)))', 'a'], ['((a)|(b))*', 'ba'], ['(a(b)?)+', 'aba'],
];
const flagCases = [
  ['abc', 'i', 'xABCx'], ['[a-z]+', 'i', 'HeLLo'], ['(a)\\1', 'i', 'aA'], ['^b', 'm', 'a\nb'], ['a$', 'm', 'a\nb'], ['a$', 'm', 'a\r\nb'],
  ['a.b', 's', 'a\nb'], ['^.$', 'ms', '\n'], ['\\w+', 'i', 'ÀB'], ['[^a]', 'i', 'Ab'], ['É', 'i', 'é'],
];

test('casos escolhidos a dedo', () => { for (const [p, s] of cases) { check(p, '', s); for (let st = 0; st <= s.length; st += 2) check(p, '', s, st); } });
test('flags', () => { for (const [p, f, s] of flagCases) check(p, f, s); });
test('erros de sintaxe', () => {
  for (const p of ['(', 'a)', '[a', '*a', '+', 'a**', 'a{2,1}', '\\', '(?:a', '\\2(a)', '[z-a]', '?']) assert.throws(() => compile(p), SyntaxError, p);
  assert.throws(() => compile('a', 'g'), SyntaxError);
  assert.throws(() => compile('a', 'ii'), SyntaxError);
});
test('start respeitado', () => {
  assert.equal(compile('a').exec('aaa', 1).index, 1);
  assert.equal(compile('^a').exec('aaa', 1), null);
  assert.equal(compile('a').exec('aaa', 3), null);
  assert.equal(compile('$').exec('aaa', 3).index, 3);
});
test('lookbehind-like: \\b em bordas e strings vazias', () => {
  for (const [p, s] of [['\\b', ''], ['\\B', ''], ['$', ''], ['^$', ''], ['(?:)', ''], ['a*', ''], ['\\b', ' a '], ['\\B', 'a b']]) check(p, '', s);
});

// ---- fuzz diferencial com gerador de gramática e PRNG fixo
let seed = 987654321;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const pick = a => a[Math.floor(rnd() * a.length)];
function gen(d, st) {
  const r = rnd();
  if (d <= 0 || r < 0.28) return pick(['a', 'b', 'c', 'a', 'b', '.', '\\d', '\\w', '\\s', '[ab]', '[^a]', '[a-c]', '1', ' ']);
  if (r < 0.45) { st.g++; return '(' + alt(d - 1, st) + ')'; }
  if (r < 0.52) return '(?:' + alt(d - 1, st) + ')';
  if (r < 0.58) return '(?' + pick(['=', '!']) + alt(d - 1, st) + ')';
  if (r < 0.62) return '\0REF';
  if (r < 0.66) return pick(['\\b', '\\B', '^', '$']);
  return gen(d - 1, st);
}
function quantified(d, st) {
  let a = gen(d, st);
  if (a === '^' || a === '$' || a === '\\b' || a === '\\B' || a.startsWith('(?=') || a.startsWith('(?!')) return a;
  if (rnd() < 0.5) return a;
  const q = pick(['*', '+', '?', '{1,2}', '{0,2}', '{2}', '{1,}', '*', '+']);
  return a + q + (rnd() < 0.3 ? '?' : '');
}
function seqs(d, st) { const n = 1 + Math.floor(rnd() * 3); let s = ''; for (let i = 0; i < n; i++) s += quantified(d, st); return s; }
function alt(d, st) { let s = seqs(d, st); while (rnd() < 0.25) s += '|' + seqs(d, st); return s; }
function genPattern() {
  const st = { g: 0 };
  let p = alt(3, st);
  p = p.replace(/\0REF/g, () => (st.g ? '\\' + (1 + Math.floor(rnd() * st.g)) + '(?:)' : 'a'));
  return p;
}
const alphabet = 'aabbc1 \nA';
const rstr = () => { let s = ''; const n = Math.floor(rnd() * 10); for (let i = 0; i < n; i++) s += alphabet[Math.floor(rnd() * alphabet.length)]; return s; };

test('fuzz diferencial contra RegExp (4000 padrões)', () => {
  let n = 0;
  for (let i = 0; i < 4000; i++) {
    const p = genPattern();
    const flags = pick(['', '', '', 'i', 'm', 's', 'im']);
    try { new RegExp(p, flags); } catch { continue; }
    n++;
    for (let k = 0; k < 6; k++) check(p, flags, rstr(), rnd() < 0.2 ? 1 : 0);
  }
  assert.ok(n > 3000);
});
