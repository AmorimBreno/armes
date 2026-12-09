#!/usr/bin/env node
// Verificação da aba Configurar da bancada e de Configurações > Bancadas no Electron de verdade, com o núcleo em modo
// demonstração (o harness apaga as chaves do ambiente e força ARMES_MODE=demo: nada é cobrado).
// Rode pelo PowerShell, a partir de desktop/:  node scripts\verificar-configurar.mjs
// Sai com código 1 se algo falhar. Capturas em desktop/.scratch/shots/configurar/.
import { launch, sleep, ARMES_ID } from "../tools/harness.mjs";

const falhas = [];
const ok = (cond, msg) => { console.log(`  ${cond ? "ok  " : "FALHA"} ${msg}`); if (!cond) falhas.push(msg); };
const app = await launch({ label: "configurar", size: [1600, 1000] });
const { page } = app;
const ev = (f, ...a) => page.evaluate(f, ...a);
const waitFor = async (sel, ms = 15000) => { try { await page.waitForSelector(sel, { timeout: ms }); return true; } catch { return false; } };

try {
  await app.go(`#/p/${ARMES_ID}/chat`); await sleep(800);
  ok(await waitFor(".cv-bsec[data-b]"), "o projeto abre com as bancadas no Resumo");
  // prefere uma bancada com definição; o projeto importado pode não ter nenhuma: aí testa "Criar a definição"
  const bid = await ev((pid) => { const p = AppData.get(pid); const b = p.benches.find((x) => x.definida !== false) || p.benches[0]; return b.id; }, ARMES_ID);
  await page.click(`.cv-bsec[data-b="${bid}"]`); await app.settle();
  ok(await waitFor('[data-sub="cfg"]'), `a bancada ${bid} tem a sub-aba Configurar`);
  await page.click('[data-sub="cfg"]');
  if (await waitFor('.bc [data-k="criar-def"]', 4000)) {
    console.log(`    a bancada ${bid} não tem definição: criando pela aba`);
    await page.click('.bc [data-k="criar-def"]');
  }
  const carregou = await waitFor(".bc #bc-h");
  if (!carregou) console.log("    painel:", await ev(() => document.querySelector(".cv-subpanel")?.innerText.slice(0, 300)));
  ok(carregou, "a aba Configurar carrega a definição do núcleo");
  await app.settle(400);
  const info = await ev(() => ({
    h: document.querySelector("#bc-h").textContent,
    agentes: document.querySelectorAll(".bc-ag").length,
    secoes: [...document.querySelectorAll(".bc .sec h2")].map((h) => h.textContent),
    salvarOff: document.querySelector('[data-k="salvar"]').disabled,
    tabSel: document.querySelector('[data-sub="cfg"]').getAttribute("aria-selected"),
  }));
  console.log("   ", JSON.stringify(info));
  ok(info.agentes >= 1, "lista os agentes da bancada");
  ok(["Bancada", "Agentes", "Comandos e técnicas", "Propostas dos agentes", "Testar esta bancada"].every((s) => info.secoes.includes(s)), "tem as seções Bancada, Agentes, Comandos e técnicas, Propostas e Testar");
  ok(info.salvarOff && info.tabSel === "true", "sem mudanças, Salvar fica desligado e a sub-aba está selecionada");
  await app.shot("configurar-claro");

  // editar etapas liga o Salvar; Descartar volta
  await page.click('[data-k="f-etapas"]'); await page.keyboard.type("\nEtapa nova de teste");
  ok(await ev(() => !document.querySelector('[data-k="salvar"]').disabled), "editar as etapas liga Salvar bancada");
  await page.click('[data-k="descartar"]'); await sleep(150);
  ok(await ev(() => document.querySelector('[data-k="salvar"]').disabled && !document.querySelector('[data-k="f-etapas"]').value.includes("Etapa nova")), "Descartar volta ao salvo");

  // adicionar agente e remover (sem salvar)
  const n0 = info.agentes;
  await page.click('[data-k="ag-add"]'); await sleep(150);
  ok(await ev((n) => document.querySelectorAll(".bc-ag").length === n + 1 && document.activeElement && document.activeElement.dataset.a === "id", n0), "Adicionar agente cria um agente e põe o foco no identificador");
  await page.click('[data-k="descartar"]'); await sleep(150);

  // YAML somente leitura
  await page.click('[data-k="yaml"]'); await sleep(150);
  ok(await ev(() => /agentes:/.test(document.querySelector(".bc-yaml")?.textContent || "")), "Ver YAML mostra a definição");

  // Testar esta bancada (modo demo: cópia temporária, sem custo real)
  await page.click('[data-k="testar"]');
  const fim = await waitFor('.bc dl[role="status"]', 90000);
  ok(fim, "Testar esta bancada devolve resultado, custo, tempo e arquivos");
  if (fim) console.log("   ", await ev(() => document.querySelector('.bc dl[role="status"]').textContent.replace(/\s+/g, " ")));
  await app.shot("configurar-teste");

  // tema escuro
  await ev(() => { document.documentElement.dataset.theme = "dark"; }); await app.settle();
  await app.shot("configurar-escuro");
  const au = await app.audit();
  // só o que é da aba (classes .bc-* e .sv-* dentro dela); o resto da tela tem verificação própria (tools/smoke.mjs)
  const daAba = (p) => /\.(bc|sv)[-\w]*|section\.sec/.test(JSON.stringify(p)) && /\.bc|\.sv/.test(JSON.stringify(p)) && !/hz-toast/.test(JSON.stringify(p));   // o aviso flutuante passa por cima de propósito
  const prob = [...(au.overlaps || []), ...(au.clipped || [])].filter(daAba);
  if (prob.length) console.log("    auditoria:", JSON.stringify(prob.slice(0, 5)));
  ok(!prob.length, "sem texto sobreposto ou cortado na aba (auditoria)");
  await ev(() => { document.documentElement.dataset.theme = "light"; });

  // Configurações > Bancadas
  await app.go("#/settings/bancadas"); await sleep(600);
  ok(await waitFor("#bl-h"), "Configurações tem a aba Bancadas");
  const nb = await ev(() => document.querySelectorAll(".sv-list [data-ed]").length);
  ok(nb >= 5, `lista a biblioteca (${nb} bancadas)`);
  await page.click('[data-lib="novo"]'); await sleep(150);
  ok(await ev(() => document.activeElement && document.activeElement.dataset.k === "lib-nome"), "Nova bancada abre o formulário com o foco no nome");
  await page.keyboard.type("Documentação de teste"); await page.keyboard.press("Tab"); await page.keyboard.type("doc-teste");
  await page.click('form[data-form="lib-novo"] [type=submit]');
  ok(await waitFor(".bc #bc-h"), "criar abre o editor da bancada nova");
  ok(await ev(() => /Criada por você/.test(document.querySelector(".bc .sub").textContent)), "a bancada nova é sua");
  await app.shot("bancadas-editor");

  const errs = app.takeErrors().filter((e) => !/favicon/.test(e) && !/status of 409/.test(e))   // 409 = "bancada sem definição", esperado no projeto importado;
  ok(!errs.length, "sem erros no console" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
} catch (e) {
  falhas.push(String(e.stack || e));
  console.error(e);
} finally {
  await app.close();
}
console.log(falhas.length ? `\n${falhas.length} falha(s).` : "\nConfigurar: tudo certo.");
process.exit(falhas.length ? 1 : 0);
