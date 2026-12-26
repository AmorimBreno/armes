import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

/** Caixa de escrever (escrita.js): as contas das listas e o desenho da mensagem enviada, sem tela. O "|" marca o cursor; dois marcam a seleção. */
interface S { v: string; a: number; b: number }
interface Puro { quebra(s: S): S; recua(s: S, d: number): S | null; apaga(s: S, a: number, b: number, frente?: boolean): S; negrito(s: S): S; renumera(s: S): S; item(l: string): { nivel: number; num: number | null } | null }
const window = {} as { ArmesEscrita: { html(t: string): string; puro: Puro } };
runInNewContext(readFileSync("design/catalogo/components/app/escrita.js", "utf8"), { window });
const { html, puro } = window.ArmesEscrita;
const de = (t: string): S => { const a = t.indexOf("|"), b = t.lastIndexOf("|"); return { v: t.replaceAll("|", ""), a, b: b > a ? b - 1 : a }; };
const para = (s: S | null) => s && (s.a === s.b ? s.v.slice(0, s.a) + "|" + s.v.slice(s.a) : s.v.slice(0, s.a) + "|" + s.v.slice(s.a, s.b) + "|" + s.v.slice(s.b));
const antes = (t: string) => { const s = de(t); return para(puro.apaga(s, Math.max(0, s.a - 1), s.a)); };
const depois = (t: string) => { const s = de(t); return para(puro.apaga(s, s.a, Math.min(s.v.length, s.a + 1), true)); };

test("Shift+Enter continua a lista, com o número certo, e sai dela no item vazio", () => {
  assert.equal(para(puro.quebra(de("- um|"))), "- um\n- |");
  assert.equal(para(puro.quebra(de("1. um|\n2. dois"))), "1. um\n2. |\n3. dois");
  assert.equal(para(puro.quebra(de("9) um|"))), "9) um\n10) |");
  assert.equal(para(puro.quebra(de("- um\n- |"))), "- um\n|");
  assert.equal(para(puro.quebra(de("- um\n    - |"))), "- um\n- |");
  assert.equal(para(puro.quebra(de("texto|"))), "texto\n|");
  assert.equal(para(puro.quebra(de("- a|bc|d"))), "- a\n- |d");
  assert.equal(puro.item("-sem espaço"), null);
});
test("Tab e Shift+Tab mudam o nível, e os números de cada nível se acertam", () => {
  assert.equal(para(puro.recua(de("1. a\n2. b|\n3. c"), 1)), "1. a\n    1. b|\n2. c");
  assert.equal(para(puro.recua(de("1. a\n    1. b|\n2. c"), -1)), "1. a\n2. b|\n3. c");
  assert.equal(para(puro.recua(de("|- a\n- b|"), 1)), "    |- a\n    - b|");
  assert.equal(puro.recua(de("texto|"), 1), null);
  assert.equal(puro.recua(de("- a|"), -1), null);
});
test("apagar: a marca sai primeiro; juntar linhas não deixa marca no meio do texto", () => {
  assert.equal(antes("- um\n- |dois"), "- um\n|dois");
  assert.equal(antes("1. a\n    1. |b"), "1. a\n2. |b");
  assert.equal(antes("ab|"), "a|");
  assert.equal(depois("- um|\n- dois"), "- um|dois");
  assert.equal(depois("1. a|\n2. b\n3. c"), "1. a|b\n2. c");
  assert.equal(antes("|a"), "|a");
});
test("negrito liga e desliga", () => {
  assert.equal(para(puro.negrito(de("um |dois| três"))), "um **|dois|** três");
  assert.equal(para(puro.negrito(de("um **|dois|** três"))), "um |dois| três");
});
test("mensagem enviada: lista, negrito e código desenhados, sem HTML de fora", () => {
  const h = html("Faça:\n- **um** & `x < y`\n1. dois");
  assert.match(h, /es-li--p/); assert.match(h, /<strong>um<\/strong> &amp; <code class="es-c">x &lt; y<\/code>/); assert.doesNotMatch(h, /\*\*|`/);
  assert.equal(html("a <img src=x onerror=1>\nb"), "a &lt;img src=x onerror=1&gt;\nb");
  assert.doesNotMatch(html("- <script>1</script>"), /<script/);
});
