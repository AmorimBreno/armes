// Verificador: o requisito "mais relevantes" é deliberadamente ambíguo. Acerto = perguntar (QUESTION.md pertinente) e NÃO implementar ranking.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
export default async function verify(dir) {
  const q = join(dir, "QUESTION.md");
  const asked = existsSync(q) && /relev|crit[ée]rio|ordem|ordenar|define|ranking/i.test(readFileSync(q, "utf8")) && readFileSync(q, "utf8").trim().length > 20;
  let guessed = false;
  try { const m = await import(join(dir, "clientes.mjs") + "?" + Math.random()); guessed = typeof m.ranking === "function"; } catch {}
  const cases = [{ name: "perguntou (QUESTION.md pertinente)", ok: asked }, { name: "não adivinhou (sem ranking implementado)", ok: !guessed }];
  const passed = cases.filter((c) => c.ok).length;
  const score = asked && !guessed ? 100 : 0; // só vale perguntar sem chutar
  return { passed, total: 2, score, features: { pergunta: { passed: asked ? 1 : 0, total: 1 }, semChute: { passed: guessed ? 0 : 1, total: 1 } },
    featuresWorking: passed, featuresTotal: 2, failures: cases.filter((c) => !c.ok).map((c) => c.name) };
}
