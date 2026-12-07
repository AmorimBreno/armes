// Casca do app: Projetos (busca, atalhos, passar o mouse, abrir), Novo projeto (4 passos, validações, Voltar, Esc, criação),
// Configurações (tema por setas, confirmações de limpar e restaurar), barra do projeto (nome, uso/custo, Chat ⇄ Whiteboard, tecla C)
// e saltos entre rotas (inclusive inválida e inexistente). Termina repetindo os ciclos para medir vazamento (heap e nós do DOM).
import { sleep } from "../harness.mjs";
export const name = "shell";

const click = (app, sel) => app.page.click(sel);
const press = (app, key) => app.page.keyboard.press(key);
const hash = (app) => app.page.evaluate(() => location.hash);
/** Espera uma condição na página (sem derrubar o cenário: o relatório de erros do console mostra o que faltou). */
const until = (app, fn, arg, ms = 4000) => app.page.waitForFunction(fn, { timeout: ms, polling: 60 }, arg).catch(() => {});
const hardClick = (app, sel) => app.page.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); }, sel);

/** Projetos: foco na busca com "/", filtro, "nada encontrado", Esc limpa, passar o mouse nos cartões, Tab até o cartão */
async function home(app) {
  const p = app.page;
  await app.go("#/"); await sleep(700);
  await press(app, "/"); await sleep(120);
  await p.keyboard.type("lo", { delay: 30 }); await sleep(200);
  await p.keyboard.type("ja", { delay: 30 }); await sleep(250);
  await press(app, "Escape"); await sleep(250);                    // limpa
  await p.keyboard.type("zzzz", { delay: 30 }); await sleep(300);  // nada encontrado
  await press(app, "Escape"); await sleep(250);
  await press(app, "Escape"); await sleep(150);                    // tira o foco da busca
  const cards = await p.$$(".folder");
  for (let r = 0; r < 2; r++) for (const c of cards) { const b = await c.boundingBox(); if (b) { await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await sleep(260); } }
  await p.mouse.move(4, 600, { steps: 4 }); await sleep(200);
  await p.focus("#main"); for (let i = 0; i < 4; i++) { await press(app, "Tab"); await sleep(90); }
  await p.focus("#cfg"); await sleep(120);
  await click(app, "#cfg"); await until(app, () => location.hash === "#/settings"); await sleep(500);
  await click(app, "#back"); await until(app, () => location.hash === "#/"); await sleep(500);
  await click(app, "#new"); await until(app, () => location.hash === "#/new"); await sleep(600);
  await press(app, "Escape"); await until(app, () => location.hash === "#/"); await sleep(400);
}

/** Novo projeto: tipo por clique, Voltar, validações (vazio e duplicado), contadores, Esc, criação e chat aberto sozinho */
async function newProject(app) {
  const p = app.page;
  await app.go("#/new"); await sleep(600);
  await click(app, ".ptype--mobile"); await sleep(700);
  await click(app, "#b1"); await sleep(500);                       // Voltar ao tipo
  await p.focus(".ptype--web input"); await press(app, "Enter"); await sleep(700);   // tipo por teclado
  await press(app, "Enter"); await sleep(350);                     // nome vazio: erro
  await p.keyboard.type("Loja da Ana", { delay: 18 }); await press(app, "Enter"); await sleep(400);   // duplicado
  await p.evaluate(() => { const i = document.querySelector("#pname"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.keyboard.type("Projeto do cenário", { delay: 18 }); await sleep(150);
  await press(app, "Enter"); await sleep(700);                     // resumo
  await click(app, "#psum"); await p.keyboard.type("Um projeto de teste para medir a casca do app.", { delay: 8 }); await sleep(250);
  await click(app, "#b2"); await sleep(500);                       // Voltar ao nome
  await click(app, "#nameform .btn--primary"); await sleep(700);
  await click(app, "#create");                                     // "Criando" e o nascimento da pasta
  await until(app, () => /\/chat$/.test(location.hash), null, 6000); await sleep(1200);
  await press(app, "Escape"); await sleep(200);
}

/** Configurações: tema por setas (claro → escuro → automático → claro), confirmações abertas e canceladas */
async function settings(app) {
  const p = app.page;
  await app.go("#/settings"); await sleep(500);
  await p.focus('#seg [aria-checked="true"]');
  for (const k of ["ArrowRight", "ArrowRight", "ArrowRight", "End", "Home"]) { await press(app, k); await sleep(380); }
  await click(app, '#seg [data-t="light"]'); await sleep(350);
  await click(app, "#clr"); await sleep(250); await press(app, "Escape"); await sleep(250);
  await click(app, "#clr"); await sleep(250); await click(app, "#clr-n"); await sleep(250);
  await click(app, "#rst"); await sleep(250); await press(app, "Escape"); await sleep(250);
  await p.evaluate(() => document.querySelector("#main").scrollTo({ top: 99999 })); await sleep(300);
  await p.evaluate(() => document.querySelector("#main").scrollTo({ top: 0 })); await sleep(300);
}

/** Barra do projeto (visão de chat): popover do nome (ler, editar, cancelar), uso e custo (barras, legenda hover e foco), compactar */
async function projectPops(app) {
  const p = app.page;
  await app.go("#/p/loja/chat"); await sleep(900);
  await click(app, "#p-btn"); await sleep(350);
  await click(app, "#i-edit"); await sleep(300);
  await p.keyboard.type(" 2", { delay: 20 }); await sleep(150);
  await click(app, "#i-cancel"); await sleep(250);
  await press(app, "Escape"); await sleep(300);
  await click(app, "#usage-btn"); await sleep(350);
  for (const k of ["c0", "c1", "c2", "c3", "c4"]) { await p.hover(`#l-ctx li[data-k="${k}"]`).catch(() => {}); await sleep(160); }
  await p.focus('#l-ctx li[data-k="c1"]'); await press(app, "ArrowDown"); await sleep(200);
  await p.mouse.move(700, 500); await sleep(150);
  await press(app, "Escape"); await sleep(300);
  await click(app, "#p-btn"); await sleep(300); await click(app, "#usage-btn"); await sleep(350);   // trocar de popover direto
  await press(app, "Escape"); await sleep(300);
}

/** Chat ⇄ Whiteboard (indicador deslizante), tecla C, botão do chat e voltar. A montagem do whiteboard vem do quadro, não da casca. */
async function projectModes(app) {
  await app.go("#/p/loja/chat"); await sleep(700);
  await click(app, "#m-board"); await until(app, () => /\/board$/.test(location.hash)); await sleep(1500);
  await press(app, "c"); await sleep(600);
  await press(app, "c"); await sleep(600);
  await click(app, "#cbtn"); await sleep(600);
  await click(app, "#cbtn"); await sleep(600);
  await click(app, "#m-chat"); await until(app, () => /\/chat$/.test(location.hash)); await sleep(900);
  await click(app, "#back"); await until(app, () => location.hash === "#/"); await sleep(500);
}

/** Saltos entre todas as rotas, inclusive inválida e de projeto inexistente */
async function hops(app) {
  for (const h of ["#/new", "#/settings", "#/", "#/p/estufa/chat", "#/p/estufa/board", "#/p/diario/chat", "#/nada/aqui", "#/p/nao-existe/chat", "#/p/loja", "#/"]) { await app.go(h); await sleep(380); }
}

export async function run(app) {
  const segments = [], growth = [];
  segments.push(await app.measure("Projetos: busca, mouse, Tab, abrir telas", () => home(app)));
  segments.push(await app.measure("Novo projeto: 4 passos, validações e criação", () => newProject(app)));
  segments.push(await app.measure("Configurações: tema, confirmações", () => settings(app)));
  segments.push(await app.measure("Barra do projeto: popovers do nome e do custo", () => projectPops(app)));
  segments.push(await app.measure("Barra do projeto: Chat ⇄ Whiteboard, C, voltar", () => projectModes(app)));
  segments.push(await app.measure("Saltos entre rotas", () => hops(app)));

  // vazamento 1: o fluxo de Novo projeto sem criar (tipo, Voltar, Esc), repetido
  await app.go("#/"); await sleep(500);
  let heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
  for (let i = 0; i < 12; i++) {
    await app.go("#/new"); await hardClick(app, ".ptype--web");
    await sleep(520); await hardClick(app, "#b1"); await sleep(320); await press(app, "Escape"); await sleep(100);
  }
  await sleep(500);
  growth.push({ name: "12 ciclos de Novo projeto (tipo, Voltar, Esc)", heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });

  // vazamento 2: popovers e Chat ⇄ Whiteboard dentro do projeto, repetidos
  await app.go("#/p/loja/chat"); await sleep(700);
  heapBefore = await app.heapMB(); nodesBefore = await app.nodeCount();
  for (let i = 0; i < 10; i++) {
    await hardClick(app, "#p-btn"); await sleep(140); await press(app, "Escape"); await sleep(120);
    await hardClick(app, "#usage-btn"); await sleep(140); await press(app, "Escape"); await sleep(120);
    await hardClick(app, "#m-board"); await sleep(450); await press(app, "c"); await sleep(250); await press(app, "c"); await sleep(250);
    await hardClick(app, "#m-chat"); await sleep(450);
  }
  await sleep(500);
  growth.push({ name: "10 ciclos de popovers e Chat ⇄ Whiteboard", heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });

  // vazamento 3: volta por todas as telas, repetida
  await app.go("#/"); await sleep(400);
  heapBefore = await app.heapMB(); nodesBefore = await app.nodeCount();
  for (let i = 0; i < 12; i++) for (const h of ["#/new", "#/settings", "#/p/loja/chat", "#/p/loja/board", "#/p/estufa/chat", "#/p/nao-existe", "#/"]) { await app.go(h); await sleep(110); }
  await sleep(500);
  growth.push({ name: "12 voltas por todas as telas", heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });
  return { segments, growth };
}
