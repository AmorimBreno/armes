# Armes desktop · guia de trabalho e de teste

O app de desktop (Electron) mostra o design de `design/catalogo/` **exatamente como o artefato**: a mesma tela, o mesmo comportamento, as mesmas animações.
O app inteiro é `armes://app/components/app/app.html#/` (rotas por hash: `#/`, `#/inicio/novo`, `#/p/<id>/chat`, `#/p/<id>/board`, `#/settings`).
**Escopo: só o app final (o harness).** O catálogo de componentes, as páginas de estudo e os fundamentos NÃO fazem parte do app de desktop: não os teste, não os corrija, não os empacote. O que importa é o que `app.html` carrega e mostra: telas Projetos, Novo projeto, Configurações, projeto em Chat e em Whiteboard, chat global, diagramas, agentes (blobs), itens do quadro e editor de documentos.

## Onde está o quê
- `design/catalogo/` — o design (HTML/CSS/JS sem build). **É o único lugar onde se corrige o design.** O app lê esses arquivos ao vivo: editou → recarregue a página (`await app.page.reload()`) → viu. Não há cópia nem build.
- `desktop/src/main.cjs`, `preload.cjs` — a casca Electron (dono: o coordenador; peça mudanças no relatório).
- `desktop/tools/harness.mjs` — abre o app de verdade e dá controle por CDP (puppeteer-core).
- `desktop/tools/smoke.mjs` — passa por todas as telas e procura erro, texto sobreposto e texto cortado.
- `desktop/tools/perf.mjs` + `tools/scenarios/*.mjs` — medição de RAM, CPU e travadas por cenário.

## REGRA DE OURO: rode tudo pelo PowerShell
No Bash do Claude Code a aceleração por GPU fica desligada e o app renderiza por software: as capturas servem, mas medições de quadros e CPU **não valem**. O harness avisa ("GPU desativada"). Use a ferramenta PowerShell:

    cd C:\Users\Pichau\Desktop\Projetos\armes-app\desktop; node tools\smoke.mjs

## API do harness (resumo)
```js
import { launch, line, sleep } from "../tools/harness.mjs";   // de scripts em desktop/.scratch/ ; de dentro de tools/ use "./harness.mjs"
const app = await launch({ size: [1920, 1080], route: "components/app/app.html#/", theme: "light", label: "minha-area" }); // theme: "light" | "dark"
try {
  app.page            // Page do puppeteer: page.click, page.mouse.move/down/up/wheel, page.keyboard.press/type, page.evaluate, page.$ ...
  await app.go("#/p/p-armes/board");    // troca de rota e espera assentar
  await app.settle();                // espera animações CSS acabarem e o DOM ficar quieto
  await app.shot("nome");            // PNG da janela inteira -> devolve o caminho; ABRA com a ferramenta Read para ver a imagem
  await app.slowmo(0.1); await app.filmstrip("abrir-menu", 8, 40);   // câmera lenta de transições CSS + várias capturas seguidas (meio da animação)
  await app.audit();                 // { overlaps, clipped, offscreen }: textos sobrepostos, cortados, fora da tela
  const r = await app.measure("nome", async () => { /* ações */ });  console.log(line(r));   // quadros (fps, perdidos, p99, tarefas longas), CPU e RAM durante as ações
  await app.idle(5);                 // CPU/RAM em repouso
  await app.heapMB(); await app.nodeCount();   // para achar vazamento: repita a ação 10x e compare
  app.takeErrors();                  // erros de console/exceções desde a última chamada
} finally { await app.close(); }     // SEMPRE feche
```
Cada `launch` usa pasta de dados e porta de depuração próprias: pode haver várias janelas ao mesmo tempo (de agentes diferentes). A janela abre sem roubar o foco.
Para testar "fechar o app e abrir de novo" (dados que ficam no disco, como o Rascunho): `launch({ userData: "C:\\pasta\\fixa" })` usa essa pasta e **não** a apaga no `close()`; `await app.closeGraceful()` fecha como Alt+F4 (WM_CLOSE) e devolve `true` se o app saiu sozinho (descarrega o que estava pendente), e aí um segundo `launch` com a mesma `userData` mostra o que sobrou.
Se a janela de teste for minimizada por outro programa (um jogo em tela cheia faz isso), o app de teste segue "visível" para a página (`backgroundThrottling` desligado só em teste), mas a captura de tela não funciona: `shot()` avisa em vez de travar. `launch` reabre o app (até 3 vezes) se a janela nascer escondida.
Scripts descartáveis vão em `desktop/.scratch/` (fora do git). Capturas ficam em `desktop/.scratch/shots/<label>/`.
A página tem os globais `AppData` (projetos do núcleo; o perfil de teste já vem com um projeto de teste, id `p-armes`, criado por `tools/projeto-de-teste.mts`), `Hz`, `ArmesIcons`, `ArmesMotion`, `ArmesAgents`, `DiagramEmbed`, `BoardApp`, `GlobalChat`, `ChatView`: dá para chamar via `page.evaluate`.

## O que "correto" significa aqui
O visual do design não muda: mesmos tokens (`shared/tokens.css`), mesmas formas, cores, espaços, tipografia. Você corrige **defeitos**, não redesenha. Defeito é:
1. **Feature pela metade**: botão que não faz nada, atalho que falta, estado vazio/erro/carregando que não existe, evento que ninguém escuta, aviso "ainda não está disponível", TODO, stub, dado mock que quebra quando o usuário cria, edita ou apaga algo.
2. **Texto sobre texto**, texto cortado sem reticências, elemento que vaza do contêiner, camadas na ordem errada (z-index), foco que some.
3. **Animação ruim**: pula quadros (choppy), começa ou termina com salto, abrir ≠ fechar (um lado sem animação), não pode ser interrompida (clicar rápido deixa estado quebrado), dois elementos animando um em cima do outro, texto que muda de tamanho ou fonte no meio da animação, animação que continua depois de a tela sair (rAF, timeout ou listener sem limpeza), `transition: all`, animar `width/height/top/left/margin` quando `transform/opacity` resolvem, `will-change` espalhado, layout forçado em laço (escrever estilo e ler `offsetWidth` alternando), `filter/backdrop-filter` grande animado.
4. **Desempenho**: tarefa longa (>50 ms), CPU alta em repouso (laço de rAF/setInterval que não para), DOM que cresce a cada abrir/fechar, listener que não é removido.
5. **Acessibilidade e teclado** que o design promete e não cumpre (foco preso em modais, Esc, setas, aria).
Respeite `design/catalogo/components/app/CONTRATO.md` (regras anti-"AI slop": só tokens, sem bordas decorativas, sem pontinhos de status, movimento ≤ 300 ms sem overshoot, exceto os gestos-assinatura com mola em `shared/motion.js`).

## Como investigar animação
- Câmera lenta: `app.slowmo(0.1)` e `app.filmstrip(...)`; abra as capturas e procure texto em cima de texto, saltos, elementos fora do lugar.
- Quadros: `app.measure(...)` durante a ação; olhe `perdidos`, `p99`, `max` e `tarefas longas`. A tela do Breno tem alta taxa de atualização (mediana ~5,6 ms por quadro): "perdido" é relativo à mediana.
- Estresse: `await app.cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })` simula CPU 4x mais lenta e expõe travadas que o PC rápido esconde. Volte com `rate: 1`.
- Clique rápido e interrupção: dispare a ação duas ou três vezes em sequência curta e veja se o estado final é coerente.
- Em `page.evaluate`: `document.getAnimations()` lista o que anima agora; `performance.getEntriesByType("long-animation-frame")` mostra quadros longos.

## Combinados entre agentes
- Cada agente edita **somente os arquivos da sua área** (listados na tarefa). Para mudar arquivo de outra área ou `shared/*`, descreva o pedido no relatório.
- **Não** faça commit, stash, checkout, reset nem rebase, e não mexa em `desktop/node_modules`. O coordenador commita.
- Não deixe processo do Electron aberto: sempre `await app.close()` em `finally`.
- Outros agentes rodam o app ao mesmo tempo: números de desempenho de uma execução concorrente servem para achar problema, não como número final (o número oficial sai da rodada de medição sequencial).
- Escreva um cenário de desempenho da sua área em `desktop/tools/scenarios/NN-<area>.mjs` (contrato em `scenarios/00-tour.mjs`: `export const name`, `export async function run(app)` devolvendo `{ segments: [app.measure(...)...], growth: [...] }`). O cenário percorre **todas** as features da área (abrir/fechar, arrastar, teclar...), com repetição para pegar vazamento.

## Relatório final (curto e objetivo)
1. Defeitos que achou e corrigiu (arquivo:linha, o que era, como ficou). 2. Features que estavam pela metade e como completou. 3. O que NÃO conseguiu resolver ou depende de outra área (pedidos para o coordenador). 4. Como verificou (comandos, capturas, números de `measure`). 5. Riscos que ainda enxerga.
