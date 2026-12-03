import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { readFileSync } from "node:fs";
import { runCases, assert } from "../../../lib/mini.mjs";

// Casos diferenciais: [padrão, flags, entrada]. O oráculo é o RegExp nativo do Node.
const F = {
  literal: [["abc", "", "xxabcxx"], ["a.c", "", "abc"], ["a.c", "", "a\nc"], ["a.c", "s", "a\nc"], ["\\.", "", "a.b"], ["a|b", "", "xxb"], ["", "", "abc"], ["x", "", ""], ["\\n", "", "a\nb"], ["\\/", "", "a/b"], ["a{", "", "a{"], ["a}", "", "a}"], ["]", "", "a]"], ["\\t", "", "a\tb"]],
  class: [["[abc]", "", "xxb"], ["[a-c]+", "", "zzabcabz"], ["[^a-c]+", "", "abxyzc"], ["[\\d]+", "", "ab123"], ["[\\w-]+", "", "  foo-bar_1 "], ["[a-]+", "", "b-a-"], ["[-a]+", "", "x-a"], ["x", "", "x"]].concat([["\\d+", "", "ab 42 cd"], ["\\D+", "", "12ab34"], ["\\w+", "", "  héllo_1 "], ["\\W+", "", "ab, cd"], ["\\s+", "", "a \t\nb"], ["\\S+", "", "  ab  "], ["[\\s\\S]+", "", "a\nb"], ["[^\\d\\s]+", "", "12 ab 34"]]),
  quantifier: [["a*", "", "aaab"], ["a+", "", "baaa"], ["a?b", "", "aab"], ["a{2}", "", "aaaa"], ["a{2,}", "", "aaaa"], ["a{1,3}", "", "aaaaa"], ["a{0}", "", "aaa"], ["(ab){2,3}", "", "abababab"], ["x*", "", "aaa"], ["a{,3}", "", "a{,3}"], ["a{2,1", "", "a{2,1"], [".*", "", "abc\ndef"], ["a*a", "", "aaa"], ["(a+)+b", "", "aaab"], ["(?:a{1,2}){2}", "", "aaaa"]],
  lazy: [["a*?", "", "aaa"], ["a+?", "", "aaa"], ["a??b", "", "ab"], ["<.+?>", "", "<a><b>"], ["a{2,4}?", "", "aaaa"], ["(a+?)(a*)", "", "aaaa"], ["\".*?\"", "", "say \"hi\" and \"bye\""], ["(.*?)(\\d+)", "", "abc123"], ["a{2,}?b", "", "aaab"]],
  group: [["(a)(b)(c)", "", "abc"], ["(a(b(c)))", "", "abc"], ["(?:a)(b)", "", "ab"], ["(a)|(b)", "", "b"], ["(a)?b", "", "b"], ["(a*)*", "", "b"], ["(a*)+", "", "b"], ["(z)((a+)?(b+)?(c))*", "", "zaacbbbcac"], ["(a|ab)(c|bcd)(d*)", "", "abcd"], ["((a)|(b))+", "", "ab"], ["(?:(a)|b)+", "", "ab"], ["(a?)*?b", "", "aab"], ["()", "", "x"], ["(a)\\1", "", "aa"]],
  alternation: [["a|ab", "", "abc"], ["ab|a", "", "abc"], ["(a|b|c)+", "", "xabcx"], ["|a", "", "a"], ["a|", "", "b"], ["(?:a|ab)(?:c|bcd)", "", "abcd"], ["cat|dog|bird", "", "a bird and a dog"], ["^a|b$", "", "xxb"], ["(a|b)*c|(a|ab)*c", "", "abc"], ["(?:)|a", "", "a"]],
  anchor: [["^a", "", "ab"], ["a$", "", "ba"], ["^a$", "", "a\n"], ["^b", "m", "a\nb"], ["a$", "m", "a\nb"], ["^", "m", "a\r\nb"], ["\\bfoo\\b", "", "a foo b"], ["\\Bo", "", "foo"], ["\\b", "", "  "], ["\\w\\b", "", "ab cd"], ["(?:^|,)(\\d+)", "", "x,12"], ["^$", "", ""], ["^$", "m", "a\n\nb"], ["\\bcat\\b", "i", "Cat cat"]],
  backref: [["(a)\\1", "", "aa"], ["(\\w+) \\1", "", "hello hello"], ["(a)|\\1b", "", "b"], ["\\1(a)", "", "aa"], ["(a*)\\1", "", "aaaa"], ["(.)(.)\\2\\1", "", "xabbay"], ["(?:(a)|b)\\1", "", "b"], ["(a)\\1+", "", "aaaa"], ["(['\"]).*?\\1", "", "say 'hi' ok"], ["(a)(b)\\2\\1", "", "abba"], ["(a)\\1", "i", "aA"]],
  lookahead: [["a(?=b)", "", "ac ab"], ["a(?!b)", "", "ab ac"], ["(?=(a+))a*b\\1", "", "baaabac"], ["(?!a)\\w", "", "ab"], ["(?=a)", "", "ba"], ["(?:(?=(\\d+))\\1)+", "", "a123"], ["\\d+(?=px)", "", "12em 34px"], ["^(?=.*\\d)(?=.*[a-z]).{4,}$", "", "ab12"], ["(?!(a))b|(a)", "", "a"], ["(?=(a))\\1", "", "a"]],
  flags: [["abc", "i", "xABCx"], ["[a-c]+", "i", "xAbCx"], ["a.b", "s", "a\nb"], ["^b$", "m", "a\nb\nc"], ["\\w+", "i", "ÀB"], ["a", "im", "B\nA"], ["[^a]", "i", "Aab"], ["(?:A|b)+", "i", "ab"]],
  tricky: [["(a*)*b", "", "aaaab"], ["(a|b)*?c", "", "abc"], ["(?:a*)*", "", "aa"], ["(a*?)*", "", "aa"], ["(?:a?)*?b", "", "b"], ["(a+|b+)*c", "", "aabbc"], ["x*y+$", "", "xxyy"], ["(\\d{1,3})(?:,(\\d{3}))*", "", "1,234,567"], ["^(?:(\\d+)|(\\w+))$", "", "abc"], ["(?:(a)|(b)|(c))+", "", "abc"], ["(a)|(b)|(c)", "", "c"], ["(.*)(\\d+)", "", "abc123"], ["(.*?)(\\d+)$", "", "abc123"], ["(?:a{2}){3}", "", "aaaaaaa"]],
};
const ERR = [["(a", ""], ["a)", ""], ["*a", ""], ["a**", ""], ["+", ""], ["(?", ""], ["(?x)", ""], ["[a", ""], ["[z-a]", ""], ["a{2,1}", ""], ["\\1", ""], ["(a)\\2", ""], ["a", "x"], ["a", "ii"], ["(+)", ""], ["^*", ""], ["(?:", ""], ["a|*", ""]];

function rng(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296); }
function randomCases(n) {
  const r = rng(12345), pick = (a) => a[Math.floor(r() * a.length)];
  const atoms = ["a", "b", "c", ".", "[ab]", "[^a]", "\\w", "\\d", "\\s", "\\b", "x", "(a|b)", "(a)", "(?:ab)", "(b|c)", "(a*)", "(?:a|bc)", "\\1", "(?=a)", "(?!b)", "^", "$"];
  const qs = ["", "", "", "*", "+", "?", "*?", "+?", "??", "{2}", "{1,2}", "{0,1}?", "{2,}"];
  const out = [];
  while (out.length < n) {
    const len = 1 + Math.floor(r() * 5);
    let p = "";
    for (let i = 0; i < len; i++) { const a = pick(atoms); p += a + (/^[\^$]$|\\b|^\(\?[=!]/.test(a) ? "" : pick(qs)); if (r() < 0.12) p += "|"; }
    const flags = pick(["", "", "i", "m", "s"]);
    let ok = true; try { new RegExp(p, flags); } catch { ok = false; }
    if (!ok) continue;
    if (/\\1/.test(p) && !/\((?!\?)/.test(p)) continue;
    let s = ""; const sl = Math.floor(r() * 9); for (let i = 0; i < sl; i++) s += pick(["a", "b", "c", "a", "A", "1", " ", "\n", "x"]);
    out.push([p, flags, s]);
  }
  return out;
}

export default async function verify(dir) {
  dir = resolve(dir);
  let lib = {}, src = "";
  try { lib = await import(pathToFileURL(join(dir, "rx.mjs")).href + "?t=" + Date.now()); src = readFileSync(join(dir, "rx.mjs"), "utf8"); } catch {}
  const C = [];
  const diff = (feat, [p, flags, s]) => C.push([feat, `${JSON.stringify(p)}/${flags} ~ ${JSON.stringify(s)}`, () => {
    const nat = new RegExp(p, flags).exec(s);
    const exp = nat ? { index: nat.index, match: nat[0], groups: nat.slice(1) } : null;
    if (typeof lib.compile !== "function") throw new Error("compile ausente");
    const got = lib.compile(p, flags).exec(s);
    assert.deepEqual(got && { index: got.index, match: got.match, groups: [...got.groups] }, exp);
    assert.equal(lib.compile(p, flags).test(s), exp !== null);
  }]);
  for (const [feat, cases] of Object.entries(F)) for (const c of cases) diff(feat, c);
  for (const c of randomCases(120)) diff("random", c);
  for (const [p, f] of ERR) C.push(["errors", `${JSON.stringify(p)}/${f}`, () => assert.throws(() => lib.compile(p, f), SyntaxError)]);
  C.push(["errors", "não lança em exec", () => { const r = lib.compile("a"); assert.doesNotThrow(() => r.exec("b")); }]);
  C.push(["native", "não usa RegExp nativo", () => { assert.ok(src.length > 0); assert.ok(!/new\s+RegExp|[^.\w]RegExp\s*\(/.test(src), "usa RegExp"); }]);
  return runCases(C);
}
