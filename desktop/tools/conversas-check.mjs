// Verifica no app de verdade as conversas fora de projeto (docs/API.md, "Conversas"): a tela de boas-vindas, os três tipos de conversa e a ponte das pastas.
//   ARMES_OFFSCREEN=1 node tools/conversas-check.mjs     (modo demo: nunca gasta API)
// A janela do sistema que escolhe a pasta não é aberta aqui: ela espera um clique.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "conversas", size: [1360, 860] });
try {
  await app.page.waitForSelector("#ini-q", { timeout: 20000 });
  ok(await app.page.evaluate(() => location.hash) === "#/inicio", "abrir o app mostra as boas-vindas");
  await sleep(2500);
  ok((await app.page.$$(".ini-fila__b")).length === 5, "os cinco agentes na fila");
  await app.shot("inicio");
  const dir = join(app.userData, "pasta-solta"); mkdirSync(dir); writeFileSync(join(dir, "nota.txt"), "nota");
  const r = await app.page.evaluate(async (dir) => {
    const w = (ms) => new Promise((f) => setTimeout(f, ms)), P = window.armesDesktop.pasta, out = {};
    out.arquivo = await P.abrir(dir + "\\nota.txt"); out.relativo = await P.abrir("."); out.sumiu = await P.abrir(dir + "\\nada");
    const vai = async (d, t) => {
      location.hash = "#/inicio/novo"; await w(700); ArmesInicio.usar(d);
      const q = document.querySelector("#ini-q"); q.value = t; q.dispatchEvent(new Event("input")); document.querySelector("#ini-f").requestSubmit(); await w(700);
      const s = document.querySelector("dialog.dlg [data-acao=confiar]"); if (s) s.click();
      for (let i = 0; i < 60 && !/\/chat$/.test(location.hash); i++) await w(100);
      await w(500); const e = document.querySelector("#ini-err"); return [location.hash.slice(0, 6), e && !e.hidden ? e.textContent : ""];
    };
    const pj = ArmesConversas.projetos()[0];
    out.projeto = await vai({ t: "projeto", id: pj.id }, "Outra conversa"); out.pasta = await vai({ t: "pasta", dir }, "Ler as notas"); out.chat = await vai({ t: "chat" }, "Só uma dúvida");
    out.lista = AppData.projects.map((p) => [p.tipo, !!p.pai, p.pastaNome]);
    return out;
  }, dir);
  ok(!r.arquivo.ok && !r.relativo.ok && !r.sumiu.ok, "abrir pasta recusa arquivo, caminho relativo e pasta que não existe");
  for (const t of ["projeto", "pasta", "chat"]) ok(r[t][0] === "#/p/c-" && !r[t][1], "conversa nova: " + t, r[t]);
  ok(r.lista.length === 4, "quatro itens na lista", r.lista);
  await app.shot("chat");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
