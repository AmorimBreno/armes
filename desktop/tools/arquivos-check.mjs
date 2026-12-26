// Aba Arquivos: mostra o que a conversa criou (artefatos e arquivos) e não o .gitignore que o Armes escreve.
//   ARMES_OFFSCREEN=1 node tools/arquivos-check.mjs     (modo demo: nunca gasta API)
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "arquivos", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const aba = () => ev(() => { const v = (e) => !!e && !e.hidden && e.getClientRects().length > 0, c = document.querySelector(".cv-criados"), p = document.querySelector(".cv-pasta"); return { criados: v(c) ? [...c.querySelectorAll("[data-criado]")].map((b) => b.innerText.replace(/\s+/g, " ").trim()) : null, vazio: v(c) && /Nada criado ainda/.test(c.innerText), pasta: v(p) ? [...p.querySelectorAll(".cv-tree > li")].map((l) => l.dataset.path) : null }; });
const abre = async () => { await ev(() => document.querySelector(".pj-panel, [data-panel-btn]").click()); await sleep(600); };
const livre = async () => { await page.waitForFunction(() => !AppData.core.busy(AppData.current || ""), { timeout: 20000 }); await sleep(900); };
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await sleep(600);
  await app.go("#/inicio/chat"); await sleep(600); await page.type("#ini-q", "Só uma dúvida"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => /\/chat$/.test(location.hash), { timeout: 15000 }); await sleep(2500); await livre();
  const id = await ev(() => decodeURIComponent(location.hash.split("/")[2]));
  await abre(); let t = await aba(); await app.shot("nova");
  ok(!JSON.stringify(t).includes(".gitignore"), "conversa nova não mostra o .gitignore", t);
  await ev((id) => { AppData.core.send(id, "Escreva uma nota curta"); }, id); await sleep(1500); await livre();
  t = await aba(); await app.shot("arquivo"); console.log("  depois:", JSON.stringify(t));
  /* uma página gravada em artefatos/ vira artefato ao abrir, e a aba a mostra pelo título */
  const pj = join(app.userData, "projetos", "armes"); if (!existsSync(pj)) throw new Error("sem a pasta do projeto: " + pj);
  mkdirSync(join(pj, "artefatos", "painel"), { recursive: true }); writeFileSync(join(pj, "artefatos", "painel", "index.html"), "<!doctype html><title>Painel de vendas</title><h1>Oi</h1>");
  await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1200);
  ok(await ev((id) => AppData.core.abrirArquivo(id, "artefatos/painel/index.html"), ARMES_ID) === "", "a página abre como artefato"); await sleep(900);
  await ev(() => { const f = document.querySelector("dialog[open] [aria-label^=Fechar], .afe-modal [aria-label^=Fechar]"); if (f) f.click(); }); await ev((id) => AppData.emit("open-tab", { projectId: id, id: "tree" }), ARMES_ID); await sleep(700);
  t = await aba(); await app.shot("artefato"); ok(t.criados && t.criados[0] === "Painel de vendas Artefato", "o artefato aparece no topo", t);
  await ev(() => document.querySelector('[data-criado^="a:"]').click()); await sleep(700); ok(await ev(() => /Painel de vendas/.test(document.querySelector('.cv-tabs [aria-selected="true"]').innerText)), "clicar nele abre a aba do artefato"); await app.shot("aberto");
  await ev((id) => { AppData.core.send(id, "[demo:quebra-uma] Some os valores"); }, ARMES_ID); await sleep(2500); await page.waitForFunction((id) => !AppData.core.busy(id), { timeout: 25000 }, ARMES_ID); await sleep(900);
  await ev((id) => AppData.emit("open-tab", { projectId: id, id: "tree" }), ARMES_ID); await sleep(500); t = await aba(); await app.shot("projeto");
  ok(t.criados && t.criados.length > 1 && t.pasta && !t.pasta.includes(".gitignore"), "os arquivos que o chat gravou entram embaixo do artefato, e a pasta continua à parte", t);
  const n = t.criados.length; await page.reload(); await sleep(2500); await ev((id) => AppData.emit("open-tab", { projectId: id, id: "tree" }), ARMES_ID); await sleep(900);
  ok((await aba()).criados?.length === n, "ao reabrir, a lista é a mesma");
  ok(await ev(() => { const s = getComputedStyle(document.querySelector(".cv-files")); return s.backgroundColor === "rgba(0, 0, 0, 0)" && s.boxShadow === "none"; }), "a lista fica direto no fundo do painel, sem cartão");
  await ev(() => { document.documentElement.dataset.theme = "light"; }); await page.hover(".cv-criados button.cv-trow"); await sleep(400); await app.shot("claro");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("falha").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
