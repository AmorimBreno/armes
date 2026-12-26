// Verifica no app de verdade o modal das configurações e o chat do quadro como balão de fala do chefe, com mouse e teclado do sistema.
//   ARMES_OFFSCREEN=1 node tools/config-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "config", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const clica = async (sel) => { const h = await page.waitForSelector(sel, { visible: true, timeout: 8000 }); const b = await h.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const aberto = () => ev(() => !!document.querySelector(".cfg"));
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(1500);
  ok(await ev(() => !document.querySelector("#open-folder, .of-card") && !/Enter envia/.test(document.body.innerText)), "boas-vindas sem o formulário de pasta e sem a dica do Enter");
  await app.shot("inicio");

  await app.go(`#/p/${ARMES_ID}/board`); await page.waitForSelector(".gchat--floating.is-open"); await sleep(1500);
  const b = await ev(() => {
    const g = document.querySelector(".gchat--floating"), c = document.querySelector("#cbtn").getBoundingClientRect(), r = g.getBoundingClientRect(), p = getComputedStyle(g, "::before");
    return { dentro: g.querySelectorAll(".gc-blob, .ce-from__face, [data-hello], .ab").length, fora: document.querySelector("#cbtn-art").childElementCount, ponta: Math.abs(r.left + parseFloat(p.left) + parseFloat(p.width) / 2 - (c.left + c.width / 2)), vao: Math.round(r.top + parseFloat(p.top) - c.bottom) };
  });
  ok(b.dentro === 0 && b.fora > 0, "um blob só do chefe, o de fora", b); ok(b.ponta < 1.5 && b.vao >= 0 && b.vao <= 14, "a ponta do balão fica embaixo do blob", b);
  await app.shot("balao");
  await clica("#cbtn"); await sleep(120); await app.shot("balao-fechando"); await sleep(500);
  ok(await ev(() => getComputedStyle(document.querySelector(".gchat--floating")).visibility === "hidden"), "clicar no blob fecha o balão");
  await clica("#cbtn"); await sleep(600);
  ok(await ev(() => document.querySelector(".gchat--floating").classList.contains("is-open") && document.activeElement.matches(".gchat--floating [data-input]")), "clicar de novo abre e foca a mensagem");

  await ev(() => { window.__chat = document.querySelector(".gchat--floating"); const i = window.__chat.querySelector("[data-input]"); i.value = "rascunho da mensagem"; });
  await clica('.sb a[href="#/settings"]'); await sleep(500);
  ok(await aberto() && await ev(() => document.activeElement.id === "st-tab-aparencia"), "abre em Aparência, com o foco no menu");
  ok(await ev(() => window.__chat.isConnected && document.querySelector("#screen").inert && !!document.querySelector('.sb [aria-current="page"]')), "o quadro segue montado e marcado na barra");
  const paginas = await ev(() => [...document.querySelectorAll("#st-tabs [role=tab]")].map((x) => x.dataset.tab)); ok(paginas.length >= 7, "páginas do menu", paginas);
  const altura = await ev(() => document.querySelector(".cfg__card").offsetHeight);
  for (const id of paginas) {
    await clica("#st-tab-" + id); await sleep(450);
    const s = await ev((id) => { const c = document.querySelector(".cfg__corpo"); return { hash: location.hash, sel: document.querySelector("#st-tabs [aria-selected=true]").dataset.tab, t: document.querySelector("#cfg-t").innerText, cheio: c.innerText.trim().length > 10, lado: c.scrollWidth - c.clientWidth, h: document.querySelector(".cfg__card").offsetHeight }; }, id);
    ok(s.sel === id && (s.hash === "#/settings/" + id || (id === paginas[0] && s.hash === "#/settings")) && s.cheio && s.lado <= 0 && s.h === altura, "página " + id, s); await app.shot("pg-" + id);
  }
  await page.keyboard.press("Home"); await sleep(200); await page.keyboard.press("ArrowDown"); await sleep(200);
  ok(await ev((p) => document.activeElement.id === "st-tab-" + p, paginas[1]), "setas andam no menu");
  for (const k of ["g", "c", "Delete"]) await page.keyboard.press(k); await sleep(300);
  ok(await aberto() && await ev(() => !document.querySelector("#gp.is-open") && window.__chat.classList.contains("is-open")), "os atalhos da tela de baixo esperam");
  await page.keyboard.press("Escape"); await sleep(300);
  ok(!(await aberto()) && await ev((id) => location.hash === `#/p/${id}/board` && document.querySelector(".gchat--floating") === window.__chat && window.__chat.querySelector("[data-input]").value === "rascunho da mensagem" && !document.querySelector("#screen").inert, ARMES_ID), "Esc fecha e a tela de baixo está como estava");
  ok(await ev(() => document.activeElement.matches('.sb a[href="#/settings"]')), "o foco volta para o item da barra");
  await clica('.sb a[href="#/settings"]'); await sleep(400); await page.mouse.click(1340, 500); await sleep(300); ok(!(await aberto()), "clicar fora fecha");
  await app.go("#/settings/modelos?limite"); await sleep(900); ok(await ev(() => document.activeElement.matches('[data-k="lim-m"]')), "“Mudar o limite” cai no campo"); await app.shot("limite");
  await clica(".cfg__x"); await sleep(300); ok(!(await aberto()), "o X fecha");
  await app.go("#/settings/geral"); await sleep(400); ok(await ev(() => document.querySelector("#cfg-t").innerText === "Aparência"), "endereço antigo cai na primeira página");
  await ev(() => location.reload()); await page.waitForSelector(".cfg", { timeout: 20000 }); await sleep(1200);
  ok(await ev(() => !!document.querySelector("#ini-q")), "recarregar com as configurações abertas põe as boas-vindas embaixo");
  await clica('#seg [data-t="light"]'); await sleep(400); await app.shot("claro"); await page.keyboard.press("Escape"); await sleep(300); ok(await ev(() => location.hash === "#/inicio"), "e fechar leva a elas");
  await app.go(`#/p/${ARMES_ID}/board`); await sleep(1500); await app.shot("balao-claro");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
