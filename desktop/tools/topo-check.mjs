// Topo e painel da direita: todo controle da faixa com a mesma altura e no mesmo eixo, nada por cima do cartão, e o painel aberto
// encolhe o cartão do chat em vez de cobri-lo.
//   ARMES_OFFSCREEN=1 node tools/topo-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "topo", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const mede = () => ev(() => {
  const V = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== "hidden" && +c.opacity > 0.1 && !e.closest("[hidden], .pop, .cv-addmenu"); };
  const nome = (e) => (e.id || e.className.split(" ")[0]) + "";
  const l = [...document.querySelectorAll(".sb-tabs, .sb-ib[data-sb], .sb-open, .pj-name, .pj-mode, .pj-panel, .top .fpill, .dr-id, .wc__b, .cv-tabsbar .cv-tab, .cv-tabsbar .cv-hide")].filter(V);
  const cx = l.map((e) => { const r = e.getBoundingClientRect(); return { n: nome(e), h: Math.round(r.height), c: +(r.top + r.height / 2).toFixed(1), l: r.left, r: r.right }; }).sort((a, b) => a.l - b.l);
  const cartao = [...document.querySelectorAll(".ini, .errscr, .pbody--board, .cv-col--chat")].filter(V)[0], cr = cartao.getBoundingClientRect();
  const cruza = cx.filter((a, i) => i && a.l < cx[i - 1].r - 0.5).map((a) => a.n);
  return { alturas: [...new Set(cx.map((x) => x.h))], eixos: [...new Set(cx.map((x) => x.c))], cruza, n: cx.length, nomes: cx.map((x) => x.n).join(" "), topo: Math.round(cr.top), esq: Math.round(cr.left), dir: Math.round(innerWidth - cr.right), base: Math.round(innerHeight - cr.bottom), fundo: getComputedStyle(cartao).backgroundColor };
});
const confere = async (nome) => { const m = await mede(); ok(m.alturas.length === 1 && m.eixos.length === 1 && !m.cruza.length, `${nome}: mesma altura, mesmo eixo e nada encostado`, m); ok(m.topo === 48 && m.base === 8, `${nome}: o conteúdo começa embaixo da faixa`); return m; };
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(1200); await confere("boas-vindas"); await app.shot("inicio");
  await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1300); const a = await confere("chat"); ok(a.dir === 8, "chat na largura toda"); await app.shot("chat");
  await ev(() => document.querySelector("#panel-btn").click()); await sleep(700); const b = await confere("chat com painel"); await app.shot("painel");
  const p = await ev(() => { const s = document.querySelector(".cv-col--side"), c = document.querySelector(".cv-col--chat").getBoundingClientRect(), r = s.getBoundingClientRect(), n = document.querySelector(".pj-mode").getBoundingClientRect(); return { vao: Math.round(r.left - c.right), fundo: getComputedStyle(s).backgroundColor, meio: Math.round(Math.abs((n.left + n.right) / 2 - (c.left + c.right) / 2)) }; });
  ok(b.dir > 400 && p.vao >= 0 && p.vao <= 12 && p.fundo === "rgba(0, 0, 0, 0)" && p.meio <= 40, "o painel empurra o cartão do chat e fica no fundo da barra lateral", p);
  await ev(() => document.querySelector("[data-sb=recolher]").click()); await sleep(600); const c = await confere("barra recolhida"); ok(c.esq === 8, "sem a barra, o cartão vai até a borda"); await app.shot("recolhida");
  await ev(() => { document.documentElement.setAttribute("data-theme", "dark"); }); await sleep(400); await app.shot("escuro"); await ev(() => document.querySelector(".sb-open").click()); await sleep(400);
  await app.go(`#/p/${ARMES_ID}/board`); await sleep(1800); const q = await confere("whiteboard"); await app.shot("quadro-escuro");
  await ev(() => { document.documentElement.setAttribute("data-theme", "light"); }); await sleep(500); await app.shot("quadro");
  ok((await ev(() => getComputedStyle(document.querySelector(".bf-win")).backgroundColor)) === "rgb(255, 255, 255)", "whiteboard com o mesmo branco do chat", q.fundo);
  if (await ev(() => document.querySelector("#cbtn").getAttribute("aria-pressed") !== "true")) await ev(() => document.querySelector("#cbtn").click());
  await sleep(700); await app.shot("quadro-chat");
  await app.go("#/rascunho"); await sleep(1200); await confere("rascunho"); await app.shot("rascunho");
  await page.setViewport({ width: 900, height: 700 }); await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1200); await confere("janela estreita"); await app.shot("estreita");
  await ev(() => document.querySelector("#panel-btn").click()); await sleep(600); await app.shot("estreita-painel");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("falha").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
