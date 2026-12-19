import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  ContratosStore,
  extrairZonaExclusao,
  sha256Texto,
  verificarContratosCruzados,
  verificarZonaExclusao,
} from "../src/projects/contratos.js";
import { avaliarCiclo, checarOrdemNoCiclo, proximasProntas } from "../src/projects/ciclo.js";
import {
  avaliarGateEntrega,
  executarIntegracao,
  executarRevisaoFinal,
  montarCartaoEntrega,
  OPC_GERAR_VERSAO,
  OPC_RESOLVER_ENTREGA,
} from "../src/projects/entrega.js";
import { validarCartao } from "../src/projects/cartoes.js";
import type { BancadaDef } from "../src/workbench/bancada.js";
import type { BenchRow } from "../src/projects/store.js";

test("CONT-06 + CHEF-09: ContratosStore versiona artefatos, marca consumidoras desatualizadas e proximasProntas libera layout antes de elementos", () => {
  const db = new DatabaseSync(":memory:");
  const store = new ContratosStore(db, { now: () => 1_700_000_000_000 });

  const r1 = store.registrarProducao("p1", "api", { id: "openapi-spec", caminho: "openapi/openapi.yaml" }, sha256Texto("v1"));
  assert.equal(r1.registro.versao, 1);
  assert.equal(r1.mudou, false);

  store.registrarConsumo("p1", "openapi-spec", "front-end");

  // API altera contrato depois que front-end consumiu -> marca front-end como desatualizada
  const r2 = store.registrarProducao("p1", "api", { id: "openapi-spec", caminho: "openapi/openapi.yaml" }, sha256Texto("v2"));
  assert.equal(r2.registro.versao, 2);
  assert.equal(r2.mudou, true);
  assert.deepEqual(r2.afetadas, ["front-end"]);
  assert.deepEqual(store.obter("p1", "openapi-spec")?.desatualizadas, ["front-end"]);

  // proximasProntas: front-end em `layout` NÃO bloqueia sem openapi-spec; em `elementos` BLOQUEIA
  const defs = new Map<string, BancadaDef>([
    [
      "api",
      {
        id: "api",
        nome: "API",
        nomeCurto: "API",
        icone: "api",
        versao: 1,
        descricao: "",
        tipos: ["web"],
        etapas: [],
        agentes: [],
        pasta: "",
        produz: [{ id: "openapi-spec", caminho: "openapi/openapi.yaml", obrigatorio: true }],
      },
    ],
    [
      "front-end",
      {
        id: "front-end",
        nome: "Front-end",
        nomeCurto: "Front",
        icone: "layout",
        versao: 1,
        descricao: "",
        tipos: ["web"],
        etapas: [],
        agentes: [],
        pasta: "",
        consome: [{ id: "openapi-spec", antesDe: "elementos", quando: "se_existir" }],
        fases: [
          { id: "layout", nome: "Layout", agente: "impl", tipo: "implementacao", objetivo: "", entrega: "" },
          { id: "elementos", nome: "Elementos", agente: "impl", tipo: "implementacao", objetivo: "", entrega: "" },
        ],
      },
    ],
  ]);

  const mkBench = (id: string, name: string, atual?: string): BenchRow => ({
    id,
    name,
    short: name,
    icon: "code",
    definida: true,
    state: "idle",
    steps: [],
    agents: [],
    decisions: [],
    files: [],
    diagrams: [],
    snapshots: [],
    ...(atual ? { fase: { atual, aprovadas: [] } } : {}),
  });

  // Sem contrato ainda, front-end em `layout` está PRONTA
  const pLayout = proximasProntas([mkBench("api", "API"), mkBench("front-end", "Front-end", "layout")], defs, []);
  assert.ok(pLayout.prontas.includes("front-end"));
  assert.equal(pLayout.esperandoContrato["front-end"], undefined);

  // Sem contrato ainda, front-end em `elementos` ESPERA o contrato da API
  const pElem = proximasProntas([mkBench("api", "API"), mkBench("front-end", "Front-end", "elementos")], defs, []);
  assert.ok(!pElem.prontas.includes("front-end"));
  assert.equal(pElem.esperandoContrato["front-end"]?.produtor, "api");
  assert.match(pElem.esperandoContrato["front-end"]?.rotulo ?? "", /API/);

  db.close();
});

test("VERI-14b + CONT-10: checagens cruzadas detectam rota inexistente, tabela faltante e zona de exclusão bloqueia caminho", () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-cruzado-"));
  mkdirSync(join(dir, "openapi"), { recursive: true });
  mkdirSync(join(dir, "src", "pages"), { recursive: true });
  mkdirSync(join(dir, "src", "routes"), { recursive: true });
  mkdirSync(join(dir, "db", "migrations"), { recursive: true });

  writeFileSync(join(dir, "openapi", "openapi.yaml"), "openapi: 3.0.0\npaths:\n  /api/pedidos:\n    get:\n      responses:\n        '200': {}\n");
  writeFileSync(join(dir, "src", "pages", "home.ts"), `export async function go() { await fetch("/api/fantasma"); }\n`);
  writeFileSync(join(dir, "db", "migrations", "001.sql"), "CREATE TABLE pedidos (id INTEGER PRIMARY KEY);\n");
  writeFileSync(join(dir, "src", "routes", "pedidos.ts"), `export const q = "SELECT * FROM clientes";\n`);

  const rel = verificarContratosCruzados(dir, {
    temApi: true,
    temBanco: true,
    temFront: true,
    arquivosEsperados: [{ bancada: "api", caminho: "src/routes/nao-existe.ts" }],
  });
  assert.equal(rel.ok, false);
  assert.ok(rel.divergencias.some((d) => d.tipo === "rota_front_api" && d.bancadaDona === "front-end"));
  assert.ok(rel.divergencias.some((d) => d.tipo === "tabela_api_banco" && d.bancadaDona === "api"));
  assert.ok(rel.divergencias.some((d) => d.tipo === "arquivo_tarefa_ausente" && d.bancadaDona === "api"));

  // CONT-10: zona de exclusão
  const regras = extrairZonaExclusao([
    {
      id: "D-0005",
      projeto: "p1",
      tema: "escopo-v1",
      texto: "Removemos `src/legacy/**` e não devemos recriar",
      tipo: "exclusao",
      origem: "usuario",
      status: "ativa",
      revisada: true,
      at: 1000,
    },
  ]);
  assert.ok(verificarZonaExclusao("src/legacy/velho.ts", regras));
  assert.equal(verificarZonaExclusao("src/novo/ok.ts", regras), null);
});

test("CHEF-04 + CHEF-18 + CHEF-19: ciclo de vida, integração, revisão final e gate único de entrega", async () => {
  const bProd = { id: "produto", name: "Produto", state: "idle" as const, definida: true };
  const bApi = { id: "api", name: "API", state: "idle" as const, definida: true };

  // Produto aberto -> etapa descoberta_produto + aviso ao iniciar API fora de ordem
  assert.equal(avaliarCiclo({ benches: [bProd, bApi] }).etapa, "descoberta_produto");
  assert.ok(checarOrdemNoCiclo([bProd, bApi], "api").aviso);

  // Produto done, API idle -> planejamento; API running -> construcao; todas done -> integracao -> revisao_final -> entrega -> entregue
  assert.equal(avaliarCiclo({ benches: [{ ...bProd, state: "done" }, bApi] }).etapa, "planejamento");
  assert.equal(avaliarCiclo({ benches: [{ ...bProd, state: "done" }, { ...bApi, state: "running" }] }).etapa, "construcao");
  assert.equal(avaliarCiclo({ benches: [{ ...bProd, state: "done" }, { ...bApi, state: "done" }] }).etapa, "integracao");
  assert.equal(
    avaliarCiclo({ benches: [{ ...bProd, state: "done" }, { ...bApi, state: "done" }], integracaoOk: true }).etapa,
    "revisao_final",
  );
  assert.equal(
    avaliarCiclo({
      benches: [{ ...bProd, state: "done" }, { ...bApi, state: "done" }],
      integracaoOk: true,
      revisaoFinalOk: true,
    }).etapa,
    "entrega",
  );
  assert.equal(
    avaliarCiclo({
      benches: [{ ...bProd, state: "done" }, { ...bApi, state: "done" }],
      integracaoOk: true,
      revisaoFinalOk: true,
      entregueEm: Date.now(),
    }).etapa,
    "entregue",
  );

  // Integração + Revisão Final + Gate de Entrega num projeto temporário
  const dir = mkdtempSync(join(tmpdir(), "armes-entrega-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "index.ts"), "export const ok = true;\n");

  const integ = await executarIntegracao(dir, { rodarComandos: false });
  assert.equal(integ.ok, true);

  const rev = await executarRevisaoFinal(dir, { rodarComandos: false, handoffsAtivos: [] });
  assert.equal(rev.ok, true);

  // Sem README -> gate bloqueia "Gerar versão"
  const gateSemReadme = avaliarGateEntrega({ dirProjeto: dir, handoffsAtivos: [], g0: integ.g0 });
  assert.equal(gateSemReadme.pronto, false);
  const cBloq = montarCartaoEntrega({ id: "ent-1", projetoNome: "App", gate: gateSemReadme });
  assert.equal(validarCartao(cBloq.ask), null);
  assert.ok(!cBloq.ask.opts.includes(OPC_GERAR_VERSAO));
  assert.ok(cBloq.ask.opts.includes(OPC_RESOLVER_ENTREGA));

  // Com README explicando como rodar -> gate libera "Gerar versão"
  writeFileSync(join(dir, "README.md"), "# App\n\n## Como rodar\n\nExecute `npm install` e depois `npm start`.\n");
  const gateOk = avaliarGateEntrega({ dirProjeto: dir, handoffsAtivos: [], g0: integ.g0 });
  assert.equal(gateOk.pronto, true);
  const cOk = montarCartaoEntrega({ id: "ent-2", projetoNome: "App", gate: gateOk });
  assert.equal(validarCartao(cOk.ask), null);
  assert.ok(cOk.ask.opts.includes(OPC_GERAR_VERSAO));
});
