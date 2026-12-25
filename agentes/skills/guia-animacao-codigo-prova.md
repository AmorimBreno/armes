---
name: guia-animacao-codigo-prova
description: "Ver uma animação em instantes numa captura só, cortar no meio e achar salto, ligar o movimento reduzido, medir engasgo. Carregue antes de conferir qualquer movimento de interface."
---
# Conferir movimento

Cobre como provar uma animação com o que o app tem. Uma captura depois do clique mostra o fim, não o caminho. As duas
páginas abaixo abrem o app dentro de quadros (`iframe`) do mesmo endereço, clicam e congelam ou medem. Foram rodadas no Edge
159.

## Qual caminho

| Quero saber | Uso |
|---|---|
| se nasce do lugar certo, se algo some cedo, se duas cópias se veem ao mesmo tempo | página de instantes |
| se a saída está certa | a mesma, com `?saida` |
| o que o CSS faz com movimento reduzido | a mesma, com `?reduzido` |
| se clicar no meio dá salto | página de corte |
| GSAP, arrasto e `layout` da Motion | página de corte: ela lê o valor na tela, venha de onde vier |
| se engasga | gravação de desempenho, na seção própria |

## Onde pôr as páginas
- Vite: `src/estados/tira.html` e `src/estados/corte.html`. Abrem em `/src/estados/tira.html` no servidor de desenvolvimento
  e não entram no build.
- Next e outros: `public/tira.html`. Entra na publicação: no fim, mova as duas para `.scratch/`, para alguém poder repetir.
- Troque as constantes do começo do script: a página do app, o seletor de quem dispara e o da peça.
- Suba o app com `bash` em `segundo_plano` e abra com `capturar_tela`, com um passo `esperar` de 5.000 ms. Se faltar quadro,
  espere até 10.000. O texto em cima de cada quadro traz o valor; a imagem mostra o resto.
- O clique não faz nada em menu do Radix, que abre no `pointerdown`. Troque `.click()` por `.dispatchEvent(new
  PointerEvent("pointerdown", { bubbles: true, button: 0 }))`.
- Quadro vazio: o app proíbe `iframe` (`X-Frame-Options`, `frame-ancestors`) ou pede entrada. Use a página de estados do
  componente, que abre sem servidor.

## Página de instantes
```html
<!doctype html><meta charset="utf-8"><title>tira</title>
<style>body{margin:8px;font:13px monospace;display:flex;flex-wrap:wrap;gap:8px}div{width:460px}iframe{width:920px;height:600px;zoom:.5;display:block}</style>
<script type="module">
const pagina = "/", gatilho = "#abrir", alvo = "[role=menu]", instantes = [0, 45, 90, 135, 180, 300];
const pede = new URLSearchParams(location.search), dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));
const reduzir = (regras) => { for (const r of regras) {
  if (/reduced-motion/.test(r.media?.mediaText)) r.media.mediaText = /no-preference/.test(r.media.mediaText) ? "not all" : "all";
  if (r.cssRules) reduzir(r.cssRules);
} };
for (const t of instantes) {
  const bloco = document.body.appendChild(document.createElement("div")), q = document.createElement("iframe");
  await new Promise((ok) => { q.onload = ok; q.src = pagina; bloco.append(q); });
  const d = q.contentDocument, clicar = () => d.querySelector(gatilho).click();
  while (!d.querySelector(gatilho)) await dorme(50);
  if (pede.has("reduzido")) for (const f of d.styleSheets) try { reduzir(f.cssRules); } catch { /* folha de outro site */ }
  if (pede.has("saida")) { clicar(); await dorme(700); }
  clicar();
  await dorme(40);
  const as = d.getAnimations().filter((a) => a.timeline === d.timeline); as.forEach((a) => { a.pause(); a.currentTime = t; });
  const e = d.querySelector(alvo), c = e && getComputedStyle(e);
  bloco.prepend(`${t} ms, ${as.length} em curso, ${c ? `op ${(+c.opacity).toFixed(2)} ${c.transform}` : "alvo fora da tela"}`);
}
</script>
```
**Como ler.**
- 0 ms: opacidade 0, no tamanho de partida, junto do gatilho.
- 45 ms: já dá para saber o que está chegando. Se ainda parece vazio, a curva começa devagar demais.
- No meio: nenhum texto por cima de outro, nada cortado.
- No fim: `none` em `transform`.
- "0 em curso": não é CSS nem Web Animations, ou não existe animação. Passe à página de corte.
- Animação presa à rolagem fica de fora da contagem: ela não tem milissegundos.
- Com atraso (`delay`), o instante conta a partir do clique.
- Com `?reduzido`: `transform` fica em `none` do começo ao fim, e a opacidade ainda muda.

`?reduzido` alcança só CSS. Para a Motion, passe `reducedMotion="always"` ao `MotionConfig` quando o endereço tiver um
parâmetro que só vale em desenvolvimento. Para `matchMedia` lido no código, use o Playwright do projeto
(`page.emulateMedia({ reducedMotion: "reduce" })`) ou o `emulate` do servidor `chrome-devtools`.

## Página de corte
```html
<!doctype html><meta charset="utf-8"><title>corte</title>
<body style="font:13px monospace">
<script type="module">
const pagina = "/", gatilho = "#abrir", alvos = ["[role=menu]"], cliques = [0, 70], fim = 500;
const q = document.body.appendChild(document.createElement("iframe")), linhas = [];
q.style = "width:1200px;height:420px;display:block";
await new Promise((ok) => { q.onload = ok; q.src = pagina; });
const d = q.contentDocument, w = q.contentWindow, ler = (s) => {
  const e = d.querySelector(s); if (!e) return `${s} fora da tela`;
  const r = e.getBoundingClientRect();
  return `${s} x${r.left.toFixed(0)} y${r.top.toFixed(0)} larg${r.width.toFixed(0)} op${(+w.getComputedStyle(e).opacity).toFixed(2)}`;
};
while (!d.querySelector(gatilho)) await new Promise((ok) => setTimeout(ok, 50));
let t0;
w.requestAnimationFrame(function passo(agora) {
  const t = agora - (t0 ??= agora);
  linhas.push(`${t.toFixed(0)} ms  ${alvos.map(ler).join("  ")}`);
  if (t >= cliques[0]) { cliques.shift(); d.querySelector(gatilho).click(); linhas.push(`${t.toFixed(0)} ms  CLIQUE`); }
  if (t < fim) return w.requestAnimationFrame(passo);
  document.body.append(Object.assign(document.createElement("pre"), { textContent: linhas.join("\n"), style: "columns:2" }));
});
</script>
```
**Como ler.** Compare a linha antes do segundo `CLIQUE` com a de depois. No teste, uma transição de 300 px cortada aos 120
ms estava a 97 px e depois a 74: voltou de onde estava. Com `@keyframes`, estava a 168 e depois a 0: isso é o salto. Para os
cinco cliques, use `cliques = [0, 60, 120, 180, 240]` e veja se o último valor é o do estado certo. Clique sem efeito nas
linhas seguintes é trava: procure `isAnimating` ou `pointer-events`.

Para gesto, troque o clique por `dispatchEvent` de `PointerEvent`. Isso prova o cálculo, não a sensação do dedo.

## GSAP e Motion parados num instante
- GSAP: em desenvolvimento, guarde a linha do tempo em `window` e chame `tl.pause().progress(0.5)` antes da foto. Cena de
  rolagem: `capturar_tela` com `rolar` até o meio dela.
- Motion: `animate()` devolve controles com `.pause()` e `.time`. `layout` e arrasto não param: use a página de corte.

## Engasgo
1. Reproduza com dado grande: lista de 500, texto longo, a página inteira em volta.
2. Com o servidor `chrome-devtools`: `emulate` com o processador 4 vezes mais lento, e grave o desempenho durante a
   animação. Cada `emulate` troca todos os ajustes anteriores, então mande todos juntos.
3. Sem ele, o que dá para afirmar vem do código: quais propriedades se movem, em quantos elementos, e se algo grava estado
   por quadro. Escreva "propriedades baratas, fluidez não medida".
4. Causa antes de remédio. Layout a cada quadro pede `transform`. Pintura grande pede tirar sombra e borrão. Script longo
   pede tirar trabalho daquele instante, ou CSS no lugar da animação por script.

Quadros por segundo medidos numa janela escondida não provam nada. O orçamento é 16,7 ms por quadro a 60 Hz e 8,3 ms a 120
Hz.

## Armadilhas

| Parece | É |
|---|---|
| a animação não roda na máquina do usuário | "Efeitos de animação" está desligado no Windows, e o app respeita |
| o teste visual do Playwright aprovou | `toHaveScreenshot` leva a animação ao fim antes da foto |
| o relógio falso do teste adiantou a animação | ele controla `requestAnimationFrame` e temporizador, não o CSS |
| a captura saiu com a seção apagada | a entrada por rolagem estava no meio: role até ela e espere |

## Só o olho decide
Se o quique agrada, se a troca parece um objeto só, se a sequência parece onda ou fila. Escreva em `nao_conferido` o que
olhar e quando: "abra e feche o menu depressa: o canto de cima à esquerda deve ficar parado".

Conferido em 25/12/2026.
