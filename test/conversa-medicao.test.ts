/**
 * Régua de medição do chat simples (bench/conversa, docs/PLANO-VERSAO-SIMPLES.md seção 6) rodando em modo demo:
 * confere a mecânica (projeto novo por caso, cartões respondidos, árvore lida, critérios aplicados), não a qualidade.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";
import { caminhosCitados, medirAgentes, medirTarefas, relatorioMarkdown, type Casos } from "../src/conversa/medicao.js";
import { startServer } from "../src/server/server.js";

test("medição em dois níveis no modo demo: tarefas, principal, especialista sozinho e conversa direta", async () => {
  const casos = JSON.parse(readFileSync(resolve(ROOT, "bench/conversa/casos.json"), "utf8")) as Casos;
  const raiz = mkdtempSync(join(tmpdir(), "armes-medicao-"));
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo", projectsDir: join(raiz, "projetos"), dataDir: join(raiz, "dados") });
  const base = `http://127.0.0.1:${srv.port}`;
  const alvo = {
    call: async (method: string, url: string, body?: unknown) => {
      const r = await fetch(base + url, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
      return { status: r.status, body: await r.json() };
    },
    medirEspecialista: (pid: string, pedido: Record<string, unknown>) => srv.projects.medirEspecialista(pid, pedido),
    pasta: (slug: string) => join(raiz, "projetos", slug),
    limiteMs: 60_000,
  };
  try {
    const [t] = await medirTarefas(alvo, casos.tarefas.filter((x) => x.id === "notas"));
    assert.equal(t.certa, false, "o roteiro demo grava em demo/, não em notas.md");
    assert.match(t.motivo ?? "", /faltou notas\.md/);
    assert.ok(t.custoUsd > 0 && t.porAgente.principal.vezes === 1);
    assert.ok(t.contextoPrincipalChars > 0, "o histórico do principal é medido");

    const ag = await medirAgentes(alvo, casos.agentes.filter((x) => ["principal-faz-sozinho", "principal-delega", "explorador-acha", "produto-descoberta"].includes(x.id)));
    const por = Object.fromEntries(ag.map((a) => [a.id, a]));
    assert.equal(por["principal-faz-sozinho"].passou, true);
    assert.equal(por["principal-delega"].passou, true);
    assert.equal(por["explorador-acha"].passou, false);
    assert.ok(por["explorador-acha"].turnos > 0, "o especialista rodou sozinho");
    assert.equal(por["produto-descoberta"].perguntas, 1, "a pergunta do Produto foi respondida pela régua");
    assert.match(por["produto-descoberta"].falhas.join(";"), /plano sem “AC-”/);

    const md = relatorioMarkdown({ modo: "demo", quando: "agora", tarefas: [t], agentes: ag });
    assert.match(md, /Tarefas certas: \*\*0 de 1\*\*/);
    assert.match(md, /principal: 2 de 2 casos/);
  } finally {
    await srv.close();
    rmSync(raiz, { recursive: true, force: true });
  }
});

test("caminhos citados num resumo", () => {
  assert.deepEqual(caminhosCitados("Está em `src/precos/desconto.js:3` e em (lib/a.ts). Não em desconto."), ["src/precos/desconto.js", "lib/a.ts"]);
});
