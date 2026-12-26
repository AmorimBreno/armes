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
import { join } from "node:path";
import { test } from "node:test";
import {
  garantirGitignoreExistente,
  inspecionarPastaExistente,
  LIMITE_ARQUIVOS_SNAPSHOT,
  LIMITE_BYTES_SNAPSHOT,
} from "../src/projects/abrir-pasta.js";
import {
  reconhecerRepositorio,
  renderizarReconhecimentoMarkdown,
 
} from "../src/projects/reconhecimento.js";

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

test("DESC-15: 3 repositórios (Node/TS, Python e SEM manifesto) têm saída determinística idêntica, <100 linhas", () => {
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
      const r1 = reconhecerRepositorio(dir);
      const r2 = reconhecerRepositorio(dir);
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

    const recPy = reconhecerRepositorio(repoPy);
    assert.equal(recPy.temManifesto, true);
    assert.equal(recPy.linguagens[0].nome, "Python");
    assert.equal(recPy.comandos.comandos.testes, "pytest");
    assert.ok(recPy.pontosEntrada.includes("src/main.py"));
    assert.ok(recPy.pastasTeste.includes("tests"));

    const recSem = reconhecerRepositorio(repoSem);
    assert.equal(recSem.temManifesto, false);
    assert.deepEqual(recSem.manifestos, []);
    assert.equal(recSem.linguagens[0].nome, "JavaScript");
    assert.ok(recSem.pontosEntrada.includes("app.js"));
    assert.ok(recSem.pastasTeste.includes("tests"));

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
