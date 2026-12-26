// Barra lateral: congela a animação de recolher e de mostrar em alguns instantes, para ver e medir quadro a quadro.
//   ARMES_OFFSCREEN=1 node tools/barra-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "barra", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
/** põe as transições da moldura no instante `ms` e devolve onde cada peça está */
const quadro = (ms) => ev((ms) => {
  document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.matches(".sb, .screen, .sb-open")).forEach((a) => { a.pause(); a.currentTime = ms; });
  const r = (s) => document.querySelector(s).getBoundingClientRect(), o = (s) => +(+getComputedStyle(document.querySelector(s)).opacity).toFixed(2), A = document.querySelector(".sb-open");
  return { ms, cartao: Math.round(r("#screen").left), barra: Math.round(r(".sb").right), barraOp: o(".sb"), botao: getComputedStyle(A).display === "none" || getComputedStyle(A).visibility === "hidden" ? 0 : o(".sb-open") };
}, ms);
const solta = () => ev(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }));
async function mede(nome, faz) {
  await faz(); const l = [];
  for (const ms of [0, 40, 80, 140, 220, 290]) { l.push(await quadro(ms)); await app.shot(`${nome}-${ms}`); }
  await solta(); await sleep(400); console.log("  " + nome + " " + l.map((x) => Object.values(x).join("/")).join("  ")); return l;
}
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(2500); await app.shot("inicio");
  const c = await ev(() => { const s = document.querySelector("#screen").getBoundingClientRect(), t = document.querySelector(".ini__t").getBoundingClientRect(), b = document.querySelector(".ini__box").getBoundingClientRect(); return { acima: Math.round(t.top - s.top), abaixo: Math.round(s.bottom - b.bottom), link: /plataformas/.test(document.querySelector(".ini").innerText) }; });
  ok(Math.abs(c.acima - c.abaixo) <= 12 && !c.link, "boas-vindas no meio e sem o link de nome e plataformas", c);
  await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1500);
  const f = await mede("fecha", () => ev(() => document.querySelector('[data-sb="recolher"]').click()));
  ok(f.every((x) => x.barraOp < 0.05 || Math.abs(x.barra - x.cartao) <= 1), "a barra e o cartão andam juntos ao fechar");
  ok(f.every((x) => !(x.botao > 0.3 && x.barraOp > 0.3)), "o botão de mostrar não aparece por cima da barra");
  const fim = await quadro(9999); ok(fim.cartao === 52 && fim.barraOp === 0 && fim.botao === 1, "fechada: some a barra e fica o botão", fim); await app.shot("fechada");
  ok(await ev(() => document.querySelector(".sb").inert && getComputedStyle(document.querySelector(".sb")).visibility === "hidden"), "fechada, a barra não recebe foco nem clique");
  await page.mouse.move(600, 400); await page.mouse.move(3, 400); await sleep(900); const p = await quadro(9999); ok(p.barra === 264 && p.barraOp === 1 && p.cartao === 52, "o canto esquerdo mostra a barra por cima", p); await app.shot("espiada");
  await page.mouse.move(700, 400, { steps: 4 }); await sleep(1000); ok((await quadro(9999)).barraOp === 0, "sair dela esconde de novo");
  const a = await mede("abre", () => ev(() => document.querySelector(".sb-open").click()));
  ok(a.every((x) => x.barraOp < 0.05 || Math.abs(x.barra - x.cartao) <= 1), "andam juntos ao abrir");
  /* o ritmo de verdade, com o mouse, no chat e no quadro */
  for (const v of ["chat", "board"]) {
    await app.go(`#/p/${ARMES_ID}/${v}`); await sleep(1200);
    const r = await ev(async () => { const l = []; let t0 = performance.now(), vai = true; (function q(t) { l.push(t); if (vai) requestAnimationFrame(q); })(t0); document.querySelector('[data-sb="recolher"]').click(); await new Promise((r) => setTimeout(r, 420)); vai = false; const d = l.slice(1).map((x, i) => x - l[i]); return { quadros: d.length, pior: Math.round(Math.max(...d)) }; });
    console.log("  ritmo " + v, JSON.stringify(r)); await ev(() => document.querySelector(".sb-open").click()); await sleep(500);
  }
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  ok(await ev(async () => { document.querySelector('[data-sb="recolher"]').click(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return document.querySelector("#screen").getBoundingClientRect().left === 52 && getComputedStyle(document.querySelector(".sb")).visibility === "hidden"; }), "com “reduzir movimento”, recolhe na hora");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
