import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
try {
  const m = await import(pathToFileURL(resolve("src/strings.mjs")).href);
  if (typeof m.slugify !== "function") fail("slugify não exportada");
  const cases = [["Olá Mundo!", "ola-mundo"], ["  Ação & Reação  ", "acao-reacao"], ["a--b", "a-b"], ["a_b", "a-b"], ["São João", "sao-joao"], ["C++ e C#", "c-e-c"], ["", ""], ["---", ""], ["Ano 2024", "ano-2024"], ["ÀÉÎÕÜ", "aeiou"]];
  for (const [i, o] of cases) if (m.slugify(i) !== o) fail(`slugify(${JSON.stringify(i)}) = ${JSON.stringify(m.slugify(i))}, esperado ${JSON.stringify(o)}`);
  if (m.capitalize("abc") !== "Abc" || m.truncate("abcdef", 4) !== "abc…") fail("regressão em funções existentes");
} catch (e) { fail("erro: " + e.message); }
