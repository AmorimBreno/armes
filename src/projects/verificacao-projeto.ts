import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { classificarComando, passouVerificacao, type ClassificacaoComando } from "../core/loop/comando.js";
import { analisarEscopoDiff, type ResultadoEscopo } from "../core/loop/escopo.js";
import { verificarIntegridadeDiff, type ResultadoIntegridade } from "../core/loop/integridade.js";
import { tocouSeguranca, type ResultadoSeguranca } from "../core/loop/seguranca.js";
import { detectarSlopNoDiff, type AchadoSlop } from "../core/loop/slop.js";

export interface ComandosProjeto {
  build?: string;
  tipos?: string;
  lint?: string;
  testes?: string;
}

export interface DeteccaoComandos {
  comandos: ComandosProjeto;
  hashScripts: string;
  executorPorComando: Record<string, string>;
  avisoWatch?: string;
}

const NPM_NO_TEST_RE = /echo\s+["']?Error:\s*no\s+test\s+specified["']?\s*&&\s*exit\s+1/i;
const WATCH_FLAG_RE = /(?:^|\s)(?:--watch(?:All)?|-w)(?=\s|$|=)/i;

function lerTextoSeguro(p: string): string | undefined {
  if (!existsSync(p)) return undefined;
  try {
    return readFileSync(p, "utf8");
  } catch {
    return undefined;
  }
}

function primeiroToken(cmd: string): string {
  return cmd.trim().split(/\s+/)[0] ?? "";
}

/**
 * Inspeciona manifestos do projeto (`package.json`, `tsconfig.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`)
 * e detecta comandos de verificação disponíveis, avisando sobre flags `--watch` / `-w` (EXEC-03).
 */
export function detectarComandos(dir: string): DeteccaoComandos {
  const comandos: ComandosProjeto = {};
  const executorPorComando: Record<string, string> = {};
  const scriptsComWatch: string[] = [];

  const pm = existsSync(join(dir, "pnpm-lock.yaml"))
    ? "pnpm"
    : existsSync(join(dir, "yarn.lock"))
      ? "yarn"
      : "npm";

  const pkgRaw = lerTextoSeguro(join(dir, "package.json"));
  let pkgScripts: Record<string, string> | undefined;

  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, unknown> };
      if (pkg && typeof pkg.scripts === "object" && pkg.scripts !== null) {
        pkgScripts = {};
        for (const [k, v] of Object.entries(pkg.scripts)) {
          if (typeof v === "string") pkgScripts[k] = v;
        }
      }
    } catch {
      pkgScripts = undefined;
    }
  }

  const registrar = (etapa: keyof ComandosProjeto, cmd: string, rawScript?: string) => {
    comandos[etapa] = cmd;
    executorPorComando[etapa] = primeiroToken(cmd);
    if (rawScript && WATCH_FLAG_RE.test(rawScript)) {
      scriptsComWatch.push(`${etapa} (${rawScript.trim()})`);
    }
  };

  if (pkgScripts) {
    if (pkgScripts.build?.trim()) {
      registrar("build", `${pm} run build`, pkgScripts.build);
    }
    if (pkgScripts.typecheck?.trim()) {
      registrar("tipos", `${pm} run typecheck`, pkgScripts.typecheck);
    } else if (pkgScripts["type-check"]?.trim()) {
      registrar("tipos", `${pm} run type-check`, pkgScripts["type-check"]);
    }
    if (pkgScripts.lint?.trim()) {
      registrar("lint", `${pm} run lint`, pkgScripts.lint);
    }
    const rawTest = pkgScripts.test?.trim();
    if (rawTest && !NPM_NO_TEST_RE.test(rawTest)) {
      registrar("testes", `${pm} test`, rawTest);
    }
  }

  const hasTsconfig = existsSync(join(dir, "tsconfig.json"));
  if (hasTsconfig && !comandos.tipos) {
    registrar("tipos", "npx tsc --noEmit");
  }

  const pyprojectRaw = lerTextoSeguro(join(dir, "pyproject.toml"));
  if (pyprojectRaw !== undefined) {
    if (!comandos.testes) {
      registrar("testes", /\bunittest\b/i.test(pyprojectRaw) && !/\bpytest\b/i.test(pyprojectRaw) ? "python -m unittest" : "pytest");
    }
    if (!comandos.tipos) {
      if (/\bmypy\b/i.test(pyprojectRaw)) registrar("tipos", "mypy .");
      else if (/\bpyright\b/i.test(pyprojectRaw)) registrar("tipos", "pyright");
    }
    if (!comandos.lint) {
      if (/\bruff\b/i.test(pyprojectRaw)) registrar("lint", "ruff check .");
      else if (/\bflake8\b/i.test(pyprojectRaw)) registrar("lint", "flake8");
    }
  }

  const hasCargo = existsSync(join(dir, "Cargo.toml"));
  if (hasCargo) {
    if (!comandos.build) registrar("build", "cargo build");
    if (!comandos.tipos) registrar("tipos", "cargo check");
    if (!comandos.lint) registrar("lint", "cargo clippy");
    if (!comandos.testes) registrar("testes", "cargo test");
  }

  const hasGoMod = existsSync(join(dir, "go.mod"));
  if (hasGoMod) {
    if (!comandos.build) registrar("build", "go build ./...");
    if (!comandos.lint) registrar("lint", "go vet ./...");
    if (!comandos.testes) registrar("testes", "go test ./...");
  }

  const assinatura = JSON.stringify({
    pm,
    scripts: pkgScripts ? Object.fromEntries(Object.entries(pkgScripts).sort(([a], [b]) => a.localeCompare(b))) : null,
    hasTsconfig,
    pyproject: pyprojectRaw ?? null,
    hasCargo,
    hasGoMod,
  });
  const hashScripts = createHash("sha256").update(assinatura).digest("hex").slice(0, 16);

  const avisoWatch =
    scriptsComWatch.length > 0
      ? `script(s) com flag de modo watch (--watch/-w) detectado(s): ${scriptsComWatch.join(", ")}; use execução única não interativa.`
      : undefined;

  return {
    comandos,
    hashScripts,
    executorPorComando,
    ...(avisoWatch ? { avisoWatch } : {}),
  };
}

// ---------------------------------------------------------------- VERI-03: Portão determinístico G0

export interface OpcoesG0 {
  comandos?: ComandosProjeto;
  diff?: string;
  tipoEntrega?: "codigo" | "documento";
  executar?: (cmd: string) => Promise<{ exit: number | null; saida: string; ms: number }>;
  dependenciasAprovadas?: string[];
  configsPermitidas?: string[];
  nivel?: "economica" | "equilibrada" | "forte";
}

export interface ResultadoComandoG0 {
  etapa: keyof ComandosProjeto;
  comando: string;
  exit: number | null;
  ms: number;
  classificacao: ClassificacaoComando;
  passou: boolean;
}

export interface ResultadoG0 {
  veredito: "pass" | "fail" | "inconclusive";
  resumo: string;
  bloqueios: string[];
  avisos: string[];
  seguranca?: ResultadoSeguranca;
  integridade?: ResultadoIntegridade;
  slop?: AchadoSlop[];
  escopo?: ResultadoEscopo;
  comandos: ResultadoComandoG0[];
  /** o projeto não tem build, tipos, lint nem testes: não há o que rodar, e a conferência fica com a pessoa */
  semComandos?: boolean;
  nivel: "economica" | "equilibrada" | "forte";
}

const ORDEM_ETAPAS: (keyof ComandosProjeto)[] = ["tipos", "lint", "build", "testes"];

function formatarSaidaParaClassificar(saida: string, exit: number | null): string {
  const texto = String(saida ?? "");
  if (/\[(?:exit\s+(?:\d+|null)|tempo esgotado|interrompido)\]/i.test(texto)) return texto;
  return `${texto}${texto.endsWith("\n") || !texto ? "" : "\n"}[exit ${exit === null ? "null" : exit}]`;
}

/**
 * Executa o portão determinístico G0 (VERI-03):
 * 1. Para entrega documental (`tipoEntrega === "documento"`), dispensa build/testes e retorna `pass`.
 * 2. Roda portões grátis no `diff` (`seguranca`, `integridade`, `slop`, `escopo`).
 * 3. Roda comandos de verificação via `executar` + `classificarComando`.
 * 4. Nunca aprova código sem prova executável (`veredito: "inconclusive"`).
 */
export async function rodarG0(dir: string, opts: OpcoesG0 = {}): Promise<ResultadoG0> {
  const nivel = opts.nivel ?? "equilibrada";

  if (opts.tipoEntrega === "documento") {
    return {
      veredito: "pass",
      resumo: "entrega documental: verificação de build e testes dispensada",
      bloqueios: [],
      avisos: [],
      comandos: [],
      nivel,
    };
  }

  const bloqueios: string[] = [];
  const avisos: string[] = [];
  let seguranca: ResultadoSeguranca | undefined;
  let integridade: ResultadoIntegridade | undefined;
  let slop: AchadoSlop[] | undefined;
  let escopo: ResultadoEscopo | undefined;

  if (opts.diff !== undefined) {
    seguranca = tocouSeguranca(opts.diff);
    for (const s of seguranca.segredos) bloqueios.push(s.mensagem);
    for (const e of seguranca.estreita) avisos.push(e.mensagem);

    integridade = verificarIntegridadeDiff(opts.diff, { configsPermitidas: opts.configsPermitidas });
    for (const d of integridade.duros) bloqueios.push(d.mensagem);
    for (const a of integridade.avisos) avisos.push(a.mensagem);

    slop = detectarSlopNoDiff(opts.diff);
    for (const a of slop) {
      if (a.severidade === "duro") bloqueios.push(a.mensagem);
      else avisos.push(a.mensagem);
    }

    escopo = analisarEscopoDiff(opts.diff, { dependenciasAprovadas: opts.dependenciasAprovadas });
    for (const a of escopo.achados) {
      if (a.severidade === "duro") bloqueios.push(a.detalhe);
      else avisos.push(a.detalhe);
    }
  }

  if (bloqueios.length > 0) {
    return {
      veredito: "fail",
      resumo: `G0 reprovou nos portões estáticos (${bloqueios.length}): ${bloqueios.slice(0, 3).join("; ")}`,
      bloqueios,
      avisos,
      ...(seguranca ? { seguranca } : {}),
      ...(integridade ? { integridade } : {}),
      ...(slop ? { slop } : {}),
      ...(escopo ? { escopo } : {}),
      comandos: [],
      nivel,
    };
  }

  const comandosEfetivos = opts.comandos ?? detectarComandos(dir).comandos;
  const etapas = ORDEM_ETAPAS.filter((etapa) => Boolean(comandosEfetivos[etapa]?.trim()));
  const resultadosCmd: ResultadoComandoG0[] = [];

  if (opts.executar && etapas.length > 0) {
    for (const etapa of etapas) {
      const comando = comandosEfetivos[etapa]!.trim();
      const execRes = await opts.executar(comando);
      const classificacao = classificarComando(
        "rodar_comando",
        { comando },
        formatarSaidaParaClassificar(execRes.saida, execRes.exit),
        { forcarVerificacao: true },
      );
      const passou = passouVerificacao(classificacao) && execRes.exit === 0;
      // saiu com 0 sem conferir nada (nenhum teste rodou): não reprova nem vale como prova
      const incerto = classificacao.resultado === "incerto" && execRes.exit === 0;
      resultadosCmd.push({
        etapa,
        comando,
        exit: execRes.exit,
        ms: execRes.ms,
        classificacao,
        passou,
      });

      if (incerto) {
        avisos.push(`\`${comando}\` terminou sem conferir nada: nenhum teste rodou`);
        continue;
      }
      if (!passou) {
        const motivo = classificacao.resultado === "tempo" ? "não terminou no tempo" : classificacao.resultado === "recusado" ? "foi recusado" : "falhou";
        // a última linha é o marcador `[exit N]`: para a pessoa vale a última coisa que o comando disse
        const ultima = execRes.saida.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^\[(?:exit|tempo|interrompido)/i.test(l)).pop();
        bloqueios.push(`\`${comando}\` ${motivo}${execRes.exit !== null ? ` (exit ${execRes.exit})` : ""}${ultima ? `: ${ultima.slice(0, 200)}` : ""}`);
        break;
      }
    }
  }

  if (bloqueios.length > 0) {
    return {
      veredito: "fail",
      resumo: `G0 reprovou: ${bloqueios.slice(0, 3).join("; ")}`,
      bloqueios,
      avisos,
      ...(seguranca ? { seguranca } : {}),
      ...(integridade ? { integridade } : {}),
      ...(slop ? { slop } : {}),
      ...(escopo ? { escopo } : {}),
      comandos: resultadosCmd,
      nivel,
    };
  }

  if (resultadosCmd.length > 0 && !resultadosCmd.some((c) => c.passou)) {
    return {
      veredito: "inconclusive",
      resumo: avisos[avisos.length - 1],
      bloqueios,
      avisos,
      ...(seguranca ? { seguranca } : {}),
      ...(integridade ? { integridade } : {}),
      ...(slop ? { slop } : {}),
      ...(escopo ? { escopo } : {}),
      comandos: resultadosCmd,
      nivel,
      semComandos: true,
    };
  }

  if (resultadosCmd.length === 0) {
    const motivo = !opts.executar
      ? "sem executor de comandos disponível; verificação inconclusiva"
      : "nenhum comando de verificação detectado; sem prova executável";
    return {
      veredito: "inconclusive",
      resumo: motivo,
      bloqueios,
      avisos,
      ...(seguranca ? { seguranca } : {}),
      ...(integridade ? { integridade } : {}),
      ...(slop ? { slop } : {}),
      ...(escopo ? { escopo } : {}),
      comandos: resultadosCmd,
      nivel,
    };
  }

  const resumo =
    avisos.length > 0
      ? `G0 passou (${resultadosCmd.length} comando(s) verdes, ${avisos.length} aviso(s))`
      : `G0 passou (${resultadosCmd.length} comando(s) verdes)`;

  return {
    veredito: "pass",
    resumo,
    bloqueios,
    avisos,
    ...(seguranca ? { seguranca } : {}),
    ...(integridade ? { integridade } : {}),
    ...(slop ? { slop } : {}),
    ...(escopo ? { escopo } : {}),
    comandos: resultadosCmd,
    nivel,
  };
}
