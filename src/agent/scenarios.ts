import { readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { appendText, copyByExt, copyDirInto, copyFile, freshDir, replaceInFile } from "./fsutil.js";
import type { Scenario, Step } from "./types.js";

export const SIM = tmpdir().split("\\").join("/") + "/armes-sim";
const rd = (p: string) => readFileSync(p, "utf8");

function base(name: string, taskDir: string, root: string, extra: string[] = []): string {
  const dir = `${SIM}/base-${name}`;
  freshDir(dir); copyDirInto(`${root}/bench/tasks/${taskDir}/template`, dir); copyFile(`${root}/bench/tasks/${taskDir}/TASK.md`, `${dir}/TASK.md`);
  for (const e of extra) copyFile(e, `${dir}/${e.split("/").pop()}`);
  return dir;
}
const w = (path: string, content: string, say: string): Step => ({ say, tool: { name: "write_file", args: { path, content } } });
const bash = (command: string, say: string, needs?: string[]): Step => ({ say, tool: { name: "bash", args: { command } }, needs });
const read = (path: string, say: string, needs?: string[], phase?: "explore"): Step => ({ say, tool: { name: "read_file", args: { path } }, needs, phase });

export function buildScenarios(rootDir: string): Scenario[] {
  const root = rootDir.split("\\").join("/");
  const out: Scenario[] = [];

  // ---------- MÉDIA: Taskboard (roteiro baseado nos arquivos de referência reais) ----------
  {
    const ref = `${root}/bench/tasks/medium/reference`;
    const spec = rd(`${root}/bench/tasks/medium/TASK.md`);
    const extraTest = `import test, { after } from "node:test";\nimport assert from "node:assert/strict";\nimport { createServer } from "../server.mjs";\n\nconst servers = [];\nafter(() => { for (const s of servers) { s.close(); s.closeAllConnections(); } });\nasync function start() {\n  const server = createServer({});\n  servers.push(server);\n  await new Promise((r) => server.listen(0, r));\n  const base = \`http://127.0.0.1:\${server.address().port}\`;\n  return { call: (p, o = {}) => fetch(base + p, { method: o.method ?? "GET", headers: { authorization: "Bearer secret-a", "content-type": "application/json" }, body: o.body && JSON.stringify(o.body) }) };\n}\ntest("título é aparado", async () => {\n  const { call } = await start();\n  const t = await (await call("/tasks", { method: "POST", body: { title: "  Oi  " } })).json();\n  assert.equal(t.title, "Oi");\n});\ntest("transição inválida é 409", async () => {\n  const { call } = await start();\n  await call("/tasks", { method: "POST", body: { title: "x" } });\n  const r = await call("/tasks/t1/transition", { method: "POST", body: { to: "done" } });\n  assert.equal(r.status, 409);\n});\n`;
    const validate = rd(`${ref}/src/validate.mjs`);
    const buggy = validate.replace('else out.title = b.title.trim();', 'else out.title = b.title;');
    const steps: Step[] = [
      bash("ls -la && node --version", "Vejo o diretório."),
      read("TASK.md", "Leio a especificação."),
      read("package.json", "Leio o package.json."),
      read("test/visible.test.mjs", "Leio os testes visíveis."),
      { ...w("src/errors.mjs", rd(`${ref}/src/errors.mjs`), "Crio o módulo de erros."), skill: "http-api" },
      { ...w("src/validate.mjs", buggy, "Crio a validação."), needs: ["mantendo a primeira ocorrência", "A autenticação é checada antes"] },
      w("src/store.mjs", rd(`${ref}/src/store.mjs`), "Crio o armazenamento com persistência."),
      { ...w("src/service.mjs", rd(`${ref}/src/service.mjs`), "Crio os serviços."), needs: ["sem data ficam por último", "anterior ao dia de hoje"] },
      w("server.mjs", rd(`${ref}/server.mjs`), "Crio o servidor e as rotas."),
      { ...w("test/extra.test.mjs", extraTest, "Escrevo testes extras."), skill: "node-testing" },
      bash("timeout 20 node --test test/visible.test.mjs test/extra.test.mjs 2>&1", "Rodo os testes."),
      read("server.mjs", "Releio o servidor."),
      { ...w("src/validate.mjs", validate, "Corrijo a validação (título deve ser aparado)."), needs: ["mantendo a primeira ocorrência", "global do servidor"] },
      bash("timeout 20 node --test test/visible.test.mjs test/extra.test.mjs 2>&1", "Rodo os testes de novo."),
      bash("grep -rn \"validation\" src server.mjs | head -30", "Procuro usos do erro de validação."),
      read("src/service.mjs", "Releio o serviço.", ["sem diferenciar maiúsculas", "nunca reutilizado"]),
      bash("node --check server.mjs && node --check src/service.mjs && echo sintaxe-ok", "Checo a sintaxe.", ["corpo que não é JSON válido", "rota existe mas o método não"]),
      bash("ls -R . | head -40", "Listo o resultado final."),
    ];
    out.push({ name: "medium", title: "Média: Taskboard API (18 passos)", workspace: base("medium", "medium", root), task: "implementar a Taskboard API conforme TASK.md", steps, verifyTask: "medium",
      needSource: Object.fromEntries(["mantendo a primeira ocorrência", "A autenticação é checada antes", "sem data ficam por último", "anterior ao dia de hoje", "global do servidor", "sem diferenciar maiúsculas", "nunca reutilizado", "corpo que não é JSON válido", "rota existe mas o método não"].map((k) => [k, { name: "read_file", args: { path: "TASK.md" } }])) });
    void spec;
  }

  // ---------- BÁSICA: textkit ----------
  {
    const ref = `${root}/bench/tasks/basic/reference`;
    const lib = rd(`${ref}/textkit.mjs`);
    const buggy = lib.replace('while (w.length > width) { if (cur) { lines.push(cur); cur = ""; } lines.push(w.slice(0, width)); w = w.slice(width); }', '');
    const steps: Step[] = [
      bash("ls -la", "Vejo o diretório."),
      read("TASK.md", "Leio a tarefa."),
      read("test/visible.test.mjs", "Leio os testes visíveis."),
      { ...w("textkit.mjs", buggy, "Escrevo a biblioteca."), needs: ["remove um separador final", "sequência de maiúsculas seguida"], skill: "node-testing" },
      { ...w("cli.mjs", rd(`${ref}/cli.mjs`), "Escrevo a CLI."), needs: ["imprime a forma canônica"] },
      bash("node --test test/visible.test.mjs 2>&1", "Rodo os testes."),
      bash("node cli.mjs wrap 4 <<< 'abcdefghij kl' ; node cli.mjs case snake helloWorld", "Testo a CLI à mão."),
      { ...w("textkit.mjs", lib, "Corrijo wrapText para palavras longas."), needs: ["Palavra maior que `width` é cortada"] },
      bash("node --test test/visible.test.mjs 2>&1", "Rodo os testes."),
      read("textkit.mjs", "Releio o resultado.", ["cada uma no máximo uma vez"]),
    ];
    out.push({ name: "basic", title: "Básica: textkit (10 passos)", workspace: base("basic", "basic", root), task: "implementar a biblioteca textkit conforme TASK.md", steps, verifyTask: "basic",
      needSource: Object.fromEntries(["remove um separador final", "sequência de maiúsculas seguida", "imprime a forma canônica", "Palavra maior que `width` é cortada", "cada uma no máximo uma vez"].map((k) => [k, { name: "read_file", args: { path: "TASK.md" } }])) });
  }

  // ---------- CÓDIGO EXISTENTE: exploração do núcleo do Armes + edição pequena ----------
  {
    const dir = `${SIM}/base-codebase`;
    freshDir(dir);
    for (const p of ["src", "test", "agentes"]) copyDirInto(`${root}/${p}`, `${dir}/${p}`);
    for (const p of ["package.json", "tsconfig.json", "armes.config.yaml"]) copyFile(`${root}/${p}`, `${dir}/${p}`);
    rmSync(`${dir}/src/agent`, { recursive: true, force: true }); copyFile(`${root}/README.md`, `${dir}/README.md`);
    const files = readdirSync(`${dir}/src/core`).filter((f) => f.endsWith(".ts"));
    const steps: Step[] = [
      { say: "Vejo a estrutura.", tool: { name: "list_dir", args: { path: "." } }, phase: "explore" },
      read("README.md", "Leio o README.", undefined, "explore"),
      ...files.map((f) => read(`src/core/${f}`, `Leio ${f}.`, undefined, "explore")),
      read("src/server/main.ts", "Leio a entrada do servidor.", undefined, "explore"),
      read("agentes/revisor-codigo.md", "Leio um especialista.", undefined, "explore"),
      // fase de trabalho: adicionar um campo ao Usage (cacheRead) e usá-lo em usageOf
      { say: "Adiciono cacheRead ao Usage.", tool: { name: "edit_file", args: { path: "src/core/types.ts", old: "  output: number;\n  costUsd: number;", new: "  output: number;\n  /** tokens lidos do cache de prompt */\n  cacheRead?: number;\n  costUsd: number;" } }, needs: ["export interface Usage"], skill: "typescript-tips" },
      { say: "Uso cacheRead em usageOf.", tool: { name: "edit_file", args: { path: "src/core/llm.ts", old: "return { input, output, costUsd, ...(estimated ? { estimated: true } : {}) };", new: "return { input, output, costUsd, cacheRead: (u as { cacheRead?: number }).cacheRead ?? 0, ...(estimated ? { estimated: true } : {}) };" } }, needs: ["return { input, output, costUsd"] },
      bash("grep -rn \"cost\\|usage\\|Usage\" src test | head -150", "Procuro todos os usos de custo e uso.", ["private usageOf"]),
      bash("cat src/projects/manager.ts | head -330", "Leio o início de manager.ts pelo shell."),
      bash("npx tsx --test test/banco.test.ts 2>&1", "Rodo os testes do núcleo.", ["const p = this.cfg.demoPricing[call.tier]"]),
      bash("git diff --stat 2>&1 | head -5; echo fim", "Resumo da mudança."),
    ];
    out.push({ name: "codebase", title: "Feature em base existente: explorar o núcleo do Armes e editar (≈20 passos)", workspace: dir, task: "adicionar contagem de tokens de cache lidos ao Usage do núcleo", steps,
      needSource: {
        "export interface Usage": { name: "read_file", args: { path: "src/core/types.ts" } },
        "return { input, output, costUsd": { name: "read_file", args: { path: "src/core/llm.ts" } },
        "private usageOf": { name: "read_file", args: { path: "src/core/llm.ts" } },
        "const p = this.cfg.demoPricing[call.tier]": { name: "read_file", args: { path: "src/core/llm.ts" } },
      } });
    void statSync; void join;
  }

  // ---------- PRESO: mesma falha repetida (regras de parada) ----------
  {
    const dir = `${SIM}/base-stuck`;
    freshDir(dir); copyDirInto(`${root}/bench/tasks/basic/template`, dir); copyFile(`${root}/bench/tasks/basic/TASK.md`, `${dir}/TASK.md`); copyByExt(`${root}/bench/tasks/basic/reference`, dir, ".mjs");
    // introduz um defeito que o agente "não consegue" consertar
    const f = `${dir}/textkit.mjs`;
    replaceInFile(f, "s.slice(0, maxLength)", "s.slice(0, maxLength + 1)");
    appendText(`${dir}/test/visible.test.mjs`, `test("maxLength", () => assert.equal(slugify("abcdefgh", { maxLength: 5 }), "abcde"));
`);
    const steps: Step[] = [read("TASK.md", "Leio a tarefa.")];
    for (let i = 0; i < 14; i++) {
      steps.push({ say: `Tentativa ${i + 1}: ajusto um comentário e tento de novo.`, tool: { name: "edit_file", args: { path: "textkit.mjs", old: i === 0 ? "export function slugify" : `// tentativa ${i}\nexport function slugify`, new: `// tentativa ${i + 1}\nexport function slugify` } } });
      steps.push(bash("node --test test/visible.test.mjs 2>&1", `Rodo os testes (tentativa ${i + 1}).`));
    }
    out.push({ name: "stuck", title: "Preso: a mesma falha se repete (29 passos)", workspace: dir, task: "corrigir o teste maxLength", steps, needSource: {}, stuck: true });
  }
  return out;
}

/** Garante que todo fato exigido existe na especificação (senão o experimento seria trivial ou inválido). */
export function assertNeedsExist(root: string, scs: Scenario[]): void {
  const specs: Record<string, string> = { medium: rd(`${root}/bench/tasks/medium/TASK.md`), basic: rd(`${root}/bench/tasks/basic/TASK.md`) };
  for (const sc of scs) {
    const spec = specs[sc.name];
    if (!spec) continue;
    for (const st of sc.steps) for (const n of st.needs ?? []) if (!spec.includes(n)) throw new Error(`fato "${n}" não está na especificação de ${sc.name}`);
  }
}
