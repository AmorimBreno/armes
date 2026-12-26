// Caixa de escrever: listas, negrito, colar, desfazer e enviar, com teclas de verdade no app.
//   ARMES_OFFSCREEN=1 node tools/escrita-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "escrita", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a), kb = page.keyboard;
let Q = "#ini-q";
const val = () => ev((q) => { const e = document.querySelector(q); return e.value.slice(0, e.selectionStart) + "|" + e.value.slice(e.selectionStart); }, Q);
const nova = async () => { await kb.down("Shift"); await kb.press("Enter"); await kb.up("Shift"); };
const ctrl = async (k, shift) => { await kb.down("Control"); if (shift) await kb.down("Shift"); await kb.press(k); if (shift) await kb.up("Shift"); await kb.up("Control"); };
const eh = async (quer, msg) => { const v = await val(); ok(v === quer, msg, v === quer ? undefined : { quer, veio: v }); };
const zera = async () => { await ev((q) => { const e = document.querySelector(q); e.value = ""; e.dispatchEvent(new Event("input")); e.focus(); }, Q); };
const roteiro = async () => {
  await zera(); await kb.type("Faça assim:"); await nova(); await kb.type("- primeiro"); await nova(); await kb.type("segundo"); await nova(); await kb.press("Tab"); await kb.type("dentro");
  await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro|", "Shift+Enter continua a lista e Tab entra um nível");
  await nova(); await nova(); await nova(); await kb.type("1. abrir"); await nova(); await kb.type("fechar"); await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro\n1. abrir\n2. fechar|", "item vazio sobe um nível, depois sai da lista; a numerada segue os números");
  const d = await ev((q) => { const l = [...document.querySelector(q).querySelectorAll(".es-li")].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(parseFloat(getComputedStyle(e).paddingLeft)); }); return l; }, Q);
  ok(d.length === 5 && d[2] > d[1] && d[0] === d[4] && d[0] > 15, "itens com recuo, o de dentro com mais", d); await app.shot("lista");
  await kb.press("Home"); await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro\n1. abrir\n2. |fechar", "Home para no começo do texto do item"); await kb.press("ArrowLeft"); await kb.press("ArrowRight"); await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro\n1. abrir\n2. |fechar", "as setas pulam a marca");
  await kb.press("ArrowUp"); await kb.press("End"); await kb.press("Delete"); await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro\n1. abrir|fechar", "Delete junta o item de baixo sem a marca");
  await ctrl("z"); await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro\n1. abrir|\n2. fechar", "Ctrl+Z desfaz"); await ctrl("y"); await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro\n1. abrir|fechar", "Ctrl+Y refaz");
  await kb.press("Home"); await kb.down("Shift"); await kb.press("End"); await kb.up("Shift"); await kb.press("Backspace"); await eh("Faça assim:\n- primeiro\n- segundo\n    - dentro\n1. |", "Shift+End seleciona o texto do item");
  await zera(); await kb.type("deixe isso claro"); await ctrl("Backspace"); await eh("deixe isso |", "Ctrl+Backspace apaga a palavra"); await kb.type("bem"); await kb.down("Shift"); for (let i = 0; i < 3; i++) await kb.press("ArrowLeft"); await kb.up("Shift"); await ctrl("b"); await kb.press("ArrowRight"); await eh("deixe isso **bem|**", "Ctrl+B põe negrito");
  ok(await ev((q) => document.querySelector(q).querySelector("strong") && document.activeElement === document.querySelector(q), Q), "o negrito aparece enquanto escreve");
  await zera(); await kb.type("ação é ótimo"); await kb.press("Backspace"); await eh("ação é ótim|", "acentos");
  await zera(); await ev((q) => { const dt = new DataTransfer(); dt.setData("text/plain", "- a\r\n- b\r\n\r\nfim <b>x</b>"); document.querySelector(q).dispatchEvent(new InputEvent("beforeinput", { inputType: "insertFromPaste", dataTransfer: dt, bubbles: true, cancelable: true })); }, Q); await eh("- a\n- b\n\nfim <b>x</b>|", "colar entra como texto puro");
  await ctrl("a"); await kb.press("Backspace"); await eh("|", "selecionar tudo e apagar"); ok(await ev((q) => getComputedStyle(document.querySelector(q), "::before").content.length > 6, Q), "vazia, mostra a dica");
  /* acento composto (o navegador escreve direto na caixa) */
  const cdp = await page.createCDPSession(); await kb.type("- "); await cdp.send("Input.imeSetComposition", { text: "´", selectionStart: 1, selectionEnd: 1 }); await cdp.send("Input.insertText", { text: "é" }); await kb.type(" bom"); await eh("- é bom|", "acento composto"); await cdp.detach();
  await zera(); await ev((q) => { const e = document.querySelector(q); e.value = Array.from({ length: 60 }, (_, i) => "- linha " + i).join("\n"); e.dispatchEvent(new Event("input")); }, Q); const t0 = Date.now(); await kb.type("0123456789"); const ms = Date.now() - t0; const h = await ev((q) => { const e = document.querySelector(q); return { alto: e.clientHeight, noFim: e.scrollHeight - e.scrollTop - e.clientHeight }; }, Q); ok(h.alto <= 330 && h.noFim < 12, "texto longo rola e o cursor fica à vista", { ...h, ms });
};
try {
  await page.waitForSelector(Q, { timeout: 20000 }); await sleep(900); await app.go("#/inicio"); await sleep(500); console.log("  — boas-vindas"); await roteiro(); await zera();
  await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1200); Q = ".gchat [data-input]"; console.log("  — chat"); await roteiro();
  await zera(); await kb.type("Ajuste **só** isto:"); await nova(); await kb.type("- o botão de entrar, que hoje fica ligado mesmo quando a resposta ainda não chegou do servidor e a pessoa clica duas vezes"); await nova(); await kb.type("a mensagem de erro"); await nova(); await nova(); await kb.type("1. teste"); await nova(); await kb.type("mostre"); await app.shot("antes-de-enviar"); await kb.press("Enter"); await sleep(1500);
  const b = await ev(() => { const l = [...document.querySelectorAll(".gm--me .gm__b")].pop(); return { itens: l.querySelectorAll(".es-li").length, forte: l.querySelector("strong")?.textContent, sinais: /\*\*/.test(l.textContent), vazia: document.querySelector(".gchat [data-input]").value }; });
  ok(b.itens === 4 && b.forte === "só" && !b.sinais && b.vazia === "", "Enter envia, e a mensagem sai com a mesma formatação", b); await app.shot("enviada");
  await kb.type("@"); await sleep(300); const men = await ev(() => { const l = document.querySelector(".gc-arr"); return l && !l.hidden ? l.children.length : 0; }); console.log("  lista de especialistas:", men); if (men) { await kb.press("ArrowDown"); await kb.press("Tab"); const v = await val(); ok(/^@\S+ \|$/.test(v), "Tab escolhe o especialista", v); }
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("falha").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
