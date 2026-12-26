import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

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

