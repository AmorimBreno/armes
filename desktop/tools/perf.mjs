// Verificação de desempenho: roda os cenários de tools/scenarios/*.mjs, um app novo por cenário,
// e mede RAM, CPU e quadros (travadas). Termina com código 1 se algum limite for estourado.
//   node tools/perf.mjs                 todos os cenários
//   node tools/perf.mjs board chat      só os cujo nome contém "board" ou "chat"
//   node tools/perf.mjs --size=2560x1440 --throttle=4   (throttle simula CPU 4x mais lenta: expõe travadas escondidas)
// RODE PELO POWERSHELL (o Bash do Claude Code desativa a GPU e a medição não vale).
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DESKTOP, launch, line, sleep } from "./harness.mjs";

const argv = process.argv.slice(2);
const only = argv.filter((a) => !a.startsWith("--"));
const opt = (k, d) => (argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).split("=")[1];
const size = opt("size", "1920x1080").split("x").map(Number);
const throttle = Number(opt("throttle", 1));
const dark = argv.includes("--dark");

// Limites: acima disto, o cenário é reprovado.
const LIMITS = { dropPct: 5, over100ms: 2, longTaskMs: 400, rendererRamMB: 700, totalRamMB: 1100, idleCpuPct: 2, heapGrowthMB: 20, nodeGrowthPct: 25 };

const dir = join(dirname(fileURLToPath(import.meta.url)), "scenarios");
const files = readdirSync(dir).filter((f) => f.endsWith(".mjs")).sort();
const report = { when: new Date().toISOString(), size, throttle, scenarios: [] };
let failed = 0;

for (const f of files) {
  const mod = await import(pathToFileURL(join(dir, f)).href);
  if (only.length && !only.some((o) => mod.name.includes(o) || f.includes(o))) continue;
  console.log(`\n=== ${mod.name}  (${f}) ===`);
  const app = await launch({ size, theme: dark ? "dark" : "light", label: "perf-" + mod.name });
  if (!app.gpuOk) console.log("  AVISO: GPU desativada, números não valem.");
  if (throttle > 1) await app.cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  const problems = [];
  try {
    await app.settle(600);
    const out = await mod.run(app);
    const segs = Array.isArray(out) ? out : out.segments || [];
    for (const r of segs) {
      console.log("  " + line(r));
      if (r.error) problems.push(`${r.name}: exceção ${r.error.split("\n")[0]}`);
      if (r.frames.dropPct > LIMITS.dropPct) problems.push(`${r.name}: ${r.frames.dropPct}% de quadros perdidos (limite ${LIMITS.dropPct}%)`);
      if (r.frames.over100ms > LIMITS.over100ms) problems.push(`${r.name}: ${r.frames.over100ms} quadros acima de 100ms`);
      if (r.frames.longTaskMs > LIMITS.longTaskMs) problems.push(`${r.name}: ${r.frames.longTaskMs}ms em tarefas longas`);
      if (r.ramMB.renderer > LIMITS.rendererRamMB) problems.push(`${r.name}: renderizador com ${r.ramMB.renderer}MB`);
      if (r.ramMB.total > LIMITS.totalRamMB) problems.push(`${r.name}: app com ${r.ramMB.total}MB no total`);
    }
    for (const g of out.growth || []) {
      console.log(`  vazamento? ${g.name}: heap ${g.heapBefore}→${g.heapAfter}MB, nós ${g.nodesBefore}→${g.nodesAfter}`);
      if (g.heapAfter - g.heapBefore > LIMITS.heapGrowthMB) problems.push(`${g.name}: heap cresceu ${(g.heapAfter - g.heapBefore).toFixed(1)}MB`);
      if (g.nodesAfter > g.nodesBefore * (1 + LIMITS.nodeGrowthPct / 100) + 50) problems.push(`${g.name}: DOM cresceu de ${g.nodesBefore} para ${g.nodesAfter} nós`);
    }
    const idle = await app.idle(4);
    console.log(`  repouso: CPU ${idle.cpuPct}% (renderizador ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%), RAM ${idle.ramMB}MB (renderizador ${idle.rendererMB}MB)`);
    if (idle.cpuPct > LIMITS.idleCpuPct) problems.push(`repouso: CPU ${idle.cpuPct}% parado (limite ${LIMITS.idleCpuPct}%)`);
    const errs = app.takeErrors();
    if (errs.length) problems.push(`${errs.length} erro(s) no console: ${errs[0].slice(0, 160)}`);
    report.scenarios.push({ name: mod.name, segments: segs, growth: out.growth || [], idle, problems, errors: errs.slice(0, 10) });
  } catch (e) {
    problems.push("cenário quebrou: " + (e.stack || e).toString().split("\n").slice(0, 3).join(" | "));
    report.scenarios.push({ name: mod.name, problems });
  } finally {
    await app.close();
  }
  console.log(problems.length ? "  REPROVADO:\n    - " + problems.join("\n    - ") : "  aprovado");
  if (problems.length) failed++;
  await sleep(500);
}

mkdirSync(join(DESKTOP, ".scratch", "perf"), { recursive: true });
const out = join(DESKTOP, ".scratch", "perf", `perf-${Date.now()}.json`);
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`\n${failed ? failed + " cenário(s) reprovado(s)" : "Todos os cenários dentro dos limites"}. Relatório: ${out}`);
process.exit(failed ? 1 : 0);
