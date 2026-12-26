import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isInside } from "../agent/permissions.js";
import { tipoPrimarioDasPlataformas, type PlataformaProjeto, type TipoProjeto } from "../workbench/plataformas.js";

/**
 * Abertura segura de uma pasta existente com código (CHEF-22).
 *
 * - Operação estritamente somente leitura em `inspecionarPastaExistente`: nunca executa comandos da pasta,
 *   nunca toca em `.git` (HEAD, índice ou working tree) e nunca segue links simbólicos ou junções.
 * - `garantirGitignoreExistente` adiciona somente as linhas `.armes/` e `.scratch/` que faltam, preservando
 *   o conteúdo existente e sem criar `README.md`.
 */

export const LIMITE_ARQUIVOS_SNAPSHOT = 5_000;
export const LIMITE_BYTES_SNAPSHOT = 150 * 1024 * 1024; // 150 MB
export const LINHAS_GITIGNORE_ARMES = [".armes/", ".scratch/"] as const;

export const PASTAS_IGNORADAS_INSPECAO = new Set([
  ".git",
  "node_modules",
  ".armes",
  ".scratch",
  "dist",
  "build",
  "target",
  ".venv",
]);

/** Manifestos reconhecidos na raiz da pasta do projeto. */
export const MANIFESTOS_CONHECIDOS = [
  "Cargo.toml",
  "CMakeLists.txt",
  "Gemfile",
  "Makefile",
  "Package.swift",
  "Pipfile",
  "build.gradle",
  "build.gradle.kts",
  "composer.json",
  "deno.json",
  "deno.jsonc",
  "go.mod",
  "mix.exs",
  "package.json",
  "platformio.ini",
  "pom.xml",
  "pubspec.yaml",
  "pyproject.toml",
  "requirements.txt",
  "setup.cfg",
  "setup.py",
  "tsconfig.json",
] as const;

export interface SymlinkFora {
  /** Caminho relativo POSIX do link/junção dentro da pasta inspecionada. */
  caminho: string;
  /** Destino resolvido (ou alvo bruto do link se quebrado). */
  destino?: string;
  /** Indica que o alvo do link não pôde ser resolvido no disco. */
  quebrado?: boolean;
}

export interface InspecaoPastaExistente {
  dir: string;
  nome: string;
  kind: TipoProjeto;
  plataformas: PlataformaProjeto[];
  temGit: boolean;
  manifestos: string[];
  totalArquivos: number;
  totalBytes: number;
  grandeDemaisParaSnapshot: boolean;
  symlinksFora: SymlinkFora[];
  symlinksInternos: string[];
  gitignoreFaltando: string[];
  avisos: string[];
  /** Sempre exige confirmação explícita de confiança antes de executar qualquer comando da pasta. */
  requerConfirmacaoConfianca: boolean;
}

export interface OpcoesInspecaoPasta {
  limiteArquivos?: number;
  limiteBytes?: number;
}

function compararTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A pasta cabe na cópia de segurança automática? Para de contar assim que passa do limite: serve para uma pasta qualquer do
 * computador (Downloads, por exemplo), que pode ter milhares de arquivos.
 */
export function cabeNoSnapshot(dir: string, limiteArquivos = LIMITE_ARQUIVOS_SNAPSHOT, limiteBytes = LIMITE_BYTES_SNAPSHOT): boolean {
  let arquivos = 0;
  let bytes = 0;
  const fila = [dir];
  for (let d = fila.pop(); d !== undefined; d = fila.pop()) {
    let entradas;
    try {
      entradas = readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entradas) {
      if (e.isSymbolicLink() || PASTAS_IGNORADAS_INSPECAO.has(e.name.toLowerCase())) continue;
      const abs = join(d, e.name);
      if (e.isDirectory()) fila.push(abs);
      else
        try {
          bytes += lstatSync(abs).size;
        } catch {
          continue;
        }
      // pasta também conta: uma árvore só de pastas não pode prender o app
      if (++arquivos > limiteArquivos || bytes > limiteBytes) return false;
    }
  }
  return true;
}

export function validarDiretorioExistente(dir: string): { abs: string; real: string } {
  if (typeof dir !== "string" || !dir.trim()) {
    throw new Error("Informe o caminho de uma pasta existente.");
  }
  const abs = resolve(dir);
  if (!existsSync(abs)) {
    throw new Error(`Pasta não encontrada: ${abs}`);
  }
  let st;
  try {
    st = statSync(abs);
  } catch (e) {
    throw new Error(`Não foi possível acessar a pasta: ${(e as Error).message}`);
  }
  if (!st.isDirectory()) {
    throw new Error(`O caminho informado não é uma pasta: ${abs}`);
  }
  const real = realpathSync(abs);
  return { abs, real };
}

function lerJsonSeguro(caminho: string): Record<string, unknown> | undefined {
  if (!existsSync(caminho)) return undefined;
  try {
    const raw = readFileSync(caminho, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function extrairDepsPackageJson(pkg: Record<string, unknown> | undefined): Set<string> {
  const deps = new Set<string>();
  if (!pkg) return deps;
  for (const campo of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    const bloco = pkg[campo];
    if (!bloco || typeof bloco !== "object" || Array.isArray(bloco)) continue;
    for (const nome of Object.keys(bloco as Record<string, unknown>)) {
      deps.add(nome.toLowerCase());
    }
  }
  return deps;
}

function detectarManifestosRaiz(rootAbs: string): { manifestos: string[]; arquivosRaiz: string[] } {
  const conhecidos = new Set<string>(MANIFESTOS_CONHECIDOS.map((m) => m.toLowerCase()));
  const manifestos: string[] = [];
  const arquivosRaiz: string[] = [];

  let entries;
  try {
    entries = readdirSync(rootAbs, { withFileTypes: true });
  } catch {
    return { manifestos, arquivosRaiz };
  }

  for (const e of entries) {
    if (e.isSymbolicLink() || !e.isFile()) continue;
    arquivosRaiz.push(e.name);
    const lower = e.name.toLowerCase();
    if (conhecidos.has(lower) || lower.endsWith(".kicad_pro") || lower.endsWith(".csproj")) {
      manifestos.push(e.name);
    }
  }

  manifestos.sort(compararTexto);
  arquivosRaiz.sort(compararTexto);
  return { manifestos, arquivosRaiz };
}

function sugerirPlataformas(
  rootAbs: string,
  manifestos: readonly string[],
  arquivosRaiz: readonly string[],
): PlataformaProjeto[] {
  const manifestosLower = new Set(manifestos.map((m) => m.toLowerCase()));
  const raizLower = new Set(arquivosRaiz.map((a) => a.toLowerCase()));
  const pkg = lerJsonSeguro(join(rootAbs, "package.json"));
  const deps = extrairDepsPackageJson(pkg);

  const temQualquerDep = (lista: readonly string[]) => lista.some((d) => deps.has(d));

  const plataformas: PlataformaProjeto[] = [];
  const adicionar = (p: PlataformaProjeto) => {
    if (!plataformas.includes(p)) plataformas.push(p);
  };

  // 1. Hardware
  const temHardware =
    manifestosLower.has("platformio.ini") ||
    arquivosRaiz.some((a) => /\.(?:kicad_pro|kicad_pcb|ino)$/i.test(a));
  if (temHardware) adicionar("hardware");

  // 2. Mobile
  const temMobile =
    manifestosLower.has("pubspec.yaml") ||
    manifestosLower.has("package.swift") ||
    temQualquerDep([
      "react-native",
      "expo",
      "@capacitor/core",
      "@ionic/react",
      "@ionic/angular",
      "@ionic/vue",
      "nativescript",
    ]) ||
    (existsSync(join(rootAbs, "android", "build.gradle")) && existsSync(join(rootAbs, "ios")));
  if (temMobile) adicionar("mobile");

  // 3. Desktop instalável
  const temDesktop =
    temQualquerDep(["electron", "@tauri-apps/api", "@tauri-apps/cli", "nw"]) ||
    existsSync(join(rootAbs, "src-tauri", "Cargo.toml"));
  if (temDesktop) adicionar("desktop");

  // 4. Web (responsivo quando há sinais de interface web; web-desktop como padrão geral)
  const temWebUi =
    raizLower.has("index.html") ||
    temQualquerDep([
      "react-dom",
      "next",
      "vite",
      "vue",
      "nuxt",
      "svelte",
      "@sveltejs/kit",
      "@angular/core",
      "astro",
      "solid-js",
      "tailwindcss",
    ]);
  const temWebBackend = temQualquerDep(["express", "fastify", "koa", "hono", "@nestjs/core"]);

  if (temWebUi && !temDesktop) {
    adicionar("web-responsivo");
  } else if (temWebBackend && plataformas.length === 0) {
    adicionar("web-desktop");
  }

  if (plataformas.length === 0) {
    adicionar("web-desktop");
  }

  return plataformas;
}

function normalizarPadraoGitignore(linha: string): string {
  return linha
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+(?:\*\*|\*)?$/, "");
}

function detectarGitignoreFaltando(rootAbs: string): string[] {
  const gitignorePath = join(rootAbs, ".gitignore");
  if (!existsSync(gitignorePath)) {
    return [...LINHAS_GITIGNORE_ARMES];
  }
  let raw = "";
  try {
    raw = readFileSync(gitignorePath, "utf8");
  } catch {
    return [...LINHAS_GITIGNORE_ARMES];
  }

  const cobertos = new Set<string>();
  for (const linha of raw.split(/\r?\n/)) {
    const trimmed = linha.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("!")) continue;
    const norm = normalizarPadraoGitignore(trimmed);
    if (norm === ".armes") cobertos.add(".armes/");
    if (norm === ".scratch") cobertos.add(".scratch/");
  }

  return LINHAS_GITIGNORE_ARMES.filter((item) => !cobertos.has(item));
}

function formatarMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/**
 * Inspeciona uma pasta existente em modo estritamente somente leitura (CHEF-22).
 * Não executa comandos da pasta, não altera `.git`, não cria arquivos e não segue links simbólicos.
 */
export function inspecionarPastaExistente(
  dir: string,
  opts: OpcoesInspecaoPasta = {},
): InspecaoPastaExistente {
  const { abs: rootAbs, real: rootReal } = validarDiretorioExistente(dir);
  const limiteArquivos = opts.limiteArquivos ?? LIMITE_ARQUIVOS_SNAPSHOT;
  const limiteBytes = opts.limiteBytes ?? LIMITE_BYTES_SNAPSHOT;

  const temGit = existsSync(join(rootAbs, ".git"));
  const { manifestos, arquivosRaiz } = detectarManifestosRaiz(rootAbs);
  const plataformas = sugerirPlataformas(rootAbs, manifestos, arquivosRaiz);
  const kind = tipoPrimarioDasPlataformas(plataformas);
  const gitignoreFaltando = detectarGitignoreFaltando(rootAbs);

  let totalArquivos = 0;
  let totalBytes = 0;
  const symlinksFora: SymlinkFora[] = [];
  const symlinksInternos: string[] = [];

  const avaliarLink = (absEntry: string, relPosix: string) => {
    try {
      const realTarget = realpathSync(absEntry);
      if (!isInside(rootReal, realTarget)) {
        symlinksFora.push({ caminho: relPosix, destino: realTarget });
      } else {
        symlinksInternos.push(relPosix);
      }
    } catch {
      // Link quebrado: tenta inspecionar o destino bruto para saber se escapa da pasta
      let destinoBruto: string | undefined;
      try {
        destinoBruto = readlinkSync(absEntry);
      } catch {
        destinoBruto = undefined;
      }
      if (destinoBruto) {
        const resolvido = resolve(dirname(absEntry), destinoBruto);
        if (!isInside(rootReal, resolvido)) {
          symlinksFora.push({ caminho: relPosix, destino: destinoBruto, quebrado: true });
          return;
        }
      }
      // Se não foi possível provar que fica dentro, avisa por segurança
      symlinksFora.push({ caminho: relPosix, ...(destinoBruto ? { destino: destinoBruto } : {}), quebrado: true });
    }
  };

  const walk = (atualAbs: string, relPrefix: string) => {
    let entries;
    try {
      entries = readdirSync(atualAbs, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => compararTexto(a.name, b.name));

    for (const e of entries) {
      const lower = e.name.toLowerCase();
      if ((e.isDirectory() || lower === ".git") && PASTAS_IGNORADAS_INSPECAO.has(lower)) continue;

      const absEntry = join(atualAbs, e.name);
      const relPosix = relPrefix ? `${relPrefix}/${e.name}` : e.name;

      // Confere link simbólico ou junção (Windows) sem seguir
      let ehLink = e.isSymbolicLink();
      let st;
      if (!ehLink) {
        try {
          st = lstatSync(absEntry);
          ehLink = st.isSymbolicLink();
        } catch {
          continue;
        }
      }

      if (ehLink) {
        avaliarLink(absEntry, relPosix);
        continue;
      }

      if (e.isDirectory() || st?.isDirectory()) {
        walk(absEntry, relPosix);
      } else if (e.isFile() || st?.isFile()) {
        totalArquivos++;
        if (st) {
          totalBytes += st.size;
        } else {
          try {
            totalBytes += lstatSync(absEntry).size;
          } catch {
            /* ignora erro pontual de stat */
          }
        }
      }
    }
  };

  walk(rootAbs, "");

  symlinksFora.sort((a, b) => compararTexto(a.caminho, b.caminho));
  symlinksInternos.sort(compararTexto);

  const grandeDemaisParaSnapshot = totalArquivos > limiteArquivos || totalBytes > limiteBytes;

  const avisos: string[] = [];
  if (symlinksFora.length > 0) {
    const amostra = symlinksFora
      .slice(0, 5)
      .map((s) => s.caminho)
      .join(", ");
    const resto = symlinksFora.length > 5 ? ` e mais ${symlinksFora.length - 5}` : "";
    avisos.push(
      `Link simbólico ou junção aponta para fora da pasta (${amostra}${resto}): não será seguido no snapshot nem na leitura.`,
    );
  }

  if (grandeDemaisParaSnapshot) {
    const limiteMb = Math.round(limiteBytes / (1024 * 1024));
    avisos.push(
      `Pasta grande demais para snapshot automático (${totalArquivos} arquivos, ${formatarMb(totalBytes)} MB; limite: ${limiteArquivos} arquivos ou ${limiteMb} MB).`,
    );
  }

  if (temGit && gitignoreFaltando.length > 0) {
    avisos.push(
      `Faltam linhas no .gitignore para pastas internas do Armes: ${gitignoreFaltando.join(", ")}.`,
    );
  }

  return {
    dir: rootAbs,
    nome: basename(rootAbs),
    kind,
    plataformas,
    temGit,
    manifestos,
    totalArquivos,
    totalBytes,
    grandeDemaisParaSnapshot,
    symlinksFora,
    symlinksInternos,
    gitignoreFaltando,
    avisos,
    requerConfirmacaoConfianca: true,
  };
}

/**
 * Adiciona ao `.gitignore` da pasta existente SOMENTE as linhas `.armes/` e `.scratch/` que faltam,
 * preservando integralmente o conteúdo existente e sem criar `README.md` (CHEF-22).
 */
export function garantirGitignoreExistente(dir: string): { alterado: boolean; adicionadas: string[] } {
  const { abs: rootAbs } = validarDiretorioExistente(dir);
  const faltando = detectarGitignoreFaltando(rootAbs);
  if (faltando.length === 0) {
    return { alterado: false, adicionadas: [] };
  }

  const gitignorePath = join(rootAbs, ".gitignore");
  if (!existsSync(gitignorePath)) {
    writeFileSync(gitignorePath, `${faltando.join("\n")}\n`, "utf8");
    return { alterado: true, adicionadas: [...faltando] };
  }

  const existente = readFileSync(gitignorePath, "utf8");
  const eol = existente.includes("\r\n") ? "\r\n" : "\n";
  const prefixo = existente.length === 0 || existente.endsWith("\n") ? existente : `${existente}${eol}`;
  const novoConteudo = `${prefixo}${faltando.join(eol)}${eol}`;
  writeFileSync(gitignorePath, novoConteudo, "utf8");

  return { alterado: true, adicionadas: [...faltando] };
}
