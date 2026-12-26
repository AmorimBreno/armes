// Enquanto o chefe trabalha, a conversa mostra só o blob dele (e os dos especialistas): sem etapa, nível nem valor ao lado.
//   ARMES_OFFSCREEN=1 node tools/agora-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "agora", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const agora = () => ev(() => {
  const n = document.querySelector(".cv-col--chat .gc-now"); if (!n) return null;
  const visto = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== "hidden" && +s.opacity > 0.05; };
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), t = []; while (w.nextNode()) { const p = w.currentNode.parentElement; if (w.currentNode.data.trim() && visto(p) && !p.closest("svg")) t.push(w.currentNode.data.trim()); }
  const r = n.querySelector("[data-now-me]").getBoundingClientRect();
  return { visivel: t.join(" | "), balao: n.querySelector("[data-now-say]").textContent, leitor: n.querySelector("[data-now-t]").textContent, blobs: n.querySelectorAll(".gc-now__ag:not([hidden])").length, x: r.left + r.width / 2, y: r.top + r.height / 2, alt: Math.round(n.getBoundingClientRect().height) };
});
const some = () => page.waitForFunction(() => !document.querySelector(".cv-col--chat .gc-now"), { timeout: 25000 });
const manda = async (t) => { await ev((t) => { AppData.core.send("p-armes", t); }, t); await page.waitForSelector(".cv-col--chat .gc-now", { timeout: 8000 }); };
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1200);
  await manda("[delegar:implementador] Mudar o título [demo:lento]"); await page.mouse.move(1000, 300); await sleep(900);
  let a = await agora(); await app.shot("trabalhando");
  ok(a && a.visivel === "" && a.blobs >= 1, "só os blobs na tela", a); ok(a && !!a.leitor, "o leitor de tela ainda sabe a ação");
  await page.mouse.move(a.x, a.y, { steps: 4 }); await sleep(450); a = await agora(); await app.shot("balao");
  ok(a && /^Chefe: .+ · \d+ s$/.test(a.visivel), "o mouse no blob diz o que ele faz e há quanto tempo", a && a.visivel);
  await page.mouse.click(a.x, a.y, { button: "right" }); await sleep(250); await app.shot("menu");
  const item = await ev(() => { const l = [...document.querySelectorAll(".cm .cm__l")].map((x) => x.textContent); const b = document.querySelector(".cm .cm__i"); if (b) b.click(); return l; });
  ok(item.join() === "Terminar mais simples", "botão direito no blob: Terminar mais simples", item); await sleep(500); await app.shot("pedido");
  ok(await ev(() => /Vou fechar com o que já está feito/.test(document.querySelector(".cv-col--chat").innerText)), "o pedido é confirmado por escrito");
  await some(); await sleep(500); ok(await ev(() => /Terminado mais simples|mais simples/.test(document.querySelector(".cv-col--chat").textContent)), "o recibo conta que terminou mais simples"); await app.shot("fim");
  /* no whiteboard, o blob do chefe é o de fora: nada sobra dentro do balão */
  await app.go(`#/p/${ARMES_ID}/board`); await sleep(1500); await ev(() => document.querySelector("#cbtn").click()); await sleep(700);
  await ev(() => { AppData.core.send("p-armes", "[demo:sem-fim] ler"); }); await sleep(600);
  ok(await ev(() => { const n = document.querySelector(".gchat--floating .gc-now"); return !n || getComputedStyle(n).display === "none" || !!n.querySelector(".gc-now__ag:not([hidden])"); }), "no balão do quadro, nenhuma linha vazia"); await app.shot("quadro");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("falha").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
