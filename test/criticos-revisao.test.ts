/**
 * Os oito defeitos críticos da revisão da implementação (docs/REVISAO-IMPLEMENTACAO-FLUXO.md, C1 a C8).
 * Cada teste entra pela porta que o app usa (create, startBench, decide, rota HTTP) e usa roteiros (US$ 0).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";




// o texto muda a cada vez: três respostas iguais seguidas param a execução por repetição


test("C1: todo pacote que o núcleo importa está em dependencies (o instalador não leva devDependencies)", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const usados = new Set<string>();
  for (const f of readdirSync(join(ROOT, "src"), { recursive: true, encoding: "utf8" })) {
    if (!f.endsWith(".ts")) continue;
    const txt = readFileSync(join(ROOT, "src", f), "utf8");
    for (const [, tipo, nome] of txt.matchAll(/^\s*(?:import|export)\s+(type\s+)?[^;'"]*?from\s+["']([^."'][^"']*)["']/gm)) if (!tipo) usados.add(nome);
    for (const [, nome] of txt.matchAll(/\bimport\(\s*["']([^."'][^"']*)["']\s*\)/g)) usados.add(nome);
  }
  const pacotes = [...usados].filter((n) => !n.startsWith("node:") && !builtinModules.includes(n)).map((n) => n.split("/").slice(0, n.startsWith("@") ? 2 : 1).join("/"));
  assert.ok(pacotes.includes("typescript"));
  assert.deepEqual([...new Set(pacotes)].filter((n) => !pkg.dependencies[n]), []);
});

