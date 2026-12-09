// Itens do quadro, pilhas de pasta e editor de documentos (NotionEditor + NotionFormat) dentro do app final.
// Tudo com mouse e teclado reais: abrir a anotação com 260 blocos, digitar, Enter/Backspace em rajada, formatar,
// rolar, desfazer, menu "/", arrastar cartões, abrir o leque da pasta. No fim, vazamento ao repetir editor e pasta 30 vezes.
import { sleep } from "../harness.mjs";
export const name = "items-editor";

export async function run(app) {
  const P = app.page, kb = P.keyboard;
  const segments = [], growth = [];
  const mod = async (key, shift) => { await kb.down("Control"); if (shift) await kb.down("Shift"); await kb.press(key); if (shift) await kb.up("Shift"); await kb.up("Control"); };
  const shiftArrows = async (n, key = "ArrowRight") => { await kb.down("Shift"); for (let i = 0; i < n; i++) await kb.press(key); await kb.up("Shift"); };

  await app.go("#/p/p-armes/board"); await sleep(1200); await app.settle();

  // ───────── prepara: a anotação do quadro recebe um documento de 260 blocos ─────────
  const nBlocks = await P.evaluate(() => {
    const it = document.querySelector(".ba-root").__bf.R.items.find((i) => i.kind === "page");
    let n = 0; const B = (type, html, x) => Object.assign({ id: "perf" + (n++), type, html }, x || {});
    const lorem = "O editor guarda o documento como uma lista de blocos e refaz só o que mudou ";
    const blocks = [B("h1", "Documento grande de teste")];
    for (let i = 0; i < 259; i++) {
      const k = i % 13;
      if (k === 0) blocks.push(B("h2", "Seção " + (i / 13 + 1)));
      else if (k === 1) blocks.push(B("p", lorem + "<b>negrito</b>, <i>itálico</i>, <code>código</code> e um <a href=\"https://example.com\">link</a>. " + lorem));
      else if (k === 2) blocks.push(B("ul", "Item de lista " + i));
      else if (k === 3) blocks.push(B("ul", "Outro item " + i, { indent: 1 }));
      else if (k === 4) blocks.push(B("ol", "Passo numerado " + i));
      else if (k === 5) blocks.push(B("ol", "Segundo passo " + i));
      else if (k === 6) blocks.push(B("todo", "Tarefa " + i, { checked: i % 2 === 0 }));
      else if (k === 7) blocks.push(B("quote", "Citação curta número " + i));
      else if (k === 8) blocks.push(B("callout", "Chamada com <span data-c=\"blue\">cor</span> " + i, { color: "bg-yellow" }));
      else if (k === 9) blocks.push(B("p", "Texto simples " + i + " " + lorem));
      else if (k === 10) blocks.push(B("code", "const x" + i + " = " + i + ";\nreturn x" + i + ";", { lang: "js" }));
      else if (k === 11) blocks.push(B("divider", ""));
      else blocks.push(B("p", "Fim do bloco " + i));
    }
    it.spec.doc = { blocks };
    WCards.pageFill(it.el, it.spec);
    return blocks.length;
  });
  const pageCard = async () => (await P.$(".wc-page")).boundingBox();
  const openPage = async () => { const b = await pageCard(); await P.mouse.click(b.x + b.width / 2, b.y + 60, { clickCount: 2 }); await sleep(450); };
  const closePage = async () => { await kb.press("Escape"); await sleep(30); await kb.press("Escape"); await sleep(450); };
  const focusBlock = (i, where = "end") => P.evaluate(([i, where]) => {
    const ts = document.querySelectorAll(".bf-pg .ne-t"); const t = ts[Math.min(i, ts.length - 1)];
    t.scrollIntoView({ block: "center" }); t.focus();
    const r = document.createRange(); r.selectNodeContents(t); r.collapse(where === "start"); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, [i, where]);

  segments.push(await app.measure(`abrir anotação com ${nBlocks} blocos`, async () => { await openPage(); await app.settle(300); }));
  await P.evaluate(() => document.querySelector(".bf-pg .ne-t").blur());

  segments.push(await app.measure("digitar 300 caracteres no meio do documento", async () => {
    await focusBlock(120); await sleep(120);
    await kb.type("Digitando rápido no meio de um documento muito grande para ver se o editor acompanha o teclado sem engasgar. ".repeat(3).slice(0, 300), { delay: 0 });
    await sleep(300);
  }));

  // 25ms entre teclas = tecla segurada (repetição do teclado ~40/s): mais rápido que isso nenhuma pessoa consegue
  segments.push(await app.measure("Enter e Backspace segurados (40x + 60x)", async () => {
    await focusBlock(130);
    for (let i = 0; i < 40; i++) { await kb.press("Enter"); await sleep(25); if (i % 4 === 0) await kb.type("novo bloco"); }
    for (let i = 0; i < 60; i++) { await kb.press("Backspace"); await sleep(25); }
    await sleep(300);
  }));

  segments.push(await app.measure("selecionar e formatar (negrito, itálico, desfazer) 15x", async () => {
    await focusBlock(131, "start");
    for (let i = 0; i < 15; i++) {
      await shiftArrows(6); await sleep(30); await mod("b"); await mod("i"); await sleep(40);
      await kb.press("ArrowRight"); await kb.press("ArrowLeft");
      await mod("z"); await mod("z"); await kb.press("ArrowDown");
    }
    await sleep(300);
  }));

  segments.push(await app.measure("rolar o documento (80 passos da roda)", async () => {
    const b = await (await P.$(".bf-pg__body")).boundingBox();
    await P.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    for (let i = 0; i < 40; i++) { await P.mouse.wheel({ deltaY: 220 }); await sleep(8); }
    for (let i = 0; i < 40; i++) { await P.mouse.wheel({ deltaY: -220 }); await sleep(8); }
    await sleep(200);
  }));

  segments.push(await app.measure("desfazer e refazer 40x", async () => {
    await focusBlock(60);
    for (let i = 0; i < 20; i++) { await mod("z"); await sleep(25); }
    for (let i = 0; i < 20; i++) { await mod("z", true); await sleep(25); }
    await sleep(300);
  }));

  segments.push(await app.measure("menu / com filtro (12 aberturas)", async () => {
    await focusBlock(70);
    for (let i = 0; i < 12; i++) {
      await kb.press("Enter"); await sleep(40); await kb.type("/", { delay: 25 }); await sleep(60);
      await kb.type("tit", { delay: 25 }); await kb.press("ArrowDown"); await sleep(25); await kb.press("ArrowUp"); await sleep(40);
      await kb.press("Escape"); await sleep(30);
      for (let k = 0; k < 5; k++) { await kb.press("Backspace"); await sleep(25); }
    }
    await sleep(200);
  }));

  await closePage();

  // ───────── cartões no quadro: arrastar e dar zoom ─────────
  await P.mouse.click(381, 162); await sleep(500);   // fecha o chat flutuante para liberar a vista
  await app.settle();
  segments.push(await app.measure("arrastar 3 cartões em arcos (180 passos)", async () => {
    for (const kind of ["note", "photo", "doc"]) {
      const b = await P.evaluate((kind) => { const it = document.querySelector(".ba-root").__bf.R.items.find((i) => i.kind === kind); const r = it.el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 24 }; }, kind);
      await P.mouse.move(b.x, b.y); await P.mouse.down();
      for (let i = 1; i <= 60; i++) await P.mouse.move(b.x + Math.sin(i / 9) * 140, b.y + i * 3, { steps: 1 });
      await P.mouse.up(); await sleep(150);
    }
  }));
  // (zoom e pan do quadro são do núcleo do canvas e ficam no cenário dele; aqui só se enquadra tudo de novo)
  await P.evaluate(() => document.querySelector(".ba-root").__bf.R.fit()); await sleep(700); await app.settle();

  // ───────── pilha de pasta: abre e fecha o leque ─────────
  const stackBox = async () => { const b = await (await P.$(".ws-stack:not(.ws-ghost)")).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  segments.push(await app.measure("abrir e fechar o leque da pasta 10x", async () => {
    for (let i = 0; i < 10; i++) {
      const s = await stackBox(); await P.mouse.move(s.x, s.y); await P.mouse.down(); await P.mouse.up(); await sleep(650);
      await kb.press("Escape"); await sleep(600);
    }
  }));

  // ───────── vazamento: 30 aberturas do editor e 30 da pasta ─────────
  await P.evaluate(() => { const it = document.querySelector(".ba-root").__bf.R.items.find((i) => i.kind === "page"); it.spec.doc = NotionEditor.sampleDoc(); WCards.pageFill(it.el, it.spec); return true; });
  await app.settle(300);
  await openPage(); await closePage();   // aquecimento: a primeira seleção do cartão cria a barra de seleção do quadro (uma vez só)
  const heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
  for (let i = 0; i < 30; i++) {
    await openPage();
    await P.evaluate(() => { const ts = document.querySelectorAll(".bf-pg .ne-t"); ts[ts.length - 1].focus(); });
    await kb.type("x"); await kb.press("Backspace");
    await closePage();
  }
  await sleep(500);
  growth.push({ name: "30x abrir/fechar o editor de documento", heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });

  const heap2 = await app.heapMB(), nodes2 = await app.nodeCount();
  for (let i = 0; i < 30; i++) {
    const s = await stackBox(); await P.mouse.click(s.x, s.y); await sleep(380);
    await kb.press("Escape"); await sleep(380);
  }
  await sleep(500);
  growth.push({ name: "30x abrir/fechar a pasta (leque)", heapBefore: heap2, heapAfter: await app.heapMB(), nodesBefore: nodes2, nodesAfter: await app.nodeCount() });

  // repouso (informativo) com o chat fechado: aqui rodam as miniaturas animadas de diagrama, que não são desta área
  const idleRoot = await app.idle(3);
  console.log(`  (info) repouso no quadro raiz com o chat fechado: CPU ${idleRoot.cpuPct}% (renderizador ${idleRoot.rendererCpuPct}%, gpu ${idleRoot.gpuCpuPct}%)`);
  // entra na pasta pelo botão "Abrir como whiteboard" e volta (o leque, o fantasma e a entrada não podem deixar nada para trás)
  const s = await stackBox(); await P.mouse.click(s.x, s.y); await sleep(700);
  const btn = await P.$(".ws-actions .btn"); if (btn) { const bb = await btn.boundingBox(); await P.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); }
  await sleep(900); await app.settle(400);
  const idleIn = await app.idle(3);
  console.log(`  (info) repouso dentro da pasta: CPU ${idleIn.cpuPct}% (renderizador ${idleIn.rendererCpuPct}%, gpu ${idleIn.gpuCpuPct}%)`);
  await P.click("[aria-label^=Voltar], .bf-back"); await sleep(900);
  // termina como começou (chat flutuante aberto): é o estado em que perf.mjs mede o repouso
  await P.mouse.click(38, 90); await sleep(900); await app.settle(400);
  return { segments, growth };
}
