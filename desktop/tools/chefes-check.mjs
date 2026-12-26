// Quem fala em cada conversa: o Armes (preto) nos chats soltos, o chefe colorido em cada projeto, e a troca de um para o outro quando
// o projeto nasce. Confere também o recado do Armes a um chefe e que o painel antigo do chat global saiu.
//   ARMES_OFFSCREEN=1 node tools/chefes-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "chefes", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const cores = () => ev(() => [...document.querySelectorAll('.gc-log .ce-from .ab[data-role="chefe"], .gc-now .ab[data-role="chefe"]')].map((b) => b.dataset.cor || "preto"));
const quemFala = () => ev(() => [...new Set([...document.querySelectorAll(".gc-log .ce-from b")].map((b) => b.textContent))]);
const manda = async (sel, t) => { await page.click(sel); await page.keyboard.type(t); await page.keyboard.press("Enter"); };
const livre = () => page.waitForFunction(() => { const id = decodeURIComponent((/^#\/p\/([^/]+)/.exec(location.hash) || [])[1] || ""); return id && !AppData.core.busy(id) && document.querySelector(".gc-log .gm--ai"); }, { timeout: 20000 });
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(800);
  /* um projeto nasce: o Armes sai e o chefe chega */
  await app.go("#/inicio/novo"); await sleep(500);
  await manda("#ini-q", "Crie uma loja de plantas");
  await page.waitForSelector(".gc-troca", { timeout: 15000 });
  const vista = () => ev(() => ({ cor: document.querySelector(".gc-troca .ab")?.dataset.cor || "preto", nome: document.querySelector(".gc-troca__t").textContent, falas: getComputedStyle(document.querySelector(".gc-log > .gm")).opacity }));
  const antes = await vista(); await sleep(250); await app.shot("troca-1-armes");
  ok(antes.cor === "preto" && antes.nome === "Armes" && +antes.falas < 0.5, "começa com o Armes, preto, sem as mensagens", antes);
  await page.waitForFunction(() => /^Chefe do projeto/.test(document.querySelector(".gc-troca__t").textContent), { timeout: 5000 }); await sleep(1300);
  ok(await ev(() => document.querySelector(".gc-troca .ab").getBoundingClientRect().top >= document.querySelector(".gc-log").getBoundingClientRect().top), "o blob do chefe fica à vista ao chegar");
  const depois = await vista(); await app.shot("troca-2-chefe");
  const loja = await ev(() => { const id = decodeURIComponent(/^#\/p\/([^/]+)/.exec(location.hash)[1]), p = AppData.get(id); return { id, cor: p.cor, nome: p.name, primeira: p.messages[0].t }; });
  ok(depois.cor === loja.cor && depois.nome === "Chefe do projeto " + loja.nome && +depois.falas === 1, "termina com o chefe, na cor dele, e as mensagens à vista", depois);
  ok(/sou o responsável por ele/.test(loja.primeira) && await ev(() => /Eu sou o chefe do projeto/.test(document.querySelector(".gc-log > .gm").innerText)), "a primeira fala é o chefe se apresentando", loja.primeira);
  await livre(); await sleep(300);
  let c = await cores(); ok(c.length > 0 && c.every((x) => x === loja.cor), "nas falas dele, a mesma cor", c);
  ok((await quemFala()).join() === "Chefe", "assinadas pelo chefe");
  ok(await ev(() => /chefe do projeto/.test(document.querySelector(".gchat [data-input]").getAttribute("aria-label"))), "a caixa escreve para o chefe do projeto");

  /* cada projeto tem uma cor; a barra e o whiteboard mostram a mesma */
  const lista = await ev(() => AppData.projects.filter((p) => ArmesConversas.ehProjeto(p)).map((p) => p.cor));
  ok(lista.every(Boolean) && new Set(lista).size === Math.min(lista.length, 8), "cada projeto com uma cor", lista);
  const barra = await ev((id) => { const b = document.querySelector(`[data-pj="${id}"] .sb-blob`), t = document.createElement("i"); t.style.color = `var(--chefe-${AppData.get(id).cor})`; document.body.append(t); const r = [getComputedStyle(b).backgroundColor, getComputedStyle(t).color]; t.remove(); return r; }, loja.id);
  ok(barra[0] === barra[1], "a barra lateral mostra o blob na cor dele", barra);
  await app.go(`#/p/${loja.id}/board`); await page.waitForSelector("#cbtn-art .ab", { timeout: 8000 }); await sleep(900);
  ok(await ev(() => document.querySelector("#cbtn-art .ab").dataset.cor) === loja.cor, "o whiteboard também"); await app.shot("whiteboard");
  await app.go(`#/p/${loja.id}/chat`); await sleep(700); ok(!await ev(() => document.querySelector(".gc-troca")), "a troca só aparece uma vez");

  /* chat solto: o próprio Armes, que sabe dos projetos */
  await page.click('[data-sb="chat"]'); await sleep(300);
  ok(await ev(() => !document.querySelector("[data-global-btn], #gp") && !window.ArmesGlobal), "sem o painel antigo nem o botão dele");
  await app.go("#/inicio/chat"); await sleep(500); await manda("#ini-q", "Quais projetos eu tenho?"); await page.waitForFunction(() => /\/chat$/.test(location.hash), { timeout: 15000 });
  await livre(); await sleep(500); await app.shot("chat-armes");
  c = await cores(); ok(c.length > 0 && c.every((x) => x === "preto"), "o Armes é o blob preto", c);
  ok((await quemFala()).join() === "Armes" && !await ev(() => document.querySelector(".gc-troca")), "assina Armes, sem troca", await quemFala());
  ok(await ev((n) => document.querySelector(".gc-log").innerText.includes(n), loja.nome), "responde com os projetos");
  ok(await ev(() => /Armes/.test(document.querySelector(".gchat [data-input]").getAttribute("aria-label"))), "a caixa escreve para o Armes");
  await manda(".gchat [data-input]", `Diga ao chefe da ${loja.nome}: comece pela vitrine`);
  await page.waitForSelector(".gperm", { timeout: 15000 }); await sleep(500); await app.shot("recado");
  const cartao = await ev(() => document.querySelector(".gperm").innerText); ok(/O Armes quer mandar um recado/.test(cartao) && /comece pela vitrine/.test(cartao) && !/o Chefe segue|O chefe(?! do projeto)/.test(cartao), "o recado pede permissão, em nome do Armes", cartao);
  ok(!await ev((id) => AppData.get(id).messages.some((m) => /vitrine/.test(m.t)), loja.id), "antes do sim, nada chega ao projeto");
  await page.click('.gperm [data-perm="Permitir"]'); await livre(); await sleep(400); await app.shot("recado-enviado");
  await app.go(`#/p/${loja.id}/chat`); await sleep(1200); ok(await ev(() => /Recado do Armes: comece pela vitrine/.test(document.querySelector(".gc-log").innerText)), "com o sim, o chefe recebe");

  /* conversa nova num projeto que já existe: mesmo chefe, sem apresentação */
  await app.go(`#/inicio/${ARMES_ID}`); await sleep(500); await manda("#ini-q", "O que falta aqui?"); await page.waitForFunction(() => /\/chat$/.test(location.hash), { timeout: 15000 }); await livre(); await sleep(300);
  c = await cores(); const pai = await ev((id) => AppData.get(id).cor, ARMES_ID); ok(c.every((x) => x === pai) && !await ev(() => document.querySelector(".gc-troca")), "outra conversa do projeto tem o mesmo chefe, sem troca", c);

  /* tema escuro e movimento reduzido */
  await ev(() => { document.documentElement.dataset.theme = "dark"; }); await sleep(400); await app.shot("escuro");
  await ev(() => { document.documentElement.dataset.theme = "light"; });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await app.go("#/inicio/novo"); await sleep(500); await manda("#ini-q", "Crie um app de receitas"); await page.waitForSelector(".gc-troca", { timeout: 15000 });
  const calma = await vista(); ok(calma.cor !== "preto" && /^Chefe do projeto/.test(calma.nome) && +calma.falas === 1, "com movimento reduzido, o chefe já está lá", calma);
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("falha").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
