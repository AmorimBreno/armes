---
name: guia-animacao-codigo
description: "Tempos, curvas, ferramenta por caso e receitas de movimento de interface: menu, aviso, lista, aba, sanfona, troca de tela, rolagem, gesto, movimento reduzido. Carregue antes de escrever ou consertar uma animação."
---
# Animação de interface: tempos e receitas

Cobre como programar o movimento. Quanto movimento o app tem é do `guia-animacao`; vídeo e canvas, do `guia-motion`. As faixas
valem para "pouco" e "normal"; no "pouco", menu, aviso e diálogo ficam em 160 a 200 ms. Os números do projeto vencem.

## Qual caminho

| O que se move | Entra | Sai | Curva | Com o quê |
|---|---|---|---|---|
| botão pressionado, `scale(.97)` | 100 a 160 | igual | sai suave | CSS |
| cor ao passar o mouse | 120 a 160 | igual | `ease` | CSS, dentro de `@media (hover: hover)` |
| dica de ferramenta | 150; a do vizinho abre na hora | 100 | sai suave | componente do projeto |
| menu, seleção, balão | 160 a 200 | 100 a 140 | sai suave | componente do projeto, ou CSS |
| aviso que some | 200 | 140 | sai suave | componente do projeto |
| diálogo | 200 a 300 | 150 a 200 | sai suave | componente do projeto |
| gaveta | 250 a 300 | 200 | sai suave | componente do projeto; com arrasto, mola |
| indicador de aba, item que muda de lugar | 200 a 300 | | vai e volta | função de medir e inverter, ou Motion `layout` |
| sanfona pequena | 200 a 250 | 150 a 200 | vai e volta | CSS com `grid-template-rows` |
| troca de página | 200 a 280 | | vai e volta | View Transitions |
| progresso, segurar para apagar | o tempo real | 200 | linear | CSS |

Tempos em ms. "Sai suave" anda quase tudo no começo, por isso parece resposta. "Vai e volta" serve ao que já estava na tela.
`ease-in` em entrada atrasa o que a pessoa está olhando: não use.

```css
:root {
  --t-toque: 120ms; --t-entra: 180ms; --t-sai: 130ms; --t-move: 240ms;
  --sai-suave: cubic-bezier(.2, .8, .2, 1);
  --vai-e-volta: cubic-bezier(.77, 0, .175, 1);
  /* mola com 1,5% de sobra; usar com 500ms: ela chega ao lugar perto dos 250 */
  --mola: linear(0, .111, .329, .551, .73, .857, .938, .984, 1.006, 1.014, 1.015, 1.012, 1.009, 1.006, 1.003, 1.002, 1);
}
```

**Mola.** Em Motion, comece por `{ type: "spring", visualDuration: 0.3, bounce: 0 }`. `bounce` de 0,1 a 0,3 só depois de um
arrasto que tinha impulso. A mola em `linear()` não herda velocidade: se a pessoa interrompe com o dedo, use a de Motion.

**Coreografia.** Uma entrada por contêiner: o diálogo entra, o conteúdo dele já está lá. Em lista que aparece pela primeira
vez, 30 a 50 ms entre itens, até 8 itens, e nada ao voltar para a tela. Dado que a pessoa está lendo não se mexe.

## Pacotes

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| saída do React, layout, elemento que vira outro, gesto | `motion`, de `motion/react`; no Vue, `motion-v` | é um fade ou uma cor | MIT |
| linha do tempo longa, cena presa à rolagem, texto por letra | `gsap` e `@gsap/react` | é microinteração; o produto é um editor visual de animação que concorre com o Webflow | própria, gratuita |
| lista simples que só ganha e perde itens | `@formkit/auto-animate` | você precisa mandar no tempo: o padrão entra em 375 ms, acelerando | MIT |
| número que muda | `@number-flow/react` | relógio, tabela, valor que chega a cada segundo | MIT |
| aviso | `sonner`, ou o do Base UI | o projeto já tem outro | MIT |
| rolagem amaciada em página de apresentação | `lenis` | app, painel, documentação | MIT |
| arrasto e pinça sem Motion | `@use-gesture/react` | Motion já está no projeto; parado desde 2024 | MIT |

Mantenha onde já existe, sem levar a projeto novo: `vaul` (sem manutenção), `@react-spring/web`, `animejs`, `tw-animate-css`
(usa `@keyframes`, que não retoma do meio).

## Receitas

As de CSS e a de medir e inverter foram rodadas e cortadas no meio num Chromium. As de Motion, Base UI, Radix e GSAP seguem a
documentação e não foram rodadas aqui.

**Menu em CSS puro.** Entra, sai e retoma do meio, sem biblioteca.
```css
.menu {
  transform-origin: var(--origem, top left);
  transition: opacity var(--t-entra) var(--sai-suave), transform var(--t-entra) var(--sai-suave),
    display var(--t-entra) allow-discrete;
}
@starting-style { .menu { opacity: 0; transform: scale(.96); } }
.menu[hidden] { display: none; opacity: 0; transform: scale(.96); transition-duration: var(--t-sai); }
@media (prefers-reduced-motion: reduce) {
  .menu, .menu[hidden] { transform: none; transition-duration: 100ms; }
  @starting-style { .menu { transform: none; } }
}
```
No Base UI, os mesmos valores vão em `&[data-starting-style], &[data-ending-style]`, com `transform-origin:
var(--transform-origin)`. Diálogo não tem origem: cresce do centro. `popover` e `<dialog>` nativos podem perder a saída fora
do Chromium.

**No Radix a saída só existe com `@keyframes`.** Ele desmonta a peça sem esperar transição, e o bloco acima some na hora ao
fechar. Escreva as duas pontas como animação, ou use `forceMount` com a Motion.
```css
.menu { transform-origin: var(--radix-dropdown-menu-content-transform-origin); }
.menu[data-state="open"] { animation: abre var(--t-entra) var(--sai-suave); }
.menu[data-state="closed"] { animation: fecha var(--t-sai) var(--sai-suave) forwards; }
@keyframes abre { from { opacity: 0; transform: scale(.96); } }
@keyframes fecha { to { opacity: 0; transform: scale(.96); } }
@media (prefers-reduced-motion: reduce) {
  @keyframes abre { from { opacity: 0; } }
  @keyframes fecha { to { opacity: 0; } }
}
```

**Avisos em rajada.** A posição vem de um número, não de `@keyframes`: quando chega outro, os antigos andam de onde estão.
```css
.aviso {
  position: absolute; bottom: 0;
  transform: translateY(calc(var(--i) * -100% - var(--i) * 8px));
  transition: transform 200ms var(--sai-suave), opacity 200ms var(--sai-suave);
}
@starting-style { .aviso { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) {
  .aviso { transition: opacity 100ms; }
  @starting-style { .aviso { transform: translateY(calc(var(--i) * -100% - var(--i) * 8px)); } }
}
```

**Indicador de aba, sem biblioteca.** Mede antes, muda de verdade, e anima a diferença. Serve a qualquer troca de lugar.
```js
function mover(traco, aba) {
  const antes = traco.getBoundingClientRect();
  Object.assign(traco.style, { left: `${aba.offsetLeft}px`, width: `${aba.offsetWidth}px` });
  traco.getAnimations().forEach((a) => a.cancel());
  const depois = traco.getBoundingClientRect();
  if (!antes.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const de = `translateX(${antes.left - depois.left}px) scaleX(${antes.width / depois.width})`;
  traco.animate([{ transformOrigin: "0 0", transform: de }, { transformOrigin: "0 0", transform: "none" }],
    { duration: 240, easing: "cubic-bezier(.77, 0, .175, 1)" });
}
```
Medir antes de cancelar é o que faz a interrupção continuar do lugar. Escala deforma texto e canto: use em traço e fundo. Em
React com Motion no projeto, o mesmo efeito é `layoutId`, um por instância na tela.

**Sanfona.** `visibility` tira o conteúdo fechado do Tab.
```css
.dobra { display: grid; grid-template-rows: 0fr; visibility: hidden;
  transition: grid-template-rows var(--t-move) var(--vai-e-volta), visibility var(--t-move); }
.dobra > div { min-height: 0; overflow: hidden; }
.dobra.aberta { grid-template-rows: 1fr; visibility: visible; }
@media (prefers-reduced-motion: reduce) { .dobra { transition: none; } }
```
Refaz o layout a cada quadro: serve a um bloco pequeno, não a uma tela inteira de conteúdo abaixo dele.

**Lista que perde item, em React.** O espaço fecha enquanto o item some.
```tsx
<MotionConfig reducedMotion="user">
  <ul className="relative">
    <AnimatePresence mode="popLayout" initial={false}>
      {itens.map((i) => (
        <motion.li key={i.id} layout exit={{ opacity: 0, scale: 0.97 }}
          transition={{ type: "spring", visualDuration: 0.25, bounce: 0 }}>{i.nome}</motion.li>
      ))}
    </AnimatePresence>
  </ul>
</MotionConfig>
```
`popLayout` pede pai posicionado (`relative`) e, se o filho é componente seu, `ref` repassado ao elemento. `initial={false}`
evita a cascata na abertura. `key` com índice faz sair o item errado. O padrão da Motion ignora o ajuste do sistema: o
`MotionConfig` com `"user"` vai na raiz do app, uma vez.

**Motion dentro do Base UI.** `open` controlado, `AnimatePresence` em volta, `keepMounted` no `Portal` e `render={<motion.div
/>}` no `Popup`. Anime `opacity` junto, porque é por ela que o componente percebe que acabou.

**Troca de página ou de vista.** Os dados chegam antes: a tela congela enquanto a função roda.
```js
function trocar(mudar) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return mudar();
  document.startViewTransition(mudar);
}
```
- Entre páginas do servidor basta `@view-transition { navigation: auto; }` no CSS das duas.
- React a partir da 19.3 exporta `<ViewTransition>`; o movimento reduzido continua por sua conta, em CSS.
- Durante a transição a página não recebe clique. Para animar uma peça e manter o resto vivo, são precisas as duas regras:
  `:root { view-transition-name: none; }` e `::view-transition { pointer-events: none; }`.
- Nome repetido na tela cancela tudo. Uma transição nova joga a anterior para o fim.

**Aparecer ao rolar, sem script.** Onde não há suporte, o conteúdo já está visível.
```css
@media (prefers-reduced-motion: no-preference) {
  @supports (animation-timeline: view()) {
    .revela { animation: revela linear both; animation-timeline: view(); animation-range: entry 0% cover 25%; }
  }
}
@keyframes revela { from { opacity: 0; transform: translateY(8px); } }
```

**Cena presa à rolagem, só no nível "bem animado".** O ramo reduzido não cria a cena: o conteúdo segue em coluna.
```tsx
gsap.registerPlugin(useGSAP, ScrollTrigger);
useGSAP(() => {
  gsap.matchMedia().add("(prefers-reduced-motion: no-preference) and (min-width: 768px)", () => {
    gsap.timeline({ scrollTrigger: { trigger: raiz.current, start: "top top", end: "+=150%", pin: true, scrub: 0.5 } })
      .to(".etapa-1", { opacity: 0 }).from(".etapa-2", { opacity: 0, y: 24 });
  });
}, { scope: raiz });
```

**Gesto.** Dedo na peça: segue 1 para 1, sem curva. Ao soltar: mola que recebe a velocidade. Fecha se passou de 40% do caminho
ou se a velocidade foi maior que 0,11 px/ms; no sentido errado, resiste em vez de parar seco. Efeito que apaga só vale ao
soltar. Use `touch-action`, `setPointerCapture`, e um botão que faça o mesmo.

## Armadilhas

| Por hábito | O que vale hoje | Como se descobre |
|---|---|---|
| `framer-motion` | `motion/react`; projeto com o antigo segue nele | `package.json` |
| "SplitText e ScrollTrigger são pagos" | tudo no `gsap` é gratuito | licença em `node_modules/gsap` |
| "rolagem por CSS não funciona no Firefox" | funciona desde a 159; ainda assim use `@supports` | MDN |
| animar `height`, `top`, `left`, `width` | `transform`, medindo e invertendo | gravação de desempenho mostra layout por quadro |
| variável CSS no pai para mover muitos filhos | `transform` direto em cada um | estilo recalculado em todos |
| `setState` a cada quadro | referência, ou `useMotionValue` | a tela inteira redesenha |
| `will-change` em tudo | só na peça que engasgou, medida | memória da placa sobe |
| borrão animado de 20 px | até 10 px, ou borrão parado com opacidade | engasga em celular |
| `transition` numa peça que o React recria | `key` estável | entra de novo a cada mudança |
| hover que move, no celular | dentro de `@media (hover: hover) and (pointer: fine)` | fica preso depois do toque |
| trocar `transition` por `0.01ms` no modo reduzido | variante da peça: sem deslocar, fade de até 120 ms | a mudança passa sem ninguém notar |

## Como conferir
As páginas de instantes e de corte no meio, e o que fazer com GSAP e Motion, estão no `guia-animacao-codigo-prova`.

Conferido em 25/12/2026.
