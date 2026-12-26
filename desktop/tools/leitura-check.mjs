// Leitura: mede o texto em markdown do chat (só o texto, sem os cartões) contra as regras de leitura: letra, altura da linha,
// letras por linha, respiro entre parágrafos, itens e títulos, e contraste, nos dois temas.
//   ARMES_OFFSCREEN=1 node tools/leitura-check.mjs     (modo demo: nunca gasta API)
import { ARMES_ID, launch, sleep } from "./harness.mjs";

let bad = 0;
const ok = (cond, msg, extra) => { console.log(`  ${cond ? "ok" : "!!"} ${msg}${extra !== undefined ? ": " + JSON.stringify(extra) : ""}`); if (!cond) bad++; };
const TEXTO = `## O que eu mudei no login

O formulário agora guarda o e-mail digitado quando a senha está errada, para a pessoa não escrever tudo de novo. A mensagem de erro aparece embaixo do campo, e não mais num aviso no topo da página, que muita gente não via.

Três coisas mudaram junto:

- O botão **Entrar** fica desligado enquanto a resposta não chega, então dois cliques seguidos não criam duas sessões.
- A senha errada conta como tentativa, e a quinta tentativa pede para esperar um minuto antes de continuar.
- O arquivo \`src/login/form.ts\` ficou menor, porque a validação foi para um lugar só.

### Como conferir

1. Abra a página de login e erre a senha de propósito.
2. Veja se o e-mail continua no campo e se o erro aparece logo abaixo dele.
3. Entre com a senha certa.

> Não testei com leitor de tela. Se isso importar agora, eu faço na próxima.

Quer que eu aplique a mesma regra no cadastro?`;
const app = await launch({ label: "leitura", size: [1440, 900] });
const { page } = app, ev = (f, ...a) => page.evaluate(f, ...a);
const mede = () => ev(() => {
  const el = document.querySelector("[data-amostra]"), q = (s) => el.querySelector(s), cs = (e) => getComputedStyle(e), px = (v) => parseFloat(v), R = (e) => e.getBoundingClientRect();
  const linhas = [];
  for (const p of el.querySelectorAll("p, li")) {
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let y = null, n = 0; const l = [];
    while (w.nextNode()) for (let i = 0; i < w.currentNode.length; i++) { const r = document.createRange(); r.setStart(w.currentNode, i); r.setEnd(w.currentNode, i + 1); const b = r.getBoundingClientRect(); if (!b.width) continue; if (y !== null && b.top - y > 12) { l.push(n); n = 0; } if (y === null || Math.abs(b.top - y) > 12) y = b.top; n++; }
    linhas.push(...l);   // só as linhas cheias: a última de cada parágrafo não conta
  }
  const lum = (c) => { const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); };
  const p = [...el.querySelectorAll(":scope > p")], fs = px(cs(p[0]).fontSize), lh = px(cs(p[0]).lineHeight), li = [...q("ul").children], a = lum(cs(p[0]).color), b = lum(cs(document.querySelector(".cv-col--chat")).backgroundColor), v = (x, y) => +((R(y).top - R(x).bottom) / fs).toFixed(2);
  linhas.sort((x, y) => x - y);
  return { fonte: fs, linha: +(lh / fs).toFixed(2), letrasPorLinha: linhas[linhas.length >> 1], maiorLinha: linhas[linhas.length - 1], entreParagrafos: v(p[0], p[1]), entreItens: v(li[0], li[1]), antesDoTitulo: v(q("ul"), q("h6")), depoisDoTitulo: v(q("h6"), q("ol")), titulo: +(px(cs(q("h5")).fontSize) / fs).toFixed(2), subtitulo: +(px(cs(q("h6")).fontSize) / fs).toFixed(2), codigo: +(px(cs(q("code")).fontSize) / fs).toFixed(2), contraste: +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1) };
});
try {
  await page.waitForSelector("#ini-q", { timeout: 20000 }); await app.go(`#/p/${ARMES_ID}/chat`); await sleep(1300);
  await ev((t) => { const l = [...document.querySelectorAll(".gc-log .gm--ai .gm__t.md")].pop(); l.innerHTML = ArmesMarkdown.render(t, { headings: false }); l.dataset.amostra = "1"; l.closest(".gc-log").scrollTop = 1e6; }, TEXTO);
  for (const tema of ["light", "dark"]) {
    await ev((t) => document.documentElement.setAttribute("data-theme", t), tema); await sleep(350); const m = await mede(); await app.shot(tema); console.log("  " + tema, JSON.stringify(m));
    ok(m.fonte >= 16, "letra de 16 px ou mais"); ok(m.linha >= 1.6 && m.linha <= 1.8, "altura da linha entre 1,6 e 1,8"); ok(m.maiorLinha <= 80 && m.letrasPorLinha >= 45 && m.letrasPorLinha <= 75, "linha de 45 a 75 letras, nunca mais de 80");
    ok(m.entreParagrafos >= m.linha / 2, "parágrafo separado por pelo menos meia linha"); ok(m.entreItens >= 0.3 && m.entreItens < m.entreParagrafos, "itens da lista com respiro, menor que o do parágrafo");
    ok(m.antesDoTitulo >= 1.5 * m.depoisDoTitulo && m.titulo > m.subtitulo && m.subtitulo > 1, "título maior que o texto e mais perto do que vem depois"); ok(m.contraste >= 7, "contraste de 7:1 ou mais");
  }
  /* quem aumenta o espaçamento (WCAG 1.4.12) não pode perder texto */
  const corta = await ev(() => { const s = document.createElement("style"); s.textContent = ".gm__t.md, .gm__t.md * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } .gm__t.md p { margin-bottom: 2em !important; }"; document.head.append(s); const l = document.querySelector("[data-amostra]"), r = l.scrollWidth > l.clientWidth + 1; s.remove(); return r; });
  ok(!corta, "aguenta o espaçamento máximo da WCAG sem cortar texto");
  const erros = app.takeErrors(); ok(!erros.length, "sem erro no console", erros.length ? erros : undefined);
} catch (e) { bad++; console.log("  !! " + (e.stack || e)); } finally { await app.close(); }
console.log(bad ? `\n${bad} falha(s)` : "\ntudo certo"); process.exit(bad ? 1 : 0);
