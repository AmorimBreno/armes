// Verifica o cursor blob no app de verdade, com o mouse do navegador: a forma em cada lugar e em cada gesto do quadro, e o botão que desliga.
//   ARMES_OFFSCREEN=1 node tools/cursor-check.mjs
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "cursor", size: [1360, 860] });
const { page } = app, m = page.mouse;
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 });
  // o que foi pedido ao desenho por último
  await page.evaluate(() => { ArmesCursorApp.set(false); const c = ArmesCursor.create; ArmesCursor.create = (o) => { const k = c(o), s = k.set; k.set = (n, q) => { window.__cur = [n, (q && q.badge) || "", (q && q.ang) || 0, (q && q.color) || ""]; s(n, q); }; return k; }; ArmesCursorApp.set(true); });
  const cur = () => page.evaluate(() => window.__cur);
  const caixa = (s) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s);
  const em = async (s) => { const c = await caixa(s); if (!c) return ["sem " + s]; await m.move(c[0] + 1, c[1]); await m.move(...c); await sleep(90); return cur(); };
  const eh = async (msg, forma, selo) => { await sleep(90); const c = await cur(); ok(c[0] === forma && (selo === undefined || c[1] === selo), msg, c); return c; };

  await em(".sb-it"); await eh("link", "pointer"); await em("#ini-q"); await eh("campo de texto", "text"); await em("#ini-go"); await eh("botão desligado", "block"); await em(".ini-fila .ab"); await eh("agente", "wave");
  await em(".ini__oi"); await eh("texto que dá para selecionar", "text"); await m.move(900, 780); await eh("vazio", "arrow");
  await page.focus("#ini-q"); await em("#ini-q"); await page.keyboard.type("a"); await eh("digitando", "typing"); await em("#ini-q"); await eh("volta ao mexer", "text");
  const raios = () => page.evaluate(() => [...document.querySelectorAll("#cur-l > svg")].map((s) => +s.getAttribute("width")));
  await m.move(900, 780); await m.down(); await m.up(); ok((await raios()).join() === "64", "raios do clique"); await m.down(); await sleep(90); ok((await raios()).join() === "96", "raios do duplo", await raios()); await m.up();
  await sleep(700); ok(!(await raios()).length, "os raios somem");
  await page.evaluate(() => navigator.clipboard && document.dispatchEvent(new ClipboardEvent("copy", { bubbles: true }))); await eh("copiado", "arrow", "check"); await sleep(1100);

  await page.evaluate(() => { ArmesDialogo.abre({ titulo: "Teste" }); }); await sleep(200);
  ok(await page.evaluate(() => { const l = document.querySelector("#cur-l"); return l.matches(":popover-open"); }), "a camada segue aberta com uma janela modal"); await em(".dlg__a button"); await eh("botão da janela modal", "pointer"); await app.shot("modal"); await page.keyboard.press("Escape");

  await page.evaluate((id) => { location.hash = "#/p/" + id + "/board"; }, ARMES_ID); await page.waitForFunction(() => document.querySelector(".ba-root") && document.querySelector(".ba-root").__bf, { timeout: 15000 }); await sleep(900);
  const vp = await page.evaluate(() => { const r = document.querySelector(".bf-vp").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const X = vp[0] + vp[2] * 0.5, Y = vp[1] + vp[3] * 0.3;
  const tool = (t) => page.evaluate((t) => document.querySelector(".ba-root").__bf.setTool(t), t);
  const itens = () => page.evaluate(() => document.querySelector(".ba-root").__bf.R.items.map((i) => [i.kind, Math.round(i.x), Math.round(i.y), i.w, Math.round(i.h), Math.round(i.rot || 0)]));
  const vazio = [vp[0] + vp[2] - 60, vp[1] + vp[3] * 0.45];
  for (const [t, f] of [["pencil", "pencil"], ["eraser", "eraser"], ["shape", "cross"], ["text", "text"], ["note", "note"], ["hand", "grab"]]) { await tool(t); await m.move(vazio[0] - 3, vazio[1]); await m.move(...vazio); const c = await eh("ferramenta " + t, f); if (f === "pencil" || f === "note") ok(/^(var|#|rgb|lab|color)/.test(c[3]), "  com a cor escolhida", c[3]); }
  await tool("select"); await m.move(vazio[0] - 3, vazio[1]); await eh("quadro vazio", "arrow");
  const antes = (await itens()).length;
  await tool("note"); await m.click(X, Y); await sleep(500); await page.keyboard.press("Escape"); await sleep(500); await tool("select"); await m.click(...vazio); await sleep(300);
  ok((await itens()).length === antes + 1, "post-it criado");
  const card = async () => page.evaluate(() => { const b = document.querySelector(".ba-root").__bf, l = b.R.items, e = l[l.length - 1].el, r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height - 14]; });
  let c = await card(); await m.move(c[0], c[1]); await eh("sobre um item", "grab");
  await m.down(); await m.move(c[0] + 20, c[1] + 6, { steps: 4 }); await eh("levando", "grabbing", "");
  await page.keyboard.down("Alt"); await eh("Alt duplica", "grabbing", "plus"); await page.keyboard.up("Alt"); await eh("soltou o Alt", "grabbing", "");
  await m.move(vp[0] - 30, c[1], { steps: 4 }); await eh("fora do quadro", "grabbing", "no"); const p0 = await itens(); await m.up(); await sleep(300);
  let l = await itens(); ok(l.length === antes + 1, "soltar fora não cria nem perde item"); const casa = l[l.length - 1]; c = await card();
  await m.move(...c); await m.down(); await m.move(c[0] - 190, c[1] + 40, { steps: 5 }); await page.keyboard.down("Alt"); await m.up(); await page.keyboard.up("Alt"); await sleep(500);
  l = await itens(); const [a, b] = l.slice(-2); ok(l.length === antes + 2 && a[1] === casa[1] && a[2] === casa[2] && b[1] < a[1] - 100, "Alt e soltar: o original fica, a cópia vai", { casa, a, b });
  await page.evaluate(() => document.querySelector(".ba-root").__bf.undo()); await sleep(400); ok((await itens()).length === antes + 1, "um só desfazer tira a cópia");

  await m.click(...vazio); await sleep(200); c = await card(); await m.click(...c); await sleep(500);
  await em('.bf-fr [data-z="e"]'); let g = await eh("borda direita", "resize"); await em('.bf-fr [data-z="s"]'); await eh("borda de baixo", "resize"); g = await cur(); ok(Math.abs(g[2] - 90) < 20, "  setas na vertical", g[2]);
  let q = await caixa('.bf-fr [data-z="e"]'); await m.move(...q); await m.down(); await m.move(q[0] + 40, q[1], { steps: 4 }); await eh("esticando", "resize"); await page.keyboard.down("Shift"); await eh("Shift trava a proporção", "prop"); await app.shot("proporcao"); await page.keyboard.up("Shift"); await eh("soltou o Shift", "resize"); await m.up(); await sleep(300);
  q = await caixa(".bf-handle"); await em(".bf-handle"); await eh("bolinha", "rotate", ""); await m.down(); await m.move(q[0] - 60, q[1] + 70, { steps: 5 }); g = await eh("girando", "rotate", ""); ok(Math.abs(g[2]) > 10, "  acompanha o ângulo", g[2]);
  await page.keyboard.down("Shift"); g = await eh("Shift encaixa", "rotate"); ok(/^-?\d+°$/.test(g[1]) && parseInt(g[1]) % 15 === 0, "  mostra o ângulo", g[1]); await app.shot("giro"); await m.up(); await page.keyboard.up("Shift"); await sleep(300); await em(".bf-handle"); await eh("depois de girar, sem selo", "rotate", "");

  await m.move(...vazio); await m.down(); await m.move(vazio[0] - 80, vazio[1] + 40, { steps: 4 }); await eh("seleção em área", "lasso"); await m.up(); await eh("depois da área", "arrow");
  await m.down({ button: "middle" }); await m.move(vazio[0] - 90, vazio[1] + 45, { steps: 3 }); await eh("botão do meio", "pan"); await m.up({ button: "middle" });
  await page.keyboard.down("Space"); await eh("Espaço", "grab"); await page.keyboard.up("Space");
  await page.keyboard.down("Control"); await m.wheel({ deltaY: -60 }); await sleep(80); await eh("Ctrl e rolar", "lens"); await page.keyboard.up("Control");

  await page.evaluate((id) => { location.hash = "#/settings"; }, ARMES_ID); await page.waitForSelector("#cur-sw"); await sleep(500); await em("#cur-sw"); await app.shot("config"); await m.down(); await m.up(); await sleep(150);
  const off = await page.evaluate(() => ({ on: ArmesCursorApp.on(), css: getComputedStyle(document.querySelector("#cur-sw")).cursor, camada: !!document.querySelector("#cur-l"), g: localStorage.getItem("armes-cursor-blob"), t: document.querySelector("#cur-sw").innerText }));
  ok(!off.on && off.css === "pointer" && !off.camada && off.g === "0", "desligar volta ao cursor do sistema", off);
  await m.down(); await m.up(); await sleep(100); ok(await page.evaluate(() => ArmesCursorApp.on() && getComputedStyle(document.body).cursor === "none"), "ligar de novo");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
