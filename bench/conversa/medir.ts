/**
 * Mede o chat simples em dois níveis (docs/PLANO-VERSAO-SIMPLES.md, seção 6) e grava o relatório.
 *
 *   npx tsx bench/conversa/medir.ts                      modo demo (US$ 0): confere a régua
 *   npx tsx bench/conversa/medir.ts --live --teto 2.00   modelo real; para quando o gasto passa do teto
 *
 * O modo real precisa da chave (ARMES_OPENROUTER_KEY) e de um teto explícito: sem --teto, recusa.
 * Saída: bench/conversa/resultados/<modo>-<data>.md e .json
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ROOT } from "../../src/core/config.js";
import { medirAgentes, medirTarefas, relatorioMarkdown, type Casos } from "../../src/conversa/medicao.js";
import { startServer } from "../../src/server/server.js";

const args = process.argv.slice(2);
const live = args.includes("--live");
const tetoArg = args.indexOf("--teto");
const teto = tetoArg >= 0 ? Number(args[tetoArg + 1]) : undefined;
const so = args.indexOf("--so") >= 0 ? args[args.indexOf("--so") + 1] : undefined;
if (live && !(teto && teto > 0)) {
  console.error("modo real: informe o teto de gasto da rodada inteira, por exemplo --teto 2.00");
  process.exit(2);
}

const casos = JSON.parse(readFileSync(resolve(ROOT, "bench/conversa/casos.json"), "utf8")) as Casos;
const raiz = mkdtempSync(join(tmpdir(), "armes-medir-conversa-"));
const srv = await startServer({ port: 0, dbPath: ":memory:", mode: live ? "live" : "demo", projectsDir: join(raiz, "projetos"), dataDir: join(raiz, "dados") });
const base = `http://127.0.0.1:${srv.port}`;
let gasto = 0;
const call = async (method: string, url: string, body?: unknown) => {
  const r = await fetch(base + url, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json() };
};
const alvo = {
  call,
  medirEspecialista: (pid: string, pedido: Record<string, unknown>) => srv.projects.medirEspecialista(pid, pedido),
  pasta: (slug: string) => join(raiz, "projetos", slug),
  limiteMs: live ? 900_000 : 120_000,
};
try {
  const tarefas = [];
  for (const t of casos.tarefas.filter((x) => !so || x.id === so)) {
    if (teto && gasto >= teto) break;
    const [r] = await medirTarefas(alvo, [t]);
    gasto += r.custoUsd;
    tarefas.push(r);
    console.log(`tarefa ${r.id}: ${r.certa ? "certa" : `errada (${r.motivo})`}, US$ ${r.custoUsd.toFixed(4)}`);
  }
  const agentes = [];
  for (const c of casos.agentes.filter((x) => !so || x.id === so)) {
    if (teto && gasto >= teto) break;
    const [r] = await medirAgentes(alvo, [c]);
    gasto += r.custoUsd;
    agentes.push(r);
    console.log(`${r.agente} / ${r.id}: ${r.passou ? "passou" : `não (${r.falhas.join("; ")})`}, US$ ${r.custoUsd.toFixed(4)}`);
  }
  const quando = new Date().toISOString();
  const rel = { modo: live ? "modelo real" : "demo", quando, tarefas, agentes };
  const dir = resolve(ROOT, "bench/conversa/resultados");
  mkdirSync(dir, { recursive: true });
  const nome = `${live ? "real" : "demo"}-${quando.slice(0, 10)}`;
  writeFileSync(join(dir, `${nome}.json`), JSON.stringify(rel, null, 2));
  writeFileSync(join(dir, `${nome}.md`), relatorioMarkdown(rel));
  console.log(`\nrelatório: bench/conversa/resultados/${nome}.md (gasto US$ ${gasto.toFixed(4)}${teto ? ` de US$ ${teto.toFixed(2)}` : ""})`);
} finally {
  await srv.close();
  rmSync(raiz, { recursive: true, force: true });
}
