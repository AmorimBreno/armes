// Verifica a ponte app ↔ núcleo (docs/PONTE-DESKTOP.md) no app de verdade:
//   1) a janela abre e a página tem armesDesktop.core (URL) e armesDesktop.coreToken;
//   2) fetch da página a core + "/api/health" COM o token passa pela CSP e responde 200;
//   3) /api/projects SEM o token (ou com token errado) → 401; outra porta de 127.0.0.1 é barrada pela CSP;
//   4) o EventSource com ?token= abre e sem token é recusado; o estado da chave chegou ao núcleo;
//   5) o núcleo cai → o app reinicia 1 vez (mesma URL); cai de novo → avisa e não insiste;
//   6) fechar o app fecha o núcleo.
//   node tools/core-check.mjs                (ARMES_MODE=demo por padrão: nunca gasta API)
//   ARMES_EXE=dist\Armes-win32-x64\Armes.exe node tools/core-check.mjs   (o executável empacotado)
//   node tools/core-check.mjs --no-crash     (pula o passo 5)
import { spawnSync } from "node:child_process";
import { ARMES_ID, launch, sleep } from "./harness.mjs";

process.env.ARMES_MODE ||= "demo";
const noCrash = process.argv.includes("--no-crash");
let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + (typeof extra === "string" ? extra : JSON.stringify(extra)) : ""}`); if (!cond) bad++; };
const waitLog = async (app, re, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const l = app.mainLog.find((x) => re.test(x)); if (l) return l; await sleep(100); } return null; };
const pidOf = (line) => Number((/pid (\d+)/.exec(line || "") || [])[1]) || 0;
const alive = async (url) => { try { await fetch(url + "/api/health", { signal: AbortSignal.timeout(1500) }); return true; } catch { return false; } };

const app = await launch({ label: "core-check", route: "components/app/app.html#/" });
let coreUrl = null;
try {
  const up = await waitLog(app, /\[núcleo\] no ar em /);
  ok(!!up, "núcleo subiu", up ? up.replace(/^.*\[núcleo\] /, "") : app.mainLog.slice(-8).join(" | "));
  const refused = app.mainLog.filter((l) => /recusou|não consegui repassar/.test(l));
  ok(!refused.length, "o processo principal repassou o estado da chave ao núcleo (DELETE /api/config/key com token, sem Origin)", refused.join(" | ") || undefined);
  const info = await app.page.evaluate(() => ({ core: window.armesDesktop && window.armesDesktop.core, tok: typeof (window.armesDesktop && window.armesDesktop.coreToken), len: ((window.armesDesktop && window.armesDesktop.coreToken) || "").length }));
  coreUrl = info.core;
  ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(info.core || ""), "window.armesDesktop.core", info.core);
  ok(info.tok === "string" && info.len >= 32, "window.armesDesktop.coreToken (string aleatória)", `${info.tok}, ${info.len} caracteres`);

  const r = await app.page.evaluate(async () => {
    const { core, coreToken } = window.armesDesktop;
    const call = async (url, init) => { try { const res = await fetch(url, init); return { status: res.status, body: await res.text() }; } catch (e) { return { error: String(e) }; } };
    const withTok = await call(core + "/api/health", { headers: { "x-armes-token": coreToken } });
    const noTok = await call(core + "/api/projects"); // /api/health fica aberto (só diz se está no ar); o resto exige o token
    const projTok = await call(core + "/api/projects", { headers: { "x-armes-token": coreToken } });
    const badTok = await call(core + "/api/projects", { headers: { "x-armes-token": "errado" } });
    const port = Number(new URL(core).port);
    const other = await call(`http://127.0.0.1:${port === 1 ? 2 : port - 1}/api/health`);
    const es = (u) => new Promise((res) => {
      const s = new EventSource(u);
      const t = setTimeout(() => { s.close(); res("sem resposta em 3 s"); }, 3000);
      s.onopen = () => { clearTimeout(t); s.close(); res("aberto"); };
      s.onerror = () => { clearTimeout(t); s.close(); res("recusado"); };
    });
    // um projeto de teste (pasta de dados temporária do harness; ARMES_MODE=demo) só para ter um fluxo de eventos
    const made = await call(core + "/api/projects", { method: "POST", headers: { "x-armes-token": coreToken, "content-type": "application/json" }, body: JSON.stringify({ name: "ponte", kind: "web" }) });
    const pid = (() => { try { const j = JSON.parse(made.body); return j.id || (j.project && j.project.id); } catch { return null; } })();
    const evUrl = core + "/api/projects/" + encodeURIComponent(pid || "x") + "/events";
    const sse = { projeto: made.status, comToken: await es(evUrl + "?token=" + encodeURIComponent(coreToken)), semToken: await es(evUrl) };
    return { withTok, noTok, projTok, badTok, other, sse };
  });
  ok(r.withTok.status === 200, "fetch da página a /api/health com x-armes-token (sob a CSP)", r.withTok.status ? `${r.withTok.status} ${r.withTok.body.slice(0, 120)}` : r.withTok.error);
  ok(r.projTok.status === 200, "fetch a /api/projects com o token → 200", r.projTok.status ? `${r.projTok.status} ${r.projTok.body.slice(0, 80)}` : r.projTok.error);
  ok(r.noTok.status === 401, "fetch a /api/projects sem token → 401", r.noTok.status ? `${r.noTok.status} ${r.noTok.body.slice(0, 80)}` : r.noTok.error);
  ok(r.badTok.status === 401, "fetch a /api/projects com token errado → 401", r.badTok.status ? `${r.badTok.status}` : r.badTok.error);
  ok(!!r.other.error, "outra porta de 127.0.0.1 barrada pela CSP", r.other.error || r.other.status);
  ok(r.sse.comToken === "aberto" && r.sse.semToken === "recusado", "EventSource: com ?token= abre, sem token é recusado", r.sse);
  // projeto "Armes" importado no perfil de teste: quadro pelo núcleo e imagem da pasta do projeto pela CSP (img-src libera o núcleo)
  const bd = await app.page.evaluate(async (pid) => {
    const { core, coreToken } = window.armesDesktop;
    let board = null; try { board = await (await fetch(core + "/api/projects/" + pid + "/board", { headers: { "x-armes-token": coreToken } })).json(); } catch (e) { board = { error: String(e) }; }
    // 1 pixel, enviado pela mesma rota que o chat usa para imagem colada
    await fetch(core + "/api/projects/" + pid + "/asset", { method: "POST", headers: { "x-armes-token": coreToken, "content-type": "application/json" }, body: JSON.stringify({ nome: "ponto.png", dados: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" }) });
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(0); i.src = core + "/api/projects/" + pid + "/asset?path=referencias%2Fponto.png&token=" + encodeURIComponent(coreToken); });
    return { items: board && board.board ? board.board.items.length : 0, rev: board && board.rev, img };
  }, ARMES_ID);
  ok(bd.items > 0 && bd.rev >= 1, "GET /api/projects/:id/board do projeto importado", bd);
  ok(bd.img > 0, "imagem da pasta do projeto carrega num <img> (rota /asset sob a CSP)", bd.img);
  const cspErr = app.errors.filter((e) => /Content Security Policy/i.test(e));
  ok(cspErr.length > 0 && !cspErr.some((e) => e.includes(coreUrl + "/")), "a CSP só barrou o pedido de propósito (outra porta), nunca o núcleo", cspErr.length + " aviso(s)");

  if (!noCrash && up) {
    const pid1 = pidOf(up);
    spawnSync("taskkill", ["/PID", String(pid1), "/F"], { stdio: "ignore" });
    const re = await waitLog(app, /\[núcleo\] reiniciado em /);
    ok(!!re && re.includes(coreUrl), "núcleo caiu → reiniciou 1 vez na mesma URL", re ? re.replace(/^.*\[núcleo\] /, "") : app.mainLog.slice(-6).join(" | "));
    const again = await app.page.evaluate(async () => { const { core, coreToken } = window.armesDesktop; try { return (await fetch(core + "/api/health", { headers: { "x-armes-token": coreToken } })).status; } catch (e) { return String(e); } });
    ok(again === 200, "a página segue falando com o núcleo reiniciado (mesmo token)", again);
    const pid2 = pidOf(re);
    const evp = app.page.evaluate(() => new Promise((res) => { const off = window.armesDesktop.onCoreStatus((s) => { off(); res(s); }); setTimeout(() => res("sem aviso"), 8000); }));
    await sleep(200);
    spawnSync("taskkill", ["/PID", String(pid2), "/F"], { stdio: "ignore" });
    const ev = await evp;
    ok(ev && ev.state === "down", "caiu de novo → a página recebe o aviso { state: 'down' } e o app não insiste", ev);
  }
} catch (e) {
  bad++; console.log("  !! exceção:", e.stack || e);
} finally {
  await app.closeGraceful().catch(() => app.close());
}
if (coreUrl && noCrash) { await sleep(800); ok(!(await alive(coreUrl)), "fechar o app fecha o núcleo"); }
console.log(bad ? `\n${bad} problema(s) na ponte com o núcleo` : "\nPonte com o núcleo ok.");
process.exit(bad ? 1 : 0);
