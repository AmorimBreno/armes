// HTML criado no chat abre como página de verdade, com o código a um clique, e se atualiza quando é gravado de novo.
//   ARMES_OFFSCREEN=1 node tools/pagina-check.mjs     (modo demo: nunca gasta API)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "pagina", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const FILE = "artefatos/animacoes-ui.html", dir = join(app.userData, "projetos", "armes");
const pagina = (cor, t) => `<!doctype html><html lang="pt-BR"><head><title>Caderno de Animações</title><style>body{margin:0;font:600 40px system-ui;display:grid;place-items:center;height:100vh;background:${cor};color:#fff}</style></head><body><h1 id="t"></h1><script>document.getElementById("t").textContent=${JSON.stringify(t)}</script></body></html>`;
const poe = (cor, t) => { mkdirSync(join(dir, "artefatos"), { recursive: true }); writeFileSync(join(dir, FILE), pagina(cor, t)); };
const aba = () => ev(() => { const t = document.querySelector('.cv-tabs [aria-selected="true"]'), p = [...document.querySelectorAll(".cv-panel")].find((x) => x.getClientRects().length); return { nome: t && t.innerText.trim(), pagina: !!(p && p.querySelector(".afe-pbody iframe")), codigo: !!(p && p.querySelector(".cd-code")), botoes: p ? [...p.querySelectorAll("button")].filter((b) => b.getClientRects().length).map((b) => b.innerText.trim()).filter(Boolean) : [], versao: p && p.querySelector("[data-v]") ? p.querySelector("[data-v]").textContent : "" }; });
const dentro = async () => { for (const f of page.frames()) if (f.url().startsWith("armes-artefato:") && !/about/.test(f.url())) { const t = await f.evaluate(() => document.body && document.body.innerText.trim()).catch(() => ""); if (t) return t; } return ""; };
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(500);
  poe("#2b4acb", "Página um"); await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1500);
  /* a aba que ficou aberta como código, como nas conversas de antes */
  await ev((id, f) => AppData.emit("open-tab", { projectId: id, id: "f:" + f }), ARMES_ID, FILE); await sleep(1200);
  let a = await aba(); ok(a.codigo && a.botoes.includes("Ver página"), "o código tem o botão Ver página", a); await app.shot("codigo");
  await ev(() => [...document.querySelectorAll("[data-page]")].pop().click()); await sleep(1500);
  a = await aba(); ok(a.pagina && a.nome === "Caderno de Animações" && a.botoes.includes("Ver código"), "ele mostra a página de verdade", a); ok(await dentro() === "Página um", "com o script dela rodando", await dentro()); await app.shot("pagina");
  ok(await ev(() => { const h = [...document.querySelectorAll(".afe-phead")].pop(), t = [...h.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().top)); return new Set(t).size === 1 && [...h.querySelectorAll("button")].every((b) => b.title || b.innerText.trim()); }), "as ações da página ficam numa linha só, todas com nome");
  await ev(() => [...document.querySelectorAll("[data-afe-code]")].pop().click()); await sleep(700); a = await aba(); ok(a.codigo && a.nome === "animacoes-ui.html", "Ver código volta ao arquivo", a.nome);
  await ev((id, f) => AppData.core.abrirArquivo(id, f), ARMES_ID, FILE); await sleep(900); ok((await aba()).pagina, "clicar no arquivo abre direto a página");
  /* o chefe grava a página de novo: a aba aberta mostra a nova */
  poe("#0f7a4f", "Página dois");
  await ev((id, f) => { const p = AppData.get(id), c = p._chat || (p._chat = {}); (c.ev || (c.ev = [])).push({ kind: "tool", ts: Date.now(), name: "edit_file", status: "ok", path: f }); AppData.emit("tree", { projectId: id }); }, ARMES_ID, FILE); await sleep(1800);
  a = await aba(); ok(await dentro() === "Página dois" && /versão 2/.test(a.versao), "gravada de novo, a página aberta se atualiza", [await dentro(), a.versao]); await app.shot("atualizada");
  /* fora de artefatos/ o clique mostra o código, com a página à mão */
  writeFileSync(join(dir, "site.html"), pagina("#333", "Site")); await ev((id) => AppData.core.abrirArquivo(id, "site.html"), ARMES_ID); await sleep(1000);
  a = await aba(); ok(a.codigo && a.botoes.includes("Ver página"), "HTML do projeto abre no código, com Ver página", a.nome);
  await ev((id) => AppData.emit("open-tab", { projectId: id, id: "f:README.md" }), ARMES_ID); await sleep(800); ok(!(await aba()).botoes.includes("Ver página"), "outro tipo de arquivo não tem o botão");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("falha").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
