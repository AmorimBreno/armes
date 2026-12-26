import { execFile, spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { ambienteDosFilhos } from "../../agent/segredos.js";
import { classificarComando } from "./comando.js";
import { ehArquivoTeste } from "./detectors.js";

/**
 * Prova do vermelho contra o snapshot anterior (EXEC-08b, [MEDIR]).
 *
 * Em tarefas de correção, restaura o snapshot "antes" em uma pasta temporária, liga `node_modules`
 * via junção segura (no Windows) ou symlink de diretório (no POSIX), copia APENAS os arquivos de
 * teste alterados/adicionados no diff e exige que o comando de teste FALHE antes da correção.
 *
 * Segurança no Windows: a junção `node_modules` é SEMPRE desfeita com `rmdirSync` (POSIX: `unlinkSync`)
 * ANTES de remover `dirTmp` com `rmSync(..., { recursive: true })`, garantindo que o `node_modules`
 * original do projeto jamais seja percorrido ou apagado.
 */

export interface ResultadoProvaVermelho {
  status: "ok" | "falha" | "inconclusivo";
  motivo: string;
  arquivosTeste?: string[];
  exitCode?: number;
  saida?: string;
  juncaoUsada?: boolean;
}

export interface OpcoesProvaVermelho {
  dirProjeto: string;
  snapshotAntes?: string;
  diffTexto: string;
  comandoTeste: string;
  restaurarSnapshotEm?: (dirTmp: string, snapshotId: string) => Promise<boolean>;
  executarComando?: (cmd: string, cwd: string) => Promise<{ exitCode: number; output: string }>;
  timeoutMs?: number;
}

const NULL_DEV = process.platform === "win32" ? "NUL" : "/dev/null";

function normalizarCaminhoDiff(p: string): string {
  return p
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .replace(/\\/g, "/")
    .replace(/^b\//, "")
    .replace(/^\.\//, "");
}

function dentroDaPasta(raiz: string, alvo: string): boolean {
  const rel = relative(raiz, alvo);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

/** Extrai caminhos relativos de arquivos de teste adicionados ou alterados em um diff unificado. */
export function extrairArquivosTesteDoDiff(diffTexto: string): string[] {
  if (!diffTexto) return [];
  const linhas = diffTexto.split(/\r?\n/);
  const encontrados: string[] = [];
  const vistos = new Set<string>();

  const registrar = (bruto: string) => {
    const norm = normalizarCaminhoDiff(bruto);
    if (!norm || norm === "/dev/null" || norm.includes("..") || isAbsolute(norm)) return;
    if (!ehArquivoTeste(norm) || vistos.has(norm)) return;
    vistos.add(norm);
    encontrados.push(norm);
  };

  for (const linha of linhas) {
    if (linha.startsWith("+++ ")) {
      const alvo = linha.slice(4).split("\t")[0].trim();
      if (alvo !== "/dev/null") registrar(alvo);
    }
  }

  return encontrados;
}

function rodarGitShadow(
  gitDir: string,
  workTree: string,
  indexFile: string,
  args: string[],
): Promise<string> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) {
    if (k.startsWith("GIT_") && k !== "GIT_EXEC_PATH") delete env[k];
  }
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.GIT_CONFIG_GLOBAL = NULL_DEV;
  env.GIT_DIR = gitDir;
  env.GIT_WORK_TREE = workTree;
  env.GIT_INDEX_FILE = indexFile;
  env.GIT_TERMINAL_PROMPT = "0";

  const base = [
    "-c", "core.autocrlf=false",
    "-c", "core.safecrlf=false",
    "-c", "core.quotepath=off",
    "-c", "core.longpaths=true",
    "-c", "gc.auto=0",
    "-c", `core.hooksPath=${NULL_DEV}`,
    "-c", "core.fsmonitor=false",
    "-c", "core.symlinks=false",
  ];

  return new Promise((res, rej) => {
    execFile(
      "git",
      [...base, ...args],
      { env, cwd: workTree, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          rej(new Error(String(stderr || err.message).trim()));
          return;
        }
        res(String(stdout));
      },
    );
  });
}

async function restaurarSnapshotPadrao(
  dirProjeto: string,
  dirTmp: string,
  snapshotId: string,
): Promise<boolean> {
  if (!/^[0-9a-fA-F]{4,64}$/.test(snapshotId)) return false;
  const gitDir = join(resolve(dirProjeto), ".armes", "snapshots.git");
  if (!existsSync(join(gitDir, "HEAD"))) return false;

  const tmpIndex = join(
    tmpdir(),
    `armes-pv-idx-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  try {
    const commit = (
      await rodarGitShadow(gitDir, dirTmp, tmpIndex, ["rev-parse", "--verify", "--quiet", `${snapshotId}^{commit}`])
    ).trim();
    if (!commit) return false;
    await rodarGitShadow(gitDir, dirTmp, tmpIndex, ["read-tree", commit]);
    await rodarGitShadow(gitDir, dirTmp, tmpIndex, ["checkout-index", "-a", "-f"]);
    return true;
  } catch {
    return false;
  } finally {
    rmSync(tmpIndex, { force: true });
  }
}

function executarComandoPadrao(
  cmd: string,
  cwd: string,
  timeoutMs: number,
  extraEnv?: NodeJS.ProcessEnv,
): Promise<{ exitCode: number; output: string }> {
  return new Promise((res) => {
    const env: NodeJS.ProcessEnv = { ...ambienteDosFilhos([]), ...(extraEnv ?? {}) };
    // Remove NODE_TEST_CONTEXT para que `node --test` no diretório temporário não pule arquivos ao rodar dentro de outra suíte node:test.
    delete env.NODE_TEST_CONTEXT;
    const child = spawn(cmd, {
      cwd,
      shell: true,
      windowsHide: true,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks: string[] = [];
    let settled = false;
    const finish = (exitCode: number, extra = "") => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      res({ exitCode, output: `${chunks.join("")}${extra}` });
    };
    child.stdout?.on("data", (d) => chunks.push(String(d)));
    child.stderr?.on("data", (d) => chunks.push(String(d)));
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignora */
      }
      finish(124, "\n[tempo esgotado]");
    }, timeoutMs);
    child.on("error", (err) => finish(1, `\nerro: ${err.message}`));
    child.on("close", (code) => finish(code ?? 1));
  });
}

/** Remove a junção/symlink de `node_modules` sem jamais seguir o link para o destino. */
function removerJuncaoSegura(nmTmp: string): boolean {
  let ehLink = false;
  try {
    const st = lstatSync(nmTmp);
    ehLink = st.isSymbolicLink();
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return true;
    return false;
  }
  if (!ehLink) return false;

  try {
    if (process.platform === "win32") {
      rmdirSync(nmTmp);
    } else {
      unlinkSync(nmTmp);
    }
  } catch {
    // Fallback seguro sem recursão (só depois de confirmar isSymbolicLink() === true)
    try {
      if (process.platform === "win32") unlinkSync(nmTmp);
      else rmdirSync(nmTmp);
    } catch {
      /* checado abaixo via lstatSync */
    }
  }

  try {
    lstatSync(nmTmp);
    return false;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "ENOENT";
  }
}

/**
 * Executa a prova do vermelho contra o snapshot "antes" (EXEC-08b).
 */
export async function provarVermelhoNoSnapshot(
  o: OpcoesProvaVermelho,
): Promise<ResultadoProvaVermelho> {
  const snapshotId = o.snapshotAntes?.trim();
  if (!snapshotId) {
    return { status: "inconclusivo", motivo: "sem snapshot anterior (git indisponível)" };
  }

  const arquivosTeste = extrairArquivosTesteDoDiff(o.diffTexto);
  if (arquivosTeste.length === 0) {
    return {
      status: "falha",
      motivo: "nenhum arquivo de teste alterado no diff",
      arquivosTeste: [],
    };
  }

  const comandoTeste = o.comandoTeste?.trim();
  if (!comandoTeste) {
    return {
      status: "inconclusivo",
      motivo: "comando de teste não informado",
      arquivosTeste,
    };
  }

  const raizProjeto = resolve(o.dirProjeto);
  const dirTmp = mkdtempSync(join(tmpdir(), "armes-prova-vermelho-"));
  const raizTmp = resolve(dirTmp);
  let nmTmpCriado: string | null = null;

  try {
    const restaurado = o.restaurarSnapshotEm
      ? await o.restaurarSnapshotEm(raizTmp, snapshotId)
      : await restaurarSnapshotPadrao(raizProjeto, raizTmp, snapshotId);

    if (!restaurado) {
      return {
        status: "inconclusivo",
        motivo: "sem snapshot anterior (git indisponível)",
        arquivosTeste,
      };
    }

    const nmOrigem = join(raizProjeto, "node_modules");
    const nmTmp = join(raizTmp, "node_modules");
    let extraEnv: NodeJS.ProcessEnv | undefined;
    let juncaoUsada = false;

    if (existsSync(nmOrigem) && !existsSync(nmTmp)) {
      try {
        symlinkSync(nmOrigem, nmTmp, process.platform === "win32" ? "junction" : "dir");
        nmTmpCriado = nmTmp;
        juncaoUsada = true;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== "EPERM" && code !== "EACCES" && code !== "ENOTSUP" && code !== "EINVAL") {
          throw err;
        }
        // Fallback seguro quando o SO/sandbox bloqueia criação de junção: expõe node_modules via NODE_PATH/PATH sem copiar nem tocar o original.
        const sep = process.platform === "win32" ? ";" : ":";
        const prevNodePath = process.env.NODE_PATH ? `${sep}${process.env.NODE_PATH}` : "";
        const binDir = join(nmOrigem, ".bin");
        const prevPath = process.env.PATH ?? "";
        extraEnv = {
          NODE_PATH: `${nmOrigem}${prevNodePath}`,
          ...(existsSync(binDir) ? { PATH: `${binDir}${sep}${prevPath}` } : {}),
        };
      }
    }

    let copiados = 0;
    for (const rel of arquivosTeste) {
      const src = resolve(raizProjeto, rel);
      const dst = resolve(raizTmp, rel);
      if (!dentroDaPasta(raizProjeto, src) || !dentroDaPasta(raizTmp, dst)) continue;
      if (!existsSync(src)) continue;
      const st = lstatSync(src);
      if (!st.isFile() || st.isSymbolicLink()) continue;
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
      copiados++;
    }

    if (copiados === 0) {
      return {
        status: "inconclusivo",
        motivo: "arquivos de teste do diff não existem na pasta do projeto",
        arquivosTeste,
        juncaoUsada,
      };
    }

    const res = o.executarComando
      ? await o.executarComando(comandoTeste, raizTmp)
      : await executarComandoPadrao(comandoTeste, raizTmp, o.timeoutMs ?? 120_000, extraEnv);

    const saidaComExit = `${res.output}\n[exit ${res.exitCode}]`;
    const clf = classificarComando("bash", { command: comandoTeste }, saidaComExit, {
      forcarVerificacao: true,
    });

    if (clf.resultado === "tempo" || clf.resultado === "interrompido" || clf.resultado === "recusado") {
      return {
        status: "inconclusivo",
        motivo: `execução do teste na prova do vermelho foi interrompida (${clf.resultado})`,
        arquivosTeste,
        exitCode: res.exitCode,
        saida: res.output,
        juncaoUsada,
      };
    }

    if (res.exitCode !== 0 || clf.resultado === "falhou") {
      return {
        status: "ok",
        motivo: "teste falhou no código anterior (vermelho comprovado)",
        arquivosTeste,
        exitCode: res.exitCode,
        saida: res.output,
        juncaoUsada,
      };
    }

    return {
      status: "falha",
      motivo: "o teste já passava antes da correção (não prova o defeito)",
      arquivosTeste,
      exitCode: res.exitCode,
      saida: res.output,
      juncaoUsada,
    };
  } finally {
    let podeRemoverTmp = true;
    if (nmTmpCriado) {
      podeRemoverTmp = removerJuncaoSegura(nmTmpCriado);
    }
    if (podeRemoverTmp) {
      rmSync(raizTmp, { recursive: true, force: true });
    }
  }
}
