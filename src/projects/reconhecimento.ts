import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { ehArquivoTeste } from "../core/loop/detectors.js";
import { MANIFESTOS_CONHECIDOS } from "./abrir-pasta.js";
import { detectarComandos, type DeteccaoComandos } from "./verificacao-projeto.js";

/**
 * Fase F0 — Reconhecimento determinístico de repositório existente (DESC-15).
 *
 * - 100% determinístico (zero chamadas de LLM, zero timestamps, ordenação independente de locale):
 *   duas rodadas no mesmo repositório produzem saída byte-idêntica.
 * - Funciona em repositórios COM e SEM manifesto.
 * - Gera `plano/projeto.md` conciso (< 100 linhas) e recusa perguntas redundantes em F1–F3
 *   cuja resposta já consta no manifesto.
 */

export const PASTAS_IGNORADAS_RECONHECIMENTO = new Set([
  ".git",
  "node_modules",
  ".armes",
  ".scratch",
  "dist",
  "build",
  "target",
  ".venv",
  "venv",
  "__pycache__",
  ".next",
  ".nuxt",
  ".turbo",
  "coverage",
  ".cache",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  ".gradle",
  "out",
]);

const EXT_LINGUAGEM: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".mts": "TypeScript",
  ".cts": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".py": "Python",
  ".pyi": "Python",
  ".rs": "Rust",
  ".go": "Go",
  ".java": "Java",
  ".kt": "Kotlin",
  ".kts": "Kotlin",
  ".dart": "Dart",
  ".c": "C",
  ".h": "C",
  ".cpp": "C++",
  ".cc": "C++",
  ".cxx": "C++",
  ".hpp": "C++",
  ".hh": "C++",
  ".ino": "C++",
  ".cs": "C#",
  ".rb": "Ruby",
  ".php": "PHP",
  ".swift": "Swift",
  ".html": "HTML",
  ".htm": "HTML",
  ".css": "CSS",
  ".scss": "CSS",
  ".sass": "CSS",
  ".less": "CSS",
  ".sql": "SQL",
  ".sh": "Shell",
  ".bash": "Shell",
  ".zsh": "Shell",
  ".ps1": "Shell",
  ".ex": "Elixir",
  ".exs": "Elixir",
  ".vue": "Vue",
  ".svelte": "Svelte",
};

const NOMES_ENTRADA = new Set([
  "index.html",
  "index.ts",
  "index.tsx",
  "index.js",
  "index.jsx",
  "index.mjs",
  "main.ts",
  "main.tsx",
  "main.js",
  "main.py",
  "main.go",
  "main.rs",
  "main.dart",
  "main.c",
  "main.cpp",
  "main.kt",
  "main.swift",
  "app.ts",
  "app.tsx",
  "app.js",
  "app.jsx",
  "app.py",
  "server.ts",
  "server.js",
  "cli.ts",
  "cli.js",
  "manage.py",
  "wsgi.py",
  "asgi.py",
  "lib.rs",
  "program.cs",
]);

const PASTAS_TESTE_CONHECIDAS = new Set([
  "test",
  "tests",
  "__tests__",
  "spec",
  "specs",
  "e2e",
  "integration",
]);

const FRAMEWORKS_CONHECIDOS = new Set([
  "react",
  "react-dom",
  "react-native",
  "next",
  "vue",
  "nuxt",
  "svelte",
  "@sveltejs/kit",
  "@angular/core",
  "astro",
  "solid-js",
  "express",
  "fastify",
  "hono",
  "koa",
  "@nestjs/core",
  "vite",
  "webpack",
  "esbuild",
  "tailwindcss",
  "prisma",
  "@prisma/client",
  "drizzle-orm",
  "typeorm",
  "sequelize",
  "mongoose",
  "vitest",
  "jest",
  "mocha",
  "playwright",
  "@playwright/test",
  "cypress",
  "electron",
  "expo",
  "fastapi",
  "django",
  "flask",
  "pytest",
  "sqlalchemy",
  "pydantic",
  "starlette",
  "actix-web",
  "axum",
  "tokio",
  "gin",
  "echo",
  "fiber",
  "flutter",
  "spring-boot",
]);

export interface LinguagemContagem {
  nome: string;
  arquivos: number;
}

export interface ReconhecimentoRepo {
  temManifesto: boolean;
  manifestos: string[];
  linguagens: LinguagemContagem[];
  comandos: DeteccaoComandos;
  arvore2Niveis: string[];
  pontosEntrada: string[];
  pastasTeste: string[];
  gerenciadorPacotes?: string;
  dependencias: string[];
  resumoMapa?: string;
}

function compararTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function lerTextoSeguro(caminho: string): string | undefined {
  if (!existsSync(caminho)) return undefined;
  try {
    return readFileSync(caminho, "utf8");
  } catch {
    return undefined;
  }
}

function lerJsonSeguro(caminho: string): Record<string, unknown> | undefined {
  const raw = lerTextoSeguro(caminho);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function normalizarRelPosix(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

function detectarManifestos(rootAbs: string): string[] {
  const conhecidos = new Set<string>(MANIFESTOS_CONHECIDOS.map((m) => m.toLowerCase()));
  const out: string[] = [];
  let entries;
  try {
    entries = readdirSync(rootAbs, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.isSymbolicLink() || !e.isFile()) continue;
    const lower = e.name.toLowerCase();
    if (conhecidos.has(lower) || lower.endsWith(".kicad_pro") || lower.endsWith(".csproj")) {
      out.push(e.name);
    }
  }
  out.sort(compararTexto);
  return out;
}

function detectarGerenciadorPacotes(
  rootAbs: string,
  manifestos: readonly string[],
  pkg?: Record<string, unknown>,
): string | undefined {
  if (typeof pkg?.packageManager === "string") {
    const pmNome = pkg.packageManager.split("@")[0]?.trim().toLowerCase();
    if (pmNome === "pnpm" || pmNome === "yarn" || pmNome === "npm" || pmNome === "bun") {
      return pmNome;
    }
  }
  if (existsSync(join(rootAbs, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(rootAbs, "yarn.lock"))) return "yarn";
  if (existsSync(join(rootAbs, "bun.lock")) || existsSync(join(rootAbs, "bun.lockb"))) return "bun";
  if (existsSync(join(rootAbs, "package-lock.json")) || manifestos.includes("package.json")) return "npm";
  if (existsSync(join(rootAbs, "uv.lock"))) return "uv";
  if (existsSync(join(rootAbs, "poetry.lock"))) return "poetry";
  if (manifestos.includes("Pipfile")) return "pipenv";
  if (manifestos.includes("pyproject.toml")) {
    const raw = lerTextoSeguro(join(rootAbs, "pyproject.toml")) ?? "";
    if (/\[tool\.poetry\]/i.test(raw)) return "poetry";
    if (/\[tool\.uv\]/i.test(raw)) return "uv";
    return "pip";
  }
  if (manifestos.includes("requirements.txt")) return "pip";
  if (manifestos.includes("Cargo.toml")) return "cargo";
  if (manifestos.includes("go.mod")) return "go";
  if (manifestos.includes("pubspec.yaml")) return "pub";
  if (manifestos.includes("pom.xml")) return "maven";
  if (manifestos.includes("build.gradle") || manifestos.includes("build.gradle.kts")) return "gradle";
  if (manifestos.includes("composer.json")) return "composer";
  if (manifestos.includes("Gemfile")) return "bundler";
  return undefined;
}

function extrairNomePacotePython(spec: string): string | undefined {
  const limpo = spec.trim().replace(/^["']|["']$/g, "");
  if (!limpo || limpo.startsWith("#") || limpo.startsWith("-")) return undefined;
  const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(limpo);
  return m ? m[1].toLowerCase() : undefined;
}

function extrairDependencias(
  rootAbs: string,
  manifestos: readonly string[],
  pkg?: Record<string, unknown>,
): string[] {
  const deps = new Set<string>();

  // package.json
  if (pkg) {
    for (const campo of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      const bloco = pkg[campo];
      if (!bloco || typeof bloco !== "object" || Array.isArray(bloco)) continue;
      for (const nome of Object.keys(bloco as Record<string, unknown>)) {
        const clean = nome.trim().toLowerCase();
        if (clean) deps.add(clean);
      }
    }
  }

  // pyproject.toml
  if (manifestos.includes("pyproject.toml")) {
    const raw = lerTextoSeguro(join(rootAbs, "pyproject.toml")) ?? "";
    const depsBlockRe = /\bdependencies\s*=\s*\[([\s\S]*?)\]/g;
    for (const m of raw.matchAll(depsBlockRe)) {
      for (const item of m[1].matchAll(/["']([^"']+)["']/g)) {
        const nome = extrairNomePacotePython(item[1]);
        if (nome) deps.add(nome);
      }
    }
    // Seções [project.optional-dependencies], [tool.poetry.dependencies] e [tool.poetry.group.*.dependencies]
    let secaoAtual = "";
    for (const linha of raw.split(/\r?\n/)) {
      const t = linha.trim();
      if (t.startsWith("[")) {
        secaoAtual = t.toLowerCase();
        continue;
      }
      if (!t || t.startsWith("#")) continue;
      if (/^\[tool\.poetry(?:\.group\.[^.\]]+)?\.(?:dev-)?dependencies\]$/.test(secaoAtual)) {
        const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(t);
        if (m && m[1].toLowerCase() !== "python") deps.add(m[1].toLowerCase());
      } else if (secaoAtual === "[project.optional-dependencies]") {
        for (const item of t.matchAll(/["']([^"']+)["']/g)) {
          const nome = extrairNomePacotePython(item[1]);
          if (nome) deps.add(nome);
        }
      }
    }
  }

  // requirements.txt
  if (manifestos.includes("requirements.txt")) {
    const raw = lerTextoSeguro(join(rootAbs, "requirements.txt")) ?? "";
    for (const linha of raw.split(/\r?\n/)) {
      const nome = extrairNomePacotePython(linha);
      if (nome) deps.add(nome);
    }
  }

  // Cargo.toml
  if (manifestos.includes("Cargo.toml")) {
    const raw = lerTextoSeguro(join(rootAbs, "Cargo.toml")) ?? "";
    let emCargoDeps = false;
    for (const linha of raw.split(/\r?\n/)) {
      const t = linha.trim();
      if (t.startsWith("[")) {
        emCargoDeps = /^\[(?:dev-|build-)?dependencies\]$/i.test(t);
        continue;
      }
      if (emCargoDeps && t && !t.startsWith("#")) {
        const m = /^([A-Za-z0-9_-]+)\s*=/.exec(t);
        if (m) deps.add(m[1].toLowerCase());
      }
    }
  }

  // go.mod
  if (manifestos.includes("go.mod")) {
    const raw = lerTextoSeguro(join(rootAbs, "go.mod")) ?? "";
    for (const linha of raw.split(/\r?\n/)) {
      const m = /^\s*(?:require\s+)?([a-z0-9.-]+\/[A-Za-z0-9._/-]+)\s+v\d/i.exec(linha);
      if (m) {
        const mod = m[1].toLowerCase();
        deps.add(mod);
        const ult = mod.split("/").pop();
        if (ult && ult.length >= 3) deps.add(ult);
      }
    }
  }

  // pubspec.yaml
  if (manifestos.includes("pubspec.yaml")) {
    const raw = lerTextoSeguro(join(rootAbs, "pubspec.yaml")) ?? "";
    let emPubDeps = false;
    for (const linha of raw.split(/\r?\n/)) {
      if (/^(?:dev_)?dependencies\s*:\s*$/.test(linha.trim())) {
        emPubDeps = true;
        continue;
      }
      if (/^[A-Za-z0-9_]+\s*:/.test(linha)) {
        emPubDeps = false;
        continue;
      }
      if (emPubDeps) {
        const m = /^  ([a-z0-9_]+)\s*:/.exec(linha);
        if (m && m[1] !== "sdk") deps.add(m[1].toLowerCase());
      }
    }
  }

  return [...deps].sort(compararTexto);
}

function extrairEntradasPackageJson(rootAbs: string, pkg?: Record<string, unknown>): string[] {
  if (!pkg) return [];
  const candidatos: string[] = [];
  const coletar = (v: unknown) => {
    if (typeof v === "string" && v.trim()) {
      candidatos.push(v);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const val of Object.values(v as Record<string, unknown>)) {
        if (typeof val === "string" && val.trim()) candidatos.push(val);
      }
    }
  };

  coletar(pkg.main);
  coletar(pkg.module);
  coletar(pkg.bin);
  if (typeof pkg.exports === "string") {
    candidatos.push(pkg.exports);
  } else if (pkg.exports && typeof pkg.exports === "object" && !Array.isArray(pkg.exports)) {
    const exp = pkg.exports as Record<string, unknown>;
    coletar(exp["."]);
  }

  const existentes: string[] = [];
  for (const c of candidatos) {
    const rel = normalizarRelPosix(c);
    if (!rel || rel.includes("..")) continue;
    const abs = join(rootAbs, ...rel.split("/"));
    try {
      if (existsSync(abs) && statSync(abs).isFile()) {
        existentes.push(rel);
      }
    } catch {
      /* ignora */
    }
  }
  return existentes;
}

/**
 * Executa o reconhecimento 100% determinístico do repositório (DESC-15).
 * Funciona com e sem manifesto, nunca executa comandos e nunca segue symlinks.
 */
export function reconhecerRepositorio(
  dir: string,
  extra?: { resumoMapa?: string },
): ReconhecimentoRepo {
  const rootAbs = resolve(dir);
  if (!existsSync(rootAbs) || !statSync(rootAbs).isDirectory()) {
    throw new Error(`Diretório do repositório não encontrado: ${rootAbs}`);
  }

  const manifestos = detectarManifestos(rootAbs);
  const temManifesto = manifestos.length > 0;
  const pkg = lerJsonSeguro(join(rootAbs, "package.json"));
  const comandos = detectarComandos(rootAbs);
  const gerenciadorPacotes = detectarGerenciadorPacotes(rootAbs, manifestos, pkg);
  const dependencias = extrairDependencias(rootAbs, manifestos, pkg);

  const contagemLing = new Map<string, number>();
  const arvore2Niveis: string[] = [];
  const pontosEntradaSet = new Set<string>(extrairEntradasPackageJson(rootAbs, pkg));
  const pastasTesteSet = new Set<string>();

  const walk = (atualAbs: string, relPrefix: string, nivel: number) => {
    let entries;
    try {
      entries = readdirSync(atualAbs, { withFileTypes: true });
    } catch {
      return;
    }

    const validos = entries
      .filter((e) => !e.isSymbolicLink() && (e.isDirectory() || e.isFile()))
      .filter((e) => !(e.isDirectory() && PASTAS_IGNORADAS_RECONHECIMENTO.has(e.name.toLowerCase())));

    // Diretórios primeiro, depois arquivos; ordem puramente por codepoint (determinística entre locales)
    validos.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return compararTexto(a.name, b.name);
    });

    for (const e of validos) {
      const relPosix = relPrefix ? `${relPrefix}/${e.name}` : e.name;
      const absEntry = join(atualAbs, e.name);

      if (e.isDirectory()) {
        if (nivel < 2) {
          arvore2Niveis.push(`${relPosix}/`);
        }
        if (PASTAS_TESTE_CONHECIDAS.has(e.name.toLowerCase())) {
          pastasTesteSet.add(relPosix);
        }
        walk(absEntry, relPosix, nivel + 1);
      } else {
        if (nivel < 2) {
          arvore2Niveis.push(relPosix);
        }

        const ext = extname(e.name).toLowerCase();
        const ling = EXT_LINGUAGEM[ext];
        if (ling) {
          contagemLing.set(ling, (contagemLing.get(ling) ?? 0) + 1);
        }

        const ehTeste = ehArquivoTeste(relPosix);
        if (ehTeste) {
          const dirPai = dirname(relPosix).replace(/\\/g, "/");
          if (dirPai && dirPai !== ".") {
            // Evita duplicar subpastas quando um ancestral já é pasta de teste
            const ancestralJaListado = [...pastasTesteSet].some(
              (p) => dirPai === p || dirPai.startsWith(`${p}/`),
            );
            if (!ancestralJaListado) {
              pastasTesteSet.add(dirPai);
            }
          }
        } else if (nivel <= 2 && NOMES_ENTRADA.has(e.name.toLowerCase())) {
          pontosEntradaSet.add(relPosix);
        }
      }
    }
  };

  walk(rootAbs, "", 0);

  const linguagens: LinguagemContagem[] = [...contagemLing.entries()]
    .map(([nome, arquivos]) => ({ nome, arquivos }))
    .sort((a, b) => b.arquivos - a.arquivos || compararTexto(a.nome, b.nome));

  const pontosEntrada = [...pontosEntradaSet].sort(compararTexto).slice(0, 20);
  const pastasTeste = [...pastasTesteSet].sort(compararTexto);
  const resumoMapa = extra?.resumoMapa?.trim() || undefined;

  return {
    temManifesto,
    manifestos,
    linguagens,
    comandos,
    arvore2Niveis,
    pontosEntrada,
    pastasTeste,
    ...(gerenciadorPacotes ? { gerenciadorPacotes } : {}),
    dependencias,
    ...(resumoMapa ? { resumoMapa } : {}),
  };
}

// ---------------------------------------------------------------- renderização < 100 linhas (`plano/projeto.md`)

const MAX_LINHAS_RECONHECIMENTO_MD = 95;

/**
 * Renderiza o documento determinístico `plano/projeto.md` com **menos de 100 linhas** (DESC-15):
 * comandos reais, arquivos de referência reais, pastas de teste, estrutura em 2 níveis e o que não fazer.
 */
export function renderizarReconhecimentoMarkdown(
  rec: ReconhecimentoRepo,
  nomeProjeto?: string,
): string {
  const titulo = nomeProjeto?.trim()
    ? `# Projeto — ${nomeProjeto.trim()}`
    : "# Reconhecimento do Projeto";

  const linhasTopo: string[] = [
    titulo,
    "",
    `- **Manifestos:** ${rec.manifestos.length ? rec.manifestos.map((m) => `\`${m}\``).join(", ") : "nenhum manifesto detectado"}`,
    `- **Linguagens:** ${rec.linguagens.length ? rec.linguagens.slice(0, 6).map((l) => `${l.nome} (${l.arquivos})`).join(", ") : "não identificadas"}`,
    ...(rec.gerenciadorPacotes ? [`- **Gerenciador de pacotes:** \`${rec.gerenciadorPacotes}\``] : []),
    "",
    "## Comandos",
    "",
  ];

  const cmdEntries: [string, string | undefined][] = [
    ["Build", rec.comandos.comandos.build],
    ["Tipos", rec.comandos.comandos.tipos],
    ["Lint", rec.comandos.comandos.lint],
    ["Testes", rec.comandos.comandos.testes],
  ];
  const cmdsPresentes = cmdEntries.filter(([, cmd]) => Boolean(cmd));
  if (cmdsPresentes.length > 0) {
    for (const [rotulo, cmd] of cmdsPresentes) {
      linhasTopo.push(`- **${rotulo}:** \`${cmd}\``);
    }
  } else {
    linhasTopo.push("- _Nenhum comando de verificação detectado automaticamente._");
  }
  if (rec.comandos.avisoWatch) {
    linhasTopo.push(`- **Aviso:** ${rec.comandos.avisoWatch}`);
  }

  linhasTopo.push("", "## Arquivos de referência", "");
  const refs = [...new Set([...rec.manifestos, ...rec.pontosEntrada])].slice(0, 12);
  if (refs.length > 0) {
    for (const ref of refs) {
      linhasTopo.push(`- \`${ref}\``);
    }
  } else {
    linhasTopo.push("- _Nenhum ponto de entrada ou manifesto detectado._");
  }

  linhasTopo.push("", "## Pastas de teste", "");
  if (rec.pastasTeste.length > 0) {
    for (const pasta of rec.pastasTeste.slice(0, 8)) {
      linhasTopo.push(`- \`${pasta}/\``);
    }
  } else {
    linhasTopo.push("- _Nenhuma pasta de teste detectada._");
  }

  const linhasRodape: string[] = [
    "",
    "## O que não fazer",
    "",
    "- Não alterar `.git` do usuário (HEAD, índice ou commits) nem criar `README.md` sem pedido explícito.",
    "- Não perguntar ao usuário informações já presentes nos manifestos (linguagem, gerenciador, comandos ou pacotes listados).",
    "- Não executar comandos em modo interativo ou `--watch` nas verificações automáticas.",
    "- Não remover nem afrouxar testes existentes; preservar as convenções do repositório.",
  ];

  const linhasMapa: string[] = [];
  if (rec.resumoMapa) {
    const mapaLines = rec.resumoMapa
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0)
      .slice(0, 10);
    if (mapaLines.length > 0) {
      linhasMapa.push("", "## Mapa do código", "", ...mapaLines);
    }
  }

  const cabecalhoArvore = ["", "## Estrutura (2 níveis)", ""];
  const reservadas = linhasTopo.length + cabecalhoArvore.length + linhasMapa.length + linhasRodape.length;
  const espacoArvore = Math.max(0, MAX_LINHAS_RECONHECIMENTO_MD - reservadas - 1);

  const linhasArvore: string[] = [...cabecalhoArvore];
  if (rec.arvore2Niveis.length === 0) {
    linhasArvore.push("- _Pasta vazia._");
  } else if (espacoArvore === 0) {
    linhasArvore.push(`- _(${rec.arvore2Niveis.length} entradas omitidas pelo limite de linhas.)_`);
  } else if (rec.arvore2Niveis.length <= espacoArvore) {
    for (const item of rec.arvore2Niveis) {
      linhasArvore.push(`- \`${item}\``);
    }
  } else {
    const visiveis = Math.max(1, espacoArvore - 1);
    for (const item of rec.arvore2Niveis.slice(0, visiveis)) {
      linhasArvore.push(`- \`${item}\``);
    }
    const omitidas = rec.arvore2Niveis.length - visiveis;
    linhasArvore.push(`- _(... e mais ${omitidas} entradas em 2 níveis)_`);
  }

  const todas = [...linhasTopo, ...linhasArvore, ...linhasMapa, ...linhasRodape];
  const finalLinhas = todas.slice(0, MAX_LINHAS_RECONHECIMENTO_MD);
  return `${finalLinhas.join("\n")}\n`;
}

// ---------------------------------------------------------------- filtro F1–F3: resposta já está no manifesto

function normalizarTextoPergunta(texto: string): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escaparRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function contemTermoIsolado(textoNorm: string, termo: string): boolean {
  const re = new RegExp(`(?:^|[^a-z0-9])${escaparRegex(termo)}(?:$|[^a-z0-9])`, "i");
  return re.test(textoNorm);
}

const PERGUNTA_LINGUAGEM_RE =
  /\b(?:qual(?:\s+a|\s+e\s+a)?\s+linguagem|em\s+qual\s+linguagem|que\s+linguagem|linguagem\s+de\s+programacao|(?:usa|esta\s+em|escrito\s+em|feito\s+em)\s+(?:typescript|javascript|python|rust|go|java|dart|c\+\+)|typescript\s+ou\s+javascript|javascript\s+ou\s+typescript|ts\s+ou\s+js|js\s+ou\s+ts)\b/;

const PERGUNTA_GERENCIADOR_RE =
  /\b(?:gerenciador\s+de\s+pacotes|package\s+manager|npm\s+ou\s+(?:pnpm|yarn|bun)|(?:pnpm|yarn|bun)\s+ou\s+npm|yarn\s+ou\s+pnpm|pnpm\s+ou\s+yarn|pip\s+ou\s+(?:poetry|uv)|poetry\s+ou\s+(?:pip|uv)|usa\s+(?:npm|pnpm|yarn|bun|poetry|uv|pip|cargo))\b/;

const PERGUNTA_CMD_TESTE_RE =
  /\b(?:comando\s+(?:de|para(?:\s+(?:rodar|executar|correr))?)\s+(?:os?\s+)?testes?|como\s+(?:rodar|executar|correr)\s+(?:os\s+)?testes?|script\s+de\s+testes?|qual\s+(?:o\s+)?(?:comando|script)\s+(?:de|para(?:\s+(?:rodar|executar))?)\s+(?:os?\s+)?testes?)\b/;

const PERGUNTA_CMD_BUILD_RE =
  /\b(?:comando\s+(?:de|para(?:\s+(?:fazer|rodar|gerar|executar))?)\s+(?:o\s+)?build|como\s+(?:fazer|rodar|gerar)\s+(?:o\s+)?build|como\s+compilar|script\s+de\s+build|qual\s+(?:o\s+)?(?:comando|script)\s+(?:de|para(?:\s+(?:fazer|rodar|gerar))?)\s+(?:o\s+)?build)\b/;

const PERGUNTA_CMD_LINT_RE =
  /\b(?:comando\s+(?:de|para(?:\s+(?:rodar|executar))?)\s+(?:o\s+)?lint|como\s+(?:rodar|executar)\s+(?:o\s+)?lint|qual\s+(?:o\s+)?(?:linter|comando\s+de\s+lint))\b/;

const PERGUNTA_CMD_TIPOS_RE =
  /\b(?:comando\s+(?:de|para(?:\s+(?:rodar|executar|checar|verificar))?)\s+(?:os?\s+)?(?:typecheck|tipos|checagem\s+de\s+tipos)|como\s+(?:checar|verificar)\s+(?:os\s+)?tipos)\b/;

const PERGUNTA_FRAMEWORK_GENERICA_RE =
  /\b(?:qual(?:\s+o|\s+e\s+o)?\s+(?:framework|bundler|orm|biblioteca\s+de\s+(?:ui|testes?)|stack)|quais?\s+(?:frameworks?|bibliotecas?|pacotes?|dependencias?)\s+(?:o\s+projeto\s+)?(?:usa|utiliza|tem))\b/;

const INQUIRICAO_USO_RE =
  /\b(?:usa|usam|usando|utiliza|utilizam|tem|qual|versao|framework|biblioteca|pacote|dependencia|instalad[oa]|ou)\b/;

/**
 * Detecta se uma pergunta feita nas fases F1–F3 pergunta algo já respondido pelo manifesto
 * (linguagem, framework/pacote listado, gerenciador de pacotes, comando de teste/build/lint/tipos),
 * permitindo recusar perguntas redundantes (DESC-15).
 */
export function respostaEstaNoManifesto(
  pergunta: string,
  rec: ReconhecimentoRepo,
): { estaNoManifesto: boolean; motivo?: string } {
  if (!rec.temManifesto) {
    return { estaNoManifesto: false };
  }

  const norm = normalizarTextoPergunta(pergunta);
  if (!norm) {
    return { estaNoManifesto: false };
  }

  // 1. Comando de testes
  if (rec.comandos.comandos.testes && PERGUNTA_CMD_TESTE_RE.test(norm)) {
    return {
      estaNoManifesto: true,
      motivo: `Comando de testes já consta no manifesto: ${rec.comandos.comandos.testes}.`,
    };
  }

  // 2. Comando de build
  if (rec.comandos.comandos.build && PERGUNTA_CMD_BUILD_RE.test(norm)) {
    return {
      estaNoManifesto: true,
      motivo: `Comando de build já consta no manifesto: ${rec.comandos.comandos.build}.`,
    };
  }

  // 3. Comando de lint
  if (rec.comandos.comandos.lint && PERGUNTA_CMD_LINT_RE.test(norm)) {
    return {
      estaNoManifesto: true,
      motivo: `Comando de lint já consta no manifesto: ${rec.comandos.comandos.lint}.`,
    };
  }

  // 4. Comando de verificação de tipos
  if (rec.comandos.comandos.tipos && PERGUNTA_CMD_TIPOS_RE.test(norm)) {
    return {
      estaNoManifesto: true,
      motivo: `Comando de verificação de tipos já consta no manifesto: ${rec.comandos.comandos.tipos}.`,
    };
  }

  // 5. Gerenciador de pacotes
  if (rec.gerenciadorPacotes && PERGUNTA_GERENCIADOR_RE.test(norm)) {
    return {
      estaNoManifesto: true,
      motivo: `Gerenciador de pacotes já definido no repositório: ${rec.gerenciadorPacotes}.`,
    };
  }

  // 6. Linguagem principal
  if (rec.linguagens.length > 0 && PERGUNTA_LINGUAGEM_RE.test(norm)) {
    const lista = rec.linguagens
      .slice(0, 3)
      .map((l) => l.nome)
      .join(", ");
    return {
      estaNoManifesto: true,
      motivo: `Linguagem já identificada nos manifestos/arquivos do repositório: ${lista}.`,
    };
  }

  // 7. Framework ou pacote explicitamente listado nos manifestos
  const deps = rec.dependencias ?? [];
  if (deps.length > 0) {
    if (PERGUNTA_FRAMEWORK_GENERICA_RE.test(norm)) {
      const frameworks = deps.filter((d) => FRAMEWORKS_CONHECIDOS.has(d));
      if (frameworks.length > 0) {
        return {
          estaNoManifesto: true,
          motivo: `Framework/pacote já listado no manifesto: ${frameworks.slice(0, 5).join(", ")}.`,
        };
      }
    }

    if (INQUIRICAO_USO_RE.test(norm)) {
      for (const dep of deps) {
        if (dep.length < 3) continue;
        const baseDep = dep.includes("/") ? dep.split("/").pop() ?? dep : dep;
        const candidatos = new Set<string>([dep]);
        if (baseDep.length >= 3) candidatos.add(baseDep);
        if (dep === "tailwindcss") candidatos.add("tailwind");
        if (dep === "@playwright/test") candidatos.add("playwright");

        for (const termo of candidatos) {
          if (contemTermoIsolado(norm, termo)) {
            return {
              estaNoManifesto: true,
              motivo: `Pacote "${dep}" já está listado no manifesto (${rec.manifestos.join(", ")}).`,
            };
          }
        }
      }
    }
  }

  return { estaNoManifesto: false };
}
