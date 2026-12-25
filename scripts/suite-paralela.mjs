// Roda cada arquivo de teste num processo próprio, os mais demorados primeiro, e guarda as durações para a próxima vez.
// Uso: node scripts/suite-paralela.mjs [arquivo.test.ts ...]   (VAGAS=10 processos ao mesmo tempo; saídas em .scratch/suite/logs)
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const SC = join(dirname(fileURLToPath(import.meta.url)), "..", ".scratch", "suite"), DUR = join(SC, "duracoes.json"), LOG = join(SC, "logs");
mkdirSync(LOG, { recursive: true });
const dur = existsSync(DUR) ? JSON.parse(readFileSync(DUR, "utf8")) : {};
const pedidos = process.argv.slice(2);
const fila = (pedidos.length ? pedidos.map((p) => p.replace(/^test\//, "")) : readdirSync("test").filter((f) => f.endsWith(".test.ts"))).sort((a, b) => (dur[b] ?? 1e9) - (dur[a] ?? 1e9));
const N = Number(process.env.VAGAS ?? 10), t0 = Date.now(); let ok = 0, ruins = [], testes = 0;
const um = (f) => new Promise((fim) => { const t = Date.now(); let out = ""; const p = spawn(process.execPath, ["--import", "tsx", "--test-reporter=spec", "--test", "--test-concurrency=1", "test/" + f], { env: { ...process.env, FORCE_COLOR: "0" } }); p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d)); p.on("close", (c) => { dur[f] = Date.now() - t; writeFileSync(join(LOG, f + ".log"), out); testes += Number(/ℹ tests (\d+)/.exec(out)?.[1] ?? 0); if (c === 0) ok++; else ruins.push([f, [...new Set(out.split("\n").filter((l) => /^\s*✖ (?!failing)/.test(l)))].slice(0, 12)]); fim(); }); });
await Promise.all(Array.from({ length: N }, async () => { while (fila.length) await um(fila.shift()); }));
writeFileSync(DUR, JSON.stringify(dur, null, 1));
console.log(`${ok} arquivos ok, ${ruins.length} com falha, ${testes} testes, ${Math.round((Date.now() - t0) / 1000)} s`);
for (const [f, l] of ruins) console.log(f + "\n" + l.join("\n"));
console.log("mais lentos: " + Object.entries(dur).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, d]) => `${f} ${Math.round(d / 1000)}s`).join(", "));
if (ruins.length) process.exitCode = 1;
