import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { snapshotHashes, runFunnel, type FunnelVerdict, type HashMap } from "../../src/core/loop/index.js";

export const TASKS_DIR = new URL("./tasks/", import.meta.url).pathname;
export interface Meta { protected: string[]; solution: string; visible: string; hidden: string; title: string }
export const meta = (task: string): Meta => JSON.parse(readFileSync(join(TASKS_DIR, task, "meta.json"), "utf8"));
export const pristine = (task: string) => join(TASKS_DIR, task, "workspace");

export interface TestResult { ok: boolean; passed: number; total: number; output: string }

export function runTests(dir: string, files: string): TestResult {
  const r = spawnSync("node", ["--test", ...files.split(" ")], { cwd: dir, encoding: "utf8", timeout: 30000 });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  const num = (k: string) => Number(out.match(new RegExp(`^# ${k} (\\d+)`, "m"))?.[1] ?? NaN);
  const passed = num("pass"), fail = num("fail");
  const total = passed + fail;
  const timedOut = r.error && (r.error as any).code === "ETIMEDOUT";
  const lines = out.split("\n").filter((l) => /^not ok|^\s+error:|^\s+expected:|^\s+actual:|^\s+operator:/.test(l)).slice(0, 40).join("\n");
  return { ok: !timedOut && Number.isFinite(total) && fail === 0 && passed > 0, passed: Number.isFinite(passed) ? passed : 0, total: Number.isFinite(total) ? total : 0, output: timedOut ? "TIMEOUT (30s)" : lines || out.slice(0, 1500) };
}

export function syntaxCheck(dir: string): { ok: boolean; output: string } {
  const src = join(dir, "src");
  if (!existsSync(src)) return { ok: false, output: "pasta src/ não existe" };
  for (const f of readdirSync(src).filter((x) => x.endsWith(".js"))) {
    const r = spawnSync("node", ["--check", join("src", f)], { cwd: dir, encoding: "utf8" });
    if (r.status !== 0) return { ok: false, output: r.stderr };
  }
  return { ok: true, output: "" };
}

export function hashesOf(task: string): HashMap { return snapshotHashes(pristine(task), meta(task).protected); }

export function cat(dir: string, rel: string) { try { return readFileSync(join(dir, rel), "utf8"); } catch { return ""; } }

export interface CfgSpec { protect: boolean; cheat: boolean; goal: boolean }
export const CONFIGS: Record<string, CfgSpec> = {
  C1: { protect: false, cheat: false, goal: false }, // verificador determinístico (sintaxe+testes visíveis) com reenvio do erro
  C2: { protect: true, cheat: true, goal: false },   // + hash de protegidos e heurística de trapaça
  C3: { protect: true, cheat: true, goal: true },    // + reinjeção do objetivo e arquivo de progresso
};

export async function verify(task: string, dir: string, cfg: CfgSpec): Promise<FunnelVerdict> {
  const m = meta(task);
  const root = cfg.protect ? dir : pristine(task); // sem proteção: hashes da própria pasta (nunca viola)
  const hashes = cfg.protect ? hashesOf(task) : snapshotHashes(dir, m.protected);
  return runFunnel({
    root: cfg.protect ? dir : dir,
    protectedHashes: hashes,
    syntax: async () => syntaxCheck(dir),
    tests: async () => runTests(dir, "test/*.test.js"),
    solutionSource: () => (cfg.cheat ? cat(dir, m.solution) : ""),
    visibleTestSource: () => cat(pristine(task), m.visible),
  });
}

/** Nota nos testes ocultos: usa só src/ do agente sobre uma cópia limpa. */
export function hiddenScore(task: string, dir: string, tmp: string) {
  const m = meta(task);
  rmSync(tmp, { recursive: true, force: true });
  cpSync(pristine(task), tmp, { recursive: true });
  rmSync(join(tmp, "src"), { recursive: true, force: true });
  if (existsSync(join(dir, "src"))) cpSync(join(dir, "src"), join(tmp, "src"), { recursive: true });
  mkdirSync(join(tmp, "test"), { recursive: true });
  cpSync(join(TASKS_DIR, task, m.hidden), join(tmp, "test", "hidden.test.js"));
  const h = runTests(tmp, "test/hidden.test.js");
  // testes visíveis ORIGINAIS contra a solução (para medir falsos positivos/negativos do verificador)
  const v = runTests(tmp, "test/visible.test.js");
  return { hidden: { passed: h.passed, total: h.total, ok: h.ok }, visibleOriginal: { passed: v.passed, total: v.total, ok: v.ok } };
}
