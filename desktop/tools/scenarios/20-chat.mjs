// Chat global e visão de chat: abas (resumo, bancada, diagrama, arquivo), árvore de arquivos, conversa com a IA mockada
// (resposta escrita aos poucos, pergunta com opções, diagrama), chat longo (220 mensagens) e chat flutuante no whiteboard
// (abrir/fechar por botão e tecla C, abrir/fechar rápido, troca Chat ⇄ Whiteboard no meio de uma resposta).
// Termina repetindo o ciclo inteiro para medir vazamento (heap, nós do DOM, timers, rAF, assinaturas do AppData).
import { sleep } from "../harness.mjs";
export const name = "chat";

const idle = (app, ms = 12000) => app.page.waitForFunction(() => !document.querySelector(".gc-typing, .gc-live"), { timeout: ms, polling: 80 }).catch(() => {});
async function say(app, text) {
  const p = app.page;
  await p.click(".gchat textarea"); await p.keyboard.type(text, { delay: 4 }); await p.keyboard.press("Enter");
  await idle(app); await sleep(250);
}
const click = (app, sel) => app.page.click(sel);

/** visão de chat: Resumo, cartão de etapa, bancada com as 5 sub-abas, árvore, arquivo, diagrama, fechar abas */
async function tour(app) {
  const p = app.page;
  await click(app, '.cv-step[data-s="1"]'); await sleep(350);
  await p.keyboard.press("Escape"); await sleep(300);
  await click(app, '.cv-bsec[data-b="nucleo"]'); await sleep(350);
  await p.focus('[data-sub="plan"]');
  for (let i = 0; i < 5; i++) { await p.keyboard.press("ArrowRight"); await sleep(160); }
  await click(app, '[data-sub="files"]'); await sleep(200);
  await click(app, '[data-file="src/server/server.ts"]'); await sleep(450);          // abre o arquivo e revela na árvore
  for (const path of ["src/core", "src/agent", "src/core", "src/agent"]) { await click(app, `[data-path="${path}"] > .cv-trow`); await sleep(120); }  // abre/fecha pastas, inclusive rápido
  await sleep(300);
  await p.focus('[data-path="src"]');
  for (const k of ["ArrowDown", "ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft", "End", "Home"]) { await p.keyboard.press(k); await sleep(70); }
  await click(app, '[data-tab="d:d-armes-camadas"]'); await sleep(900);                    // diagrama interativo
  await click(app, '[data-tab="d:d-armes-fluxo-uso"]'); await sleep(700);
  await p.focus('[data-tab="d:d-armes-fluxo-uso"]');
  for (const k of ["ArrowLeft", "Home", "End", "ArrowRight"]) { await p.keyboard.press(k); await sleep(120); }
  for (const id of ["d:d-armes-fluxo-uso", "d:d-armes-camadas", "b:nucleo"]) { const x = await p.$(`[data-close="${id}"]`); if (x) { await x.click(); await sleep(60); } }   // fecha várias seguidas
  const f = await p.$('[data-close="f:src/server/server.ts"]'); if (f) await f.click();
  await sleep(450);
  await click(app, '[data-tab="summary"]'); await sleep(250);
}

/** conversa: pergunta pendente da API, arquitetura, mesma arquitetura (reuso), fluxo, plano, resumo, vibe + Confirmar, "+" */
async function conversa(app) {
  const p = app.page;
  // pergunta aberta do projeto (a do Armes importado tem opções): escolhe a primeira visível e confirma, pelo DOM (pode estar fora da rolagem)
  const answer = () => p.evaluate(() => { const vis = (e) => e && e.offsetParent !== null; const o = [...document.querySelectorAll(".gask [data-o]")].find(vis); if (!o) return false; o.click(); const ok = o.closest(".gask").querySelector(".gask__ok"); if (ok) ok.click(); return true; });
  if (await answer()) { await idle(app); await sleep(250); }
  await say(app, "Mostrar a arquitetura");
  await click(app, '[data-tab="summary"]'); await sleep(150);
  await say(app, "arquitetura");                                                     // reutiliza e foca a aba existente
  await say(app, "Mostrar o fluxo");
  await say(app, "plano de execução");
  await say(app, "Resumir o andamento");
  await say(app, "qual a vibe?");
  if (await answer()) { await idle(app); await sleep(250); }   // pergunta com opções, se a resposta trouxer uma
  // Shift+Enter, caixa crescendo e enviar com Enter durante a resposta (deve ser ignorado)
  await p.click(".gchat textarea"); await p.keyboard.type("linha 1");
  await p.keyboard.down("Shift"); await p.keyboard.press("Enter"); await p.keyboard.up("Shift"); await p.keyboard.type("linha 2"); await sleep(150);
  await p.evaluate(() => { const t = document.querySelector(".gchat textarea"); t.value = ""; t.dispatchEvent(new Event("input")); });
  await p.keyboard.type("oi"); await p.keyboard.press("Enter"); await sleep(200); await p.keyboard.type("de novo"); await p.keyboard.press("Enter");
  await idle(app); await sleep(250);
  await p.evaluate(() => { const t = document.querySelector(".gchat textarea"); t.value = ""; t.dispatchEvent(new Event("input")); });
  // chips do quadro como contexto
  await p.evaluate(() => AppData.emit("board-selection", { projectId: "p-armes", items: [{ id: "n1", title: "Nota" }, { id: "n2", title: "Foto" }] }));
  await say(app, "o que acha?");
  await p.evaluate(() => AppData.emit("board-selection", { projectId: "p-armes", items: [] }));
  await p.evaluate(() => { const b = document.querySelector("[data-new]"); if (b) b.click(); }); await sleep(300);                                  // nova conversa: estado vazio
}

/** 220 mensagens: volta à tela, rola para cima e para baixo, envia uma nova */
async function longo(app) {
  const p = app.page;
  await p.evaluate(() => { const m = AppData.get("p-armes").messages; for (let i = 0; i < 220; i++) m.push({ from: i % 2 ? "ai" : "me", t: "Mensagem número " + i + " " + "texto ".repeat(i % 17) }); });
  await app.go("#/p/p-armes/board"); await sleep(400); await app.go("#/p/p-armes/chat"); await sleep(900);
  for (let i = 0; i < 30; i++) { await p.mouse.move(300, 500); await p.mouse.wheel({ deltaY: i % 2 ? 700 : -700 }); await sleep(16); }
  await p.evaluate(() => { const l = document.querySelector(".gc-log"); l.scrollTop = l.scrollHeight; });
  await say(app, "Resumir o andamento");
}

/** whiteboard (já montado): botão do topo, tecla C, abrir/fechar rápido, mensagem com contexto, Esc */
async function flutuante(app) {
  const p = app.page;
  for (let i = 0; i < 4; i++) { await click(app, "#cbtn"); await sleep(450); }
  for (let i = 0; i < 4; i++) { await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("c"); await sleep(420); }   // C só vale fora do campo de texto
  for (let i = 0; i < 6; i++) { await click(app, "#cbtn"); await sleep(60); }         // clique rápido: interrompe a animação
  await sleep(500);
  const isOpen = () => p.evaluate(() => document.querySelector(".gchat").classList.contains("is-open"));
  if (!(await isOpen())) { await click(app, "#cbtn"); await sleep(500); }
  await p.evaluate(() => AppData.emit("board-selection", { projectId: "p-armes", items: [{ id: "n1", title: "Nota" }] }));
  await say(app, "Mostrar a arquitetura");
  await p.keyboard.press("Escape"); await sleep(450);
  if (!(await isOpen())) { await click(app, "#cbtn"); await sleep(450); }
  await p.click(".gchat textarea"); await p.keyboard.type("qual a vibe"); await p.keyboard.press("Enter"); await idle(app); await sleep(250);
}

/** troca Chat ⇄ Whiteboard no meio de uma resposta (inclui montar o quadro): o estado e a resposta sobrevivem */
async function troca(app) {
  const p = app.page;
  await p.click(".gchat textarea"); await p.keyboard.type("Mostrar o fluxo"); await p.keyboard.press("Enter"); await sleep(350);
  await app.go("#/p/p-armes/chat"); await sleep(900);
  await app.go("#/p/p-armes/board"); await sleep(1000);
}

export const __segments = { tour, conversa, longo, flutuante, troca };   // para depurar um trecho isolado

export async function run(app) {
  const p = app.page;
  const segments = [], growth = [];
  await app.go("#/p/p-armes/chat"); await sleep(900);
  segments.push(await app.measure("visão de chat: abas, bancada, árvore", () => tour(app)));
  segments.push(await app.measure("chat global: conversa completa", () => conversa(app)));
  segments.push(await app.measure("chat com 220 mensagens", () => longo(app)));
  await app.go("#/p/p-armes/board"); await sleep(1500);   // o quadro monta fora da medição: aqui se mede só o chat flutuante
  segments.push(await app.measure("chat flutuante no whiteboard", () => flutuante(app)));
  segments.push(await app.measure("troca Chat ⇄ Whiteboard no meio da resposta", () => troca(app)));

  // vazamento: repete o ciclo (chat → mensagem → abas → whiteboard → chat flutuante → casa) e compara heap, nós e pendências
  await p.evaluate(() => {
    const I = (window.__chatLeak = { to: new Set(), raf: new Set(), subs: 0 });
    const st = window.setTimeout, ct = window.clearTimeout, ra = window.requestAnimationFrame, ca = window.cancelAnimationFrame;
    window.setTimeout = (f, ms, ...a) => { const id = st(() => { I.to.delete(id); f(...a); }, ms); I.to.add(id); return id; };
    window.clearTimeout = (id) => { I.to.delete(id); ct(id); };
    window.requestAnimationFrame = (f) => { const id = ra((t) => { I.raf.delete(id); f(t); }); I.raf.add(id); return id; };
    window.cancelAnimationFrame = (id) => { I.raf.delete(id); ca(id); };
    const on = AppData.on; AppData.on = (ev, fn) => { I.subs++; const off = on(ev, fn); let done = false; return () => { if (!done) { done = true; I.subs--; } off(); }; };
  });
  const cycle = async (i) => {
    await app.go("#/p/p-armes/chat"); await sleep(350);
    await p.click(".gchat textarea"); await p.keyboard.type(i % 2 ? "Mostrar o fluxo" : "qual a vibe"); await p.keyboard.press("Enter"); await sleep(500);
    await p.click('[data-tab="summary"]'); await sleep(200); // as abas abertas são lembradas por projeto: volta ao Resumo antes de escolher a bancada
    await p.click('.cv-bsec[data-b="harness"]'); await sleep(250); await p.click('[data-sub="dec"]'); await sleep(150);
    await app.go("#/p/p-armes/board"); await sleep(500);
    await p.keyboard.press("c"); await sleep(300); await p.keyboard.press("c"); await sleep(300);
    await app.go("#/");
    await sleep(700);
  };
  await cycle(0); await app.go("#/"); await sleep(1500);
  const snap = () => p.evaluate(() => ({ to: window.__chatLeak.to.size, raf: window.__chatLeak.raf.size, subs: window.__chatLeak.subs }));
  const before = await snap(), heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
  for (let i = 1; i <= 10; i++) await cycle(i);
  await sleep(1500);
  const after = await snap();
  growth.push({ name: "10 ciclos chat → whiteboard → casa", heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });
  // timers, rAF e assinaturas do AppData que ficaram depois de sair das telas (devem voltar ao valor de antes)
  const extra = (after.to - before.to) + (after.raf - before.raf) + (after.subs - before.subs);
  growth.push({ name: `pendências após sair (timers ${before.to}→${after.to}, rAF ${before.raf}→${after.raf}, assinaturas ${before.subs}→${after.subs})`, heapBefore: 0, heapAfter: extra > 0 ? 999 : 0, nodesBefore: 0, nodesAfter: 0 });
  return { segments, growth };
}
