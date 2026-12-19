import assert from "node:assert/strict";
import { test } from "node:test";
import { lerAceites, resumoAceitesP0ParaCartao, validarGateFase } from "../src/projects/aceite.js";
import {
  formatarParecerEstruturado,
  precisaRodadaCorrecao,
  validarParecerEstruturado,
  validarRespostaParecer,
} from "../src/projects/parecer.js";
import { analisarTextoAgente, analisarTextoNoDiff } from "../src/core/loop/texto.js";
import { lintMigracoesDiff, verificarPlanoReversaoMigracao } from "../src/core/loop/migracao-sql.js";
import { verificarPrimeiroMovimento } from "../src/core/loop/primeiro-movimento.js";
import { verificarArquivosForaDoEscopo } from "../src/core/loop/escopo.js";
import { LivroEvidencias } from "../src/projects/evidencias.js";

test("DESC-06: lerAceites valida formato AC-NNN, rejeita verbo vago, id repetido e revisão sem número", () => {
  const bom = `# Plano
## Critérios de aceite
- AC-001 [P0] — Criar conta
  - Cenário: Visitante na tela de cadastro
  - Ação: Preenche email e senha e clica em Criar conta
  - Esperado observável: Retorna HTTP 201 e redireciona para /painel em até 500ms
  - Não pode: Salvar senha em texto puro
  - Verificação: \`npx tsx --test test/auth.test.ts\`
- AC-002 [P1] [revisão 2] — Exportar CSV
  - Cenário: Usuário logado na lista de pedidos
  - Ação: Clica em Exportar
  - Esperado observável: Baixa arquivo pedidos.csv com cabeçalho UTF-8
  - Não pode: Incluir pedidos de outro usuário
  - Verificação: manual: conferir arquivo baixado
`;
  const rOk = lerAceites(bom);
  assert.equal(rOk.ok, true);
  assert.equal(rOk.criterios.length, 2);
  assert.equal(rOk.criterios[0].executavel?.tipo, "test");
  assert.equal(rOk.criterios[1].revisao, 2);
  assert.equal(rOk.criterios[1].executavel?.tipo, "manual");
  const resumo = resumoAceitesP0ParaCartao(rOk.criterios);
  assert.equal(resumo.totalP0, 1);
  assert.equal(resumo.frases[0], "Criar conta");

  const ruim = `
- AC-001 [P0] [revisão] — Cadastro vago
  - Cenário: Visitante
  - Ação: Envia formulário
  - Esperado observável: Tudo deve funcionar corretamente e ser seguro
  - Não pode: Quebrar
  - Verificação: a definir
- AC-001 [P0] — Duplicado
  - Cenário: X
`;
  const rBad = lerAceites(ruim);
  assert.equal(rBad.ok, false);
  assert.ok(rBad.erros.some((e) => e.tipo === "revisao_invalida"));
  assert.ok(rBad.erros.some((e) => e.tipo === "verbo_vago"));
  assert.ok(rBad.erros.some((e) => e.tipo === "verificacao_vazia"));
  assert.ok(rBad.erros.some((e) => e.tipo === "id_repetido"));
  assert.ok(rBad.erros.some((e) => e.tipo === "campo_faltando"));
});

test("DESC-08: validarGateFase recusa 'a definir' sem 'a validar:', exige tarefas e os 6 estados na fase detalhes", () => {
  const planoIncompleto = `
## 1. Visão
a definir
## 2. Escopo
Aplicativo de tarefas com a definir (a validar: entrevista com 5 usuários).
## 3. Detalhes das telas
Estados: carregando, vazio, sucesso.
`;
  const r1 = validarGateFase({
    exige: { secoes: ["1. Visão", "2. Escopo"], tarefas: ["layout"], estados: true },
    planoTexto: planoIncompleto,
    tarefasPorFase: { layout: 0 },
  });
  assert.equal(r1.ok, false);
  assert.ok(r1.faltando.some((m) => /1\. Visão/.test(m) && /a definir/.test(m)));
  assert.ok(!r1.faltando.some((m) => /2\. Escopo/.test(m)), "a definir com a validar: passa");
  assert.ok(r1.faltando.some((m) => /layout/.test(m)));
  assert.ok(r1.faltando.some((m) => /erro/.test(m) && /parcial/.test(m) && /sem permissao/.test(m)));

  const planoCompleto = `
## 1. Visão
Editor local de notas técnicas.
## 2. Detalhes das telas
Estados cobertos: carregando (skeleton), vazio (CTA criar), erro (aviso e tentar de novo), parcial (sincronizando), sucesso (lista), sem permissão (aviso de acesso).
`;
  const r2 = validarGateFase({
    exige: { secoes: ["1. Visão"], tarefas: ["layout"], estados: true },
    planoTexto: planoCompleto,
    tarefasPorFase: { layout: 2 },
  });
  assert.equal(r2.ok, true);
});

test("VERI-02 + VERI-06 + EXEC-15: relatar_parecer ancora em arquivo/linha/prova, ignora menor na rodada e valida responder_parecer", () => {
  const ctx = {
    arquivosNoPacote: ["src/api.ts"],
    conteudoPorArquivo: { "src/api.ts": "const a = 1;\nconst senha = '123';\nexport default a;\n" },
    textoPacote: "+const senha = '123';",
  };

  // Recusa linha inexistente, prova falsa e aprovar com achado grave
  const bad = validarParecerEstruturado(
    {
      veredito_spec: "conforme",
      veredito_qualidade: "aprovado",
      achados: [
        {
          id: "A-01",
          severidade: "grave",
          categoria: "seguranca",
          onde: "src/api.ts:99",
          falha: "segredo exposto",
          prova: "trecho inexistente",
          correcao: "ler de env",
        },
      ],
      nao_verificavel: [],
    },
    ctx,
  );
  assert.equal(bad.ok, false);
  assert.ok(bad.erros.some((e) => /linha 99 não existe/i.test(e)));
  assert.ok(bad.erros.some((e) => /não aparece literalmente/i.test(e)));
  assert.ok(bad.erros.some((e) => /Não é permitido aprovar/i.test(e)));

  // Recusa "não testado" com aprovado
  const naoTest = validarParecerEstruturado({
    veredito_spec: "conforme",
    veredito_qualidade: "aprovado",
    achados: [],
    nao_verificavel: ["Fluxo de login não testado"],
  });
  assert.equal(naoTest.ok, false);
  assert.ok(naoTest.erros.some((e) => /Não testado/i.test(e)));

  // Achado menor não abre rodada de correção (VERI-06)
  const soMenor = validarParecerEstruturado(
    {
      veredito_spec: "conforme",
      veredito_qualidade: "aprovado",
      achados: [
        {
          id: "A-01",
          severidade: "menor",
          categoria: "clareza",
          onde: "src/api.ts:1",
          falha: "nome curto",
          prova: "const a = 1;",
          correcao: "renomear para contador",
        },
      ],
      nao_verificavel: [],
    },
    ctx,
  );
  assert.equal(soMenor.ok, true);
  assert.equal(precisaRodadaCorrecao(soMenor.parecer!), false);
  assert.match(formatarParecerEstruturado(soMenor.parecer!), /^VEREDITO: aprovado/);

  // EXEC-15: responder_parecer exige todos os itens e evidência verificável para contestação
  const respBad = validarRespostaParecer(
    { itens: [{ id: "A-01", status: "contestado", evidencia: "acho que está ok" }] },
    { achadosObrigatoriosIds: ["A-01", "A-02"], arquivosNoDiffRodada: ["src/api.ts"] },
  );
  assert.equal(respBad.ok, false);
  assert.ok(respBad.erros.some((e) => /A-02/.test(e)));
  assert.ok(respBad.erros.some((e) => /referência verificável/i.test(e)));

  const respOk = validarRespostaParecer(
    {
      itens: [
        { id: "A-01", status: "corrigido", evidencia: "src/api.ts:2 agora usa process.env.SENHA" },
        { id: "A-02", status: "contestado", evidencia: "Conforme decisão D-0002 em plano/produto.md" },
      ],
    },
    { achadosObrigatoriosIds: ["A-01", "A-02"], arquivosNoDiffRodada: ["src/api.ts"] },
  );
  assert.equal(respOk.ok, true);
});

test("VERI-17 + CONT-11: anti-slop de texto e termos a evitar do glossário", () => {
  const diff = `diff --git a/src/Hero.tsx b/src/Hero.tsx
--- /dev/null
+++ b/src/Hero.tsx
@@ -0,0 +1,4 @@
+export function Hero() {
+  return <section><h1 title="🚀 Bem-vindo">Solução definitiva para sua ordem</h1><p>Lorem ipsum</p></section>;
+}
`;
  const rel = analisarTextoNoDiff(diff, {
    faseDetalhes: true,
    glossario: [{ termo: "pedido", evitar: ["ordem"] }],
  });
  assert.equal(rel.duros.length, 1);
  assert.equal(rel.duros[0].tipo, "texto_exemplo");
  assert.ok(rel.avisos.some((a) => a.tipo === "marketing_vazio"));
  assert.ok(rel.avisos.some((a) => a.tipo === "emoji_icone"));
  assert.ok(rel.avisos.some((a) => a.tipo === "termo_evitar" && a.trecho === "ordem"));

  assert.equal(analisarTextoAgente("Vamos decidir depois talvez", "decisao").length, 1);
  assert.equal(analisarTextoAgente("Com certeza! Aqui está o resumo.", "resumo").length, 1);
});

test("VERI-21: lint de migrações SQL acusa NOT NULL sem DEFAULT, DDL+DML, edição de existente, DROP direto e índice Postgres", () => {
  const diff = `diff --git a/db/migrations/001_init.sql b/db/migrations/001_init.sql
--- a/db/migrations/001_init.sql
+++ b/db/migrations/001_init.sql
@@ -1,1 +1,5 @@
 CREATE TABLE users (id int);
+ALTER TABLE users ADD COLUMN role text NOT NULL;
+UPDATE users SET role = 'member';
+DROP COLUMN legacy_col;
+CREATE INDEX idx_users_role ON users(role);
`;
  const res = lintMigracoesDiff(diff, { dialeto: "postgres" });
  assert.equal(res.ok, false);
  const regras = new Set(res.achados.map((a) => a.regra));
  assert.ok(regras.has("migracao_existente_editada"));
  assert.ok(regras.has("ddl_e_dml_misturados"));
  assert.ok(regras.has("not_null_sem_padrao"));
  assert.ok(regras.has("drop_direto"));
  assert.ok(regras.has("indice_bloqueante_postgres"));

  const revBad = verificarPlanoReversaoMigracao("Vamos criar tabela nova.", true);
  assert.equal(revBad.ok, false);
  const revOk = verificarPlanoReversaoMigracao("Ordem de implantação: 1) migração 2) API. Janela de compatibilidade: 24h. Reversão: script down.", true);
  assert.equal(revOk.ok, true);
});

test("EXEC-08a + VERI-09b: primeiro movimento por tipo de tarefa e escopo contra arquivos declarados", () => {
  // Correção sem vermelho falha em equilibrada, mas só avisa em economica
  const livSemRed = new LivroEvidencias();
  livSemRed.registrarEdicao("src/calc.ts");
  livSemRed.registrarVerificacao("npm test", "pass", "1 pass");
  const cBad = verificarPrimeiroMovimento({
    tipo: "correcao",
    arquivosAlterados: ["src/calc.ts"],
    evidencias: livSemRed.resumir(),
    nivel: "equilibrada",
  });
  assert.equal(cBad.ok, false);
  assert.equal(cBad.bloqueante, true);

  const cEco = verificarPrimeiroMovimento({
    tipo: "correcao",
    arquivosAlterados: ["src/calc.ts"],
    evidencias: livSemRed.resumir(),
    nivel: "economica",
  });
  assert.equal(cEco.bloqueante, false);

  // Correção com ciclo vermelho -> fix -> verde passa
  const livTdd = new LivroEvidencias();
  livTdd.registrarEdicao("test/calc.test.ts");
  livTdd.registrarVerificacao("npm test", "fail", "1 fail");
  livTdd.registrarEdicao("src/calc.ts");
  livTdd.registrarVerificacao("npm test", "pass", "2 pass");
  const cOk = verificarPrimeiroMovimento({
    tipo: "correcao",
    arquivosAlterados: ["test/calc.test.ts", "src/calc.ts"],
    evidencias: livTdd.resumir(),
    nivel: "equilibrada",
  });
  assert.equal(cOk.ok, true);

  // Refatoração que edita teste é reprovada
  const refBad = verificarPrimeiroMovimento({
    tipo: "refatoracao",
    arquivosAlterados: ["src/calc.ts", "test/calc.test.ts"],
    evidencias: livTdd.resumir(),
    nivel: "equilibrada",
  });
  assert.equal(refBad.ok, false);

  // VERI-09b: arquivo extra fora da lista é acusado, package-lock.json é ignorado
  const esc = verificarArquivosForaDoEscopo(
    ["src/calc.ts", "package-lock.json", "src/nao-pedido.ts"],
    ["src/calc.ts", "test/**"],
  );
  assert.equal(esc.ok, false);
  assert.deepEqual(esc.extras, ["src/nao-pedido.ts"]);
});
