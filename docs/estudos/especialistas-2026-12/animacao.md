# Animação de interface: pesquisa para o especialista `animacao`

Data: 24/12/2026. Os números são decisões para o prompt e o guia; a origem de cada um está na seção 11.

## 1. Resumo: o que muda nos prompts

1. A primeira decisão é se deve animar. "Não animar" é uma entrega válida.
2. Ordem de ferramenta: CSS, depois WAAPI, depois Motion (React/Vue) ou GSAP (linha do tempo e cena de rolagem). Não instalar biblioteca para um fade.
3. Durações, curvas e molas viram tokens fixos. Os do projeto têm prioridade.
4. Interrupção, saída e movimento reduzido fazem parte do pronto, não de um segundo passo.
5. A prova são quadros em instantes definidos e valores amostrados. Um screenshot do estado final não prova animação.
6. O conhecimento antigo do modelo está errado: rolagem dirigida por CSS e view transitions entre documentos já são Baseline; o GSAP é gratuito; o Vaul está sem manutenção.

## 2. Método

1. **Ler o projeto**: pilha, bibliotecas, tokens, primitivos (Base UI, Radix). Criar sistema paralelo é defeito.
2. **Filtrar por frequência.** Teclado ou centenas de vezes por dia: sem animação. Dezenas: cor ou opacidade até 150 ms, ou nada. Ocasional (modal, gaveta, toast): padrão. Rara: pode ter graça. O que encanta na primeira vez atrasa na quinquagésima.
3. **Nomear o propósito**: resposta ao toque, continuidade espacial, mudança de estado, evitar salto, explicação. Sem um deles, não construir. Dado que está sendo lido não se mexe por estilo.
4. **Dar papéis** quando várias coisas mudam: quem lidera, quem acompanha, o que só esmaece, o que fica parado. Uma entrada por contêiner, senão vira fila.
5. **Definir origem e caminho.** O menu nasce do gatilho; o que entrou por um lado sai por ele; avançar e voltar têm direções opostas.
6. **Escolher ferramenta, propriedades e tempo** (seções 3 e 4).
7. **Separar o gesto em duas fases.** Dedo no elemento: 1:1, sem curva nem mola. Ao soltar: mola com a velocidade herdada, e destino escolhido pela velocidade, não só pela posição (Apple). Efeito leve pode disparar durante o gesto; destrutivo, só no fim (Rauno Freiberg).
8. **Interromper de propósito**: fechar enquanto abre, cinco cliques seguidos, Escape no meio, clique atrás durante a saída.
9. **Conferir quadro a quadro** (seção 9), com e sem movimento reduzido.

## 3. Régua

**Tempo e curva**

| Caso | Duração | Curva |
|---|---|---|
| Pressionar botão | 100 a 160 ms, `scale(0.97)` | ease-out |
| Cor no hover | 100 a 150 ms | `ease` |
| Tooltip | 125 a 150 ms; o vizinho abre na hora | ease-out |
| Menu, popover, select | entra 150 a 250, sai 100 a 150 ms | ease-out |
| Modal | entra 200 a 300, sai 150 a 200 ms | ease-out |
| Gaveta de tela inteira | até 500 ms | `--ease-drawer` |
| Mover ou transformar o que já está na tela | 200 a 300 ms | ease-in-out |
| Transição de vista ou página | 200 a 300 ms | ease-in-out |

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
```

- Teto de 300 ms, salvo gaveta (500) e toast (cerca de 400, `ease`). É mais rígido que a fonte: Kowalski aceita modal de 200 a 500 ms. A NN/g diz que 500 ms já arrasta: a exceção só vale com curva que anda quase tudo no começo.
- Saída mais curta que a entrada. `ease-in` não entra em UI. A NN/g e o Material admitem acelerar na saída; só usar se o projeto já segue esse sistema.
- `linear` só para tempo ou movimento constante (progresso, segurar para apagar, marquee).

**Molas**

- Padrão sem quique: Motion `{type: "spring", visualDuration: 0.3, bounce: 0}`.
- Quique 0,1 a 0,3 só depois de gesto com impulso. Acima de 0,4 parece exagero (Apple).
- Apple: amortecimento 100% por padrão, 80% quando há impulso.

**Forma e conjunto**

- Nunca `scale(0)`: partir de 0,95 a 0,98 com opacidade 0 (Kowalski aceita de 0,9 a 0,97).
- `transform-origin` no gatilho (`var(--transform-origin)` no Base UI; `--radix-<componente>-content-transform-origin` no Radix). Modal fica no centro.
- Escalonamento: 30 a 80 ms entre itens, grupo pronto em cerca de 300 ms, nunca em menu ou lista de uso frequente.
- Nada espera animação para ficar clicável. O estado muda no clique, não no fim.
- Item que sai libera o espaço na hora, e os vizinhos se movem junto.
- Gesto de dispensar aceita distância (40 a 50% do percurso, Kowalski) **ou** velocidade (Sonner: mais de 0,11 px/ms; na borda, resistência em vez de parada seca).
- Alvo de toque de 44 px ou mais; hover com movimento dentro de `@media (hover: hover) and (pointer: fine)`.

**Desempenho**

- Orçamento por quadro: 16,7 ms (60 Hz) e 8,3 ms (120 Hz). Projetar para o menor.
- Camadas (Motion): melhor é `transform`, `opacity`, `filter`, `clip-path` por CSS ou WAAPI, que podem sair da thread principal (depende do navegador). Depois, as mesmas por `requestAnimationFrame` (GSAP, por exemplo). Cores e sombras repintam. `width`, `height`, `top`, `margin` refazem o layout. O pior é alternar leitura e escrita no DOM.
- Sem `transition: all`. Sem `setState` por quadro. Sem mover filhos por variável CSS no pai (recalcula todos).
- `will-change` só com problema observado. Blur animado até 10 px (a ferramenta Framer avisa acima disso, segundo a Motion; Kowalski põe o limite em 20).

**Acessibilidade**

- Com `prefers-reduced-motion`: tirar deslocamento, zoom, paralaxe e quique; manter esmaecimento e cor que ajudam a entender. Zerar tudo não é o padrão. Arrasto 1:1 continua.
- Quase nada disso é automático. Motion: o padrão do `MotionConfig` é `reducedMotion="never"`; com `"user"`, desliga transform e layout e mantém opacidade e cor. GSAP: escrever o ramo reduzido em `gsap.matchMedia()`. View transitions, inclusive `<ViewTransition>` do React: regra própria em CSS. O Lenis respeita por padrão (`respectReducedMotion`).
- Movimento automático com mais de 5 s ao lado de outro conteúdo precisa de pausa (WCAG 2.2.2). Desligar animação disparada por interação é a 2.3.3 (AAA).

## 4. Bibliotecas e ferramentas

| Nome (pacote) | Para quê | Quando não usar | Licença | Última versão |
|---|---|---|---|---|
| CSS (transition, `@starting-style`, `linear()`) | hover, pressão, entrada, mola pronta | sair do DOM no React; arrasto | nativo | |
| Motion (`motion`, importar de `motion/react`; Vue: `motion-v`) | saída, layout, elemento compartilhado, gesto, mola | um fade simples | MIT | 15.0.3, 15/12/2026; `motion-v` 2.15.0, 20/12 |
| GSAP (`gsap`, `@gsap/react`) | linha do tempo complexa, ScrollTrigger, SplitText, SVG | microinteração de produto; ferramenta visual sem código que concorra com o Webflow (proibido) | própria, gratuita, não é código aberto | 3.15.1, 04/11/2026 |
| AutoAnimate (`@formkit/auto-animate`) | lista simples que ganha, perde e reordena | se precisa de controle: o padrão entra em 375 ms com `ease-in` | MIT | 0.11.0, 23/11/2026 |
| Lenis (`lenis`) | rolagem suave em site de vitrine | app, painel, documentação; rolagem aninhada exige cuidado | MIT | 1.3.32, 18/12/2026 |
| React Spring (`@react-spring/web`) | projeto que já usa; integração com react-three-fiber | projeto novo de DOM (11 em beta) | MIT | 10.1.2, 24/06/2026 |
| Use Gesture (`@use-gesture/react`) | gesto sem Motion (pinça, roda) | se o Motion já resolve | MIT | 10.3.1, 03/2024, parado |
| Anime.js (`animejs`) | projeto que já usa; SVG e canvas sem framework | trocar o que funciona (5.x tem quebras) | MIT | 5.1.0, 16/12/2026 |
| NumberFlow (`@number-flow/react`) | número que muda | texto estático | MIT | 0.6.2, 18/07/2026 |
| Base UI (`@base-ui/react`) | menu, diálogo, gaveta com estados `data-starting-style`/`data-ending-style` | projeto já em outro primitivo | MIT | 1.10.0, 18/12/2026 |
| Sonner (`sonner`) | toast | projeto que já tem outro | MIT | 2.0.8, 09/08/2026 |
| Vaul (`vaul`) | manter onde já existe | código novo: o README diz sem manutenção | MIT | 1.1.2, 12/2024 |
| `tw-animate-css` | classes de animação no Tailwind 4 | movimento interrompível (usa keyframes) | MIT | 1.5.0, 15/12/2026 |

**Padrão por caso**

| Caso | Usar |
|---|---|
| Hover, pressão, alternância | CSS transition |
| Entrada ao montar | `@starting-style` (Baseline desde 08/2024) |
| Saída no React | os atributos do primitivo (`data-ending-style`); senão, Motion `AnimatePresence` |
| Motion dentro do Base UI | popup que sai do DOM: `open` controlado, `AnimatePresence` em volta, `keepMounted` no `Portal`, `render={<motion.div/>}` no `Popup`; animar `opacity` junto, porque é assim que o Base UI percebe o fim |
| Lista que reordena, indicador de aba, card que vira detalhe | Motion `layout`, `popLayout`, `layoutId` (único por instância). `popLayout` pede pai com `position` diferente de `static` e, se o filho direto é componente próprio, `ref` repassado ao DOM |
| Indicador que se move durante navegação pesada | CSS ou WAAPI (`layoutId` roda na thread principal) |
| Troca de vista ou página | View Transitions; React 19.3 já exporta `<ViewTransition>` e `addTransitionType` |
| Progresso de rolagem, revelar | `animation-timeline: view()` com `@supports`; ou `IntersectionObserver` |
| Mola sem biblioteca | `linear()` gerado (função `spring()` do pacote `motion`: `"transform " + spring(0.3, 0)` devolve duração e curva; a geração pelo MCP é paga; não instalar o `css-spring` do npm, que é outro projeto, parado em 2017). Não herda velocidade: se a pessoa interrompe, usar mola da Motion |
| Altura até `auto` | accordion pequeno: Motion `height: "auto"`; só Chromium: `interpolate-size` |
| Cena de vitrine com pin e scrub | GSAP ScrollTrigger com `useGSAP` |

**Suporte (web-features e MDN, 24/12/2026)**

- View transitions no mesmo documento: Baseline desde 14/10/2025. Entre documentos: desde 08/12/2026 (Firefox 162).
- Rolagem dirigida: Baseline desde 27/10/2026 (Firefox 159). Disparada por rolagem: só Chromium.
- `linear()`: amplamente disponível. `interpolate-size`, `calc-size()`, `overlay` e view transition por elemento: não são Baseline.
- Sem `overlay`, a saída de `popover` e `dialog` pode ser cortada fora do Chromium.
- Em app Electron o alvo é o Chromium embutido; conferir a versão antes de usar recurso só dele.

**Armadilha conferida no Edge 159, por dois testes separados:** durante uma view transition a página não recebe clique. Para animar só um elemento e manter o resto vivo são necessárias as duas regras: `:root{view-transition-name:none}` e `::view-transition{pointer-events:none}`. Uma só não bastou. Além disso: uma transição nova faz a anterior pular para o fim; nome repetido na tela cancela a transição; a página congela durante o callback, então os dados vêm antes. Para algo que a pessoa interrompe, usar mola, não view transition.

## 5. MCPs e linhas de comando

| Ferramenta | Pacote ou endereço | Mantém | Serve para |
|---|---|---|---|
| Motion AI Kit | `npx motion-ai` (14.5.0, MIT); MCP em `https://mcp.motion.dev` | Motion (Matt Perry) | docs atuais (`search-motion-docs`) e skills. Pagos (Motion+): gerar mola CSS, editar curva, auditoria de desempenho (Performance Doctor). O instalador copia skills e grava a configuração de MCP do agente: no catálogo, usar só o endereço |
| Chrome DevTools MCP | `chrome-devtools-mcp` (1.17.0, BSD-3-Clause) | equipe do Chrome | `emulate` (`prefersReducedMotion`, `cpuThrottlingRate`; cada chamada substitui as anteriores, então passar tudo junto), `performance_start_trace`, `screencast_start` (mp4, gravador do próprio Chrome, sem ffmpeg), `evaluate_script`. Envia estatística de uso ao Google por padrão: ligar com `--no-usage-statistics` |
| Playwright MCP | `@playwright/mcp` (0.0.88, Apache-2.0) | Microsoft | `browser_emulate_media` com `reducedMotion` (sem opção extra); `browser_start_video` e tracing com `--caps=devtools` |
| Playwright | `playwright` (1.66.1, Apache-2.0) | Microsoft | `page.screencast` (`onFrame` entrega JPEG com instante; desde 1.59), `recordVideo`, `emulateMedia`, `_electron` (experimental) |

Indicar no catálogo o Motion (gratuito) e um dos dois navegadores. Nada liga sem o ok do usuário.

## 6. Skills e prompts públicos

| Onde (github.com/) | Licença | O que aproveitar |
|---|---|---|
| `emilkowalski/skills` (`82d613b`) | MIT | a melhor fonte: `animate`, `review-animations`, `interrupt-ui`, `choreograph`, `gestures`, `animation-performance`, `apple-design` |
| `motiondivision/ai-kit` (`293de53`) | MIT, segundo o `package.json` do `motion-ai` e o próprio servidor; o repositório não tem arquivo de licença na raiz | tabela CSS ou Motion, regras React; ler, não copiar sem o arquivo |
| `greensock/gsap-skills` (`aed9cfd`) | MIT | `gsap-react`, ScrollTrigger, `matchMedia()`; ignorar o "GSAP por padrão" (interesse do fornecedor) |
| `jakubkrehel/make-interfaces-feel-better` | MIT | `animations.md`: três repetições, troca de ícone, foco em menu fechado |
| `vercel-labs/web-interface-guidelines` | MIT | seção Animations |

Candidatas a skill externa, sem alteração: `animate`, `review-animations`, `interrupt-ui` e `gestures`, de Kowalski.

## 7. Vícios de modelo

| Vício | Pedir no lugar |
|---|---|
| Fade com subida em toda seção; card que levanta no hover | animar o que responde a uma ação ou mostra mudança; dizer o que ficou parado |
| `transition: all 0.3s ease-in-out` | propriedades listadas, curva e duração da tabela |
| `delay: i * 0.1` em qualquer lista | sem escalonamento em UI frequente; senão 30 a 80 ms com teto |
| `@keyframes` em menu, toast, alternância | transition ou mola, que partem do valor atual |
| `AnimatePresence mode="wait"` por reflexo | `popLayout`; `wait` só quando sobrepor ficaria quebrado |
| `isAnimating` que ignora cliques | apagar a trava |
| Importar `framer-motion` | `motion/react` |
| `* { animation: none !important }`, ou nada | variante reduzida por componente; `MotionConfig reducedMotion="user"` na raiz (sem isso a Motion ignora o ajuste) |
| Animar `height`, `top`, `width`; `will-change` em tudo | `transform`, FLIP (`layout`); `will-change` só com medida |
| "GSAP SplitText é pago", "scroll-driven não funciona no Firefox" | conferir versão, licença e suporte antes de decidir |
| "Roda a 60 fps" sem medir; "ficou fluido" | dizer o que foi medido, onde, e o que só o olho decide |

## 8. Exemplos

**Menu**
- Fraco: `transition: all 300ms ease-in` com `transform: scale(0)` no centro.
- Bom: `transition: opacity 180ms var(--ease-out), transform 180ms var(--ease-out)`, de `scale(0.96)`, origem `var(--transform-origin)`, saída em 130 ms.

**Toast que chega em rajada**
- Fraco: `animation: entrar 400ms forwards`. O segundo toast faz o primeiro saltar; fechar no meio pula para o fim.
- Bom: transition em `transform` e `opacity` com `@starting-style`; cada mudança parte de onde o elemento está.

**Remover item da lista**
- Fraco: o item esmaece e só depois os outros sobem; na próxima montagem todos entram em cascata.
- Bom: `AnimatePresence mode="popLayout" initial={false}` com `layout` nos irmãos; saída de 150 ms enquanto o espaço fecha.

**Movimento reduzido**
- Fraco: regra global que zera durações; o toast passa a aparecer e sumir sem aviso.
- Bom: o toast só esmaece em 200 ms; o deslocamento e o quique saem.

**Entrega**
- Fraco: "Adicionei animações suaves. Testei e está ótimo" com um screenshot do menu aberto.
- Bom: "Quadros em 0, 45, 90, 135 e 180 ms: opacidade 0, 0,7, 0,94... Fechar aos 70 ms: sem salto. Reduzido: só opacidade. Não testei em toque real."

## 9. Como conferir

Os itens 1, 2, 4 e 5 foram executados em Edge 159 sem interface, por protocolo do DevTools.

**1. Parar e percorrer** (CSS transitions, keyframes, WAAPI, view transitions e o que a Motion entrega à WAAPI):

```js
// disparar a mudança e, em seguida:
const a = document.getAnimations(); a.forEach(x => x.pause());
for (const t of [0, 45, 90, 135, 180]) {
  a.forEach(x => (x.currentTime = t));
  // ler getComputedStyle(el).transform / opacity, ou capturar a tela
}
```

`@starting-style` em elemento recém-inserido aparece na lista. Para modelo com visão: juntar as capturas numa página, uma sob a outra, e capturar essa página. Sai uma tira de filme numa única imagem, sem ffmpeg.

**2. Salto na interrupção.** Gravar o valor a cada `requestAnimationFrame` e disparar o contrário no meio:

```js
const out = [], t0 = performance.now();
(function f() {
  out.push([Math.round(performance.now() - t0), getComputedStyle(el).transform]);
  if (performance.now() - t0 < 600) requestAnimationFrame(f);
})();
```

No teste, a transition leu 290 px antes e depois da inversão; o keyframe foi de 125 para 300 px na mesma hora. Salto é isso.

**3. O que não aparece em `getAnimations()`**: GSAP, `layout` e arrasto da Motion (rodam em `requestAnimationFrame`). Usar a amostragem acima, `tl.pause().progress(0.5)` no GSAP ou `.pause()` e `.time` nos controles da Motion. O painel Animations também não vê `requestAnimationFrame`.

**4. Movimento reduzido**: `page.emulateMedia({reducedMotion: 'reduce'})`, `emulate` do DevTools MCP, ou CDP `Emulation.setEmulatedMedia`. No Windows 11 o ajuste é Configurações > Acessibilidade > Efeitos visuais > Efeitos de animação; conferir antes de concluir que "a animação quebrou".

**5. Câmera lenta**: painel Animations (também edita duração e atraso) ou CDP `Animation.setPlaybackRate` com 0,1.

**Armadilhas**
- `toHaveScreenshot` do Playwright usa `animations: "disabled"` por padrão: leva ao fim as animações finitas.
- `page.clock` controla `requestAnimationFrame` e timers; não usar para CSS nem WAAPI.
- Quadro por segundo medido em navegador sem interface não vale como prova de fluidez. Também não consegui observar, assim, se uma animação continua com a thread principal ocupada.

**Desempenho**: trace no painel Performance (quadros perdidos, layout por quadro), Rendering > Paint flashing, CPU 4x, e aparelho real para gesto e 120 Hz. CPU lenta no desktop não simula GPU fraca.

**Só o olho decide**: se o quique agrada, se o crossfade parece um objeto só, se o escalonamento parece onda ou fila. Dizer o instante a olhar.

## 10. Proposta

### Prompt (`agentes/animacao.md`)

- **Quem é**: engenheiro de interface especialista em movimento; entrega movimento justificado, imediato, interrompível e conferido em quadros.
- **Como trabalhar**: os passos da seção 2, uma linha cada.
- **Régua**: teto de 300 ms (gaveta 500, toast 400); saída mais curta; nunca `ease-in`, `scale(0)` ou `transition: all`; origem no gatilho; `transform` e `opacity`; retoma do valor atual; nada bloqueia clique; reduzido sem deslocamento.
- **Escolhas**: CSS > WAAPI > Motion; GSAP para linha do tempo e cena de rolagem; primitivo pronto para menu, gaveta e toast; não trocar a biblioteca do projeto sem pedir.
- **Exemplo**: o do toast.
- **Vícios**: os seis primeiros da seção 7 e "não dizer que está fluido sem medir".
- **Entrega**: por elemento, propósito, propriedades, tempo, interrupção e versão reduzida; o que ficou parado e por quê; quadros ou valores; o que só o olho ou o aparelho decide.

### Guias sob demanda

- `movimento-fundamentos` (serve também ao Chefe): frequência, propósito, tempos, curvas, molas, origem, coreografia, movimento reduzido.
- `movimento-web`: receitas (botão, popover, modal, gaveta, toast, accordion, aba, lista), Motion, view transitions, rolagem, suporte, desempenho.
- `movimento-gestos`: fases, velocidade, resistência, `touch-action`, captura de ponteiro, segurar para confirmar e a projeção de momento da Apple: `posição + (v/1000) * d / (1 - d)`, com `d` perto de 0,998.
- `movimento-conferir`: a seção 9.

### Elenco

`animacao` e `motion` se confundem, porque Motion é o nome da principal biblioteca de `animacao`. Sugestão: renomear `motion` para `motion-graphics`. Como `revisor-ui` olha a tela parada, o Chefe deve chamar `animacao` para revisar movimento, ou o roteiro de interrupção entra em `revisor-ui`.

`animacao` precisa gravar, rodar comandos e usar navegador. A tira de filme pede modelo com visão; a amostragem de valores não. Nada aqui depende do fabricante do modelo.

## 11. Fontes

| Fonte | Sustenta |
|---|---|
| github.com/emilkowalski/skills | frequência, curvas, durações, escala, interrupção, coreografia, gestos, desempenho |
| rauno.me/craft/interaction-design | intenção, gesto, ação destrutiva no fim, frequência |
| developer.apple.com/videos/play/wwdc2018/803 | amortecimento 100% e 80%, projeção de momento (a fórmula peguei da skill `apple-design`) |
| developer.apple.com/videos/play/wwdc2023/10158 | quique 0 por padrão, cautela acima de 0,4 |
| nngroup.com/articles/animation-duration | 100 a 500 ms, saída mais curta, excesso é o erro comum |
| github.com/material-components/material-web (tokens `v0_192`) e androidx `ExpressiveMotionTokens`/`StandardMotionTokens` | contraponto: curtas 50 a 200, médias 250 a 400 ms; molas espaciais com amortecimento 0,9 (padrão) e 0,6 a 0,8 (expressivo) |
| motion.dev/magazine/web-animation-performance-tier-list | camadas de desempenho |
| motion.dev/docs (spring, react-accessibility, ai-kit) e CHANGELOG do repositório | `visualDuration`, `reducedMotion`, `x`/`y` acelerados desde 14.2, `inert` na saída desde 15.0 |
| web.dev/articles/animations-guide | `transform`, `opacity`, `will-change`, paint flashing |
| developer.chrome.com (view-transitions/same-document; devtools/css/animations) | congelamento, pulo para o fim, nomes; painel Animations |
| unpkg.com/web-features; MDN Firefox 159 e 162 | datas de suporte |
| MDN `prefers-reduced-motion`; W3C Understanding 2.3.3; guia da Vercel | ajuste do Windows; WCAG |
| gsap.com/community/standard-license | restrição de uso |
| READMEs e código de Lenis, AutoAnimate e Vaul; `npm view`; `releases.electronjs.org` | padrões, manutenção, versões |
| playwright.dev (screencast, clock, assertions); READMEs dos MCPs | conferência |
| Teste próprio no Edge 159 | seção 9 e o clique bloqueado |

**Não confirmado**

- Comportamento em Safari e Firefox reais; o teste foi só em Chromium.
- `spring(0.3, 0)` em CSS vem da documentação da Motion, sem execução aqui.
- `screencast_start` não foi executado: que dispensa ffmpeg vem do código da ferramenta. Em todo caso, o vídeo precisa virar quadros para o modelo.
- Controles do GSAP e da Motion, e o `page.clock`, não foram executados aqui.
- Orientação do Material 3 sobre quando usar cada token (só li os valores).
- Os limiares de dispensa (0,11 px/ms, 40 a 50%) são prática de autor, sem estudo por trás. Vale o mesmo para os 30 a 80 ms de escalonamento.
- Taxa de quadros por navegador em tela de 120 Hz.
- Ainda sem conferência independente: itens 1, 2, 4 e 5 da seção 9 (só o clique bloqueado foi refeito), o caminho do ajuste no Windows 11, o texto da WCAG e quais animações da Motion 15 aparecem em `getAnimations()` (a versão 15 escolhe sozinha entre WAAPI e `requestAnimationFrame`).

## Conferência

Feita em 24/12/2026 por um segundo agente: `npm view`, `gh api`, páginas oficiais, código-fonte e um teste.

**Confirmado sem mudança**
- Nome, versão, data e licença dos pacotes da seção 4; versões da seção 5; commits e licenças das skills de Kowalski e GSAP. `mcp.motion.dev` responde sem conta.
- Datas e suporte da seção 4, no `web-features` 3.51.0. `<ViewTransition>` e `addTransitionType` são exportados pelo `react` 19.3.1 estável.
- Vaul: README diz sem manutenção. AutoAnimate: entrada em 250 x 1,5 = 375 ms com `ease-in`. React Spring 11 em beta. Licença do GSAP: uso comercial livre; ferramenta visual que concorra com o Webflow, proibido.
- Curvas, durações, 0,11 px/ms e escalonamento em Kowalski; NN/g; Apple 2018 (100% e 80%) e 2023 (quique 0, cautela acima de 0,4); tokens do Material; camadas de desempenho da Motion; Rauno; Motion 14.2 e 15.0; padrão do `toHaveScreenshot`.
- Clique durante view transition, refeito no Edge 159: sem regra, ou com uma só, o clique se perde; com as duas, chega.

**Corrigido ou acrescentado**
- `css-spring` é skill da Motion, não o pacote do npm. A ferramenta por trás (`generate-css-easing`) é paga: o servidor gratuito recusou a chamada e a documentação confirma, embora o README a liste como gratuita. O padrão passou a ser `spring()` do pacote.
- O aviso de blur acima de 10 px é da Framer, não da Motion.
- Limiar de dispensa (40 a 50%), teto de modal e escala inicial: agora dizem onde a régua difere da fonte.
- Licença do `ai-kit`; opções certas dos dois MCPs de navegador; estatística de uso do DevTools MCP; gravação sem ffmpeg.
- Movimento reduzido não é automático (a Motion vem em `never`); receita de Motion com Base UI; exigências do `popLayout`.
