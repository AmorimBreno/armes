// Erro do provedor na conversa: um cartão só, com ícone, texto em vermelho, o que fazer e o link, sem JSON.
//   ARMES_OFFSCREEN=1 node tools/erro-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const app = await launch({ label: "erro", size: [1360, 860] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const ver = () => ev(() => {
  const l = (c) => { const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); const v = [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); return { rgb: v, lum: v.map((n) => n / 255).map((n) => (n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)).reduce((s, n, i) => s + n * [0.2126, 0.7152, 0.0722][i], 0) }; };
  const cs = [...document.querySelectorAll(".gfail")], c = cs[cs.length - 1]; if (!c) return null;
  const w = c.querySelector(".gfail__why"), t = l(getComputedStyle(w).color), b = l(getComputedStyle(c).backgroundColor), gm = c.closest(".gm");
  return { cartoes: cs.length, titulo: c.querySelector("strong").innerText, porque: w.innerText, link: (c.querySelector("a") || {}).href, icone: !!c.querySelector(".gfail__ico svg"), vermelho: t.rgb[0] > t.rgb[1] + 50 && t.rgb[0] > t.rgb[2] + 50, contraste: +((Math.max(t.lum, b.lum) + 0.05) / (Math.min(t.lum, b.lum) + 0.05)).toFixed(2), repetido: !!gm.querySelector(".rc__m"), json: /[{}]/.test(gm.innerText), botoes: [...gm.querySelectorAll(".rc__a button")].map((x) => x.innerText.trim()) };
});
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1200);
  await ev((id) => { AppData.core.send(id, "[demo:erro] Crie a página"); }, ARMES_ID); await page.waitForSelector(".gfail", { timeout: 20000 }); await sleep(1200);
  for (const tema of ["dark", "light"]) {
    await ev((t) => { document.documentElement.setAttribute("data-theme", t); }, tema); await sleep(500);
    const v = await ver(); await app.shot(tema);
    ok(v && v.cartoes === 1 && v.icone && v.titulo === "O orçamento no OpenRouter acabou" && !v.repetido && !v.json, `${tema}: um cartão só, sem JSON e sem repetir o erro`, v);
    ok(v && v.vermelho && v.contraste >= 4.5, `${tema}: texto em vermelho legível`, v && v.contraste); ok(v && /^https:\/\/openrouter\.ai\//.test(v.link) && v.botoes.includes("Continuar"), `${tema}: link do provedor e Continuar`);
  }
  const painel = await ev(() => { const f = AppData.core && document.querySelector(".gfail"); return !!f && typeof GlobalChat.falhaHtml === "function" && /class="gfail"/.test(GlobalChat.falhaHtml({ tipo: "outro", titulo: "<b>x</b>", causa: "y", bruto: "y" })) && !/<b>x/.test(GlobalChat.falhaHtml({ tipo: "outro", titulo: "<b>x</b>", causa: "y", bruto: "y" })); });
  ok(painel, "o painel do Armes usa o mesmo cartão, com o texto escapado");
  await page.reload(); await sleep(2500); ok((await ver())?.cartoes === 1, "ao reabrir, o cartão continua");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); await app.shot("falha").catch(() => {}); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
