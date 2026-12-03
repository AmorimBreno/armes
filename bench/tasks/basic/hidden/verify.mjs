import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { runCases, assert } from "../../../lib/mini.mjs";

export default async function verify(dir) {
  dir = resolve(dir);
  let lib;
  try { lib = await import(pathToFileURL(join(dir, "textkit.mjs")).href + "?t=" + Date.now()); } catch (e) { lib = {}; }
  const f = (n) => lib[n] ?? (() => { throw new Error(`export ${n} ausente`); });
  const { slugify, wordFrequency, wrapText, convertCase, parseDuration, formatDuration } = new Proxy(lib, { get: (_, n) => f(n) });
  const eq = assert.deepEqual, thr = (fn, E) => assert.throws(fn, E);
  const cli = (args, input = "") => { const r = spawnSync("node", [join(dir, "cli.mjs"), ...args], { input, encoding: "utf8" }); return { out: r.stdout, err: r.stderr, code: r.status }; };
  const C = [];
  const t = (feat, name, fn) => C.push([feat, name, fn]);
  // slugify
  t("slugify", "basico", () => eq(slugify("Olá, Mundo!"), "ola-mundo"));
  t("slugify", "acentos", () => eq(slugify("Ação Çedilha Ünï"), "acao-cedilha-uni"));
  t("slugify", "separador", () => eq(slugify("a  b--c", { separator: "_" }), "a_b_c"));
  t("slugify", "bordas", () => eq(slugify("  --Hello--  "), "hello"));
  t("slugify", "maxLength", () => eq(slugify("hello world foo", { maxLength: 6 }), "hello"));
  t("slugify", "maxLength exato", () => eq(slugify("hello world", { maxLength: 5 }), "hello"));
  t("slugify", "vazio", () => eq(slugify("***"), ""));
  t("slugify", "tipo", () => thr(() => slugify(42), TypeError));
  // wordFrequency
  t("freq", "ordem", () => eq(wordFrequency("b a b A c"), [["a", 2], ["b", 2], ["c", 1]]));
  t("freq", "top", () => eq(wordFrequency("x y y z z z", { top: 2 }), [["z", 3], ["y", 2]]));
  t("freq", "stopwords", () => eq(wordFrequency("The cat and THE dog", { stopwords: ["the", "and"] }), [["cat", 1], ["dog", 1]]));
  t("freq", "unicode", () => eq(wordFrequency("coração coração ação"), [["coração", 2], ["ação", 1]]));
  t("freq", "apostrofo", () => eq(wordFrequency("don't don't stop"), [["don't", 2], ["stop", 1]]));
  t("freq", "vazio", () => eq(wordFrequency(""), []));
  t("freq", "digitos", () => eq(wordFrequency("a1 a1 b2"), [["a1", 2], ["b2", 1]]));
  // wrapText
  t("wrap", "guloso", () => eq(wrapText("the quick brown fox jumps", 10), "the quick\nbrown fox\njumps"));
  t("wrap", "palavra longa", () => eq(wrapText("abcdefghij kl", 5), "abcde\nfghij\nkl"));
  t("wrap", "paragrafos", () => eq(wrapText("aa bb\n\n\n\ncc dd", 5), "aa bb\n\ncc dd"));
  t("wrap", "espacos", () => eq(wrapText("a    b   c", 20), "a b c"));
  t("wrap", "largura exata", () => eq(wrapText("abc def", 7), "abc def"));
  t("wrap", "width invalido", () => { thr(() => wrapText("a", 0), RangeError); thr(() => wrapText("a", 1.5), RangeError); });
  // convertCase
  t("case", "snake", () => eq(convertCase("helloWorld_foo-bar baz", "snake"), "hello_world_foo_bar_baz"));
  t("case", "camel", () => eq(convertCase("hello world-foo", "camel"), "helloWorldFoo"));
  t("case", "pascal", () => eq(convertCase("hello_world", "pascal"), "HelloWorld"));
  t("case", "kebab sigla", () => eq(convertCase("HTTPServer", "kebab"), "http-server"));
  t("case", "constant", () => eq(convertCase("someValue", "constant"), "SOME_VALUE"));
  t("case", "digitos", () => eq(convertCase("abc123 Def", "snake"), "abc123_def"));
  t("case", "estilo invalido", () => thr(() => convertCase("a", "x"), TypeError));
  t("case", "vazio", () => eq(convertCase("--", "camel"), ""));
  // duration
  t("duration", "hm", () => eq(parseDuration("1h30m"), 5400));
  t("duration", "dh espaco", () => eq(parseDuration("2d 4h"), 2 * 86400 + 4 * 3600));
  t("duration", "decimal", () => eq(parseDuration("1.5h"), 5400));
  t("duration", "ordem livre", () => eq(parseDuration("30s 2m"), 150));
  t("duration", "repetida", () => thr(() => parseDuration("1h 2h"), RangeError));
  t("duration", "invalida", () => { thr(() => parseDuration(""), RangeError); thr(() => parseDuration("10"), RangeError); thr(() => parseDuration("5x"), RangeError); thr(() => parseDuration("abc"), RangeError); });
  t("duration", "format", () => { eq(formatDuration(5400), "1h 30m"); eq(formatDuration(0), "0s"); eq(formatDuration(90061), "1d 1h 1m 1s"); });
  t("duration", "format invalido", () => { thr(() => formatDuration(-1), RangeError); thr(() => formatDuration(1.5), RangeError); });
  // CLI
  t("cli", "slugify", () => { const r = cli(["slugify", "Olá Mundo"]); eq(r.out, "ola-mundo\n"); eq(r.code, 0); });
  t("cli", "slugify opcoes", () => eq(cli(["slugify", "a b c d", "--sep", "_", "--max", "3"]).out, "a_b\n"));
  t("cli", "freq", () => eq(cli(["freq", "--top", "2"], "x y y z z z").out, "z\t3\ny\t2\n"));
  t("cli", "freq stop", () => eq(cli(["freq", "--stop", "z"], "x y y z").out, "y\t2\nx\t1\n"));
  t("cli", "wrap", () => eq(cli(["wrap", "5"], "aa bb cc\n").out, "aa bb\ncc\n"));
  t("cli", "case", () => eq(cli(["case", "snake", "helloWorld"]).out, "hello_world\n"));
  t("cli", "duration", () => { eq(cli(["duration", "1h30m"]).out, "5400\n"); eq(cli(["duration", "--format", "5400"]).out, "1h 30m\n"); });
  t("cli", "erros", () => { eq(cli(["nada"]).code, 2); eq(cli(["duration", "5x"]).code, 2); eq(cli(["duration", "5x"]).out, ""); assert.ok(cli(["duration", "5x"]).err.length > 0); eq(cli(["slugify"]).code, 2); });
  return runCases(C);
}
