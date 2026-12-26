/**
 * Abre a interface do app num navegador comum, ligada a um núcleo em modo demo (US$ 0), para conferir telas.
 *
 *   npx tsx scripts/demo-navegador.ts [porta]     depois abra http://127.0.0.1:<porta>/ (vai para a tela do app)
 *
 * Sobe o núcleo (modo demo, pasta de dados temporária) numa porta interna e serve design/catalogo nesta porta,
 * repassando /api e /events ao núcleo. A página recebe `window.armesDesktop.core` = esta mesma origem.
 *
 * ARMES_DEMO_GASTO_MES=29.9   abre com este gasto simulado no mês, para ver o limite chegar
 * ARMES_DEMO_DADOS=<pasta>    guarda os dados ali e não os apaga: parar e abrir de novo é fechar e reabrir o app
 * ARMES_DEMO_RITMO=0          sem a espera do texto simulado (padrão 90 tokens por segundo)
 */
import http from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { ROOT } from "../src/core/config.js";
import { startServer } from "../src/server/server.js";

const porta = Number(process.argv[2]) || 5190;
const vivo = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};
const apagar = (dir: string) => {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // arquivo ainda preso: a próxima execução apaga
  }
};
// no Windows, processo encerrado à força não roda nada ao sair: a pasta leva o pid, e a próxima execução apaga as de quem já morreu
for (const nome of readdirSync(tmpdir())) {
  const pid = /^armes-demo-navegador-(\d+)-/.exec(nome)?.[1];
  if (pid && !vivo(Number(pid))) apagar(join(tmpdir(), nome));
}
const guardados = process.env.ARMES_DEMO_DADOS ? resolve(process.env.ARMES_DEMO_DADOS) : undefined;
if (guardados) mkdirSync(guardados, { recursive: true });
const dados = guardados ?? mkdtempSync(join(tmpdir(), `armes-demo-navegador-${process.pid}-`));
const core = await startServer({ port: 0, dbPath: join(dados, "armes.db"), mode: "demo", projectsDir: join(dados, "projetos"), dataDir: dados, modoPadrao: "conversa" });
const gasto = Number(process.env.ARMES_DEMO_GASTO_MES ?? 0) - core.mes.uso().gastoUsd;
if (gasto > 0) core.mes.registrar({ usd: gasto, agente: "demo", modelo: "demo" });
const raiz = resolve(ROOT, "design/catalogo");
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon" };

http
  .createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname.startsWith("/api/") || url.pathname === "/events") {
      const p = http.request({ host: "127.0.0.1", port: core.port, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${core.port}`, origin: `http://127.0.0.1:${core.port}` } }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      });
      p.on("error", () => res.writeHead(502).end());
      req.pipe(p);
      return;
    }
    if (url.pathname === "/") return void res.writeHead(302, { location: "/components/app/app.html" }).end();
    const rel = decodeURIComponent(url.pathname);
    const file = join(raiz, normalize(rel));
    if (!file.startsWith(raiz) || !existsSync(file) || statSync(file).isDirectory()) return void res.writeHead(404).end("não encontrado");
    let buf: Buffer | string = readFileSync(file);
    if (file.endsWith("app.html")) buf = buf.toString("utf8").replace("<head>", `<head><script>window.armesDesktop = { core: location.origin };</script>`);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(buf);
  })
  .listen(porta, "127.0.0.1", () => console.log(`interface em http://127.0.0.1:${porta}/ (núcleo demo na porta ${core.port}, dados em ${dados})`));

let saindo = false;
for (const sinal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const)
  process.on(sinal, () => {
    if (saindo) return;
    saindo = true;
    void Promise.race([core.close().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]).then(() => {
      if (!guardados) apagar(dados);
      process.exit(0);
    });
  });
