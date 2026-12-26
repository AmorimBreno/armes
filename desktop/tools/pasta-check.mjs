// Verifica no app de verdade a pergunta "conversa ou projeto" depois de escolher uma pasta (conversas.js, destinoDaPasta).
//   ARMES_OFFSCREEN=1 node tools/pasta-check.mjs     (modo demo: nunca gasta API)
// A janela do sistema não é aberta: a escolha dela é trocada pelo caminho de uma pasta de teste. O resto é o caminho de verdade.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "pasta", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const clica = async (sel) => { const h = await page.waitForSelector(sel, { visible: true, timeout: 8000 }); const b = await h.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(350); };
const pasta = (n) => { const d = join(app.userData, n); mkdirSync(d); writeFileSync(join(d, "index.js"), "console.log(1)\n"); writeFileSync(join(d, "package.json"), `{"name":"${n}"}`); return d; };
/** abre "Onde", escolhe a pasta e devolve o que a pergunta diz */
async function escolhe(dir) {
  await app.go("#/inicio/novo"); await page.waitForSelector("[data-onde]"); await sleep(700);
  await ev((d) => { ArmesConversas.escolherPasta = async () => d; }, dir);
  await clica("[data-onde]");
  await ev(() => [...document.querySelectorAll(".cm [role^=menuitem]")].find((x) => /Escolher uma pasta/.test(x.innerText)).click());
  await page.waitForSelector("dialog.dlg [data-acao=projeto]", { timeout: 5000 });
  return ev(() => document.querySelector("dialog.dlg").innerText);
}
async function manda(texto, confia) {
  await clica("#ini-q"); await page.keyboard.type(texto); await page.keyboard.press("Enter");
  const s = await page.waitForSelector("dialog.dlg [data-acao=confiar]", { timeout: 2500 }).catch(() => null);
  if (s) await clica(`dialog.dlg [data-acao=${confia}]`);
  await page.waitForFunction(() => /\/chat$/.test(location.hash), { timeout: 12000 }); await sleep(2500);
  return ev(() => { const id = decodeURIComponent(location.hash.split("/")[2]), p = AppData.get(id); return { id, nome: p.name, tipo: p.tipo, confia: p.pastaConfiavel, pai: p.pai, aberto: p.messages.filter((m) => m.ask && !m.ask.picked).length, eu: p.messages.filter((m) => m.from === "me").length, resp: p.messages.some((m) => m.from !== "me" && !m.system && !m.ask) }; });
}
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(800);
  const A = pasta("loja-antiga"), B = pasta("so-notas"), C = pasta("so-ler");

  let t = await escolhe(A); ok(/Conversa:/.test(t) && /Projeto:/.test(t) && /\.gitignore/.test(t), "pergunta conversa ou projeto e diz o que o projeto cria"); await app.shot("pergunta");
  await page.keyboard.press("Escape"); await sleep(300); ok(await ev(() => /Projeto novo/.test(document.querySelector("[data-onde]").innerText)), "Esc desiste e nada muda");
  await escolhe(A); await clica("dialog.dlg [data-acao=projeto]");
  ok(await ev(() => /loja-antiga · projeto/.test(document.querySelector("[data-onde]").innerText)) && !existsSync(join(A, ".armes")), "a caixa mostra o projeto, e a pasta só muda ao enviar"); await app.shot("caixa");
  let r = await manda("Explique este código", "confiar");
  ok(r.id.startsWith("p-") && r.nome === "loja-antiga" && r.confia && r.aberto === 0 && r.eu === 1 && r.resp, "virou projeto confiado e a mensagem foi respondida", r); await app.shot("projeto");
  ok(existsSync(join(A, "plano", "projeto.md")) && /\.armes/.test(readFileSync(join(A, ".gitignore"), "utf8")) && !existsSync(join(A, "README.md")), "criou só o que a pergunta disse");
  await app.go(`#/p/${r.id}/board`); await sleep(1200); ok(await ev(() => !!document.querySelector("#cbtn:not([hidden])")), "tem whiteboard");

  const pj = r.id; t = await escolhe(A); ok(/já é do projeto “loja-antiga”/.test(t), "pasta que já é projeto: a pergunta avisa");
  await clica("dialog.dlg [data-acao=projeto]"); r = await manda("Segunda conversa", "confiar"); ok(r.pai === pj, "a conversa nova entra no projeto que existe", r);

  await escolhe(B); await clica("dialog.dlg [data-acao=conversa]"); r = await manda("Resuma as notas", "confiar");
  ok(r.id.startsWith("c-") && r.tipo === "pasta" && r.eu === 1 && !existsSync(join(B, "plano")), "Conversa segue como era", r);

  await escolhe(C); await clica("dialog.dlg [data-acao=projeto]"); r = await manda("O que tem aqui?", "ler");
  ok(r.id.startsWith("p-") && r.confia === false && r.aberto === 0 && r.eu === 1 && !existsSync(join(C, "plano")), "projeto só leitura, sem perguntar da confiança de novo", r); await app.shot("so-ler");

  await ev((id) => AppData.core.archive(id), pj); await sleep(500); t = await escolhe(A); ok(/está arquivado/.test(t), "projeto arquivado: a pergunta avisa");
  await clica("dialog.dlg [data-acao=projeto]"); await sleep(600); ok(await ev((id) => !AppData.get(id).archived && /loja-antiga/.test(document.querySelector("[data-onde]").innerText), pj), "e ele volta");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("erro").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
