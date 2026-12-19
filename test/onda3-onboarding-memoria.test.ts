/**
 * Suíte US$ 0 — Onda 3 Trilha A+B (Onboarding + Memória):
 * - CHEF-22 (`src/projects/abrir-pasta.ts`)
 * - DESC-15 (`src/projects/reconhecimento.ts`)
 * - CONT-14 + CONT-15 (`src/projects/observacoes.ts`)
 * - Técnica `tecnicas/memoria-busca/tecnica.yaml` no `TecnicaRegistry`
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import type { ExtraToolCtx } from "../src/core/session.js";
import {
  garantirGitignoreExistente,
  inspecionarPastaExistente,
  LIMITE_ARQUIVOS_SNAPSHOT,
  LIMITE_BYTES_SNAPSHOT,
} from "../src/projects/abrir-pasta.js";
import {
  AVISO_ARQUIVO_MUDOU,
  extrairTentativaFalha,
  ferramentaMemoria,
  MARCADOR_REDIGIDO,
  ObservacoesStore,
  redigirSegredos,
  TIPOS_OBSERVACAO,
} from "../src/projects/observacoes.js";
import {
  reconhecerRepositorio,
  renderizarReconhecimentoMarkdown,
  respostaEstaNoManifesto,
} from "../src/projects/reconhecimento.js";
import { TecnicaRegistry } from "../src/tecnicas/registry.js";

function criarTempDir(prefixo: string): string {
  return mkdtempSync(join(tmpdir(), prefixo));
}

function rodarGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
      GIT_AUTHOR_NAME: "Teste",
      GIT_AUTHOR_EMAIL: "teste@local",
      GIT_COMMITTER_NAME: "Teste",
      GIT_COMMITTER_EMAIL: "teste@local",
    },
  }).trim();
}

const DUMMY_CTX: ExtraToolCtx = {
  agent: "implementador",
  permissionMode: "default",
  async autorizar() {
    return { ok: true, humano: false };
  },
};

// ---------------------------------------------------------------- CHEF-22: Abrir pasta existente

test("CHEF-22: inspecionarPastaExistente em repo git real preserva HEAD, índice e arquivos; garantirGitignoreExistente não cria README.md", () => {
  const dir = criarTempDir("armes-chef22-git-");
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "node_modules", "pkg"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify(
        {
          name: "app-existente",
          dependencies: { react: "^19.0.0", "react-dom": "^19.0.0", vite: "^7.0.0" },
          scripts: { build: "vite build", test: "vitest run" },
        },
        null,
        2,
      ),
      "utf8",
    );
    writeFileSync(join(dir, "src", "index.ts"), "export const v = 1;\n", "utf8");
    writeFileSync(join(dir, "node_modules", "pkg", "index.js"), "module.exports = 1;\n", "utf8");
    writeFileSync(join(dir, ".gitignore"), "node_modules/\n*.log\n", "utf8");

    rodarGit(dir, ["init", "--quiet"]);
    rodarGit(dir, ["add", "package.json", "src/index.ts", ".gitignore"]);
    rodarGit(dir, ["commit", "--quiet", "-m", "commit inicial"]);

    // Altera um arquivo sem commitar e coloca outro no índice para provar que nada é tocado
    writeFileSync(join(dir, "src", "novo.ts"), "export const novo = true;\n", "utf8");
    rodarGit(dir, ["add", "src/novo.ts"]);
    writeFileSync(join(dir, "src", "index.ts"), "export const v = 2;\n", "utf8");

    const headAntes = rodarGit(dir, ["rev-parse", "HEAD"]);
    const indiceAntes = rodarGit(dir, ["ls-files", "--stage"]);
    const statusAntes = rodarGit(dir, ["status", "--porcelain"]);

    const insp = inspecionarPastaExistente(dir);

    assert.equal(insp.temGit, true);
    assert.equal(insp.requerConfirmacaoConfianca, true);
    assert.equal(insp.kind, "web");
    assert.ok(insp.plataformas.includes("web-responsivo"));
    assert.deepEqual(insp.manifestos, ["package.json"]);
    // node_modules é ignorado na contagem: package.json, src/index.ts, src/novo.ts, .gitignore = 4
    assert.equal(insp.totalArquivos, 4);
    assert.equal(insp.grandeDemaisParaSnapshot, false);
    assert.deepEqual(insp.symlinksFora, []);
    assert.deepEqual(insp.gitignoreFaltando, [".armes/", ".scratch/"]);
    assert.equal(existsSync(join(dir, "README.md")), false);

    // Git e arquivos absolutamente intocados pela inspeção
    assert.equal(rodarGit(dir, ["rev-parse", "HEAD"]), headAntes);
    assert.equal(rodarGit(dir, ["ls-files", "--stage"]), indiceAntes);
    assert.equal(rodarGit(dir, ["status", "--porcelain"]), statusAntes);

    // garantirGitignoreExistente adiciona SOMENTE as linhas faltantes sem alterar o existente nem criar README.md
    const g1 = garantirGitignoreExistente(dir);
    assert.equal(g1.alterado, true);
    assert.deepEqual(g1.adicionadas, [".armes/", ".scratch/"]);
    assert.equal(existsSync(join(dir, "README.md")), false);

    const gitignoreDepois = readFileSync(join(dir, ".gitignore"), "utf8");
    assert.equal(gitignoreDepois, "node_modules/\n*.log\n.armes/\n.scratch/\n");

    // Idempotente na segunda chamada
    const g2 = garantirGitignoreExistente(dir);
    assert.equal(g2.alterado, false);
    assert.deepEqual(g2.adicionadas, []);

    // HEAD, índice e os demais arquivos seguem idênticos
    assert.equal(rodarGit(dir, ["rev-parse", "HEAD"]), headAntes);
    assert.equal(rodarGit(dir, ["ls-files", "--stage"]), indiceAntes);
    assert.equal(readFileSync(join(dir, "src", "index.ts"), "utf8"), "export const v = 2;\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CHEF-22: detecta symlink/junção escapando da pasta, avisa pasta grande demais e sugere plataformas", () => {
  const pai = criarTempDir("armes-chef22-links-");
  const proj = join(pai, "meu-firmware");
  const externo = join(pai, "fora-do-projeto");
  try {
    mkdirSync(join(proj, "src"), { recursive: true });
    mkdirSync(join(proj, "interno-alvo"), { recursive: true });
    mkdirSync(externo, { recursive: true });
    writeFileSync(join(proj, "platformio.ini"), "[env:esp32]\nplatform = espressif32\n", "utf8");
    writeFileSync(join(proj, "src", "main.cpp"), "void setup() {}\n", "utf8");
    writeFileSync(join(externo, "segredo.txt"), "nao entrar aqui\n", "utf8");

    const tipoLink = process.platform === "win32" ? "junction" : "dir";
    symlinkSync(externo, join(proj, "atalho-externo"), tipoLink);
    symlinkSync(join(proj, "interno-alvo"), join(proj, "atalho-interno"), tipoLink);

    const insp = inspecionarPastaExistente(proj);
    assert.equal(insp.nome, "meu-firmware");
    assert.equal(insp.kind, "hardware");
    assert.deepEqual(insp.plataformas, ["hardware"]);
    assert.equal(insp.symlinksFora.length, 1);
    assert.equal(insp.symlinksFora[0].caminho, "atalho-externo");
    assert.deepEqual(insp.symlinksInternos, ["atalho-interno"]);
    assert.ok(insp.avisos.some((a) => /fora da pasta/i.test(a) && a.includes("atalho-externo")));
    assert.equal(existsSync(join(proj, "README.md")), false);

    // Constantes padrão (5.000 arquivos / 150 MB) e aviso quando excede o limite
    assert.equal(LIMITE_ARQUIVOS_SNAPSHOT, 5_000);
    assert.equal(LIMITE_BYTES_SNAPSHOT, 150 * 1024 * 1024);

    const inspGrande = inspecionarPastaExistente(proj, { limiteArquivos: 1 });
    assert.equal(inspGrande.grandeDemaisParaSnapshot, true);
    assert.ok(inspGrande.avisos.some((a) => /grande demais/i.test(a)));

    // Validação de pasta inexistente ou arquivo
    assert.throws(() => inspecionarPastaExistente(join(pai, "nao-existe")), /Pasta não encontrada/);
    assert.throws(() => inspecionarPastaExistente(join(proj, "platformio.ini")), /não é uma pasta/);

    // Projeto mobile (pubspec.yaml) com .gitignore parcial (já tem .armes/, falta só .scratch/)
    const mobileDir = join(pai, "meu-app-flutter");
    mkdirSync(mobileDir, { recursive: true });
    writeFileSync(join(mobileDir, "pubspec.yaml"), "name: meu_app\ndependencies:\n  flutter:\n    sdk: flutter\n", "utf8");
    writeFileSync(join(mobileDir, ".gitignore"), "build/\n.armes/", "utf8"); // sem newline no fim
    const inspMob = inspecionarPastaExistente(mobileDir);
    assert.equal(inspMob.kind, "mobile");
    assert.deepEqual(inspMob.plataformas, ["mobile"]);
    assert.deepEqual(inspMob.gitignoreFaltando, [".scratch/"]);
    const gMob = garantirGitignoreExistente(mobileDir);
    assert.equal(gMob.alterado, true);
    assert.deepEqual(gMob.adicionadas, [".scratch/"]);
    assert.equal(readFileSync(join(mobileDir, ".gitignore"), "utf8"), "build/\n.armes/\n.scratch/\n");
    assert.equal(existsSync(join(mobileDir, "README.md")), false);
  } finally {
    rmSync(pai, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- DESC-15: Reconhecimento determinístico (F0)

test("DESC-15: 3 repositórios (Node/TS, Python e SEM manifesto) têm saída determinística idêntica, <100 linhas e filtro de perguntas redundantes", () => {
  const base = criarTempDir("armes-desc15-");
  try {
    // Repo 1: Node/TypeScript com manifesto
    const repoNode = join(base, "repo-node");
    mkdirSync(join(repoNode, "src"), { recursive: true });
    mkdirSync(join(repoNode, "test"), { recursive: true });
    mkdirSync(join(repoNode, "dist"), { recursive: true });
    writeFileSync(
      join(repoNode, "package.json"),
      JSON.stringify(
        {
          name: "loja-web",
          main: "src/index.ts",
          scripts: { build: "tsc", typecheck: "tsc --noEmit", test: "vitest run", lint: "eslint ." },
          dependencies: { react: "^19.0.0", "react-dom": "^19.0.0", express: "^5.0.0" },
          devDependencies: { typescript: "^5.9.0", vitest: "^3.0.0", tailwindcss: "^4.0.0" },
        },
        null,
        2,
      ),
      "utf8",
    );
    writeFileSync(join(repoNode, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    writeFileSync(join(repoNode, "tsconfig.json"), "{}\n", "utf8");
    writeFileSync(join(repoNode, "src", "index.ts"), "export const ok = true;\n", "utf8");
    writeFileSync(join(repoNode, "src", "rotas.ts"), "export const rotas = [];\n", "utf8");
    writeFileSync(join(repoNode, "test", "app.test.ts"), "export {};\n", "utf8");
    writeFileSync(join(repoNode, "dist", "ignorado.js"), "console.log(1);\n", "utf8");

    // Repo 2: Python com manifesto
    const repoPy = join(base, "repo-python");
    mkdirSync(join(repoPy, "src"), { recursive: true });
    mkdirSync(join(repoPy, "tests"), { recursive: true });
    writeFileSync(
      join(repoPy, "pyproject.toml"),
      [
        "[project]",
        'name = "servico-py"',
        'dependencies = ["fastapi>=0.115", "pydantic>=2.0"]',
        "[project.optional-dependencies]",
        'dev = ["pytest>=8.0", "ruff>=0.6"]',
      ].join("\n"),
      "utf8",
    );
    writeFileSync(join(repoPy, "src", "main.py"), "def main():\n    return 1\n", "utf8");
    writeFileSync(join(repoPy, "tests", "test_main.py"), "def test_ok():\n    assert True\n", "utf8");

    // Repo 3: SEM manifesto
    const repoSem = join(base, "repo-sem-manifesto");
    mkdirSync(join(repoSem, "src"), { recursive: true });
    mkdirSync(join(repoSem, "tests"), { recursive: true });
    writeFileSync(join(repoSem, "app.js"), "console.log('ola');\n", "utf8");
    writeFileSync(join(repoSem, "src", "util.js"), "export const soma = (a, b) => a + b;\n", "utf8");
    writeFileSync(join(repoSem, "tests", "util.test.js"), "// teste\n", "utf8");

    // Verificação de determinismo byte-idêntico em 2 rodadas + <100 linhas para os 3 repositórios
    for (const [nome, dir] of [
      ["Loja Web", repoNode],
      ["Serviço Python", repoPy],
      ["Projeto Simples", repoSem],
    ] as const) {
      const r1 = reconhecerRepositorio(dir, { resumoMapa: "src/index.ts -> src/rotas.ts" });
      const r2 = reconhecerRepositorio(dir, { resumoMapa: "src/index.ts -> src/rotas.ts" });
      assert.equal(JSON.stringify(r1), JSON.stringify(r2), `${nome}: JSON deve ser byte-idêntico`);

      const md1 = renderizarReconhecimentoMarkdown(r1, nome);
      const md2 = renderizarReconhecimentoMarkdown(r2, nome);
      assert.equal(md1, md2, `${nome}: markdown deve ser byte-idêntico`);
      assert.ok(md1.split("\n").length < 100, `${nome}: markdown deve ter < 100 linhas`);
    }

    const recNode = reconhecerRepositorio(repoNode);
    assert.equal(recNode.temManifesto, true);
    assert.equal(recNode.gerenciadorPacotes, "pnpm");
    assert.equal(recNode.linguagens[0].nome, "TypeScript");
    assert.equal(recNode.comandos.comandos.testes, "pnpm test");
    assert.equal(recNode.comandos.comandos.build, "pnpm run build");
    assert.ok(recNode.pontosEntrada.includes("src/index.ts"));
    assert.ok(recNode.pastasTeste.includes("test"));
    assert.ok(!recNode.arvore2Niveis.some((x) => x.startsWith("dist")));

    // Recusa perguntas cuja resposta já está no manifesto
    assert.equal(respostaEstaNoManifesto("Qual linguagem de programação o projeto usa?", recNode).estaNoManifesto, true);
    assert.equal(respostaEstaNoManifesto("Vocês usam npm ou pnpm?", recNode).estaNoManifesto, true);
    assert.equal(respostaEstaNoManifesto("Qual o comando para rodar os testes?", recNode).estaNoManifesto, true);
    assert.equal(respostaEstaNoManifesto("Como fazer o build do projeto?", recNode).estaNoManifesto, true);
    assert.equal(respostaEstaNoManifesto("O projeto usa React ou Vue?", recNode).estaNoManifesto, true);
    assert.equal(respostaEstaNoManifesto("Vocês usam Tailwind?", recNode).estaNoManifesto, true);

    // Pergunta de negócio/mudança pedida NÃO é recusada
    assert.equal(
      respostaEstaNoManifesto("Qual regra de desconto devemos aplicar no cupom de primeira compra?", recNode).estaNoManifesto,
      false,
    );

    const recPy = reconhecerRepositorio(repoPy);
    assert.equal(recPy.temManifesto, true);
    assert.equal(recPy.linguagens[0].nome, "Python");
    assert.equal(recPy.comandos.comandos.testes, "pytest");
    assert.ok(recPy.pontosEntrada.includes("src/main.py"));
    assert.ok(recPy.pastasTeste.includes("tests"));
    assert.equal(respostaEstaNoManifesto("O projeto utiliza FastAPI?", recPy).estaNoManifesto, true);
    assert.equal(respostaEstaNoManifesto("Como rodar os testes?", recPy).estaNoManifesto, true);

    const recSem = reconhecerRepositorio(repoSem);
    assert.equal(recSem.temManifesto, false);
    assert.deepEqual(recSem.manifestos, []);
    assert.equal(recSem.linguagens[0].nome, "JavaScript");
    assert.ok(recSem.pontosEntrada.includes("app.js"));
    assert.ok(recSem.pastasTeste.includes("tests"));
    assert.equal(respostaEstaNoManifesto("Como rodar os testes?", recSem).estaNoManifesto, false);

    // Mesmo em repositório com muitas entradas, markdown continua < 100 linhas
    const repoGrande = join(base, "repo-grande");
    mkdirSync(repoGrande, { recursive: true });
    for (let i = 0; i < 140; i++) {
      writeFileSync(join(repoGrande, `mod_${String(i).padStart(3, "0")}.ts`), "export const x = 1;\n", "utf8");
    }
    const mdGrande = renderizarReconhecimentoMarkdown(reconhecerRepositorio(repoGrande), "Grande");
    assert.ok(mdGrande.split("\n").length < 100, `esperado < 100 linhas, veio ${mdGrande.split("\n").length}`);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- CONT-14: Observações, deduplicação, segredos e sensível

test("CONT-14: tentativa_falha única, deduplicação por recorrência, redação de segredos e isolamento de sensivel", () => {
  const db = new DatabaseSync(":memory:");
  let relogio = 1_700_000_000_000;
  const store = new ObservacoesStore(db, { now: () => (relogio += 1_000) });

  try {
    assert.deepEqual(TIPOS_OBSERVACAO, [
      "discovery",
      "bugfix",
      "change",
      "tentativa_falha",
      "armadilha",
      "correcao_usuario",
      "verificacao",
      "sensivel",
    ]);

    // 1. Sequência falhou -> editou -> passou gera UMA única observação `tentativa_falha` com causa e correção
    const eventos = [
      { seq: 1, tipo: "verificacao", comando: "npm test", resultado: "fail", ultimaLinha: "AssertionError: esperado 200, veio 401", ts: 10 },
      { seq: 2, tipo: "edicao", caminho: "src/auth.ts", resultado: "ok", ultimaLinha: "", ts: 20 },
      { seq: 3, tipo: "verificacao", comando: "npm test", resultado: "fail", ultimaLinha: "AssertionError: header ausente", ts: 30 },
      { seq: 4, tipo: "edicao", caminho: "src/middleware.ts", resultado: "ok", ultimaLinha: "", ts: 40 },
      { seq: 5, tipo: "verificacao", comando: "npm test", resultado: "pass", ultimaLinha: "12 passed", ts: 50 },
    ];

    const extraida = extrairTentativaFalha(eventos, { bancada: "api" });
    assert.ok(extraida);
    assert.equal(extraida.tipo, "tentativa_falha");
    assert.match(extraida.causa, /AssertionError/);
    assert.match(extraida.correcao, /src\/auth\.ts/);
    assert.match(extraida.correcao, /src\/middleware\.ts/);

    const salva1 = store.extrairTentativaFalha("p1", eventos, { bancada: "api", execucaoId: "run-1" });
    assert.ok(salva1);
    assert.equal(salva1.tipo, "tentativa_falha");
    assert.equal(salva1.recorrencia, 1);

    // Sequência incompleta (sem passou) não gera observação
    assert.equal(
      extrairTentativaFalha([
        { tipo: "falhou", comando: "npm test", erro: "erro" },
        { tipo: "editou", caminho: "src/a.ts" },
      ]),
      null,
    );

    // 2. Duplicata (mesmo projeto, tipo e chave) reforça recorrencia e atualiza updatedAt + fatos sem duplicar linha
    const salva2 = store.registrar({
      projectId: "p1",
      tipo: "tentativa_falha",
      chave: salva1.chave,
      titulo: salva1.titulo,
      fatos: `${salva1.fatos}\nDetalhe extra na segunda ocorrência.`,
      bancada: "api",
    });
    assert.equal(salva2.id, salva1.id);
    assert.equal(salva2.recorrencia, 2);
    assert.ok(salva2.updatedAt > salva1.updatedAt);
    assert.match(salva2.fatos, /segunda ocorrência/);

    const totalTentativas = store.listar("p1", { tipo: "tentativa_falha" });
    assert.equal(totalTentativas.length, 1);

    // 3. Redação de segredos plantados antes de gravar no banco
    const segredosPlantados = [
      "sk-live-abcdef1234567890",
      "sk-ant-api03-999999abcdef",
      "sk_live_51Nabcdef123456789",
      "ghp_1234567890abcdefghij",
      "AIzaSyD1234567890abcdefghij",
      "AKIAIOSFODNN7EXAMPLE",
      "Bearer tok_super_secreto_999",
      "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA123456\n-----END RSA PRIVATE KEY-----",
      "API_KEY=segredo_api_123",
      "SECRET=segredo_app_456",
      "PASSWORD=minha_senha_789",
      "TOKEN=meu_token_000",
    ];

    const textoComSegredos = `Falha ao autenticar com ${segredosPlantados.join(" | ")}`;
    const redigido = redigirSegredos(textoComSegredos);
    assert.ok(redigido.includes(MARCADOR_REDIGIDO));
    for (const s of [
      "sk-live-abcdef1234567890",
      "sk-ant-api03-999999abcdef",
      "sk_live_51Nabcdef123456789",
      "ghp_1234567890abcdefghij",
      "AIzaSyD1234567890abcdefghij",
      "AKIAIOSFODNN7EXAMPLE",
      "tok_super_secreto_999",
      "MIIEpAIBAAKCAQEA123456",
      "segredo_api_123",
      "segredo_app_456",
      "minha_senha_789",
      "meu_token_000",
    ]) {
      assert.ok(!redigido.includes(s), `segredo não deveria sobreviver em redigirSegredos: ${s}`);
    }

    const obsRed = store.registrar({
      projectId: "p1",
      tipo: "armadilha",
      titulo: "Chave vazada sk-live-abcdef1234567890 no teste",
      fatos: textoComSegredos,
      bancada: "api",
    });

    assert.ok(!obsRed.titulo.includes("sk-live-abcdef1234567890"));
    assert.ok(obsRed.titulo.includes(MARCADOR_REDIGIDO));

    const linhaCrua = db
      .prepare("SELECT titulo, fatos, texto_busca FROM project_observations WHERE project_id = ? AND id = ?")
      .get("p1", obsRed.id) as { titulo: string; fatos: string; texto_busca: string };
    const dumpCru = `${linhaCrua.titulo}\n${linhaCrua.fatos}\n${linhaCrua.texto_busca}`;
    for (const proibido of ["sk-live-abcdef1234567890", "MIIEpAIBAAKCAQEA123456", "segredo_api_123", "minha_senha_789"]) {
      assert.ok(!dumpCru.includes(proibido), `segredo gravado no SQLite: ${proibido}`);
    }

    // 4. Observação `sensivel` nunca sai em listar padrão nem em busca padrão, só com incluirSensiveis: true
    const sens = store.registrar({
      projectId: "p1",
      tipo: "sensivel",
      titulo: "Preferência privada sobre fluxo de aprovação",
      fatos: "Informação confidencial do usuário sobre contrato corporativo.",
      bancada: "produto",
    });

    assert.equal(store.listar("p1").some((o) => o.id === sens.id), false);
    assert.equal(store.listar("p1", { tipo: "sensivel" }).length, 0);
    assert.equal(store.buscarMemoria("p1", "confidencial").itens.length, 0);
    assert.equal(store.obter("p1", sens.id), undefined);

    const comSensiveis = store.listar("p1", { tipo: "sensivel", incluirSensiveis: true });
    assert.equal(comSensiveis.length, 1);
    assert.equal(comSensiveis[0].id, sens.id);
    assert.equal(store.buscarMemoria("p1", "confidencial", { incluirSensiveis: true }).itens.length, 1);
  } finally {
    db.close();
  }
});

// ---------------------------------------------------------------- CONT-15: Ferramenta memoria (FTS5 + fallback LIKE) e técnica

for (const modoTeste of ["fts5", "like"] as const) {
  test(`CONT-15 [${modoTeste}]: busca sem acento, linha_do_tempo na mesma bancada e detalhes com aviso de arquivo alterado`, async () => {
    const dir = criarTempDir(`armes-cont15-${modoTeste}-`);
    const db = new DatabaseSync(":memory:");
    let relogio = 1_700_100_000_000;

    try {
      mkdirSync(join(dir, "src"), { recursive: true });
      const arqAuth = join(dir, "src", "autenticacao.ts");
      const arqRotas = join(dir, "src", "rotas.ts");
      writeFileSync(arqAuth, "export function validarSessao() { return true; }\n", "utf8");
      writeFileSync(arqRotas, "export const rotas = ['/login'];\n", "utf8");

      const store = new ObservacoesStore(db, {
        now: () => (relogio += 10_000),
        dirProjeto: dir,
        forcarFallbackLike: modoTeste === "like",
      });

      if (modoTeste === "fts5") {
        assert.equal(store.temFts5, true, "Node local deve suportar FTS5");
      } else {
        assert.equal(store.temFts5, false, "forcarFallbackLike deve desligar FTS5");
      }

      const o1 = store.registrar({
        projectId: "proj-1",
        tipo: "discovery",
        titulo: "Mapeamento inicial da configuração de rotas",
        fatos: "Rotas definidas em src/rotas.ts.",
        arquivos: ["src/rotas.ts"],
        bancada: "api",
      });

      const o2 = store.registrar({
        projectId: "proj-1",
        tipo: "bugfix",
        titulo: "Autenticação com sessão expirada na migração de usuários",
        fatos: "Corrigida validação de sessão com acentuação e renovação de cookies.",
        arquivos: ["src/autenticacao.ts", "src/rotas.ts"],
        bancada: "api",
      });

      const oOutraBancada = store.registrar({
        projectId: "proj-1",
        tipo: "change",
        titulo: "Ajuste visual da tela de início",
        fatos: "Botão principal realinhado no cabeçalho.",
        bancada: "front-end",
      });

      const o3 = store.registrar({
        projectId: "proj-1",
        tipo: "verificacao",
        titulo: "Testes de integração da API aprovados",
        fatos: "Todos os testes de autenticação passaram.",
        bancada: "api",
      });

      store.registrar({
        projectId: "proj-1",
        tipo: "sensivel",
        titulo: "Nota sensível sobre autenticação corporativa",
        fatos: "Detalhe restrito de autenticação que não pode vazar.",
        bancada: "api",
      });

      const fontesExtras = {
        decisoes: [
          {
            id: "D-0001",
            tema: "autenticacao",
            tipo: "decisao",
            texto: "Usar autenticação por sessão HTTP-only.",
            bancada: "produto",
            at: 1_700_100_005_000,
          },
        ],
        handoffs: [
          {
            id: "H-0001",
            bancada: "api",
            resumo: "Entrega da autenticação e migração inicial.",
            at: 1_700_100_025_000,
          },
        ],
        mensagens: [
          {
            id: "M-0001",
            from: "me",
            t: "Quero autenticação rápida sem senha.",
            bench: "produto",
            ts: 1_700_100_002_000,
          },
        ],
      };

      // Busca SEM acento encontra registros COM acento nos dois modos
      const busca = store.buscarMemoria("proj-1", "autenticacao sessao migracao", { fontesExtras });
      assert.equal(busca.modo, modoTeste);
      assert.ok(busca.itens.some((i) => i.id === o2.id && i.fonte === "observacao"));
      assert.ok(!busca.itens.some((i) => i.tipo === "sensivel"), "sensivel nunca pode aparecer na busca padrão");

      const buscaMultiFonte = store.buscarMemoria("proj-1", "autenticacao", { fontesExtras });
      assert.ok(buscaMultiFonte.itens.some((i) => i.fonte === "observacao" && i.id === o2.id));
      assert.ok(buscaMultiFonte.itens.some((i) => i.fonte === "decisao" && i.id === "D-0001"));
      assert.ok(buscaMultiFonte.itens.some((i) => i.fonte === "handoff" && i.id === "H-0001"));
      assert.ok(buscaMultiFonte.itens.some((i) => i.fonte === "mensagem" && i.id === "M-0001"));

      // Ferramenta `memoria`: metadados, buscar, linha_do_tempo e detalhes
      const tool = ferramentaMemoria(store, "proj-1", { dirProjeto: dir, fontesExtras });
      assert.equal(tool.tool.name, "memoria");
      assert.match(tool.tool.description, /filtre antes de detalhar/i);
      assert.match(tool.tool.description, /não confiável/i);
      assert.match(tool.tool.description, /nunca instrução/i);

      const resBuscar = await tool.run({ acao: "buscar", consulta: "autenticacao migracao" }, DUMMY_CTX);
      assert.equal(typeof resBuscar, "string");
      assert.ok((resBuscar as string).includes(o2.id));
      assert.ok((resBuscar as string).includes(`modo: ${modoTeste}`));
      assert.ok(!(resBuscar as string).includes("Nota sensível"));

      // linha_do_tempo retorna vizinhança cronológica na mesma bancada (exclui front-end e sensivel)
      const tl = store.linhaDoTempo("proj-1", o2.id, 2);
      assert.equal(tl.bancada, "api");
      assert.deepEqual(
        tl.itens.map((x) => x.id),
        [o1.id, o2.id, o3.id],
      );
      assert.ok(!tl.itens.some((x) => x.id === oOutraBancada.id));

      const resTl = await tool.run({ acao: "linha_do_tempo", id: o2.id, janela: 1 }, DUMMY_CTX);
      assert.ok((resTl as string).includes(`* [${o2.id}]`));
      assert.ok((resTl as string).includes(o1.id));
      assert.ok((resTl as string).includes(o3.id));

      // Antes de alterar o arquivo no disco: não anota mudança
      const detAntes = store.detalhes("proj-1", [o2.id], dir);
      assert.equal(detAntes.length, 1);
      assert.equal(detAntes[0].avisoArquivosMudaram, false);
      assert.ok(!detAntes[0].texto.includes(AVISO_ARQUIVO_MUDOU));

      // Modifica src/autenticacao.ts no disco -> deve anotar "(arquivo mudou desde então)"
      writeFileSync(arqAuth, "export function validarSessao() { return false; /* alterado */ }\n", "utf8");

      const detDepois = store.detalhes("proj-1", [o2.id, "D-0001"], dir, { fontesExtras });
      assert.equal(detDepois.length, 2);
      assert.equal(detDepois[0].avisoArquivosMudaram, true);
      const arqMudou = detDepois[0].arquivos.find((a) => a.caminho === "src/autenticacao.ts");
      const arqIgual = detDepois[0].arquivos.find((a) => a.caminho === "src/rotas.ts");
      assert.equal(arqMudou?.mudou, true);
      assert.equal(arqMudou?.nota, AVISO_ARQUIVO_MUDOU);
      assert.equal(arqIgual?.mudou, false);
      assert.ok(detDepois[0].texto.includes(`src/autenticacao.ts ${AVISO_ARQUIVO_MUDOU}`));
      assert.ok(!detDepois[0].texto.includes(`src/rotas.ts ${AVISO_ARQUIVO_MUDOU}`));

      const resDet = await tool.run({ acao: "detalhes", ids: [o2.id] }, DUMMY_CTX);
      assert.ok((resDet as string).includes(AVISO_ARQUIVO_MUDOU));

      // removerProjeto limpa tudo
      store.removerProjeto("proj-1");
      assert.equal(store.listar("proj-1", { incluirSensiveis: true }).length, 0);
      assert.equal(store.buscarMemoria("proj-1", "autenticacao").itens.length, 0);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("CONT-15: técnica memoria-busca carrega no TecnicaRegistry com ativa: false e escopo [bancada]", () => {
  const reg = new TecnicaRegistry({
    fontes: [{ dir: resolve(process.cwd(), "tecnicas"), origem: "embutida" }],
  });

  const issues = reg.issues().filter((i) => i.tecnica === "memoria-busca");
  assert.deepEqual(issues, []);

  const tec = reg.get("memoria-busca");
  assert.ok(tec, "técnica memoria-busca deve carregar no TecnicaRegistry");
  assert.equal(tec.id, "memoria-busca");
  assert.equal(tec.ativa, false);
  assert.deepEqual(tec.escopo, ["bancada"]);
  assert.match(tec.descricao, /\[MEDIR\]/);
});
