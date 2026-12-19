# ECC: skills de front-end, design, gosto, acessibilidade, padrões web e back-end, comparadas com o Armes

Repositório analisado: `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/ECC` (todos os caminhos abaixo, salvo os do Armes, são relativos a ele).
Armes: `C:/Users/breno/Projects/armes`.

Todos os 39 nomes de skill pedidos existem em `skills/`, e as quatro pastas de regras pedidas existem em `rules/`. Para fechar as referências cruzadas, li também algumas peças fora da lista que essas skills citam ou que fazem o papel de verificador delas: `skills/plan-canvas`, `skills/browser-qa`, `commands/gan-design.md`, `agents/gan-evaluator.md`, `agents/a11y-architect.md`, `agents/database-reviewer.md`, `tests/skills/frontend-design-direction.test.js` e `scripts/ci/evaluate-context-routing.js`.

Tamanho do escopo, para dar ideia de peso: a maior parte das skills tem um único `SKILL.md` de 2 a 19 KB. As exceções são `taste-application` (81 arquivos, cerca de 774 KB, quase tudo Python de pipeline de vídeo e testes), `taste-distillation` (15 arquivos, 184 KB, também Python), `frontend-slides` (7 arquivos), `brand-discovery` (9 arquivos: o SKILL e 8 modelos de módulo) e `database-migrations` (SKILL e 2 exemplos SQL).

---

## 1. Objetivo e público (no escopo)

O ECC ("everything claude code") é uma coleção grande de skills, regras, agentes, comandos e hooks para o Claude Code e outros harnesses. No recorte deste relatório, o objetivo é dar ao agente **critério**, e não só sintaxe:

- **Front-end e design**: fazer a interface parecer feita para aquele produto e não um template (`frontend-design-direction`, `design-system`, `rules/web/design-quality.md`, `make-interfaces-feel-better`); impor estados de conteúdo e uma "barreira de acabamento" com evidência renderizada; dar ao humano um jeito de editar a maquete à mão antes de construir (`ui-canvas`).
- **Gosto (taste)**: as três skills `taste*` são de **vídeo** (clipes, música, color grading), não de UI. O valor para o Armes está nos princípios: decidir a direção antes, preferir coerência a novidade, medir em vez de descrever, verificar o formato da distribuição e não só a média.
- **Movimento**: um sistema em camadas (`motion-foundations`, depois `motion-patterns`, depois `motion-advanced`) para React com `motion/react`: tokens, molas, movimento reduzido, segurança em SSR.
- **Acessibilidade**: WCAG 2.2 AA em várias plataformas (`accessibility`), padrões React (`frontend-a11y`) e um agente arquiteto (`agents/a11y-architect.md`).
- **Padrões web e React/TS**: `frontend-patterns`, `react-patterns`, `react-performance` (adaptada das boas práticas da Vercel), `react-testing`, `typescript-patterns`, `vite-patterns`, `nextjs-turbopack` e as regras `rules/web`, `rules/react`, `rules/typescript` e `rules/common`.
- **Marca e conteúdo**: entrevista de marca em vários módulos (`brand-discovery`), perfil de voz tirado de fontes reais (`brand-voice`), apresentações HTML (`frontend-slides`), tradução de arquivos de idioma pelo contexto de uso (`i18n-sync`).
- **Back-end**: `api-design`, `api-connector-builder`, `backend-patterns`, `postgres-patterns`, `database-migrations`, `prisma-patterns`, `redis-patterns`, `nestjs-patterns`, `bun-runtime`, `deployment-patterns`, `docker-patterns` e uma auditoria de perímetro (`web-perimeter-owasp-2025-audit`).

Público: o desenvolvedor que usa o Claude Code (ou Codex, Cursor e outros) e instala o pacote. As skills são independentes e ativadas pela descrição; **não existe um fluxo de produto de ponta a ponta**. Essa é a maior diferença de natureza em relação à bancada Front-end do Armes.

---

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

- **Unidade**: `skills/<nome>/SKILL.md`, com um frontmatter (`name`, `description`, às vezes `metadata.origin`) e um corpo em markdown. A `description` é o gatilho: o harness carrega o corpo quando o pedido bate com ela. Arquivos auxiliares (`references/`, `scripts/`, `examples/`) são lidos sob demanda (divulgação progressiva). Exemplos: `taste/references/genre-taxonomy.md`, `brand-discovery/references/*.md`, `frontend-slides/STYLE_PRESETS.md` (que a skill manda ler **antes** de gerar) e `react-performance/references/re-render-optimization.md`.
- **Roteamento medido**: `tests/fixtures/context-selection/routing-prompts.json` traz consultas diretas e parafraseadas, cada uma com as skills esperadas (por exemplo, um pedido de checar contraste e teclado deve carregar `accessibility` e `frontend-a11y`). O script `scripts/ci/evaluate-context-routing.js` cobra acerto no primeiro lugar de pelo menos 0,80 e nos três primeiros de pelo menos 0,88 no conjunto direto, e **nenhuma carga errada** nos dois conjuntos.
- **Regras**: `rules/<lang>/*.md`, com frontmatter `paths:` (globs). Ficam sempre ativas para os arquivos que casam. `rules/web/*` estende `rules/common/*`.
- **Agentes**: `agents/*.md` (frontmatter com `tools` e `model`). Os relevantes aqui são `gan-generator`, `gan-evaluator`, `gan-planner`, `a11y-architect`, `react-reviewer`, `typescript-reviewer` e `database-reviewer`.
- **Comandos**: `commands/gan-design.md` (laço gerador/avaliador com rubrica e número máximo de iterações) e `commands/ui-canvas.md`.
- **Scripts**: `frontend-design-direction/scripts/check-evidence.js` (validador do registro de evidência), o CLI `ecc-ui-canvas` e `ecc-plan-canvas` (servidor só em loopback, porta 4517), o Python de `taste-*` e o `export-pdf.sh` e `extract-pptx.py` de `frontend-slides`. Pela política do Armes, nada disso roda; aqui foi só leitura.
- **Hooks sugeridos** em `rules/web/hooks.md`: formatar, depois lint, depois checar tipos de forma incremental com timeout, depois build no fim da sessão; e um guarda que bloqueia escrita acima de 800 linhas.

Quando cada peça entra em ação:

| Peça | Dispara quando |
|---|---|
| `frontend-design-direction` | pedido de UI nova ou "deixe menos genérico" |
| `design-system` | começar um design system, auditar consistência antes de redesenho, revisar PR de estilo |
| `make-interfaces-feel-better` | "a UI parece estranha, apertada, pulando, inacabada"; controles, estados |
| `motion-*` | qualquer animação em React (a fundação vem antes das outras) |
| `accessibility`, `frontend-a11y` | formulários, modais, menus, abas, achados de lint a11y, auditoria WCAG |
| `ui-canvas` | "me mostra antes de commitar", feedback visual que é mais rápido fazer à mão |
| `browser-qa` (fora da lista, mas é o QA visual) | antes de publicar, em staging ou preview |
| `brand-discovery` | criar ou reposicionar uma marca, em várias sessões |
| `rules/web/*` | sempre que se edita `.css`, `.html`, `.tsx`, `.vue` e afins |
| back-end | desenho de endpoint, esquema, migração, cache, deploy |

---

## 3. Inventário do escopo

### 3.1 Direção visual e qualidade de design

**`frontend-design-direction`** (`skills/frontend-design-direction/SKILL.md`, `scripts/check-evidence.js`). Origem comunitária: foi salva de um PR antigo, e a parte de estados e evidência veio do fluxo "anti-ui-slop" do UIZZE.
- Antes de programar, escolher uma direção em 5 itens: **propósito** (que trabalho a interface faz), **público** (quem repete o fluxo e o que precisa escanear primeiro), **tom** (utilitário, editorial, técnico, denso, calmo e outros), **um detalhe memorável** (uma ideia que faz o resultado parecer intencional) e **restrições** (framework, a11y, desempenho, design system existente). Ajustar ao domínio: ferramenta de operação é densa e quieta, portfólio pode ser expressivo, e não se força composição de landing page numa ferramenta de uso diário.
- **Contrato de evidência**: antes de implementar, registrar a superfície, o trabalho do usuário, a ação primária, a hierarquia, as viewports-alvo e a observação de referência por trás de cada escolha importante ("uma paleta sozinha não é evidência").
- **Seis estados de conteúdo**, cada um com gatilho, retorno visível e próxima ação segura: carregando (estrutura estável, cancelar quando houver), vazio (explica e oferece uma ação), erro (falha específica e caminho de recuperação), **parcial** (mostra o que há e marca o que falta), **sucesso** (confirma e mostra o próximo passo ou o desfazer) e **permissão** (explica o limite de acesso e como pedir ou voltar). Um estado que não se aplica pede um motivo. A skill insiste que "não tive acesso para testar" é estado **não testado**, e não "não se aplica".
- Construção: a primeira tela é a experiência usável, não marketing; reusar componentes, tokens e ícones do projeto; usar assets reais; paletas com mais de uma dimensão (não dominadas por uma só família de matiz); restrições responsivas explícitas (toolbars e contadores não mudam de tamanho com hover ou rótulo); movimento raro e deliberado; texto cabendo em celular e desktop.
- Antipadrões: gradiente roxo, blobs, cards grandes, hero vago, card dentro de card, esconder o produto atrás de seções de marketing, dependência nova só por enfeite, descrever na UI o que os controles já dizem.
- **Barreira de acabamento renderizada**: inspecionar a interface renderizada em cada viewport-alvo (teclado, foco visível, rótulos, contraste, movimento reduzido, alvos de toque, conteúdo longo em telas estreitas e largas, cada estado aplicável, inclusive o parcial). Ler o código não basta para passar. Guardar as capturas e o que cada uma mostra. Corrigir e repetir depois de mudanças estruturais.
- **Registro JSON** validado por `check-evidence.js`: `contract`, `targetViewports` (cada uma precisa de uma entrada em `renderedEvidence`, e uma captura de celular não cobre a de desktop), `accessibility` e `responsive` com `status: pass` e evidência não vazia, `contentStates` com os 6 estados (passou ou não se aplica com motivo) e `renderedEvidence` (viewport, artefato local não vazio e não simbólico, observação). O próprio validador avisa que **não prova** que as observações são verdadeiras: só que o registro está completo. A skill manda relatar o que não foi testado em vez de inventar evidência.
- Pesquisa externa opcional (o MCP pago do UIZZE): só com consentimento, mandando só necessidades agregadas e nunca capturas ou código.

**`design-system`** (`skills/design-system/SKILL.md`, 2,8 KB). Tem 3 modos:
1. **Gerar**: varrer CSS, Tailwind ou styled-components; extrair cores, tipografia, espaçamento, raio, sombra e breakpoints; pesquisar 3 concorrentes (com MCP de navegador); propor tokens (JSON e CSS custom properties); escrever um `DESIGN.md` com o porquê de cada decisão; gerar uma prévia HTML interativa sem dependências.
2. **Auditoria visual em 10 dimensões** (nota de 0 a 10, com exemplo e correção em `arquivo:linha`): consistência de cor, hierarquia tipográfica, ritmo de espaçamento, consistência de componentes, responsivo, **modo escuro** (completo ou pela metade), animação (com propósito ou gratuita), acessibilidade, **densidade de informação** e polimento (hover, transições, carregando, vazio).
3. **Detecção de AI slop**: gradientes gratuitos, roxo para azul, glassmorphism sem propósito, arredondado no que não devia, animação exagerada no scroll, hero genérico centralizado sobre gradiente, pilha sans-serif sem personalidade.

É uma skill curta: descreve o que fazer, mas não traz rubrica de nota nem âncoras de calibração.

**`rules/web/design-quality.md`** (sempre ativa em arquivos web).
- **Política anti-template**. Padrões banidos: grade de cards uniforme sem hierarquia; hero de banco de imagens (título centralizado, blob, CTA genérico); padrão de biblioteca sem mexer apresentado como design final; layout chapado sem camadas; raio, espaçamento e sombra uniformes em tudo; cinza sobre branco "seguro" com um acento decorativo; dashboard "por números" (sidebar, cards e gráficos sem ponto de vista); fonte padrão sem motivo.
- **Qualidades exigidas**: cada superfície relevante mostra **pelo menos 4 de 10**. Hierarquia por contraste de escala, ritmo intencional, profundidade ou camadas, tipografia com caráter e par pensado, cor semântica, estados de hover, foco e pressionado desenhados, composição editorial ou bento quando couber, textura ou atmosfera quando couber, movimento que esclarece, visualização de dados tratada como parte do design system.
- Antes de programar: escolher uma direção específica (o vago "clean minimal" é recusado), paleta intencional, tipografia deliberada, **um pequeno conjunto de referências reais**.
- Lista de direções que valem a pena: editorial, neobrutalismo, glassmorphism com profundidade real, luxo escuro ou claro, bento, scrollytelling, 3D, suíço, retrofuturismo. Não adotar modo escuro por padrão.
- Checklist de componente: foge do template padrão do Tailwind ou shadcn? Tem estados intencionais? Hierarquia em vez de ênfase uniforme? Pareceria crível numa captura de produto real? Se há dois temas, os dois parecem intencionais?

**`make-interfaces-feel-better`** (origem comunitária). São microdetalhes de engenharia de design:
- **Raio concêntrico**: o raio externo é o interno mais o padding (sem fanatismo; se o padding é grande, tratar como superfícies separadas).
- **Alinhamento óptico**: ícones assimétricos pedem um deslocamento pequeno.
- Borda para separar e para anel de foco; sombra em camadas e sutil para profundidade.
- `text-wrap: balance` em títulos, `pretty` em textos curtos e médios, nenhum dos dois em prosa longa ou código.
- `tabular-nums` em contadores, preços e tabelas.
- Suavização de fonte no macOS.
- **Contorno interno neutro em imagens** (preto ou branco com alfa, nunca na cor da marca).
- Movimento: **transições CSS** para estados interativos (podem mudar de direção no meio), keyframes para entradas únicas; a saída é mais curta e quieta que a entrada (por volta de 150 ms); pressionar com `scale(0.96)`; troca de ícone com cruzamento de opacidade, escala e blur.
- **Nunca `transition: all`** nem `will-change: all`.
- **Área de toque** de no mínimo 40x40 (ideal 44x44), ampliada com pseudo-elemento sem sobrepor.
- **Formato de saída da revisão**: tabela Princípio / Antes / Depois, omitindo os princípios conferidos sem mudança.

**`liquid-glass-design`**: API do Liquid Glass do iOS 26 (SwiftUI, UIKit, WidgetKit: `glassEffect`, `GlassEffectContainer`, morphing, modo acentuado dos widgets). Específica de iOS nativo.

**`frontend-slides`** (`SKILL.md`, `STYLE_PRESETS.md`, `animation-patterns.md`, `html-template.md`, `viewport-base.css`, scripts).
- Inegociáveis: zero dependências, **cada slide cabe numa viewport**, mostrar em vez de perguntar, design distinto, qualidade de produção.
- **Descoberta de estilo por exploração visual**: perguntar o sentimento desejado, gerar **3 prévias de um slide só**, autocontidas e com menos de cerca de 100 linhas, e perguntar qual manter ou o que misturar.
- **Catálogo de 12 presets nomeados** (Bold Signal, Electric Studio, Swiss Modern, Paper & Ink e outros), cada um com clima, uso indicado, fontes, paleta e "assinatura", mais um mapeamento de sentimento para preset e de sentimento para movimento.
- Limites de densidade por tipo de slide.
- Validação em 5 a 9 tamanhos de tela.
- Pegadinha de CSS: negar funções como `-clamp()` falha em silêncio; usar `calc(-1 * ...)`.
- Confirmar o tamanho da entrega numa linha antes de construir.

**`dashboard-builder`**: começar pelas **perguntas do operador** (está saudável? onde está o gargalo? o que mudou? que ação tomar?) e não pelo layout. Estrutura: visão geral, desempenho, recursos, específico do serviço. Cortar painéis de vaidade. Cada painel tem título, unidade e limiar.

### 3.2 Gosto (taste): vídeo, mas com princípios transferíveis

**`taste`** (`SKILL.md` e `references/genre-taxonomy.md`). É a camada de direção criativa para videoclipes na família angelcore, cloud-trance e hyperpop. Teses:
1. O gosto é a última camada, mas **tem de ser decidido primeiro**: decidir só no fim faz de toda geração anterior um chute.
2. **Coerência vence novidade**: um visual executado em 30 tomadas vence 30 visuais.
3. Cortar no compasso da música.
4. Gerar seletivamente e editar sem dó (descartar cerca de 80%).

Um **nome de gênero funciona como um preset completo** (paleta, textura, luz e assunto de uma vez). Regra: **uma família primária e no máximo um acento**, e um acento de cor por tomada. O resto é específico (matemática de BPM, ffmpeg, Remotion, prompts do fal.ai).

**`taste-distillation`** (`SKILL.md` e Python). Mede vídeos de referência e produz um "style pack" (LUT, cadência, quadros, placas de overlay, especificação para VLM). Achados declarados que valem como princípio:
- **"Prompt não entrega um grade; medição entrega."** Três gerações pagas com direção de cor crescente nem chegaram perto do alvo; aplicar o pack medido acertou numa passada determinística e de graça.
- Usar mediana e MAD, não média e desvio (as distribuições são assimétricas).
- O contraste é o desvio de L\*, não branco menos preto.
- A "fração de fundo preto" é uma estatística de primeira classe: um clipe pode acertar média, desvio e croma com os pretos lavados.
- Mascarar a interface capturada antes de medir.
- **Ancorar o VLM nas medidas**: sem âncora, ele relata "neutro" numa imagem com dominante forte.
- **Proibir palavras vagas** ("variado", "misto", "dinâmico", "algum", "frequentemente", "neutro", "ou") **e impor a proibição em código**, porque o modelo violou o banimento em cerca de 1 em cada 3 execuções; refazer a pergunta campo a campo e ficar com a resposta menos vaga.
- Aviso: depois de ancorada, a especificação **deixa de ser uma checagem independente** das medidas.

**`taste-application`** (`SKILL.md`, `SOURCE.md`, `scripts/`, `workflows/`, `tests/`). Gera vídeo contra o pack e corta. Princípios transferíveis:
- **Divisão de trabalho**: o modelo dá conteúdo, movimento e enquadramento; o pack dá cor e ritmo. Manter **duas entradas separadas**, o que acontece (brief) e como parece (style steer), porque misturar vaza palavras de estilo para a cena e vice-versa.
- O modelo responde bem melhor a **regras locais e checáveis** do que a regras globais (o exemplo da própria skill: "fundo preto puro e sem luz" funciona, "contraste extremo" não). Isso **corrobora a lição medida do Armes** de que regras precisas e locais (nas descrições das ferramentas) ajudam e prosa geral não.
- Economia: **gerar tomadas longas e cortar dentro delas**, e não uma geração por plano: o exemplo deles vai de 21% para 77% de aproveitamento do que é gerado.
- **"Verifique, depois acredite"**: cada estágio diz que deu certo; o `scripts/verify.py` confere **o formato da distribuição** e não só os momentos (fração de fundo, erro de croma por zona usando mediana, contraste, banding medido como buracos *entre* bins ocupados, cadência). Sai com código diferente de zero para barrar o pipeline.
- Chamada paga com timeout ambíguo **não é repetida** como um trabalho novo; existe `--dry-run` sem credenciais; execução ao vivo exige opt-in explícito (`TASTE_FORGE_ALLOW_LIVE=1`).
- `tasteforge/interview.py`: entrevista determinística com eixos fixos (paleta, grão, luz, lente, movimento de câmera, enquadramento, grade, 3 adjetivos de clima, o que evitar, e o brief de conteúdo separado). Respostas ausentes vão para `unanswered`, **nunca são inventadas**.
- `scripts/HANDOFF-TEMPLATE.md`: um documento de entrega com os alvos medidos e uma lista explícita do que **não** fazer.

### 3.3 Movimento

**`motion-foundations`**:
- **Teste de propósito**: o movimento precisa guiar a atenção, comunicar estado ou preservar a continuidade espacial, ou sai. Resposta rápida vence suavidade.
- Regras inegociáveis: só `motion/react`; o `initial` igual ao que o servidor renderiza; **movimento reduzido acima de tudo** (sem transform, só fade de no máximo 0,2 s); nunca animar propriedades de layout; **todo valor vem dos tokens** (nada de duração ou curva solta); toda mola vem do mapa de presets; `"use client"`; não ler `window` no nível do módulo.
- Tokens nomeados: durações `instant`, `fast`, `normal`, `slow`, `crawl`; curvas `smooth`, `sharp`, `bounce`, `linear`; distâncias de xs a xl; escalas `subtle`, `press`, `pop`. Cinco molas: `snappy`, `gentle`, `bouncy`, `instant`, `release`.
- Um portão `shouldAnimate()` desliga a animação com movimento reduzido, em aparelho fraco (se não for essencial), fora da tela ou quando é decorativa.
- Prioridade: movimento reduzido, depois aparelho fraco, depois preferência de design. A degradação nunca causa salto de layout.

**`motion-patterns`**: botão, modal, toast, stagger, transição de página, scroll, layout.
- O contrato do `AnimatePresence` tem 3 condições (envolve o condicional, filho com `key`, filho com `exit`); faltou uma, a saída falha em silêncio.
- **Sempre definir `exit` junto de `initial` e `animate`.**
- `mode="wait"` em transição de página.
- `layout` só em árvores pequenas (até cerca de 5 filhos).
- **Stagger entre 50 e 100 ms.**
- Modal com focus trap, Escape, trava de scroll, `role="dialog"` e `aria-modal`.
- Scroll reveal só uma vez.

**`motion-advanced`**: arrastar (testar em toque de verdade), gestos (limiar explícito: deslocamento e velocidade), texto palavra a palavra, contador, SVG (morph exige o mesmo número de comandos), hooks com limpeza, `useAnimate`, loaders. **Animação infinita pausa quando a aba está oculta.**

### 3.4 Acessibilidade

**`accessibility`** (WCAG 2.2 AA, Web, iOS e Android): POUR, árvore de acessibilidade, gestão de foco.
- Contraste de 4,5:1 (normal) e 3:1 (grande ou UI); reflow até 400% de zoom.
- **Alvo mínimo de 24x24 px CSS** (SC 2.5.8); 44x44 pt em nativo.
- Foco visível (SC 2.4.11).
- **Alternativa de ponteiro único para arrastar.**
- Erro com sugestão (SC 3.3.3); **entrada redundante** (SC 3.3.7: não pedir o mesmo dado duas vezes).
- Nome, papel e valor; regiões `aria-live`.
- Tabela de equivalências entre plataformas.
- Antipadrões: div como botão, significado só pela cor, modal que não contém o foco (precisa conter **e** sair pelo Esc), alt redundante.
- Checklist: menus devolvem o foco ao gatilho; botões só de ícone com rótulo; o texto refloui ao escalar.

**`frontend-a11y`** (React): label ligado por `htmlFor`/`id`; obrigatório com `required` e `aria-required` e o asterisco `aria-hidden`; erro com `aria-describedby`, `aria-invalid` e `role="alert"`; HTML semântico; ARIA só quando o nativo não basta ("ARIA errado é pior que nenhum"); `aria-live`; `aria-expanded` e `aria-controls`; dropdown com setas, Enter, Espaço e Esc; modal guardando e devolvendo o foco. Antipadrões: placeholder no lugar de label, `tabIndex` positivo, `aria-hidden` em elemento focável, `role="button"` sem teclado.

**`agents/a11y-architect.md`**: fluxo descoberta, implementação, validação; um modelo de **registro de decisão de acessibilidade** (um ADR por critério WCAG).

**`browser-qa`** (fora da lista, mas é o portão de QA visual das skills acima): fumaça (erros de console, 4xx e 5xx, Core Web Vitals), interação (links mortos, formulário válido e inválido), **regressão visual contra uma linha de base gravada** (**sem linha de base o resultado é INCONCLUSIVO e nunca um PASSOU silencioso**), axe-core. Avisa que o axe cobre cerca de **30 a 40% do WCAG**: necessário, não suficiente. Veredito: SHIP, SHIP WITH FIXES, DO NOT SHIP ou INCONCLUSIVE.

### 3.5 QA de design como laço: GAN

**`commands/gan-design.md`** e **`agents/gan-evaluator.md`**:
- Laço de gerador e avaliador, com até 10 iterações e limiar de 7,5.
- Rubrica de design com pesos: qualidade 0,35, originalidade 0,30, acabamento 0,25, funcionalidade 0,10.
- O avaliador testa o **app vivo** com Playwright: primeira impressão, percurso por feature com **casos de borda** (entrada vazia, texto com mais de 500 caracteres, caracteres especiais, clique repetido), estados de erro, auditoria de design (375, 768 e 1440 px, raios inconsistentes, estados ausentes), teclado.
- Escala de calibração de 1 a 10 com âncoras.
- O feedback por iteração inclui **"o que melhorou" e "o que regrediu" desde a anterior**.
- **"Modo alcançado"** (playwright, captura ou só código): o avaliador declara o modo que de fato conseguiu, não o que foi pedido.
- Cada problema vem com "como corrigir", elemento específico, quantificado e comparado com a especificação.

### 3.6 Edição direta pelo humano

**`ui-canvas`** (com o servidor compartilhado do **`plan-canvas`**):
- O agente escreve **um HTML autocontido** da maquete, com os tokens reais do projeto e ids estáveis nos elementos.
- O humano abre no navegador e **edita à mão**: move, redimensiona, edita texto, apaga, ajusta estilo no inspetor, troca entre celular (393x852), desktop e tamanho exato, e alterna para um modo de interação para testar.
- O agente fica bloqueado em `await` e recebe JSON:
  - `chat`: pedido, com uma **âncora** (seletor, tag, trecho, tamanho do elemento selecionado) e `pendingEdits`.
  - `edits`: ao "aplicar no arquivo", o caminho do DOM exportado.
  - `finish`: ao "salvar e terminar", o diff e a intenção de cada edição.
- Tipos de edição: texto, redimensionar, mover, empurrar (traduzir para margem ou alinhamento, não `position: relative`), remover, estilo (antes e depois). Uma edição marcada como `stale` gera pergunta, não chute.
- Regras: não aplicar `pendingEdits` por conta própria (o canvas reaplica); responder no canvas; o alvo de repintura é menos de 2 s para uma mudança de uma propriedade.
- O `plan-canvas` faz o mesmo para planos, com veredito de **aprovar ou pedir mudanças** e anotação apontada no elemento.

**`ui-demo`**: gravação de demo com Playwright em 3 fases: **descobrir** (despejar os campos reais de cada página), **ensaiar** (cada seletor resolve, falha alta e não silenciosa) e só então **gravar**. **`ui-to-vue`**: converte capturas em Vue usando uma API externa (DashScope) via `npx` (questões de privacidade).

### 3.7 Padrões web, React e TS

- **`frontend-patterns`**: composição, componentes compostos, render props, hooks (assíncrono, debounce), Context com reducer, memoização, code splitting, virtualização, formulário com validação, error boundary, Framer Motion, teclado e foco.
- **`react-patterns`**: o render é uma função pura (não guardar estado derivado em `useEffect`); efeitos fora do render; disciplina de hooks; **árvore de decisão de onde fica o estado** (local, elevado, Context só para leitura de baixa frequência, store externo, biblioteca de estado de servidor); fronteira servidor/cliente; Suspense perto do dado; formulários do React 19; `useOptimistic`; dividir o context para evitar cascatas.
- **`react-performance`**: mais de 70 regras em 8 prioridades (cascatas de await como prioridade 1, tamanho de bundle, servidor, fetch no cliente, re-render, renderização, micro JS, avançado).
- **`react-testing`**: testar o que o usuário vê; consultas por papel e label; `userEvent`; MSW; **axe nos testes de componente** (o contraste no JSDOM é limitado e o contraste visual fica para o Playwright); **sem snapshot de componente**; regressão visual com capturas reais; **fronteira de decisão** entre RTL (hook, componente de apresentação, formulário), Playwright CT (layout, APIs de navegador) e E2E (fluxo de várias páginas); metas de cobertura por camada.
- **`typescript-patterns`**: modo estrito como base, `any` é bug, tipos explícitos em API pública, validar na fronteira e confiar dentro, Result para falhas esperadas, `allSettled`, concorrência limitada, timeout e cancelamento, módulos pequenos, testes no nível de tipo.
- **`vite-patterns`**: prefixo `VITE_` **não é fronteira de segurança**, a armadilha do `loadEnv('')`, source maps em produção, barrels, chunks velhos depois de deploy, dev diferente do build.
- **`nextjs-turbopack`**: Next 16 com Turbopack e a troca de `middleware.ts` por `proxy.ts`.
- **`rules/web/*`**:
  - organização por feature; tokens em CSS vars (com `oklch` e `clamp`); animar só transform, opacity, clip-path e filter;
  - **orçamentos**: LCP < 2,5 s, INP < 200 ms, CLS < 0,1; JS gzip abaixo de 150 KB (landing) ou 300 KB (app); no máximo 2 famílias de fonte; imagens com dimensões explícitas;
  - CSP com nonce, XSS, SRI, cabeçalhos;
  - testes em ordem de prioridade: **regressão visual em 320, 768, 1024 e 1440**, a11y, desempenho, navegadores, responsivo;
  - hooks em ordem: formatar, lint, checar tipos de forma incremental com timeout, build.
- **`rules/react/*`** e **`rules/typescript/*`**: o mesmo conteúdo em forma de regra (hooks, segurança: `dangerouslySetInnerHTML`, esquemas de URL, `target=_blank`, Server Actions validadas, segredos em env, poluição de protótipo).
- **`rules/common/*`**: imutabilidade, KISS, DRY, YAGNI (**nenhuma abstração antes do segundo chamador**), arquivos de 200 a 400 linhas com teto flexível de 800, funções com menos de 50 linhas; revisão por severidade (CRÍTICO bloqueia, ALTO avisa); TDD obrigatório e cobertura de 80%; fluxo "pesquisar e reusar" antes de escrever código; escolha de modelo (Haiku para trabalhadores, Sonnet para o principal, Opus para arquitetura); **contrato de conclusão de delegação** (a mensagem final é a entrega; quem delega coleta o resultado; essa regra veio de uma falha observada de agentes que terminavam dizendo "aguardando").

### 3.8 Marca, voz, i18n

**`brand-discovery`**: entrevista de marca em 8 módulos e várias sessões.
- Protocolo de início: ler o `state.json` e os módulos, relatar onde parou e perguntar se continua.
- **Disciplina de entrevista**:
  - uma pergunta por vez;
  - depois de cada resposta, **paráfrase curta e uma sondagem** que aprofunda (ou fechar o assunto);
  - **laddering**: perguntar "por que isso importa?" de 2 a 4 vezes até chegar a um valor central;
  - **5 porquês** para crenças;
  - **detectar resposta fraca** (genérica, cheia de jargão) e pedir um exemplo concreto, uma história ou um número;
  - **técnica projetiva** uma vez por módulo para destravar um platô;
  - **sinal de saturação**: duas sondagens seguidas sem informação nova encerram o módulo.
- Cada módulo é gravado com `## Raw` (**citações literais**) e `## Synthesis` (interpretação, **3 formulações candidatas**, perguntas abertas, contradições).
- Modo de vários fundadores: entrevistas individuais **antes** da reconciliação, para evitar viés de ancoragem; validação de nomes e caminhos contra travessia de diretório.
- `references/90_SYNTHESIS.md`: prisma de Kapferer, sistema de Aaker, uma tabela de tensões resolvidas, pendências.

**`brand-voice`**: perfil de voz a partir de 5 a 20 amostras reais (ritmo, compressão, capitalização, parênteses, perguntas, afirmações, o que o autor nunca faz). Saída num formato fixo (`references/voice-profile-schema.md`). **Toda proibição tem de ser observável nas fontes**; se as fontes divergem, apontar a divisão em vez de tirar uma média.

**`i18n-sync`**: traduzir **lendo onde a chave aparece** (botão, título, erro, aria-label), preservar estrutura, interpolação e plural; nunca embutir JSON em comando de shell; validar e relatar o que foi de fato checado; mandar texto jurídico ou de marketing para revisão humana.

### 3.9 Back-end

- **`api-design`**: URLs (plural, kebab-case, sem verbo); métodos e códigos (os erros comuns: 200 para tudo, 500 em validação, 200 em criação); envelope opcional; paginação offset ou cursor (e quando usar cada uma); filtros, ordenação, busca, campos esparsos; autenticação e autorização; **rate limit com cabeçalhos e níveis**; versionamento (no caminho e a estratégia); checklist antes de publicar um endpoint.
- **`api-connector-builder`**: **aprender o estilo da casa** em pelo menos 2 conectores existentes antes de criar outro; não inventar uma segunda arquitetura; ligar o registro, os testes e a documentação.
- **`backend-patterns`**: repositório, service layer, middleware, N+1, transação, cache-aside, handler de erro central, retry com backoff, JWT, RBAC, filas, log estruturado.
- **`postgres-patterns`** (com base na Supabase): cola de índices (B-tree, composto com igualdade antes de intervalo, GIN, BRIN, covering, parcial), tipos (`bigint` para IDs, `text`, `timestamptz`, `numeric` para dinheiro), RLS com `(SELECT auth.uid())`, UPSERT, paginação por cursor, fila com `SKIP LOCKED`, SQL para achar FK sem índice e consulta lenta, configuração de timeouts.
- **`database-migrations`**:
  - princípios: toda mudança vira migração; **só para frente em produção**; **esquema e dados em migrações separadas**; **testar com volume parecido com o de produção**; migração imutável depois de aplicada;
  - checklist: UP e DOWN ou marcada como irreversível; modos de lock revistos; índice concorrente; backfill separado; plano de volta;
  - expandir, migrar e contrair, com escrita dupla atômica, drenagem e paridade verificada;
  - receitas para Prisma, Drizzle, Kysely, Django e golang-migrate.
- **`prisma-patterns`**: armadilhas concretas (`updateMany` devolve contagem; `$transaction` interativo expira em 5 s; **`migrate dev` pode resetar o banco**; editar migração quebra o checksum; `@updatedAt` não dispara em operações em massa; soft delete junto com `findUniqueOrThrow` vaza registros; `deleteMany` sem `where`; conexões em serverless).
- **`redis-patterns`**: cache-aside, write-through, invalidação, sessão, rate limit (janela deslizante em Lua), lock com `SET NX PX`, pub/sub e streams, nomes de chave e TTL, pool, cluster e sentinel; antipadrões (chave sem TTL, `KEYS *`, blob grande, avalanche de cache).
- **`nestjs-patterns`**, **`bun-runtime`**: específicas de stack.
- **`deployment-patterns`**: rolling, blue-green, canary; Dockerfile multiestágio; pipeline de CI; **health check** (liveness e readiness); 12 fatores; validação de config no boot; rollback; **checklist de prontidão para produção** (app, infra, monitoramento, segurança, operação).
- **`docker-patterns`**: compose para desenvolvimento, redes, volumes, endurecimento (não rodar como root, tag fixa, segredos fora do compose).
- **`web-perimeter-owasp-2025-audit`**: auditoria passiva e limitada (`/.git/HEAD` e `/.git/config` por assinatura, lockfiles e `.npmrc` expostos, source maps, SRI, reflexão de CORS com credenciais, envenenamento de cache só depois de provar o isolamento da chave, HSTS condicional, CSP com `unsafe-eval` sinalizado à parte, flags de cookie com defesa contra CSRF, `security.txt`, página de erro sem stack). A skill é explícita sobre o que **não** verifica (BOLA, sessão, injeção, logs): passar nela não é cumprir o OWASP.

---

## 4. Fluxo de desenvolvimento que ele impõe ou sugere

O ECC não tem um fluxo de front-end de ponta a ponta. Juntando as peças, o fluxo implícito é:

1. **Pesquisar e reusar** (`rules/common/development-workflow.md`): busca de código, documentação, registros de pacote. *Decisão humana: aceitar um esqueleto ou uma dependência.*
2. **Direção antes do código** (`frontend-design-direction`, `rules/web/design-quality.md`, `taste`): propósito, público, tom, detalhe memorável, restrições, referências reais. Em slides e marca, **exploração visual com 3 prévias**. *Decisão humana: qual direção.*
3. **Contrato de evidência e estados**: as viewports-alvo e os 6 estados, cada um com gatilho, retorno e próxima ação.
4. **Design system** (`design-system`, modo gerar): tokens, o porquê de cada um, a prévia.
5. **Maquete aprovada antes de construir** (`ui-canvas`): o humano edita à mão; "salvar e terminar" entrega o diff. *Decisão humana com precisão de elemento.*
6. **Implementar** com as regras de web, React e TS, os tokens de movimento e a11y; hooks de formatação, lint, tipos e build.
7. **Barreira de acabamento renderizada** (capturas por viewport, teclado, foco, contraste, movimento reduzido, conteúdo longo, cada estado) e o registro JSON validado.
8. **Avaliação** (laço GAN com rubrica e limiar, ou `browser-qa` com linha de base e axe), revisão por severidade.
9. **Publicar** (`deployment-patterns`, checklist de prontidão; `web-perimeter-owasp-2025-audit` antes do lançamento).

No back-end: o contrato (`api-design`), depois o esquema (`postgres-patterns`), depois as migrações (`database-migrations`), depois TDD (`rules/common/testing.md`), depois a revisão (`database-reviewer`, `security-reviewer`). Os pontos de decisão humana aparecem só em operações destrutivas (migração, perímetro ao vivo, chamadas pagas).

**Comparação com o Armes**: a bancada Front-end do Armes (`bancadas/front-end/bancada.yaml`) já é um fluxo **mais estruturado** que qualquer coisa no ECC. Tem fases com aprovação em cartão; o plano (`plano/front-end.md`) como memória; direções mostradas num artefato; design system iterado; 3 níveis de animação; fluxo do usuário em diagrama; infraestrutura em 3 níveis; tarefas pequenas por intenção (layout, elementos, animações, detalhes); e um verificador de outro provedor com até 2 rodadas. O que falta no Armes são **evidências e medidas objetivas** em cada portão, além de alguns critérios finos que o ECC detalha (seção 8).

---

## 5. Economia e eficiência

- **Divulgação progressiva**: o corpo da skill só entra quando a descrição casa; os auxiliares são lidos sob demanda (`STYLE_PRESETS.md` antes de gerar; os módulos de marca um por vez; `references/` do react-performance). O roteamento é **medido** (`evaluate-context-routing.js`: top1 ≥ 0,80, top3 ≥ 0,88, zero cargas erradas). O Armes já faz algo parecido nas skills de bancada: "índice curto, corpo sob demanda", como diz o comentário em `src/workbench/bancada.ts`.
- **Tamanho**: a maioria das skills tem de 3 a 19 KB (cerca de 1 a 5 mil tokens). Os cartões do Armes têm cerca de 700 tokens cada (`bancadas/ecc/manifest.json`, campo `estTokens`). **O formato do Armes é mais barato** e mais focado.
- **Escolha de modelo** (`rules/common/performance.md`): Haiku para trabalhadores frequentes, Sonnet para o principal, Opus para arquitetura; evitar os últimos 20% da janela de contexto em tarefas grandes. O `gan-evaluator` roda em Sonnet. O ECC não traz nenhuma medida de custo desses papéis.
- **Economia de chamada paga** (`taste-application`): o argumento de tomadas longas (21% contra 77% de aproveitamento); `--dry-run` que exercita plano, prompts e manifesto sem gastar; **não repetir uma chamada paga com timeout ambíguo**; cache dos estágios de medição, para que iterar no brief não meça de novo.
- **Velocidade de feedback**: `ui-canvas` mira menos de 2 s de repintura; `frontend-slides` limita as prévias a cerca de 100 linhas; checagem de tipos incremental com timeout para não empilhar processos (`rules/web/hooks.md`, de 1 a 3 s contra 30 a 60 s).
- **O que eles mediram**: medições de cor e cadência num projeto de vídeo (MAE, contraste, fração de fundo); a qualidade do roteamento de skills; testes unitários do validador de evidência e do CLI do canvas. **Nenhuma medida de custo ou de efeito das skills de design sobre a qualidade da UI.**

---

## 6. Qualidade e verificação: como evitam slop, alucinação, inconsistência, continuidade, entrega incompleta

| Problema | Mecanismo no ECC | Onde |
|---|---|---|
| AI slop visual | listas de antipadrões; política anti-template; mínimo de 4 em 10 qualidades exigidas; detecção de slop no design-system; o avaliador GAN penaliza slop | `frontend-design-direction`, `rules/web/design-quality.md`, `design-system`, `agents/gan-evaluator.md` |
| Entrega incompleta (estados) | 6 estados com motivo quando não se aplicam; "não testado" diferente de "não se aplica"; registro validado | `frontend-design-direction` e `check-evidence.js` |
| Avaliação só pelo código | a barreira exige inspeção renderizada; o avaliador declara o **modo alcançado** | `frontend-design-direction`, `gan-evaluator` |
| Cobertura de viewport | cada viewport-alvo tem a sua captura (uma de celular não cobre desktop) | `check-evidence.js` |
| Alucinação de evidência | o validador confere a completude e diz que não prova veracidade; manda relatar o que não foi testado | `frontend-design-direction` |
| Descrição vaga | proibir palavras vagas **em código**; ancorar o VLM nas medidas | `taste-distillation` |
| Métrica enganosa | conferir o formato da distribuição, não só a média; nenhuma métrica isolada aprova | `taste-application/scripts/verify.py` |
| Continuidade entre rodadas | "o que melhorou e o que regrediu"; linha de base visual (sem ela, INCONCLUSIVO) | `gan-evaluator`, `browser-qa` |
| Continuidade com o humano | edições do humano com seletor, antes e depois; estado reaplicado ao recarregar; edição `stale` gera pergunta | `ui-canvas` |
| Continuidade entre sessões | `state.json` e citações literais (Raw) separadas da interpretação (Synthesis) | `brand-discovery` |
| Inconsistência de tokens | todo valor vem de token; auditoria de 10 dimensões | `motion-foundations`, `design-system` |
| a11y falso positivo | axe cobre de 30 a 40%; não declarar "acessível" só com o teste automático | `browser-qa`, `react-testing` |
| Seletor ou feature presumidos | descobrir, ensaiar, gravar; sem `catch` silencioso | `ui-demo` |
| Back-end | checklists de endpoint, de migração e de produção; revisão por severidade | `api-design`, `database-migrations`, `deployment-patterns`, `rules/common/code-review.md` |

Papéis de revisão: `gan-evaluator` (QA e crítico de design, "seja impiedosamente rigoroso"), `a11y-architect`, `react-reviewer`, `typescript-reviewer`, `database-reviewer` e a análise com vários papéis de `rules/common/agents.md` (fatos, sênior, segurança, consistência, redundância).

Fraquezas que observei:
1. A maioria das checagens é **checklist em prosa**. Pelas lições medidas do Armes, prosa no prompt pouco ajuda.
2. O avaliador GAN é **do mesmo provedor** (Sonnet) que o gerador, e a rubrica de design premia originalidade (peso 0,30), o que empurra para "impressionar" mais do que para "acertar o produto".
3. Há **inconsistências internas**:
   - `rules/common/patterns.md` pede um envelope com indicador de sucesso, e `api-design` (e o cartão 01 do Armes) critica envelopes que mascaram o status.
   - `rules/web/design-quality.md` lista "glassmorphism com profundidade real" como direção válida, e `design-system` e `frontend-design-direction` tratam glass como slop.
   - O stagger é de 50 a 100 ms em `motion-patterns` e de 30 a 50 ms no Armes.
   - O "pressionar" é 0,95 ou 0,96 no ECC e 0,98 no Armes.

---

## 7. Evidências de efeito e limitações

- `tests/skills/frontend-design-direction.test.js` testa **o validador** (rejeita registro incompleto, viewport sem captura, artefato vazio ou fora da pasta). Não mede se a UI fica melhor.
- `scripts/ci/evaluate-context-routing.js` com `tests/fixtures/context-selection/routing-prompts.json` mede **se a skill certa é carregada**, não o efeito dela.
- `tests/integration/ui-canvas-e2e.test.js` e `tests/lib/ui-canvas-*.test.js`, `tests/scripts/ui-canvas*.test.js`: testam a ferramenta do canvas.
- `taste-distillation` e `taste-application`: os números (MAE de croma, contraste, fração de fundo, aproveitamento) são **relatos de um projeto real**, reproduzíveis em tese com o código, mas sem benchmark público nem comparação controlada. Eles mesmos avisam que ajustar em material sintético os levou a 4 conclusões erradas.
- `gan-design` se apoia nos experimentos de design de front-end publicados pela Anthropic; não há número próprio.
- `tests/skills/typescript-patterns.test.js` compila os exemplos do `SKILL.md` com o compilador do TypeScript e executa as funções emitidas, para que o texto da skill não diga uma coisa e o código outra. Mede a **correção dos exemplos**, não o efeito no agente. É uma técnica barata que serve aos cartões do Armes (8.27).
- `tests/skills/docker-patterns.test.js` e `frontend-slides-export-pdf.test.js` testam o conteúdo e os scripts dessas skills, também sem medir efeito.
- O resto das skills de front-end, a11y, React e back-end é **heurística de praticante**, sem eval.

**Conclusão**: a evidência de efeito sobre a qualidade é fraca. O que tem mais valor provado é a **filosofia de medição** (taste) e os **validadores determinísticos** (evidência, linha de base, axe com o limite declarado), que conversam com as lições do Armes: o ambiente da ferramenta conta mais que o prompt, e um juiz que só lê texto erra muito.

---

## 8. O que trazer para o Armes

Legenda de custo: **tokens** é o custo por execução; **dev** é o esforço de implementação.
Métricas comuns, todas tiradas do que o Armes já registra:
- (M1) rodadas do verificador por fase;
- (M2) pedidos de ajuste do usuário **depois** de o verificador aprovar (um indicador direto de "menos correções");
- (M3) defeitos plantados detectados num bench de artefatos com defeitos semeados;
- (M4) a taxa de reprovação indevida, ou seja, o verificador reprova uma entrega boa (lembrando os 58% medidos com o juiz de texto);
- (M5) custo em US$ por fase.

### 8.0 Inconsistências do próprio Armes que a comparação expôs

Antes das ideias novas, o que já está incoerente dentro do Armes (cada item foi conferido no código ou nos documentos):

1. **A bancada Front-end carrega cartões de back-end.** Em `bancadas/front-end/bancada.yaml`, `skills.usar` lista 05, 06, 08 e 10, e o `implementador` recebe `05-tdd-contract-verification` e `06-error-handling-observability`; o `revisor` recebe 08 e 10. Esses cartões falam de `fastify.inject()`, RFC 9457, logger Pino, graceful shutdown, `bodyLimit` e Drizzle (conferido em `bancadas/ecc/skills/05-*.md`, `06-*.md`, `08-*.md`). Nada de RTL, axe, foco, movimento ou tokens. O índice dessas skills entra no prompt do agente (`promptDoAgente` em `src/workbench/bancada.ts`) e aponta para o lugar errado. Correção: um conjunto próprio de cartões de front-end (8.20).
2. **O verificador de design é um juiz LLM usado como porteiro**, ao contrário do que os próprios documentos do Armes decidiram. `HANDOFF.md` §4.5 diz que o porteiro são as camadas determinísticas (1 e 4) e que o juiz com capturas (camada 2) é **medida de preferência**; `docs/DESENHO-VERIFICADORES.md` (tabela da seção 3) repete isso e põe Playwright, axe e diff de captura como tipo registrado da bancada de front-end. Hoje, porém, `src/projects/fases.ts` decide "corrigir ou aprovar" só pelo regex de `VEREDITO` do LLM. O bench do Armes mediu que juiz de texto reprova 58% das soluções certas; para juiz visual não há medida nenhuma. As ideias 8.1, 8.2 e 8.4 colocam o porteiro determinístico na frente; o LLM fica com caráter e qualidade.
3. **A captura só vê o tamanho da plataforma.** `capturar_tela` usa o tamanho padrão da plataforma quando o agente não pede outro (`src/projects/imagens.ts`, `tamanhoPadrao`), e o pedido do verificador em `fases.ts` manda capturar "em desktop" no web. A fase `detalhes` exige responsivo, mas o verificador nunca é obrigado a olhar o celular num projeto web: um layout quebrado em 375 px pode ser aprovado. O ECC exige uma evidência por viewport-alvo (`check-evidence.js`: uma captura de celular não cobre a de desktop, e vice-versa).
4. **"Nenhum valor fora dos tokens" sem tokens nem checagem.** O guia (`guias/design-verificacao.md`, "Fidelidade") cobra que nada fuja dos tokens, mas a fase `design-system` entrega um artefato HTML e uma seção de plano em prosa, não um arquivo de tokens que o implementador importe e que uma checagem compare (8.21).
5. **A Visão do plano não tem dono.** `modelo-plano.md` abre com "Visão" (o que é, para quem, o que não é), mas nenhuma fase conversa sobre ela: `fases.ts` (linha do "O plano ainda não existe") manda o designer preenchê-la "com o resumo do projeto". É a seção que ancora todas as decisões de design e é a única escrita sem entrevista (8.22).
6. **Estados incompletos.** O Armes cobra vazio, carregando, erro, desabilitado e foco; faltam parcial, sucesso e permissão, e falta a regra "não testado não é não se aplica" (já tratado em 8.3).
7. **Números divergentes entre guias e fontes** (stagger 30 a 50 ms contra 50 a 100 ms; pressionar 0,98 contra 0,96; movimento reduzido com fade de até 120 ms contra até 200 ms; alvo 44 px no guia, 24 px mínimo no WCAG 2.2). Nenhum está errado, mas o plano do projeto deveria fixar os valores (tokens de movimento, 8.8) para o agente não escolher a cada execução.
8. **Fontes**: o guia proíbe fonte da internet (sem rede), o que empurra para a pilha do sistema, que o ECC (`rules/web/design-quality.md`, `design-system` modo 3) chama de marca de template. Saída: fontes OFL vendorizadas (8.6).
9. **Back-end**: a bancada API tem verificador e a de Banco de dados não (8.16); a API não tem `plano:` nem fases, então não guarda memória entre execuções nem conversa sobre recursos e autorização; o cartão `09-madr-evolutionary-arch` não é usado por nenhuma bancada (`grep` em `bancadas/*/bancada.yaml`); o tipo web não tem bancada de publicação (`BANCADAS_DO_TIPO` em `src/projects/manager.ts`: web = Front-end, Banco de dados, API) e o tipo mobile não tem Banco de dados.

### 8.1 Auditoria determinística junto da captura ("medir, não descrever"). Relevância alta

**Ideia** (de `taste-distillation`, `taste-application/verify.py`, `make-interfaces-feel-better`, `accessibility`, `rules/web/performance.md`): o verificador de design do Armes hoje julga pela imagem e pelo código. Muitos itens da lista de slop e do "Bom design" são **mensuráveis no DOM renderizado**. Medir é grátis, é determinístico e não reprova uma solução certa por interpretação.

**Forma no Armes**:
- Em `desktop/src/captura.cjs`, que já roda `executeJavaScript` na janela escondida para medir a altura, injetar um script de auditoria depois do carregamento, em cada tamanho capturado. Ele devolve um relatório JSON:
  - texto com contraste abaixo de 4,5:1 (ou 3:1 para texto grande), calculado das cores computadas e do fundo efetivo;
  - elementos que **transbordam a viewport** e texto cortado sem reticências (`scrollWidth > clientWidth` com overflow escondido);
  - alvos interativos abaixo de 24x24 (desktop) ou de 44x44 (celular);
  - `input` sem label associado; `img` sem `alt`; botão só de ícone sem nome acessível; `tabindex` positivo; `aria-hidden` em elemento focável;
  - número de **famílias de fonte**, de **tamanhos de fonte** e de pesos;
  - número de **raios**, de **sombras** e de **cores** distintos, e quantos valores ficam **fora das CSS vars** do design system;
  - espaçamentos fora da escala do plano;
  - `transition: all` ou `will-change: all`;
  - presença de `@media (prefers-reduced-motion)`;
  - uso de `backdrop-filter` e de `linear-gradient` em fundos;
  - profundidade de "card dentro de card" (heurística: superfícies com borda ou sombra aninhadas);
  - quantos botões com o estilo primário há por tela;
  - números sem `tabular-nums` em tabelas.
- Em `src/projects/imagens.ts`, a ferramenta `capturar_tela` passa a devolver as imagens **e** um bloco curto "Medidas" (de 300 a 800 tokens). As regras de leitura entram **na descrição da ferramenta**, que é onde o Armes mediu ganho.
- Em `src/projects/fases.ts`, no pedido do verificador, o bloco "Medidas" entra como fato. O verificador cita as medidas e não as contradiz.

**Custo**: dev médio (um script de cerca de 200 linhas no Electron); tokens baixos; nenhuma chamada a mais de LLM.
**Medir**: um bench de 20 a 30 artefatos com defeitos plantados (contraste 3:1, overflow em 375 px, `transition: all`, 3 fontes, 2 primários), comparando com e sem medidas (M3, M4, M1).
**Cuidado** (`taste-distillation` avisa): ancorado nas medidas, o verificador deixa de ser uma checagem independente delas. Por isso as medidas precisam de testes unitários próprios.

### 8.2 Portão duro para o que é mensurável, além do veredito do LLM. Relevância alta

**Ideia** (`taste-distillation`: a proibição no prompt foi violada em cerca de 1 em cada 3 execuções, então impor em código): itens objetivos não deveriam depender do humor do juiz.

**Forma no Armes**: em `src/projects/fases.ts`, onde se lê o parecer (o regex de `VEREDITO`), combinar o veredito com a auditoria da 8.1. Qualquer **violação dura** (contraste abaixo do AA em texto, overflow horizontal na viewport da plataforma, input sem label, `transition: all`, mais de 2 famílias de fonte) força "corrigir" e entra como item do CORRIGIR com a medida exata, mesmo que o LLM tenha aprovado. Esgotado o `MAX_RODADAS`, o cartão da fase mostra as violações que sobraram, em vez de esconder.

**Custo**: dev baixo depois da 8.1; tokens nenhum.
**Medir**: M2, que deve cair (menos defeitos objetivos chegando ao usuário), e M1, que pode subir um pouco.

### 8.3 Contrato de estados (6) e "não testado não é não se aplica". Relevância alta

**Ideia** (`frontend-design-direction`): o Armes cobra carregando, vazio e erro. Faltam **parcial**, **sucesso (com o próximo passo ou o desfazer)** e **permissão**, e falta o formato gatilho, retorno visível e próxima ação segura.

**Forma no Armes**:
- `bancadas/front-end/modelo-plano.md`, seção 4 "Telas": uma tabela por tela com estado, gatilho, o que aparece e a próxima ação, ou "não se aplica" com motivo.
- `bancadas/front-end/guias/design-verificacao.md`: o item 15 vira os 6 estados; nova regra: "não testado" é um item do CORRIGIR e nunca conta como aprovado.
- `src/projects/fases.ts`: na fase `detalhes`, o nó valida que cada tela do plano tem os 6 estados preenchidos (validador em TS reimplementado; não rodar o `check-evidence.js` do ECC). Isso entra na descrição de `concluir_fase` e `definir_tarefas`.

**Custo**: tokens baixos (algumas linhas do plano por tela); dev baixo.
**Medir**: M2 nas telas; quantos estados o verificador acusa como faltando nas fases de implementação.

### 8.4 Linha de base visual entre fases (continuidade). Relevância alta

**Ideia** (`browser-qa`: sem linha de base é INCONCLUSIVO; `rules/web/testing.md`): o guia de implementação do Armes diz que `animacoes-ui` não muda layout nem cores, e que `elementos` não muda o layout aprovado. Hoje nada confere isso.

**Forma no Armes**:
- Quando uma tarefa ou fase é aprovada, as capturas em `capturas/` viram **linha de base por tela e tamanho** (manifesto com hash).
- Na tarefa seguinte, o desktop (Electron) captura **com as animações desligadas** (emulando `prefers-reduced-motion` e pausando transições) e calcula o **diff de pixels e de caixas** (posições e tamanhos dos elementos principais vindos da auditoria da 8.1) contra a linha de base.
- Mudança de caixa acima de alguns pixels numa fase que "não mexe em layout" vira item do CORRIGIR, com o elemento e o delta.
- Sem linha de base, o relatório diz INCONCLUSIVO, e não "ok".
- Arquivos: `desktop/src/captura.cjs`, `src/projects/imagens.ts`, `src/projects/fases.ts`.

**Custo**: dev médio; tokens nenhum (só um resumo de diff).
**Medir**: regressões de layout pegas antes do usuário; M2 nas fases de animação e detalhes.

### 8.5 Parecer com continuidade: MELHOROU, REGREDIU e modo alcançado. Relevância alta

**Ideia** (`gan-evaluator`): cada rodada diz o que melhorou e o que regrediu desde a anterior, e declara o modo que de fato conseguiu.

**Forma no Armes**:
- No prompt do `verificador-design` (`bancadas/front-end/bancada.yaml`), o formato do parecer ganha duas linhas: `MODO: captura | código` e, a partir da rodada 1, `REGREDIU:` (o que o autor quebrou ao corrigir).
- Em `src/projects/fases.ts`, o pedido do verificador na rodada maior que zero passa a levar **o parecer anterior** (hoje ele só recebe o resumo do autor) para que ele confira item por item: corrigido, não corrigido ou regrediu.
- `MODO: código` com captura disponível conta como falha do passo.

**Custo**: tokens baixos (o parecer anterior tem no máximo 8 itens); dev baixo.
**Medir**: a fração de correções que introduzem regressão; M1.

### 8.6 Contrato de direção e catálogo de direções nomeadas. Relevância alta

**Ideia** (`frontend-design-direction`: propósito, público, tom, **detalhe memorável**, restrições; `taste`: o nome do gênero funciona como preset, uma família primária e no máximo um acento; `frontend-slides`: 12 presets com clima, uso, fontes, paleta e assinatura, mais o mapeamento de sentimento para preset; `rules/web/design-quality.md`: direções que valem a pena e "clean minimal" recusado).

**Forma no Armes**:
- Um guia novo, `bancadas/front-end/guias/direcoes.md`, com de 10 a 12 direções nomeadas para **apps** (por exemplo editorial, suíço, técnico denso, papel e tinta, luxo escuro, caloroso orgânico, terminal, brutalista contido, bento de produto, calmo de leitura). Cada uma com: bom para, densidade, estratégia de cor, tipografia (com par), raio e linha, sinal de assinatura, nível de animação típico e **o que vira slop nessa direção**.
- Usado só nas fases `referencias` e `design-system` (é o campo `guias:` da fase, sem custo nas outras).
- No `modelo-plano.md`, seção 1: "trabalho do usuário e o que ele escaneia primeiro", "ação primária por tela", "detalhe memorável (uma ideia)", "direção primária e no máximo um acento".
- **Fontes**: o guia de qualidade do Armes manda trabalhar só com fontes do sistema (sem rede). O ECC trata uma "pilha sans-serif sem personalidade" como slop. Uma saída compatível com rodar sem rede é **vendorizar fontes de licença OFL** junto do artefato e do app (o mesmo caminho que o guia de animação já aceita para bibliotecas vendorizadas), registradas no plano.

**Custo**: cerca de 1,5 a 2 mil tokens só em 2 fases; dev baixo.
**Medir**: quantas rodadas o usuário leva para escolher uma direção (aceitação na primeira); a nota de "qualidade e caráter"; M2 na fase design-system.
**Risco**: preset vira template novo. A mitigação é exigir o detalhe memorável e o vínculo com as referências.

### 8.7 Disciplina de entrevista na ferramenta `perguntar` e as palavras do usuário no plano. Relevância alta

**Ideia** (`brand-discovery`): paráfrase e uma sondagem; laddering; detectar resposta fraca e pedir exemplo ou número; técnica projetiva para destravar; **saturação** (2 sondagens sem informação nova encerram); Raw literal separado de Synthesis com 3 formulações; `taste-application/interview.py`: o que não foi respondido fica marcado como não respondido, nunca inventado.

**Forma no Armes**: prosa no prompt geral não ajudou, então colocar as regras **na descrição da ferramenta `perguntar`** (o schema fica em `src/projects/fases.ts`, perto de `PerguntaArgs`):
- "comece a pergunta repetindo em uma linha o que entendeu da resposta anterior";
- "se a resposta anterior foi vaga, a pergunta pede um exemplo, uma referência ou um número";
- "não repita uma pergunta já respondida no plano";
- um campo opcional `faltaDecidir` para o que ficou sem resposta.

No `modelo-plano.md`, cada seção ganha "Nas palavras do usuário" (citações curtas e literais das respostas), além de Decisões e Pendências. Isso ataca o erro de continuidade em que a paráfrase do agente se afasta, a cada execução, do que o usuário disse.

**Custo**: tokens baixos; dev baixo.
**Medir**: M2; quantas vezes o usuário corrige o plano ("não foi isso que eu disse"); número de perguntas por fase (a saturação deve reduzir perguntas inúteis).

### 8.8 Tokens de movimento e regras de propósito no guia de animação. Relevância média

**Ideia** (`motion-foundations`, `motion-patterns`, `motion-advanced`, `make-interfaces-feel-better`):
- teste de propósito (guiar a atenção, comunicar estado, preservar continuidade, ou sai);
- todo valor vem de um token;
- a saída sempre definida junto da entrada, e mais curta;
- transição CSS (que pode mudar de direção no meio) para estado interativo e keyframes para entrada única;
- **animação infinita pausa na aba oculta**;
- nada de `transition: all`;
- aparelho fraco reduz a animação não essencial;
- movimento reduzido com prioridade máxima e sem salto de layout.

**Forma no Armes**:
- `bancadas/front-end/guias/animacao.md` ganha uma seção "Tokens de movimento" (`--dur-instant/fast/normal/slow`, `--ease-entrar/sair/mola`) que vira parte do design system no plano (seção 3 do `modelo-plano.md`).
- As regras acima entram nos níveis.
- A auditoria da 8.1 detecta durações e curvas fora dos tokens e `transition: all`.
- **Reconciliar números**: o stagger do Armes (30 a 50 ms, no máximo 8 itens) contra o do ECC (50 a 100 ms). Os dois são plausíveis; vale medir no bench visual ou manter o do Armes com o teto de itens. Pressionar a 0,98 no Armes contra 0,95 ou 0,96 no ECC: manter o do Armes no nível "pouco" e permitir 0,96 no "normal".

**Custo**: tokens baixos; dev baixo.
**Medir**: as notas de animação do verificador; violações detectadas pela auditoria.

### 8.9 Cartão de acessibilidade WCAG 2.2 e axe nos testes de componente. Relevância média-alta

**Ideia** (`accessibility`, `frontend-a11y`, `react-testing`, `browser-qa`, `agents/a11y-architect.md`): critérios específicos que o guia do Armes não tem:
- alvo mínimo de 24x24 no desktop (2.5.8);
- aparência do foco (2.4.11);
- **entrada redundante** (3.3.7);
- **alternativa de ponteiro único ao arrastar** (2.5.7);
- reflow a 400%;
- modal com foco contido, Esc e devolução do foco ao gatilho;
- `aria-live` para status;
- erro ligado com `aria-describedby`, `aria-invalid` e `role=alert`;
- placeholder não é label;
- nada de `tabindex` positivo.

**Forma no Armes**:
- Um cartão curado novo, `bancadas/ecc/skills/11-a11y-wcag22.md`, no formato do Armes (Faça, Evite, Contraexemplo, cerca de 700 tokens), com entrada no `manifest.json` e o sha256.
- Usado pelo `implementador` na fase `detalhes` e pelo `revisor` do front-end.
- Em `guias/implementacao.md`, fase detalhes: "testes de componente com axe (vitest-axe ou jest-axe) em cada componente interativo".
- O guia diz explicitamente que o axe cobre só de 30 a 40%: teclado e foco são conferidos pela auditoria da 8.1 e pelo verificador.
- Respeitar a política de execução zero: o pacote é instalado pelo projeto do usuário, não pelo Armes, a partir do conteúdo importado.

**Custo**: tokens de cerca de 700 em uma fase; dev baixo.
**Medir**: violações de a11y que restam na auditoria ao final de `detalhes`.

### 8.10 Notas do verificador: responsivo, tema escuro e densidade. Relevância média

**Ideia** (as 10 dimensões do `design-system`; `rules/web/design-quality.md` diz que, havendo dois temas, os dois têm de parecer intencionais).

**Forma no Armes**: no `verificador-design`, as NOTAS ganham **responsivo N/5** (nas fases de implementação, com capturas em 2 tamanhos: o da plataforma e o estreito ou largo) e **tema escuro N/5** só quando o plano define dois temas. Em `guias/design-verificacao.md`, nova âncora: "um tema bem feito e o outro com cara de inversão automática" ganha nota 2.
**Custo**: tokens com uma captura a mais por rodada nas fases de implementação.
**Medir**: M2 em celular e tablet.

### 8.11 Paleta: refinar "neutros mais uma cor de ação". Relevância média

**Ideia**: o ECC proíbe "cinza sobre branco seguro com um acento decorativo" e paletas de uma só matiz. O guia do Armes pede neutros, uma cor de ação e cores de estado, o que pode derivar justamente nesse padrão sem graça.

**Forma no Armes**: em `guias/design-verificacao.md`, "Qualidade, buscar": "neutros **com temperatura decidida** (quentes ou frios, não o cinza padrão), uma cor de ação, cores de estado; a personalidade vem da tipografia, da forma e do ritmo, não de pintar tudo com o acento". E um item de slop novo: "neutro padrão sem temperatura e acento como única personalidade".
**Custo**: quase nenhum.
**Medir**: a nota de caráter.

### 8.12 Microdetalhes de acabamento e revisão em Antes/Depois. Relevância média

**Ideia** (`make-interfaces-feel-better`): raio concêntrico, alinhamento óptico, `text-wrap: balance/pretty`, contorno neutro em imagens, área de toque ampliada por pseudo-elemento, troca de ícone por cruzamento, e a saída da revisão em tabela Princípio / Antes / Depois, omitindo o que não mudou.

**Forma no Armes**: em `guias/design-verificacao.md`, seção "Detalhes", adicionar os itens. No prompt do `revisor` do front-end, o formato Antes/Depois. A auditoria da 8.1 detecta raio igual em elementos pai e filho com padding (raio concêntrico) e imagens sem contorno quando o fundo tem tom parecido (heurística).
**Custo**: baixo.
**Medir**: a nota de "detalhes" no fim de `detalhes`.

### 8.13 Anotação apontada em artefato (o padrão ui-canvas e plan-canvas). Relevância média-alta, dev alto

**Ideia**: o usuário aponta o elemento e comenta, ou edita à mão; o agente recebe seletor, trecho e tamanho, ou a lista de edições com antes e depois. Isso elimina ambiguidade em "pedir ajuste" ("mexe nisso aqui").

**Forma no Armes**:
- No visualizador de artefatos do desktop (`desktop/src/artefatos.cjs`), um modo "apontar": clicar num elemento abre um comentário.
- A resposta ao cartão (o `OPC_AJUSTE` em `fases.ts`) leva `ancora: {seletor, trecho, tamanho}`.
- Numa segunda etapa, edição direta de texto, espaçamento e cor, exportada como lista de edições (`{tipo, seletor, propriedade, antes, depois}`). O designer aplica no arquivo e responde item por item.
- Regra emprestada: edição que não pôde ser reaplicada gera pergunta, não chute.

**Custo**: dev alto (UI no Electron); tokens baixos (a âncora custa menos que uma descrição em prosa).
**Medir**: rodadas de ajuste até aprovar o design system; M2.

### 8.14 Telas que respondem a uma pergunta (dashboard-builder). Relevância média

**Ideia**: começar pelas perguntas do operador e cortar painéis de vaidade.

**Forma no Armes**: no objetivo da fase `fluxo` (`bancada.yaml`) e no `modelo-plano.md` (seção Telas): cada tela tem "a pergunta que responde ou o trabalho que faz" e "a ação primária". Para apps do tipo painel, uma regra no guia: todo painel tem título, unidade e limiar, e um painel que não responde a uma pergunta sai.
**Custo**: baixo.
**Medir**: elementos removidos pelo verificador por falta de função.

### 8.15 Voz do produto para microcopy. Relevância baixa-média

**Ideia** (`brand-voice`, módulo 50 do `brand-discovery`): a voz é constante e o tom muda por contexto (erro, vazio, sucesso); 3 checagens que todo texto passa; palavras usadas e evitadas, observáveis.

**Forma no Armes**: uma subseção curta "Voz" no `modelo-plano.md` (na Visão ou no Design system): tom em 3 adjetivos, 3 checagens, palavras a usar e a evitar, um exemplo de mensagem de erro e um de vazio. O verificador cobra o microcopy contra ela (o Armes já cobra microcopy específico).
**Custo**: baixo.

### 8.16 Back-end: o que trazer para as bancadas API e Banco de dados. Relevância média-alta

O que o Armes já faz melhor: os cartões 01 a 10 (`bancadas/ecc/skills`) são **mais densos, coerentes e baratos** que as skills originais:
- RFC 9457 consistente (o ECC oscila entre envelopes);
- BOLA com matriz de testes cruzados;
- SQLSTATE traduzido em HTTP;
- TDD com `inject`, contrato exato e a regra de nunca afrouxar o teste;
- tetos de recursos;
- anti-slop com contraexemplo.

O ECC acrescenta peças que faltam:

1. **Inconsistência estrutural no Armes**: a bancada **API tem verificador** (escreve testes próprios em `.scratch/`) e a **Banco de dados não**, embora migração seja o lugar onde um erro custa mais caro. Proposta: um `verificador` em `bancadas/banco-de-dados/bancada.yaml` que, sem ter escrito a migração, **aplica a cadeia do zero num banco efêmero (PGlite)**, insere e lê depois, roda a migração seguinte sobre dados (volume sintético) e relata lock ou perda (`database-migrations`: testar com volume parecido com o de produção; cartão 07). Custo: uma execução de verificador por tarefa de banco. Medir: migrações que quebram depois.
2. **Checklist de migração** (`database-migrations`): UP e DOWN ou marcação explícita de irreversível; **esquema e dados em migrações separadas**; só para frente em produção; imutável depois de aplicada; drenagem e paridade no expandir e contrair. Incorporar ao cartão 07 (o cartão já cobre parte); não criar um cartão novo.
3. **Descoberta leve na API e no banco**: hoje o implementador da API "começa pelo contrato" sem conversar. Seguindo o modelo de fases da Front-end, uma fase curta `recursos` (agente planejador) com `perguntar`: recursos, quem acessa o quê (**a matriz de autorização** do cartão 02 vira pergunta ao usuário), volumes esperados, nível de infra vindo do plano de front-end. Grava em `plano/api.md`. Custo: algumas perguntas; isso evita reescrever autorização depois. Medir: retrabalho de rotas.
4. **Cartões presos a uma stack**: os cartões assumem Fastify, TypeBox, Drizzle e PGlite. Se o plano de infra escolher outra stack, os exemplos enganam. Proposta: um campo "stack" no plano e cartões com o princípio neutro e o exemplo da stack padrão, ou conjuntos de cartões por stack, escolhidos pelo chefe.
5. **Contradições a resolver por ADR (cartão 09) no plano do projeto**: IDs `bigint`, IDENTITY ou UUIDv7 (`postgres-patterns`, `database-reviewer`) contra UUID nos exemplos do cartão 02; dinheiro em centavos inteiros (cartão 03) contra `numeric(10,2)` (`postgres-patterns`). O plano fixa uma escolha e os cartões citam o plano.
6. **Peças novas, só quando o nível de infra pedir** (nível 3 do `guias/infra.md`): um cartão de cache e Redis (TTL sempre, nada de `KEYS *`, avalanche de cache, lock com `SET NX PX`); rate limit com cabeçalhos; health check (liveness e readiness); validar config no boot e falhar inteiro (`nestjs-patterns`, `deployment-patterns`).
7. **Publicação web**: a bancada `publicacao` é só mobile. Para web, `deployment-patterns` (checklist de prontidão, rollback, health check), `docker-patterns` (não rodar como root, tag fixa, segredos fora do compose) e `web-perimeter-owasp-2025-audit` dariam uma bancada "Publicação web" fina. O verificador dela faria as checagens passivas **reimplementadas em TS** (fetch com timeout: `/.git/HEAD`, lockfiles e source maps expostos, CSP com `unsafe-eval`, flags de cookie, página de erro sem stack), só no domínio do próprio usuário e com consentimento. Relevância média e custo médio.

### 8.17 Ambiente de verificação do implementador front-end. Relevância média

**Ideia** (`rules/web/hooks.md`): checagem de tipos incremental (`--incremental --tsBuildInfoFile`) com timeout para não empilhar processos; a ordem formatar, lint, tipos, build; arquivo grande bloqueado (mais de 800 linhas). O Armes mediu que **corrigir o ambiente das ferramentas** foi o maior ganho.

**Forma no Armes**: na verificação antes de parar do núcleo (técnica `tecnicas/verificar-antes-de-parar`), quando o projeto é TS, usar `tsc --noEmit --incremental --tsBuildInfoFile <pasta de rascunho>` com timeout, e não o tsc completo a cada vez. Reimplementado no núcleo, sem hooks do ECC.
**Custo**: dev baixo; poupa tempo de parede e tokens de saída de erro repetida.
**Medir**: tempo da verificação por turno; turnos de espera.

### 8.18 Orçamento de desempenho na fase de detalhes. Relevância baixa-média

**Ideia** (`rules/web/performance.md`): LCP, INP e CLS; JS gzip por tipo de página; no máximo 2 fontes; imagens com dimensões.

**Forma no Armes**: em `guias/implementacao.md`, fase `detalhes`, com uma checagem determinística do tamanho do bundle depois do build (lendo `dist/`) e a contagem de fontes pela auditoria da 8.1.
**Custo**: baixo.

### 8.19 Avaliação do roteamento do chefe. Relevância média (economia)

**Ideia** (`evaluate-context-routing.js`): um corpus de pedidos diretos e parafraseados com a skill esperada, metas de top1 e top3 e **zero cargas erradas**.

**Forma no Armes**: um corpus no bench para o chefe (`src/projects/chefe.ts`): para cada pedido, qual bancada (ou "TAREFA:") deveria ser iniciada; medir acerto e **inícios errados** (cada bancada iniciada à toa custa uma execução).
**Custo**: só no bench.
**Medir**: taxa de inícios errados.

### 8.20 Cartões de front-end no lugar dos de back-end. Relevância alta

**Ideia**: corrigir a inconsistência 8.0-1 com cartões curados no formato do Armes (Faça, Evite, Contraexemplo, cerca de 700 tokens), tirados do que o ECC tem de mais checável:
- `11-a11y-wcag22-web` (de `accessibility`, `frontend-a11y`, `agents/a11y-architect.md`): a lista da 8.9.
- `12-teste-de-componente-rtl` (de `react-testing` e `rules/react/testing.md`): consulta por papel e label antes de `data-testid`; `userEvent` com `await`; MSW para rede; axe por componente interativo; sem snapshot de componente; a fronteira RTL, Playwright CT e E2E; "teste que passa com o `skip` removido não testa nada".
- `13-acabamento-e-movimento-css` (de `make-interfaces-feel-better`, `motion-foundations`, `motion-patterns`, `rules/web/coding-style.md`): raio concêntrico, alinhamento óptico, `text-wrap`, `tabular-nums`, nunca `transition: all`, só transform e opacity, saída mais curta que a entrada, exit sempre definido, animação infinita pausada com a aba oculta, valores só de tokens.
- `14-react-estado-e-desempenho` (de `react-patterns` e `react-performance`): a árvore de onde mora o estado; não guardar derivado em efeito; `key` estável (nunca índice em lista que reordena); `Promise.all` para awaits independentes; import direto em vez de barrel; dividir context.
- `15-seguranca-do-front` (de `rules/web/security.md`, `rules/react/security.md`, `vite-patterns`): `dangerouslySetInnerHTML` só com sanitizador no mesmo ponto; esquemas `javascript:` bloqueados; `target=_blank` com `rel`; prefixo `VITE_` não é segredo; sessão fora do `localStorage`; source map fora da produção.
- Para o código: um "anti-slop de UI" no cartão 08 ou num `16-`: `div` com `onClick`, efeito sem limpeza, `any`, `catch {}` em fetch, `href="#"`, handler vazio (`onClick={() => {}}`, já listado em `HANDOFF.md` §4.5 como marca).

**Forma no Armes**: importar por `scripts/import-ecc.mjs` (sanitizador e sha256 no `bancadas/ecc/manifest.json`); em `bancadas/front-end/bancada.yaml`, `skills.usar` passa a 11 a 15 (mais o 08), o `implementador` fica com 12, 13 e 14 (e 11 na fase `detalhes`), o `revisor` com 08, 11 e 15. Os cartões continuam sob demanda (índice no prompt, corpo quando o agente pede), como já funciona.
**Custo**: dev baixo; tokens iguais ou menores (o índice troca de assunto, não cresce muito).
**Medir**: violações de a11y e de código que restam no fim de `detalhes` (auditoria 8.1 e revisor); M2.

### 8.21 Tokens como entregável de máquina e checagem de fidelidade. Relevância alta

**Ideia** (`design-system` modo gerar: `DESIGN.md`, `design-tokens.json` e prévia; `motion-foundations`: todo valor vem de token; `rules/web/coding-style.md`: tokens em CSS vars): o design system aprovado precisa existir como **arquivo** que o código usa, e não só como imagem e prosa.

**Forma no Armes**:
- Na fase `design-system` (`bancada.yaml`, campo `entrega`), o designer grava `artefatos/design-system/tokens.css` (CSS vars: cores com função, escala tipográfica, espaçamento, raio, sombra, foco) e, na fase `animacoes`, os tokens de movimento no mesmo arquivo. O artefato HTML do design system **importa** esse arquivo, então o que o usuário aprova é o que o código vai usar.
- Na primeira tarefa de `elementos` (o guia já manda "tokens antes de componentes"), o implementador copia o arquivo para o projeto.
- Checagem determinística (TS no núcleo, não script do ECC): nos arquivos `src/**/*.{css,tsx,jsx,html}` alterados pela tarefa, contar cores literais (hex, rgb, hsl, oklch), `px` de espaçamento, raios e durações que não sejam `var(--...)` nem estejam na escala. O resultado entra no bloco "Medidas" do verificador (8.1) e, acima de um limiar, vira item do CORRIGIR.
- `concluir_fase` da fase `design-system` recusa concluir se o arquivo de tokens não existe (validação no schema da ferramenta em `src/projects/fases.ts`, não em prosa).

**Custo**: dev baixo a médio; tokens baixos.
**Medir**: valores fora dos tokens por tarefa; M2 com o tema "a cor ou o espaçamento não está como aprovei".

### 8.22 Fase de Visão com disciplina de entrevista. Relevância média-alta

**Ideia** (`brand-discovery`: uma pergunta por vez, paráfrase e uma sondagem, laddering, pedir exemplo ou número quando a resposta é fraca, saturação depois de duas sondagens sem novidade, Raw literal separado da síntese; `dashboard-builder`: começar pelas perguntas que a tela responde; `frontend-design-direction`: propósito, público, o que se escaneia primeiro). Corrige a inconsistência 8.0-5.

**Forma no Armes**: uma fase `visao` antes de `referencias` em `bancadas/front-end/bancada.yaml` (agente `designer`, sem `verificar`), com objetivo curto: o que é, para quem e em que situação, a tarefa principal do usuário, o que ele precisa ver primeiro, o que fica de fora desta versão, 3 adjetivos do tom e o que o usuário odeia ver em apps. Entrega: a seção Visão com "Nas palavras do usuário" (citações curtas) e as pendências. As regras de entrevista ficam na descrição da ferramenta `perguntar` (8.7), não no prompt. Num projeto com vários tipos de bancada, a Visão poderia ser do chefe (`src/projects/chefe.ts`) e compartilhada; isso é uma decisão de arquitetura para o Breno.
**Custo**: de 3 a 6 perguntas por projeto (uma vez), modelo barato.
**Medir**: retrabalho nas fases seguintes (pedidos de ajuste que contradizem a Visão); M2.

### 8.23 Proibir hesitação nas decisões do plano, em código. Relevância média

**Ideia** (`taste-distillation/scripts/distill.py`: lista de palavras vagas, checagem por campo, só os campos vagos voltam ao modelo, fica a resposta menos vaga depois de 3 tentativas; motivo declarado: a proibição só no prompt foi violada em cerca de 1 em 3 execuções; `rules/web/design-quality.md`: "clean minimal" não é direção).

**Forma no Armes**: na validação de `concluir_fase` (`src/projects/fases.ts`), varrer as seções da fase (Direção, Design system, Animações) atrás de marcas de indecisão: "moderno e limpo", "clean", "minimalista" sozinho, "variado", "a definir" numa seção que vai para aprovação, "ou" entre duas opções numa decisão. Achou: a ferramenta devolve erro curto ao agente listando os campos ("decida um só"), antes de o cartão chegar ao usuário. Uma lista pequena, com teste unitário, para não gerar falso positivo.
**Custo**: dev baixo; poucos tokens (só quando dispara).
**Medir**: frequência de disparo; pedidos de ajuste por "não ficou claro o que foi decidido".

### 8.24 Regras de CSS e componente nas descrições de gravar e editar (técnica de perfil de ferramentas). Relevância média-alta

**Ideia**: é a alavanca que o Armes **mediu** (+13 pontos com regras dentro da descrição da ferramenta). O ECC tem as regras curtas e locais que servem para isso (`make-interfaces-feel-better`, `rules/web/coding-style.md`, `frontend-a11y`, `motion-foundations`), e o próprio `taste-application` relata que regra local e checável funciona onde regra global falha.

**Forma no Armes**: uma técnica nova do tipo `tool-perfil` em `tecnicas/ferramentas-front-end/tecnica.yaml`, ligada só aos agentes de implementação da bancada Front-end, que acrescenta de 6 a 8 linhas às descrições de `write_file` e `edit_file`: em CSS, só valores de `var(--...)`, nunca `transition: all`, animar só transform e opacity; em componente, `button` com `type`, todo input com label ligado, nada de `div` clicável, estados carregando, vazio e erro em toda tela com dados. A descrição é fixa por agente, então fica no prefixo estável e não quebra o cache.
**Custo**: dev baixo; cerca de 200 tokens no prefixo (com cache).
**Medir**: no bench da família B do `HANDOFF.md` (entrega de produto), com e sem a técnica; violações da auditoria 8.1 por tarefa.

### 8.25 Rastreio de interatividade na janela de captura. Relevância média-alta

**Ideia** (`browser-qa`: clicar em todo link de navegação, formulário válido e inválido; `agents/gan-evaluator.md`: casos de borda como entrada vazia, texto com mais de 500 caracteres, clique repetido; `ui-demo`: descobrir os elementos reais antes de presumir e falhar alto; `HANDOFF.md` §4.5: "botão morto" e "telas redundantes" como camada 1).

**Forma no Armes**: em `desktop/src/captura.cjs`, um modo de rastreio que lista os elementos interativos visíveis (papel, nome, destino) e clica em cada um numa cópia isolada da página, registrando se houve efeito observável (mudança de DOM, rota, foco, requisição). Sai um JSON: botões sem efeito, links para `#`, rotas inalcançáveis a partir da entrada, telas com texto quase igual. Roda na fase `layout` (a navegação entre as telas tem de funcionar) e em `detalhes`. Exposto ao verificador no bloco "Medidas" e ao implementador como ferramenta própria (`listar_interativos`).
**Custo**: dev médio; tokens baixos.
**Medir**: botões mortos e rotas inalcançáveis que chegam ao usuário; M2 na fase layout.

### 8.26 Contrato entre bancadas: a API escreve, o front lê e uma checagem compara. Relevância média-alta

**Ideia** (`api-design`: checklist e consistência de nomes; `api-connector-builder`: seguir o padrão que já existe, não inventar outro; o prompt do implementador do Armes já diz "não invente rotas"). Hoje nada garante isso: é a origem típica de erro de continuidade entre bancadas.

**Forma no Armes**:
- A bancada API ganha `plano: plano/api.md` e uma fase de descoberta curta (recursos, matriz de autorização do cartão 02, volumes; 8.16-3) e entrega `openapi/openapi.yaml` aprovado antes de implementar.
- O prompt do chefe (`src/projects/chefe.ts`) sequencia: Banco de dados e API antes da fase `elementos` do Front-end quando o nível de infra pede servidor.
- Uma checagem determinística (TS): extrair as chamadas `fetch`/cliente do front (método e caminho) e comparar com os caminhos do OpenAPI; rota usada e não declarada, ou declarada e nunca usada por nenhuma tela do plano, vira item para o revisor.
- O ECC também traz o que o OpenAPI do Armes deve conter e os cartões não cobrem: filtros, ordenação e campos esparsos com convenção fixa; cabeçalhos de rate limit; estratégia de versão.

**Custo**: dev médio; tokens baixos.
**Medir**: chamadas do front sem rota correspondente na entrega final.

### 8.27 Lint estático de migrações e cartões com código que compila. Relevância média

**Ideia** (`database-migrations`: esquema e dados separados, índice concorrente, coluna obrigatória em tabela populada em duas etapas, só para frente; `prisma-patterns`: `migrate dev` reseta o banco, `deleteMany` sem `where`; `postgres-patterns`: SQL para achar FK sem índice; `tests/skills/typescript-patterns.test.js`: o teste compila os exemplos da skill para que o texto não apodreça).

**Forma no Armes**:
- No verificador novo de Banco de dados (8.16-1), antes de aplicar a cadeia: um lint por regex e parser simples sobre os arquivos de migração da tarefa (`CREATE INDEX` sem `CONCURRENTLY` em tabela existente; `ADD COLUMN ... NOT NULL` sem `DEFAULT`; `DROP COLUMN` ou `RENAME` sem passo de expandir; DDL e DML no mesmo arquivo; migração já aplicada editada, conferida por hash). Depois de aplicar no PGlite, rodar a consulta de FK sem índice.
- Em `test/`, um teste que extrai os blocos `ts` dos cartões `bancadas/ecc/skills/*.md` marcados como "CORRETO" e roda o typecheck (sem executar), para que os cartões curados continuem válidos quando a stack padrão mudar de versão.

**Custo**: dev baixo; tokens nenhum.
**Medir**: migrações problemáticas pegas antes de rodar; cartões quebrados detectados no CI.

### 8.28 O que NÃO trazer, e por quê

| Não trazer | Por quê |
|---|---|
| O código de `taste`, `taste-application` e `taste-distillation` (Python, fal.ai, Resolve, Blender) | É domínio de vídeo; chamadas pagas; viola a política de execução zero. Ficam só os princípios (8.1, 8.2, 8.6). |
| `liquid-glass-design` | É específico de SwiftUI/UIKit do iOS 26; o mobile do Armes é Expo (`publicacao` usa `app.json`/`eas.json`); e glass conflita com o item 2 da lista de slop. |
| `ui-to-vue` | Manda capturas para uma API externa (DashScope) via `npx` de terceiros: privacidade e execução. |
| `ui-demo` (por ora) | Grava vídeo de demo e não melhora a qualidade. Fica só o princípio "descobrir antes de presumir seletores, ensaio que falha alto". |
| A pesquisa de concorrentes do `design-system` por MCP de navegador e o MCP pago do UIZZE | Rede, privacidade, custo. As referências do usuário em `referencias/` resolvem. |
| A rubrica do `gan-design` (originalidade 0,30; "um app lindo pela metade vence um funcional feio") | Contraria o objetivo do Armes (produto com menos correções). Ficam só os casos de borda, o REGREDIU e o modo alcançado. |
| Um avaliador LLM final para tudo (estilo GAN com até 10 iterações) | O Armes mediu que o verificador independente no fim (v19) dobrou o custo e não discriminou. A verificação nova deve ser **determinística** (8.1, 8.2, 8.4) e o LLM continua só nas fases que já têm `verificar`, com `MAX_RODADAS = 2`. |
| As regras de `rules/common` em prosa no prompt geral (imutabilidade sempre, 80% de cobertura obrigatória, TDD obrigatório em UI) | Prosa no prompt geral ficou no ruído em 4 tentativas. Em componente visual, o próprio ECC diz que a regressão visual dá mais sinal que asserções de markup; obrigar cobertura e snapshots em UI gera teste frágil. |
| "Sempre use agentes em paralelo" | Custo; o Armes escolhe o modelo pela dificuldade e mede. |
| Skills longas inteiras (react-performance com mais de 70 regras, motion com exemplos completos) | Tokens. O formato de cartão curado de cerca de 700 tokens do Armes é melhor. Se entrar, que seja como um cartão de 10 regras prioritárias. |
| `motion/react` como regra (só essa biblioteca) | Prende a uma biblioteca; o Armes trabalha com CSS e bibliotecas vendorizadas sem rede. Ficam os princípios. |
| Os hooks do ECC (formatar e lint por edição, Stop com build) como scripts | Execução zero. Reimplementar no núcleo o que valer (8.17). |
| O `npx @stealthmark/cli` da auditoria de perímetro | Execução de terceiros e envio do domínio. |
| Regras com escopo por caminho (`paths:` do ECC) injetadas no meio da execução conforme o arquivo tocado | Mudar o prompt durante a execução quebra o prefixo estável (o Armes mediu de 28% a 45% a mais de custo ao mexer no histórico). O Armes já faz o equivalente seguro: guias por fase (`guias:` em `bancada.yaml`) e regras fixas por agente nas descrições das ferramentas (8.24). |
| "Pelo menos 4 de 10 qualidades exigidas" (`rules/web/design-quality.md`) como nota ou porteiro | É um julgamento subjetivo do LLM, sem âncora; vira mais uma fonte de reprovação indevida. Serve como lista de autocrítica do designer, nunca como critério de aprovação. |
| `nextjs-turbopack`, `bun-runtime`, `nestjs-patterns`, `vite-patterns`, `redis-patterns` e `prisma-patterns` sempre ligados | Específicos de stack. Só entram como cartão quando o plano de infra escolher aquela stack (8.16-4); senão é índice que confunde. |
| `frontend-slides` como está | É um produto diferente (apresentações). Ficam o catálogo de presets como inspiração (8.6), a validação em vários tamanhos e a pegadinha `-clamp()` como regra da auditoria (8.1). |
| `brand-voice` com os padrões "Affaan / ECC" | O perfil padrão é a voz do autor do ECC, não a do usuário; e a skill manda não guardar impressão digital de voz pessoal no repositório. Fica só o formato do perfil (8.15). |
| Mostrar dados do orçamento ao agente a cada turno, ou podar o histórico, para economizar | Medido no Armes: quebra o cache (de 2,8 vezes a mais 28% a 45% de custo). Nada desta análise exige isso; o bloco "Medidas" entra no resultado da ferramenta, no fim do contexto, sem mexer no prefixo estável. |

### 8.29 Ordem sugerida (do mais barato e de maior efeito para o mais caro)

| Ordem | Mudança | Itens | Dev | Tokens | Métrica principal |
|---|---|---|---|---|---|
| 1 | Trocar os cartões de back-end da bancada Front-end por cartões de front-end | 8.20, 8.9 | baixo | neutro | violações no fim de `detalhes` |
| 2 | Estados (6) no plano e no guia; responsivo obrigatório em 2 tamanhos nas fases de implementação | 8.3, 8.10, 8.0-3 | baixo | baixo | M2 em celular; estados faltando |
| 3 | Tokens como arquivo e `concluir_fase` que exige o arquivo; proibição de hesitação em código | 8.21, 8.23 | baixo | baixo | valores fora dos tokens |
| 4 | Regras locais nas descrições das ferramentas (gravar, editar, perguntar, capturar) | 8.24, 8.7 | baixo | ~200 no prefixo | bench família B |
| 5 | Auditoria de DOM na captura e portão duro para o que é medido | 8.1, 8.2, 8.12 | médio | baixo | M3, M4 |
| 6 | Parecer com MODO e REGREDIU, parecer anterior na rodada de correção | 8.5 | baixo | baixo | regressões por correção |
| 7 | Linha de base visual entre fases e rastreio de interatividade | 8.4, 8.25 | médio | nenhum | regressões e botões mortos pegos |
| 8 | Fase Visão; catálogo de direções; tokens de movimento | 8.22, 8.6, 8.8 | baixo | 1,5 a 2 mil em 2 fases | aceitação da direção na 1ª rodada |
| 9 | Back-end: verificador de Banco de dados com lint de migração; plano e fase de descoberta da API; contrato OpenAPI comparado com o front | 8.16, 8.26, 8.27 | médio | 1 execução de verificador por tarefa | migrações quebradas; rotas sem contrato |
| 10 | Anotação apontada em artefato; publicação web | 8.13, 8.16-7 | alto | baixo | rodadas até aprovar o design system |

Tudo que entra como texto vai para o resultado de ferramenta ou para descrições fixas por agente, nunca para o meio do histórico. Cada item tem a sua medida antes de virar padrão, como o registro de técnicas do Armes já exige (`docs/TECNICAS.md`: versão nova entra como outra técnica e é medida contra a atual).

---

## 9. Riscos e antipadrões

1. **A métrica que engana**: a auditoria da 8.1 pode passar em tudo e a tela continuar genérica (a lição do "MAE 1,88 e quadro feio" do taste). As medidas são **piso**, não teto: a nota de "qualidade e caráter" continua com o verificador de outro provedor.
2. **Falso positivo de contraste**: o fundo efetivo em gradiente, imagem ou `backdrop-filter` é difícil de calcular. Na dúvida, marcar como "inconclusivo" e não reprovar (aplicando ao Armes a regra de linha de base do `browser-qa`).
3. **Excesso de portão duro**: travar por detalhe pequeno aumenta as rodadas e o custo. Limitar as violações duras a 5 ou 6 itens objetivos e de alto impacto (8.2).
4. **Preset vira o novo template**: um catálogo de direções (8.6) tende a homogeneizar; exigir o detalhe memorável e o vínculo com as referências.
5. **Evidência inventada**: um registro de estados (8.3) pode ser preenchido sem testar. O ECC admite que o validador não prova veracidade. No Armes, amarrar cada estado a uma captura real ou a uma medida.
6. **Contradições numéricas entre fontes** (stagger, escala do pressionar, alvo de 24, 40 ou 44 px, IDs, dinheiro): decidir uma vez no plano e citar o plano, para não deixar o agente escolher a cada execução, que é exatamente a origem de erro de continuidade.
7. **Inconsistências internas do ECC** (envelope de API, glass, estilo do envelope de erro): ao importar, curar e não copiar.
8. **Escopo de segurança mal comunicado**: a auditoria de perímetro não cobre a autorização da aplicação; um verificador de publicação web precisa dizer o que não verificou.
9. **Quebra de cache**: medidas e linhas de base precisam entrar como resultado de ferramenta ou no fim do pedido, nunca no prefixo estável do sistema.
10. **Privacidade**: nada de enviar capturas ou HTML a serviço externo; o canvas e a auditoria rodam no Electron local.
11. **Rastreio que muda estado**: clicar em tudo (8.25) pode disparar ações reais se o app já fala com uma API ou banco. Rodar o rastreio só sobre os arquivos locais do projeto (a captura já limita a rede a https e à pasta), sem credenciais, e pular elementos com rótulo destrutivo (o `browser-qa` também roda em modo só leitura por padrão).
12. **Checagem de contrato com falso alarme** (8.26): caminhos montados dinamicamente não aparecem num regex. Tratar como aviso ao revisor, não como porteiro, até medir a precisão.
13. **Cartões que viram regra de stack sem a stack escolhida**: um cartão de React num projeto em Vue ou Svelte engana tanto quanto um de Fastify no front. Ligar os cartões de framework só depois que o plano de infra fixar a stack.

---

## 10. Licença e cuidados para adaptar

- O ECC tem licença **MIT** (`LICENSE`, copyright 2026 de Affaan Mustafa). O Armes já mantém `bancadas/ecc/LICENSE` e um `manifest.json` com origem, licença, sha256 e a política de execução zero, que serve de modelo para cartões novos (por exemplo o 11 de a11y).
- Origens dentro do ECC: `react-performance` adapta Vercel Labs `react-best-practices` (MIT, v1.0.0, citado no SKILL); `postgres-patterns` cita as Agent Skills da Supabase (MIT); `frontend-design-direction` e `make-interfaces-feel-better` vêm de um PR comunitário, e a parte de estados vem do UIZZE (link fixado num commit); `ui-canvas` e `plan-canvas` dizem se inspirar no lavish-axi, VisBug e Onlook (só referência de interação); `taste-application/scripts/LICENSE` é um arquivo de licença próprio dentro dos scripts; `frontend-slides` dá crédito a uma autora pela abordagem visual. Ao adaptar, **parafrasear e reescrever** no formato do Armes, citar a origem no frontmatter do cartão (como os cartões 01 a 10 já fazem) e manter o aviso MIT.
- Nada de código executável importado: o validador de evidência (8.3), a auditoria de DOM (8.1), o diff visual (8.4) e as checagens de perímetro (8.16) devem ser **reimplementados** em TS/CJS no Armes, com testes próprios, seguindo `scripts/import-ecc.mjs` e `src/workbench/ecc-sanitizer.ts`.
- Os nomes de presets do `frontend-slides` e os gêneros do `taste` são rótulos de terceiros. Para o catálogo de direções do Armes, criar nomes e descrições próprios.
- Fontes vendorizadas (8.6): usar só licenças que permitem embutir (OFL) e registrar a licença no plano e no projeto gerado.

---

## Apêndice: o que o Armes já faz melhor que o ECC neste escopo

- Um **fluxo em fases com aprovação humana**, o plano como memória, perguntas com opções e uma recomendação (o ECC tem skills soltas).
- Um **verificador de outro provedor** com formato fixo (VEREDITO, NOTAS, CORRIGIR, SLOP), limite de 2 rodadas e âncoras de nota de 1 a 5 (o avaliador GAN é do mesmo provedor e itera até 10 vezes).
- Uma **lista de slop mais completa** (18 itens, contra cerca de 7 no ECC) e uma seção "Qualidade, buscar" que cobra caráter e não só ausência de erro.
- A **implementação quebrada por intenção** (layout em maquete, depois elementos, depois animações, depois detalhes), uma tarefa por execução com "o que não fazer" (nada parecido no ECC).
- **Três níveis de animação** escolhidos com o usuário e mostrados num artefato (o ECC tem tokens, mas não a decisão de nível).
- **Infraestrutura em 3 níveis**, com segurança por tipo de app (o ECC espalha isso entre várias skills de back-end).
- **Mostrar, não descrever**: as direções numa tela real do app; o design system numa tela real.
- `capturar_tela` com a página inteira em partes, nos tamanhos da plataforma.
- Os **cartões curados** de back-end: compactos, em pt-BR, com contraexemplo, coerentes entre si e com execução zero.
