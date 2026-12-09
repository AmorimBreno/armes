// Núcleo do whiteboard (board-app.js) dentro do app final, com mouse e teclado reais:
// ferramentas, criação e edição de itens, seleção, mover, redimensionar, setas, duplicar, copiar/colar, apagar, desfazer/refazer,
// lápis e borracha, blob de propriedades, pastas (baralho e entrar/sair), diagrama (modal), pan e zoom (roda, mão, Espaço, teclas, minimapa),
// 150 e 300 itens (pan, zoom, laço, baralho, Ctrl+A, copiar/colar) e a volta pelo chat (serialize/restore).
// No fim, vazamento ao repetir: criar/apagar itens, modal do diagrama, blob e link, pastas, pan/zoom e Chat⇄Quadro.
import { sleep } from "../harness.mjs";
export const name = "whiteboard";

export async function run(app) {
  const P = app.page, m = P.mouse, kb = P.keyboard;
  const segments = [], growth = [];
  const ev = (fn, ...a) => P.evaluate(fn, ...a);
  const mod = async (key, shift) => { await kb.down("Control"); if (shift) await kb.down("Shift"); await kb.press(key); if (shift) await kb.up("Shift"); await kb.up("Control"); };
  // arrasto cadenciado: um evento a cada ~6 ms, como um mouse de verdade (o Chrome junta os eventos por quadro; o "steps" do puppeteer chega em rajada e mede a rajada, não o app)
  const drag = async (x0, y0, x1, y1, steps = 10) => {
    await m.move(x0, y0); await m.down();
    for (let i = 1; i <= steps; i++) { await m.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); await sleep(6); }
    await m.up();
  };
  const st = () => ev(() => { const b = document.querySelector(".ba-root").__bf, R = b.R; return { items: R.items.length, folders: R.folders.length, objs: R.objs.length, sel: R.selected().length, z: R.z, u: b.hist.u.length }; });
  const centerOf = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, w: r.width, h: r.height }; }, sel);
  const click = async (sel, o) => { const c = await centerOf(sel); if (!c) throw new Error("sem elemento " + sel); await m.click(c.x, c.y, o); return c; };
  /** pontos de tela livres (sem item, pasta, traço, barra ou chat sob o ponto e à volta dele) */
  const free = (k = 1, size = 150) => ev((k, size) => {
    const out = [], W = innerWidth, H = innerHeight, half = size / 2;
    const bad = (x, y) => { for (const dx of [-half, 0, half]) for (const dy of [-half, 0, half]) { const e = document.elementFromPoint(x + dx, y + dy); if (!e) return true; if (e.closest(".wc-card, .ws-stack, .bt-obj, .bt-dock, .bf-sa, .gchat, .bf-view, .bf-map, .bf-crumbs, .bt-lf, .bf-handle, .dge-modal, .bt-menu")) return true; } return false; };
    for (let y = 130; y < H - 220 && out.length < k; y += 70) for (let x = 110; x < W - 150 && out.length < k; x += 70) if (!bad(x, y) && out.every(([a, b]) => Math.hypot(a - x, b - y) > size)) out.push([x, y]);
    return out;
  }, k, size);
  /** centros de tela dos itens visíveis (fora das barras), do tipo pedido */
  const visible = (kinds, n = 6) => ev((kinds, n) => {
    const R = document.querySelector(".ba-root").__bf.R, out = [];
    R.items.forEach((it, i) => {
      if (!it.el || (kinds && kinds.indexOf(it.kind) < 0)) return;
      const r = it.el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x > 80 && x < innerWidth - 80 && y > 110 && y < innerHeight - 190 && r.width > 20) { const e = document.elementFromPoint(x, y); if (e && e.closest(".wc-card") === it.el) out.push({ i, x, y, w: r.width, h: r.height }); }
    });
    return out.slice(0, n);
  }, kinds || null, n);
  const populate = (n, from = 0, yOff = 0) => ev((n, from, yOff) => {
    const b = document.querySelector(".ba-root").__bf, R = b.R, kinds = ["note", "doc", "photo", "text", "copy", "page"], cols = Math.ceil(Math.sqrt(n * 1.6)), x0 = -((cols * 260) / 2), y0 = 1400 + yOff;
    for (let i = 0; i < n; i++) {
      const k = kinds[(i + from) % kinds.length];
      const spec = k === "page" ? { title: "Anotação " + i, doc: { blocks: [{ id: "b" + i, type: "p", html: "Texto da anotação " + i }, { id: "c" + i, type: "p", html: "Mais uma linha " + i }] } } : null;
      const it = b.newItem(k, spec); it.x = x0 + (i % cols) * 260; it.y = y0 + Math.floor(i / cols) * 300;
      R.items.push(it); R.mount(it, { keep: true });
    }
    R.touch(); R.fit(); R.world.classList.remove("is-fly");
    return R.items.length;
  }, n, from, yOff);
  const settleBoard = async (ms = 500) => { await sleep(ms); await app.settle(200, 2500); };
  const noteTypes = (t) => kb.type(t, { delay: 0 });

  await app.go("#/p/p-armes/board"); await sleep(1400); await app.settle(300);
  await m.click(1000, 520); await kb.press("c"); await sleep(700);   // fecha o chat flutuante: o quadro ocupa a tela
  await click('[data-z="reset"]'); await settleBoard(700);

  // ───────── 1. criar e editar ─────────
  segments.push(await app.measure("criar post-it, texto, forma, lápis e borracha", async () => {
    let [a, b, c, d] = await free(4, 170);
    await kb.press("n"); await m.click(a[0], a[1]); await sleep(300);
    await noteTypes("Comprar sensores"); await kb.press("Enter"); await sleep(250);
    await kb.press("t"); await m.click(b[0], b[1]); await sleep(300); await noteTypes("Texto livre no quadro"); await kb.press("Enter"); await sleep(250);
    await kb.press("Escape"); await sleep(120);
    // forma: elipse pelo blob de propriedades, depois um retângulo arrastado
    await kb.press("r"); await sleep(120);
    await click('.bt-pb[data-prop="shape"]'); await sleep(600);
    await click('.bt-pane[data-pane="shape"] .bt-op[data-value="ellipse"]'); await sleep(120);
    await click('.bt-pb[data-prop="shape"]'); await sleep(600);
    await drag(c[0] - 60, c[1] - 40, c[0] + 60, c[1] + 40, 8); await sleep(150);
    await kb.press("v");
    // lápis: três traços; borracha cruza dois
    await kb.press("p");
    for (let k = 0; k < 3; k++) { const y = d[1] - 60 + k * 50; await m.move(d[0] - 90, y); await m.down(); for (let i = 0; i <= 40; i++) await m.move(d[0] - 90 + i * 4.5, y + Math.sin(i / 4) * 18); await m.up(); await sleep(60); }
    await kb.press("e"); await drag(d[0] - 100, d[1] - 40, d[0] + 100, d[1] + 20, 24); await sleep(150);
    await kb.press("v"); await sleep(200);
    for (let i = 0; i < 4; i++) { await mod("z"); await sleep(60); }
    for (let i = 0; i < 4; i++) { await mod("z", true); await sleep(60); }
  }));

  // ───────── 2. selecionar, mover, redimensionar, setas, duplicar, copiar/colar, apagar ─────────
  segments.push(await app.measure("selecionar, mover, redimensionar, setas, duplicar, copiar, colar, apagar", async () => {
    const pick = async (v) => { await kb.press("Escape"); await sleep(60); await m.click(v.x, v.y); await sleep(160); };
    let v = (await visible(["note", "doc", "photo"], 3));
    for (const t of v) { await pick(t); }
    // mover (arrasto), desfazer, refazer
    v = (await visible(["note", "doc", "photo"], 1))[0]; await pick(v);
    await drag(v.x, v.y, v.x + 140, v.y + 60, 14); await sleep(200);
    await mod("z"); await sleep(120); await mod("z", true); await sleep(120);
    // redimensionar pela alça
    v = (await visible(["note", "doc", "photo"], 1))[0]; await pick(v);
    const hd = await centerOf('[data-id="handle"]');
    if (hd) { await drag(hd.x, hd.y, hd.x + 70, hd.y, 8); await sleep(200); await mod("z"); await sleep(150); }
    // setas
    await kb.press("Escape"); v = (await visible(["note", "doc", "photo"], 1))[0]; await pick(v);
    for (let i = 0; i < 6; i++) await kb.press("ArrowRight"); await sleep(150); await mod("z"); await sleep(120);
    // duplicar, copiar, colar, apagar
    await mod("d"); await sleep(400); await mod("z"); await sleep(300); await mod("z", true); await sleep(300);
    await mod("c"); await sleep(100); await mod("v"); await sleep(400); await mod("v"); await sleep(400);
    await kb.press("Delete"); await sleep(400); await mod("z"); await sleep(300);
    await kb.press("Delete"); await sleep(400); await mod("z"); await sleep(300);
    // laço sobre uma área livre cheia de itens: seleciona vários e move todos
    await kb.press("Escape"); await sleep(100);
    await drag(140, 140, 1500, 780, 20); await sleep(250);
    await kb.press("Escape"); await sleep(150);
  }));

  // ───────── 3. blob de propriedades e campo de link ─────────
  segments.push(await app.measure("blob de propriedades e campo de link (12x)", async () => {
    const v = (await visible(["note"], 1))[0]; if (v) { await m.click(v.x, v.y); await sleep(250); }
    for (let i = 0; i < 12; i++) { await click('.bt-pb[data-prop="color"]'); await sleep(120); if (i % 3 === 2) { await sleep(600); } }
    await sleep(700);
    const open = await ev(() => document.querySelector('.bt-pb[data-prop="color"]').getAttribute("aria-expanded") === "true");
    if (open) { await click('.bt-pb[data-prop="color"]'); await sleep(600); }
    for (let i = 0; i < 6; i++) { await click('[data-act="link"]'); await sleep(450); await kb.press("Escape"); await sleep(450); }
    await kb.press("Escape"); await sleep(150);
  }));

  // ───────── 4. pastas (baralho, entrar e sair) ─────────
  segments.push(await app.measure("pastas: criar, arrastar para dentro, abrir, voltar", async () => {
    await kb.press("Escape"); await sleep(100);
    const before = await st();
    await click('[data-act="folder"]'); await sleep(900);
    // arrasta um item para a pasta nova (a pasta nasce no centro da vista)
    const f = await ev(() => { const R = document.querySelector(".ba-root").__bf.R, g = R.folders[R.folders.length - 1]; if (!g || !g.el) return null; const r = g.el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const v = (await visible(["note", "doc", "photo", "text"], 2));
    if (f && v.length) { await drag(v[0].x, v[0].y, f.x, f.y, 24); await sleep(900); }
    // dois itens juntos (baralho)
    const w = (await visible(["note", "doc", "photo", "text"], 3));
    if (f && w.length >= 2) {
      await m.click(w[0].x, w[0].y); await sleep(120); await kb.down("Shift"); await m.click(w[1].x, w[1].y); await kb.up("Shift"); await sleep(200);
      const w0 = (await visible(["note", "doc", "photo", "text"], 3))[0];
      if (w0) { await drag(w0.x, w0.y, f.x, f.y, 26); await sleep(900); }
    }
    // abrir a pasta (leque), entrar e voltar
    await kb.press("Escape"); await sleep(100);
    for (let i = 0; i < 3; i++) {
      const g = await ev(() => { const R = document.querySelector(".ba-root").__bf.R, h = R.folders[R.folders.length - 1]; if (!h || !h.el) return null; const r = h.el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (!g) break;
      await m.click(g.x, g.y); await sleep(700);
      await kb.press("Escape"); await sleep(500);
      await m.click(g.x, g.y, { clickCount: 2 }); await sleep(800);
      await kb.press("Escape"); await sleep(700);
    }
    await mod("z"); await sleep(300); await mod("z", true); await sleep(300);
    void before;
  }));

  // ───────── 5. diagrama: peça, modal, foco ─────────
  segments.push(await app.measure("diagrama: criar peça, abrir o modal e fechar (6x)", async () => {
    await kb.press("Escape"); await sleep(100);
    await ev(() => AppData.addDiagram("p-armes", "harness", { title: "Fluxo do Pix", kind: "flow" })); await sleep(1500);
    for (let i = 0; i < 6; i++) {
      await ev(() => AppData.emit("open-diagram", { projectId: "p-armes", diagramId: "d-armes-camadas" })); await sleep(900);
      await kb.press("Enter"); await sleep(900);
      await kb.press("Escape"); await sleep(600);
      const tl = await ev(() => { const R = document.querySelector(".ba-root").__bf.R, it = R.items.find((q) => q.spec.diagramId === "d-armes-camadas"); if (!it || !it.el) return null; const r = it.el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 + 30 }; });
      if (tl && i % 2) { await m.click(tl.x, tl.y, { clickCount: 2 }); await sleep(900); await kb.press("Escape"); await sleep(600); }
    }
    await kb.press("Escape"); await sleep(150);
  }));

  // ───────── 6. câmera no quadro pequeno ─────────
  segments.push(await app.measure("pan e zoom: roda, mão, Espaço, teclas, botões, minimapa", async () => {
    await kb.press("Escape"); await sleep(100);
    const [a] = await free(1, 100); const x = a ? a[0] : 1000, y = a ? a[1] : 400;
    await m.move(x, y);
    for (let i = 0; i < 30; i++) { await m.wheel({ deltaX: 40, deltaY: 60 }); await sleep(8); }
    for (let i = 0; i < 30; i++) { await m.wheel({ deltaX: -40, deltaY: -60 }); await sleep(8); }
    await kb.down("Control"); for (let i = 0; i < 40; i++) { await m.wheel({ deltaY: -90 }); await sleep(8); } for (let i = 0; i < 40; i++) { await m.wheel({ deltaY: 90 }); await sleep(8); } await kb.up("Control");
    await sleep(250);
    await kb.press("h"); await drag(x, y, x + 300, y + 120, 30); await drag(x + 300, y + 120, x - 100, y - 20, 30); await kb.press("v"); await sleep(200);
    await kb.down("Space"); await drag(x, y, x + 200, y + 100, 20); await kb.up("Space"); await sleep(200);
    for (const k of ["=", "=", "-", "-", "1", "0"]) { await kb.press(k); await sleep(380); }
    await click('[data-z="in"]'); await sleep(350); await click('[data-z="out"]'); await sleep(350); await click('[data-z="fit"]'); await sleep(450); await click('[data-z="reset"]'); await sleep(450);
    const map = await centerOf('[data-id="map"]');
    if (map) { await m.click(map.l + 20, map.t + 20); await sleep(200); await drag(map.l + 20, map.t + 20, map.l + 120, map.t + 60, 12); await sleep(250); }
    await click('[data-z="fit"]'); await sleep(500);
  }));

  // ───────── 7. 150 itens (esforço) e depois 300 (restaurar, pan, vazamentos) ─────────
  const total = await populate(150); await settleBoard(900);
  const nBefore = await st();

  segments.push(await app.measure(`${nBefore.items} itens: pan com a roda e com a mão`, async () => {
    await click('[data-z="reset"]'); await sleep(500);
    await m.move(1000, 450);
    for (let i = 0; i < 80; i++) { await m.wheel({ deltaX: 90, deltaY: 90 }); await sleep(8); }
    for (let i = 0; i < 80; i++) { await m.wheel({ deltaX: -90, deltaY: -90 }); await sleep(8); }
    await kb.press("h"); await drag(1000, 450, 500, 250, 60); await drag(500, 250, 1300, 650, 60); await kb.press("v"); await sleep(250);
  }));

  segments.push(await app.measure(`${nBefore.items} itens: zoom com Ctrl+roda, teclas e ajuste`, async () => {
    await m.move(1000, 450);
    await kb.down("Control");
    for (let i = 0; i < 70; i++) { await m.wheel({ deltaY: -110 }); await sleep(8); }
    for (let i = 0; i < 110; i++) { await m.wheel({ deltaY: 110 }); await sleep(8); }
    for (let i = 0; i < 50; i++) { await m.wheel({ deltaY: -110 }); await sleep(8); }
    await kb.up("Control"); await sleep(300);
    for (const k of ["1", "0", "=", "-", "1"]) { await kb.press(k); await sleep(420); }
    await click('[data-z="fit"]'); await sleep(500);
  }));

  segments.push(await app.measure(`${nBefore.items} itens: arrastar um item no zoom de ajuste e no de 100%`, async () => {
    for (const reset of [false, true]) {
      if (reset) { await kb.press("0"); await sleep(600); } else { await click('[data-z="fit"]'); await sleep(600); }
      for (let r = 0; r < 4; r++) {
        const v = (await visible(null, 40))[r * 5 % 20]; if (!v) continue;
        await kb.press("Escape"); await sleep(40);
        await drag(v.x, v.y, v.x + 90, v.y + 50, 30); await sleep(120);
        await mod("z"); await sleep(120);
      }
    }
    await click('[data-z="fit"]'); await sleep(500);
  }));

  segments.push(await app.measure(`${nBefore.items} itens: laço, baralho, Ctrl+A, copiar e colar`, async () => {
    await click('[data-z="fit"]'); await sleep(600);
    // laço sobre um terço do quadro e arrasto do baralho
    await drag(160, 170, 760, 640, 24); await sleep(300);
    const sel1 = await st();
    const v = (await ev(() => { const R = document.querySelector(".ba-root").__bf.R, out = []; R.items.forEach((it) => { if (it.el && it.el.classList.contains("is-selected")) { const r = it.el.getBoundingClientRect(); out.push({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); } }); return out; }))[0];
    if (v && sel1.sel > 1) { await drag(v.x, v.y, v.x + 320, v.y + 90, 40); await sleep(900); await mod("z"); await sleep(500); }
    await kb.press("Escape"); await sleep(100);
    await mod("a"); await sleep(400); await kb.press("Escape"); await sleep(300);
    await drag(160, 170, 560, 420, 20); await sleep(300);
    await mod("c"); await sleep(100); await mod("v"); await sleep(900);
    await mod("z"); await sleep(600); await mod("z", true); await sleep(600);
    await kb.press("Delete"); await sleep(700); await mod("z"); await sleep(600);
    await kb.press("Escape"); await sleep(200);
  }));

  // sair para o chat e voltar: serializa e remonta tudo (a troca que o chat mediu em ~100 ms)
  segments.push(await app.measure(`${nBefore.items} itens: voltar do chat ao quadro (restaurar) 6x`, async () => {
    for (let i = 0; i < 6; i++) { await app.go("#/p/p-armes/chat"); await sleep(500); await app.go("#/p/p-armes/board"); await sleep(900); }
  }));
  const back = await st();
  if (back.items < nBefore.items) throw new Error(`o quadro voltou com ${back.items} itens, tinha ${nBefore.items}`);

  await populate(150, 3, 2600); await settleBoard(900);
  const n300 = await st();
  segments.push(await app.measure(`${n300.items} itens: pan com a roda, item arrastado, desfazer`, async () => {
    await click('[data-z="reset"]'); await sleep(500); await m.move(1000, 450);
    for (let i = 0; i < 60; i++) { await m.wheel({ deltaX: 90, deltaY: 90 }); await sleep(8); }
    for (let i = 0; i < 60; i++) { await m.wheel({ deltaX: -90, deltaY: -90 }); await sleep(8); }
    const v = (await visible(null, 20))[3]; if (v) { await kb.press("Escape"); await drag(v.x, v.y, v.x + 120, v.y + 60, 30); await sleep(150); await mod("z"); await sleep(150); }
    await click('[data-z="fit"]'); await sleep(600);
  }));
  segments.push(await app.measure(`${n300.items} itens: voltar do chat ao quadro (restaurar) 6x`, async () => {
    for (let i = 0; i < 6; i++) { await app.go("#/p/p-armes/chat"); await sleep(500); await app.go("#/p/p-armes/board"); await sleep(900); }
  }));
  const back2 = await st();
  if (back2.items < n300.items) throw new Error(`o quadro voltou com ${back2.items} itens, tinha ${n300.items}`);

  // ───────── vazamentos ─────────
  await app.go("#/p/p-armes/board"); await sleep(900); await click('[data-z="fit"]'); await sleep(600);
  const leak = async (title, times, fn) => {
    await fn(); await sleep(300);                       // aquece (caches e estilos entram uma vez)
    const heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
    for (let i = 0; i < times; i++) await fn(i);
    await sleep(600);
    growth.push({ name: title, heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });
  };

  await leak("criar e apagar ~100 itens (colar 20 e apagar, 5x)", 5, async () => {
    await kb.press("Escape"); await sleep(40);
    await drag(160, 170, 520, 380, 14); await sleep(200);
    await mod("c"); await sleep(60);
    for (let i = 0; i < 1; i++) { await mod("v"); await sleep(500); }
    await kb.press("Delete"); await sleep(500);
  });
  await leak("modal do diagrama aberto e fechado 30x", 30, async () => {
    await kb.press("Escape"); await sleep(40);
    await ev(() => AppData.emit("open-diagram", { projectId: "p-armes", diagramId: "d-armes-camadas" })); await sleep(350);
    await kb.press("Enter"); await sleep(450); await kb.press("Escape"); await sleep(300);
  });
  await leak("blob, campo de link e ferramentas 30x", 30, async () => {
    await kb.press("Escape"); await sleep(30);
    await kb.press("r"); await click('.bt-pb[data-prop="shape"]'); await sleep(420); await click('.bt-pb[data-prop="shape"]'); await sleep(420);
    await click('[data-act="link"]'); await sleep(350); await kb.press("Escape"); await sleep(350);
    await kb.press("v");
  });
  await leak("pasta aberta (leque) e fechada 20x", 20, async () => {
    const g = await ev(() => { const R = document.querySelector(".ba-root").__bf.R, h = R.folders[0]; if (!h || !h.el) return null; const r = h.el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (!g) return; await kb.press("Escape"); await m.click(g.x, g.y); await sleep(500); await kb.press("Escape"); await sleep(350);
  });
  await leak("pan e zoom (roda e teclas) 30x", 30, async () => {
    await m.move(1000, 450); await kb.down("Control"); for (let i = 0; i < 6; i++) await m.wheel({ deltaY: -120 }); for (let i = 0; i < 6; i++) await m.wheel({ deltaY: 120 }); await kb.up("Control");
    for (let i = 0; i < 6; i++) await m.wheel({ deltaX: 80, deltaY: 80 }); await kb.press("1"); await sleep(380);
  });
  await leak("chat ⇄ quadro (restaurar 300 itens) 10x", 10, async () => {
    await app.go("#/p/p-armes/chat"); await sleep(300); await app.go("#/p/p-armes/board"); await sleep(500);
  });

  // estado final de repouso: quadro inteiro à vista, nada selecionado, ferramenta Selecionar
  await kb.press("Escape"); await click('[data-z="fit"]'); await sleep(900); await app.settle(300, 3000);
  void total;
  return { segments, growth };
}
