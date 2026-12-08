// Rascunho (whiteboard solto, #/rascunho) com mouse e teclado reais: criar itens, 120 itens por script (pan e zoom), sair e voltar (gravar no disco e abrir de novo),
// apagar com confirmação. No fim, vazamento ao entrar e sair da tela e ao apagar/remontar. Usa a pasta de dados que o perf dá a cada cenário (nada fica para trás).
import { sleep } from "../harness.mjs";
export const name = "rascunho";

export async function run(app) {
  const P = app.page, m = P.mouse, kb = P.keyboard;
  const segments = [], growth = [];
  const ev = (fn, ...a) => P.evaluate(fn, ...a);
  const drag = async (x0, y0, x1, y1, steps = 10) => { await m.move(x0, y0); await m.down(); for (let i = 1; i <= steps; i++) { await m.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); await sleep(6); } await m.up(); };
  const count = () => ev(() => { const r = document.querySelector(".ba-root"); return r && r.__bf ? r.__bf.R.items.length : -1; });
  const open = async () => { await app.go("#/rascunho"); await sleep(900); await app.settle(300); };
  const leave = async () => { await app.go("#/"); await sleep(500); };
  const populate = (n, from = 0) => ev((n, from) => {
    const b = document.querySelector(".ba-root").__bf, R = b.R, kinds = ["note", "text", "page", "note"], cols = Math.ceil(Math.sqrt(n * 1.6)), x0 = -((cols * 260) / 2), y0 = 1400;
    for (let i = 0; i < n; i++) {
      const k = kinds[(i + from) % kinds.length];
      const spec = k === "page" ? { title: "Anotação " + i, doc: { blocks: [{ id: "b" + i, type: "p", html: "Texto da anotação " + i }] } } : null;
      const it = b.newItem(k, spec); it.x = x0 + (i % cols) * 260; it.y = y0 + Math.floor(i / cols) * 300;
      R.items.push(it); R.mount(it, { keep: true });
    }
    R.touch(); R.fit(); R.world.classList.remove("is-fly");
    return R.items.length;
  }, n, from);

  await open();

  segments.push(await app.measure("criar nota, texto, forma e lápis", async () => {
    const spots = await ev(() => { const out = []; for (let y = 160; y < innerHeight - 240; y += 110) for (let x = 140; x < innerWidth - 180; x += 150) { const e = document.elementFromPoint(x, y); if (e && !e.closest(".wc-card, .ws-stack, .bt-obj, .bt-dock, .bf-view, .bf-map, .top, .bf-hint")) out.push([x, y]); } return out; });
    const [a, b, c, d] = [spots[0], spots[Math.floor(spots.length / 3)], spots[Math.floor(spots.length / 2)], spots[spots.length - 1]];
    await kb.press("n"); await m.click(a[0], a[1]); await sleep(300); await kb.type("Comprar sensores", { delay: 0 }); await kb.press("Enter"); await sleep(250);
    await kb.press("t"); await m.click(b[0], b[1]); await sleep(300); await kb.press("Escape"); await sleep(120);
    await kb.press("r"); await sleep(120); await drag(c[0], c[1], c[0] + 120, c[1] + 70, 8); await sleep(150); await kb.press("v");
    await kb.press("p"); for (let k = 0; k < 3; k++) { const y = d[1] - 40 + k * 36; await m.move(d[0] - 80, y); await m.down(); for (let i = 0; i <= 40; i++) await m.move(d[0] - 80 + i * 4, y + Math.sin(i / 4) * 14); await m.up(); await sleep(60); }
    await kb.press("v"); await sleep(300);
  }));

  await populate(120); await sleep(900); await app.settle(300, 2500);
  const n0 = await count();
  segments.push(await app.measure(`${n0} itens: pan com a roda e zoom com Ctrl+roda`, async () => {
    await m.move(1000, 450);
    for (let i = 0; i < 50; i++) { await m.wheel({ deltaX: 90, deltaY: 90 }); await sleep(8); }
    for (let i = 0; i < 50; i++) { await m.wheel({ deltaX: -90, deltaY: -90 }); await sleep(8); }
    await kb.down("Control"); for (let i = 0; i < 40; i++) { await m.wheel({ deltaY: -110 }); await sleep(8); } for (let i = 0; i < 60; i++) { await m.wheel({ deltaY: 110 }); await sleep(8); } await kb.up("Control");
    await sleep(300);
  }));

  segments.push(await app.measure(`${n0} itens: sair e voltar 6x (grava no disco e abre de novo)`, async () => {
    for (let i = 0; i < 6; i++) { await leave(); await open(); }
  }));
  const back = await count();
  if (back < n0) throw new Error(`o rascunho voltou com ${back} itens, tinha ${n0}`);

  segments.push(await app.measure("apagar o rascunho (botão, confirmação, Apagar) e recomeçar", async () => {
    await ev(() => document.querySelector("#dr-btn").click()); await sleep(450);
    await ev(() => document.querySelector("#dr-yes").click()); await sleep(1200); await app.settle(300, 2500);
  }));
  if ((await count()) !== 0) throw new Error("o rascunho não ficou vazio depois de apagar");

  const leak = async (title, times, fn) => {
    await fn(); await sleep(300);
    const heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
    for (let i = 0; i < times; i++) await fn(i);
    await sleep(600);
    growth.push({ name: title, heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });
  };
  await populate(40);
  await leak("rascunho ⇄ início (40 itens) 15x", 15, async () => { await leave(); await open(); });
  await leak("criar 40 itens por script e apagar o rascunho 5x", 5, async () => {
    await populate(40); await sleep(300);
    await ev(() => document.querySelector("#dr-btn").click()); await sleep(350);
    await ev(() => document.querySelector("#dr-yes").click()); await sleep(900);
  });

  await kb.press("Escape"); await sleep(600); await app.settle(300, 3000);
  return { segments, growth };
}
