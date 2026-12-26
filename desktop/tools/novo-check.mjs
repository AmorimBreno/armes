// Arquivo → Novo projeto (Ctrl+N): clica no item de verdade do menu do Electron e confere que as boas-vindas abrem em "Projeto novo".
//   ARMES_OFFSCREEN=1 node tools/novo-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const porta = 9400 + (process.pid % 400);
const app = await launch({ label: "novo", size: [1360, 860], extraArgs: [`--inspect=127.0.0.1:${porta}`] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
/** roda um código no processo principal do Electron (inspetor do Node) */
async function principal(codigo) {
  const [alvo] = await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json(), ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; });
  const r = await new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: codigo, returnByValue: true, includeCommandLineAPI: true } })); });
  ws.close(); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception)); return r.result.result.value;
}
const ctrlN = async () => { const a = await principal(`(() => { const i = process.mainModule.require("electron").Menu.getApplicationMenu().items.flatMap((m) => m.submenu.items).find((i) => i.label === "Novo projeto"); i.click(); return i.accelerator; })()`); await sleep(900); return a; };
const tela = () => ev(() => ({ hash: location.hash, onde: document.querySelector("[data-onde]")?.innerText.trim(), texto: document.querySelector("#ini-q")?.value, foco: document.activeElement?.id, modal: !!document.querySelector(".cfg"), aba: document.querySelector('.sb [data-sb="codigo"]').getAttribute("aria-pressed") }));
const novo = (t) => t.onde === "Projeto novo" && t.foco === "ini-q" && !t.modal && t.aba === "true";
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(800);
  await app.go(`#/p/${ARMES_ID}/chat`); await sleep(900);
  const atalho = await ctrlN(); let t = await tela(); ok(atalho === "CmdOrCtrl+N" && novo(t), "de um projeto, Ctrl+N abre as boas-vindas em Projeto novo", t); await app.shot("boas-vindas");
  await ev((id) => ArmesInicio.usar({ t: "projeto", id }), ARMES_ID); await page.type("#ini-q", "uma loja de plantas"); ok((await tela()).onde === "Armes", "destino trocado para um projeto");
  await ctrlN(); t = await tela(); ok(novo(t) && t.texto === "uma loja de plantas", "já nas boas-vindas, volta para Projeto novo e guarda o que foi escrito", t);
  await ev((id) => ArmesInicio.usar({ t: "projeto", id }), ARMES_ID); await app.go("#/settings"); await sleep(600); await ctrlN(); t = await tela(); ok(novo(t) && t.texto === "uma loja de plantas", "com as configurações abertas, fecha e abre as boas-vindas", t);
  await app.go("#/inicio"); await sleep(600); await page.type("#ini-q", "oi"); await ev((id) => ArmesInicio.usar({ t: "projeto", id }), ARMES_ID); await ctrlN(); t = await tela(); ok(novo(t) && t.texto === "oi", "o mesmo a partir de Nova conversa", t);
  await app.go("#/inicio/chat"); await sleep(600); await ctrlN(); t = await tela(); ok(novo(t), "da aba Chat, vai para Projeto novo", t);
  await app.go("#/new"); await sleep(600); ok(await ev(() => /não existe/.test(document.querySelector("#main").innerText) && !document.querySelector(".nw")), "o endereço antigo não abre mais a tela");
  await app.go("#/inicio/novo"); await sleep(600); await page.type("#ini-q", "Crie um jardim de bolso"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => /\/chat$/.test(location.hash), { timeout: 15000 }); await sleep(900); ok(await ev(() => /Jardim de bolso/.test(document.querySelector("#p-name").innerText)), "enviar cria o projeto e abre o chat");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
