// Teste de fumaça: abre o app, visita cada tela, procura erros, tira capturas e mede RAM/CPU/quadros.
//   node tools/smoke.mjs            (1920x1080, tema claro)
//   node tools/smoke.mjs --dark     (tema escuro)
//   node tools/smoke.mjs --size=2560x1440
import { ARMES_ID, launch, line, sleep } from "./harness.mjs";

const argv = process.argv.slice(2);
const dark = argv.includes("--dark");
const sz = (argv.find((a) => a.startsWith("--size=")) || "--size=1920x1080").slice(7).split("x").map(Number);
const app = await launch({ size: sz, theme: dark ? "dark" : "light", label: "smoke" + (dark ? "-dark" : "") });
let bad = 0;
const check = async (name) => {
  const errs = app.takeErrors();
  const a = await app.audit();
  // o painel do chat global é opaco e fica por cima da tela: texto dele sobre texto da tela de baixo não é sobreposição
  const inGp = (x) => /(^|[ <])section#gp(\.|<|$)/.test(x || "");
  a.overlaps = a.overlaps.filter((o) => inGp(o.a) === inGp(o.b));
  const issues = a.overlaps.length + a.clipped.length;
  console.log(`  ${issues || errs.length ? "!!" : "ok"} ${name}: ${a.textCount} textos, ${a.overlaps.length} sobrepostos, ${a.clipped.length} cortados, ${errs.length} erros`);
  for (const o of a.overlaps.slice(0, 5)) console.log("      sobreposto:", JSON.stringify(o));
  for (const o of a.clipped.slice(0, 5)) console.log("      cortado:", JSON.stringify(o));
  for (const e of errs.slice(0, 5)) console.log("      erro:", e.slice(0, 200));
  if (issues || errs.length) bad++;
};
/* o botão do chat global fica no topo de todas as telas (menos a de rota inválida) */
const globalBtn = async (name) => {
  const n = await app.page.evaluate(() => document.querySelectorAll("#screen [data-global-btn]").length);
  if (n !== 1) { bad++; console.log(`  !! ${name}: ${n} botões do chat global (esperado 1)`); }
};
try {
  console.log("GPU:", JSON.stringify(await app.gpu()).slice(0, 300));
  await app.settle(600);
  await app.shot("home"); await check("home");
  const first = await app.page.evaluate(() => document.querySelector(".folder__select")?.getAttribute("href"));
  console.log("  primeiro projeto:", first);
  for (const [name, hash] of [["novo", "#/new"], ["configuracoes", "#/settings"], ["cfg-modelos", "#/settings/modelos"], ["cfg-skills", "#/settings/skills"], ["cfg-ferramentas", "#/settings/ferramentas"], ["cfg-tecnicas", "#/settings/tecnicas"], ["chat", first || `#/p/${ARMES_ID}/chat`], ["whiteboard", (first || `#/p/${ARMES_ID}/chat`).replace("/chat", "/board")], ["rascunho", "#/rascunho"], ["rota-invalida", "#/xyz"]]) {
    await app.go(hash); await sleep(400); await app.settle(400);
    await app.shot(name); await check(name);
    if (name !== "rota-invalida") await globalBtn(name);
  }
  /* chat global: abre por cima do projeto, responde (demo, sem modelo), lembra a conversa ao trocar de tela, Esc fecha */
  {
    const ok = (c, msg) => { console.log(`  ${c ? "ok" : "!!"} global: ${msg}`); if (!c) bad++; };
    await app.go(first || `#/p/${ARMES_ID}/chat`); await sleep(400); await app.settle(300);
    ok(await app.page.evaluate(() => !!document.querySelector("[data-addb]")), "botão Adicionar bancada no Resumo");
    ok(await app.page.evaluate(() => /Chefe do projeto/.test(document.querySelector(".gchat [data-gc-role]")?.textContent || "")), "chat do projeto rotulado Chefe do projeto");
    await app.page.click("#screen [data-global-btn]"); await sleep(450);
    ok(await app.page.evaluate(() => document.getElementById("gp")?.classList.contains("is-open") && document.activeElement?.id === "gp-in"), "painel abre e foca a mensagem");
    await app.page.waitForFunction(() => document.querySelector("#gp .gp-card li, #gp .gp-card__e"), { timeout: 5000 }).catch(() => {});
    ok(await app.page.evaluate(() => !!document.querySelector("#gp .gp-card")), "cartão com o estado dos projetos");
    ok(await app.page.evaluate(() => !document.querySelector("#gp [data-where]").hidden), "aviso de que é o chat global dentro do projeto");
    await app.page.type("#gp-in", "Como estão os projetos?"); await app.page.keyboard.press("Enter");
    await app.page.waitForFunction(() => document.querySelectorAll("#gp .gp-m--ai").length > 0 && !document.querySelector("#gp .gp-typing"), { timeout: 15000 }).catch(() => {});
    ok(await app.page.evaluate(() => document.querySelectorAll("#gp .gp-m--ai .gp-m__from").length > 0), "resposta rotulada Chat global");
    await app.shot("global-projeto"); await check("global-projeto");
    await app.go("#/settings"); await sleep(450);
    ok(await app.page.evaluate(() => document.getElementById("gp")?.classList.contains("is-open") && document.querySelectorAll("#gp .gp-m").length >= 2), "conversa continua nas Configurações");
    await app.page.keyboard.press("Escape"); await sleep(400);
    ok(await app.page.evaluate(() => !document.getElementById("gp").classList.contains("is-open") && document.activeElement?.matches("[data-global-btn]")), "Esc fecha e devolve o foco ao botão");
    await app.page.evaluate(() => document.activeElement?.blur()); await app.page.keyboard.press("g"); await sleep(400);
    ok(await app.page.evaluate(() => document.getElementById("gp").classList.contains("is-open")), "atalho G abre");
    await app.page.keyboard.press("Escape"); await sleep(350);
  }
  const idle = await app.idle(4);
  console.log("repouso:", JSON.stringify(idle));
  console.log("rede:", app.mainLog.filter((l) => l.includes("[rede]")).join(" | ") || "nenhuma saída");
  console.log(bad ? `\n${bad} tela(s) com problema` : "\nTudo certo na fumaça.");
  console.log("capturas em", app.shotDir);
} finally {
  await app.close();
}
process.exit(bad ? 1 : 0);
