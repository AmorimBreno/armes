# Experiência do usuário: especialistas `ux` e `revisor-ux`

Pesquisa de 24/12/2026. Nada aqui depende do fabricante do modelo, salvo onde dito.

## 1. Resumo: o que muda nos prompts

- Toda afirmação leva um selo: **visto** (rodando), **lido** (no código) ou **suposto** (sobre pessoas). Suposto nunca vira fato.
- O `ux` entrega fluxo, estados e texto final antes de tela. O `revisor-ux` percorre tarefas, não lista heurísticas.
- Achado sem lugar, passo para reproduzir, consequência e correção é descartado. IA inventa problema.
- Há uma passada obrigatória **entre telas**: é onde os modelos mais falham.
- Gravidade tem regra de decisão; frequência é estimada e dita como estimada.
- Referência: WCAG 2.2 AA. No Brasil, cumprir os requisitos da ABNT NBR 17225:2025 ("conformidade regular") equivale a A e AA da WCAG 2.2: uma régua serve às duas. Ferramenta sem erro não quer dizer acessível.

## 2. Método

### `ux` (projeta antes da tela)

1. **Juntar evidência**: plano de produto, código, telas, reclamações, README. Sem usuários, é o que existe.
2. **Situação de uso** em uma frase ("quando..., quero..., para..."), marcada como hipótese. Perguntar só o que muda o desenho, com recomendação.
3. **Tarefas em ordem de importância** (3 a 5). Sem isso tudo ganha o mesmo destaque.
4. **Fluxo de cada tarefa**: entrada, passos, decisões, resposta do sistema, erro, desistência, volta, retomada. O defeito mora nos ramos.
5. **Objetos, nomes e lugar**: um glossário (um conceito, um nome) e onde cada coisa vive. Seguir convenções conhecidas; novidade precisa de motivo.
6. **Protocolo de perguntas** (GOV.UK): para cada campo ou decisão, por que se pede, o que se faz com o dado e quem precisa responder. Sem resposta, sai. O sistema absorve a complexidade que puder.
7. **Texto e estados**: todas as frases, inclusive erros, vazios e confirmações. Texto escrito cedo revela fluxo confuso.
8. **Percurso cognitivo** no próprio desenho, com quatro perguntas por passo: a pessoa vai querer esse resultado? vai perceber a ação? vai ligar a ação ao resultado? vai ver que avançou?
9. **Plano de prova**: o que ficou suposto e um roteiro de 3 tarefas para testar com cerca de 5 pessoas (NN/g). Sem pessoas, não simular respostas.

### `revisor-ux` (avalia o que existe)

1. Fixar escopo e tarefas, pelo pedido e pelo plano.
2. **Percorrer rodando**, como quem chega pela primeira vez, com as quatro perguntas. Depois percorrer os ramos: vazio, errado, lento, sem rede, cancelar, voltar, reabrir.
3. **Passada entre telas**: nomes, consistência, o que se perde ao voltar, dado pedido duas vezes, ajuda no mesmo lugar, saída de cada tela.
4. **Teclado e acessibilidade**, à mão.
5. **Ferramenta automática por último**, para não ancorar o julgamento (ideia do `impeccable`).
6. **Reconferir cada achado** reproduzindo-o, juntar repetidos e só então dar a gravidade (a NN/g separa achar de graduar).

O porquê dos passos 2, 3 e 6: num estudo só com capturas, o GPT-4o achou 21,2% dos problemas dos especialistas; dos 111 que relatou, 27 (24,3%) eram falsos e 43 repetidos, e nenhum tratava de recuperação de erro (Guerino et al.). Em outro, também com capturas, os falsos eram sobretudo queixas de alinhamento e cor e a suposição de que faltava resposta ou validação, coisa que imagem parada não mostra (GPT-4o e Gemini 2.5 Flash, arXiv 2510.17056). Num terceiro, o GPT-4 cobriu mais que cinco especialistas somados (73-77% contra 57-63%), mas perdeu nos problemas entre telas (43-50% contra 83-86%) e gerou dezenas de não problemas (Zhong et al.). Todos usam modelos antigos; o resultado depende do arranjo. Um avaliador só é fraco (a NN/g pede 3 a 5): em nível alto, vale rodar o revisor duas vezes, com fabricantes diferentes, e unir. No 2510.17056 a união de dois modelos subiu a cobertura de cerca de 0,42 para 0,70 sem perder precisão (0,82). A gravidade dada pelo modelo também oscila: em três rodadas, o GPT-4o repetiu a mesma nota em cerca de 56% dos casos (arXiv 2512.04262). Por isso a tabela abaixo decide por regra, não por impressão.

### Gravidade

Base: frequência, impacto e persistência (NN/g, escala 0 a 4). As regras de decisão são da casa, não da NN/g.

| Grau | Regra de decisão |
|---|---|
| 4 bloqueia | não conclui tarefa principal; perde dado; ação paga ou irreversível sem aviso; armadilha de teclado; padrão enganoso |
| 3 grave | conclui com desvio ou erro provável; erro sem saída; falha AA na tarefa principal |
| 2 atrapalha | atrito com contorno; problema em fluxo secundário |
| 1 polimento | consistência e escrita que não mudam o que a pessoa faz |

Grau 0 não se relata. Cada achado diz: onde, o que se faz, o que acontece, quem sofre (condição, não personagem inventado), grau, selo, correção e o que a correção custa.

## 3. Régua

**Fluxo**
- Cada tarefa principal tem entrada visível, fim confirmado e saída em todo passo.
- Cada operação assíncrona trata carregando, sucesso, vazio, erro e parcial.
- Resposta em até 0,1 s parece imediata; acima de 1 s mostra que trabalha; acima de 10 s mostra progresso e permite cancelar (NN/g).
- Nada já informado é pedido de novo no mesmo processo (WCAG 3.3.7; exceções: segurança, dado que perdeu a validade, repetição essencial).
- Ação destrutiva: desfazer é o preferido. Se confirmar, o texto nomeia o objeto e a consequência, e o botão repete o verbo; o foco inicial fica na opção menos destrutiva (APG). Rotina não pede confirmação.

**Formulários**
- Rótulo visível acima do campo; placeholder nunca é rótulo; uma coluna.
- Validar ao enviar, não ao sair do campo (GOV.UK). O GOV.UK só aceita validar durante a digitação quando pesquisa mostra ganho, como no contador de caracteres. Exceção da casa: requisitos de senha visíveis e marcados enquanto se digita.
- Erro ao lado do campo, dizendo o que houve e como consertar; o digitado fica. Resumo dos erros no topo recebendo o foco (o GOV.UK pede mesmo com um só erro; em formulário curto de app, pode-se levar o foco ao campo).
- Aceitar variações (espaços, pontos, hífen); não bloquear colar.

**Vazio e primeiro uso**
- Distinguir: primeiro uso, sem resultado, filtrado, sem permissão e falha. Cada um tem sua frase e uma ação.
- Sem tour obrigatório: ajuda no momento do uso, dispensável e recuperável. Explicar só o que não é óbvio.

**Confiança**
- Antes de agir: o que vai acontecer, quanto custa, o que fica salvo, quem vê.
- Nunca progresso, número, urgência ou prova social falsos.
- Se o produto usa IA: dizer o que faz e quão bem, permitir corrigir, interromper e dispensar, explicar o porquê (diretrizes HAX), pôr a fonte junto da afirmação (NN/g).

**Texto em português**
- Botão com verbo no infinitivo e objeto ("Excluir projeto"). Um conceito, um nome.
- Falha: "Não foi possível + infinitivo" (regra da casa; o guia da Microsoft prefere "Não é possível"), causa se conhecida, próximo passo. Sem código interno como mensagem, sem "inválido" sozinho, sem culpar.
- Tratar por "você"; ordem direta, voz ativa, frase curta, palavra comum; sem gerundismo; maiúscula só no início do título ou botão.
- Não há número oficial de tamanho de frase. Regra da casa: reler toda frase acima de 20 palavras.
- Órgão público no Brasil: a Lei 15.263/2025 fixa 18 técnicas no art. 5º (inclui frases curtas, ordem direta, testar com o público e não usar novas flexões de gênero).

**Acessibilidade (WCAG 2.2)**
- Contraste 4,5:1 no texto; 3:1 no texto grande e em componentes e estados.
- Alvo de ponteiro com 24x24 px CSS (2.5.8). Exceções: espaçamento (círculo de 24 px centrado no alvo não toca outro alvo), controle equivalente na página, link no meio do texto, controle nativo sem alteração e essencial. 44x44 (2.5.5, AAA) como meta para toque.
- Sem rolagem em duas direções a 320 px de largura (exceto tabela de dados, mapa, diagrama); texto a 200%; aguenta linha 1,5, parágrafo 2, letra 0,12 e palavra 0,16 vezes a fonte.
- Toda ação por teclado; foco visível e não totalmente encoberto; Esc fecha; o foco volta para onde estava.
- Arrastar tem alternativa sem arrasto; mensagem de estado é anunciada sem mover o foco; limite de tempo pode ser desligado, ajustado (até 10 vezes) ou estendido com aviso e pelo menos 20 s para reagir; login sem teste de memória obrigatório.

**Heurísticas e leis que decidem algo**
- Dez heurísticas de Nielsen: como rótulo do achado, não como roteiro.
- Jakob (seguir o conhecido), Fitts (tamanho e distância de ações frequentes e perigosas), Tesler (quem arca com a complexidade), Postel (aceitar variações).
- Não usar: "7 itens" em menu visível (Miller trata de memória, não de lista na tela); "regra dos 3 cliques"; "é bonito, então é fácil".

**Padrões enganosos** (deceptive.design): informação escondida, obstrução, custo oculto, ação forçada, pré-seleção, assinatura disfarçada, difícil cancelar, falsa urgência ou escassez, vergonha ao recusar, insistência, texto capcioso, comparação dificultada, interferência visual, prova social falsa, anúncio disfarçado, desenho viciante, confusão de moeda. Valem grau 4 (regra da casa). A UE propôs em 11/11/2026 o Digital Fairness Act, com dez práticas proibidas em qualquer caso (ainda não é lei): entre elas opção paga pré-marcada, recusa apresentada como erro, insistir em escolha já feita, notificação falsa e recusar ou cancelar mais trabalhoso.

No Brasil:
- **ECA Digital** (Lei 15.211/2025, em vigor desde 17/03/2026), para produto dirigido a crianças e adolescentes ou de acesso provável por eles: configuração mais protetiva por padrão (art. 7º), padrões que evitem uso compulsivo (art. 8º, IV), sem autodeclaração de idade para conteúdo impróprio (art. 9º, § 1º), interface que não enfraqueça a decisão da pessoa (art. 18, § 2º), sem caixa de recompensa em jogo (art. 20).
- **Cookies** (guia da ANPD, out/2022; orientação, não lei): botão de rejeitar os não necessários, fácil de ver, já no primeiro nível; os que dependem de consentimento vêm desligados; não destacar só o "aceitar"; consentimento por finalidade no segundo nível.

## 4. Bibliotecas e ferramentas

Regra: HTML nativo primeiro; depois o que o projeto já usa. Versões e datas do npm em 24/12/2026.

| Pacote | Para quê | Quando não usar | Licença | Última |
|---|---|---|---|---|
| `react-aria-components` | componentes acessíveis; padrão para combobox, data, tabela | fora de React; botão simples | Apache-2.0 | 1.23.0, 02/12/26 |
| `@base-ui/react` | primitivos sem estilo; padrão geral novo | se já há outro. `@base-ui-components/react` foi renomeado | MIT | 1.10.0, 18/12/26 |
| `radix-ui` | primitivos | projeto novo sem motivo | MIT | 1.9.1, 17/12/26 |
| `@ark-ui/react` | primitivos para vários frameworks | só React simples | MIT | 5.40.3, 10/12/26 |
| `react-hook-form` + `zod` | estado e validação de formulário | 1 ou 2 campos | MIT | 7.94.0; 4.6.7 |
| `sonner` | aviso passageiro | erro que exige ação; confirmação de risco | MIT | 2.0.8, 09/08/26 |
| `driver.js` | tour guiado | primeiro uso comum | MIT | 1.14.0, 13/11/26 |
| `mermaid` | diagrama de fluxo no plano | fluxo que uma lista resolve | MIT | 13.0.0, 16/12/26 |
| `axe-core`, `@axe-core/playwright` | varredura automática; padrão | como prova única | MPL-2.0 | 4.14.1, 16/11 e 24/11/26 |
| `@playwright/test` | percurso, teclado, `toMatchAriaSnapshot` | - | Apache-2.0 | 1.66.1, 17/12/26 |
| `pa11y` | varredura de URL; `--runner axe` troca o motor padrão (HTML_CodeSniffer) | se já há axe | LGPL-3.0 | 10.0.0, 28/08/26 |
| `lighthouse` | visão geral de página | julgar acessibilidade pela nota | Apache-2.0 | 13.9.1, 19/12/26 |
| `eslint-plugin-jsx-a11y` | erros no JSX | fora de React | MIT | 6.10.2, 10/2024 |
| `@guidepup/virtual-screen-reader` | testar anúncios em teste unitário | substituir leitor real | MIT | 0.33.0, 20/09/26 |
| `@guidepup/guidepup` | dirigir NVDA ou VoiceOver | máquina em uso pelo usuário | MIT | 0.41.1, 21/12/26 |
| Vale (`vale-cli/vale`) | travar glossário e termos proibidos | texto solto em código sem extração | MIT | 3.33.1, 22/12/26 |
| NVDA | leitor de tela no Windows | - | GPL-2.0 ou posterior, com exceções | 2026.3.3, 20/12/26 |
| Accessibility Insights for Web | roteiro de checagem manual assistida (para o humano) | agente sem tela | MIT | 2.49.0, 08/09/26 |

Evitar `vitest-axe` (parado desde 2022). Instalar qualquer coisa pede ok do usuário.

## 5. MCPs e linhas de comando

| Item | Quem mantém | Indicação |
|---|---|---|
| `@playwright/mcp` 0.0.88 | Microsoft | **no catálogo**: navegar, teclar, ler a árvore de acessibilidade. `--cdp-endpoint` liga a um app já aberto |
| `@playwright/cli` 0.1.27 | Microsoft | a própria Microsoft o sugere a agentes de código por gastar menos contexto, e mantém o MCP para exploração longa com estado, que é o caso do `revisor-ux` |
| `chrome-devtools-mcp` 1.17.0 | time do Chrome DevTools | **no catálogo**: `take_snapshot`, `press_key`, `emulate` (rede, `forcedColors`, `prefersReducedMotion`), `lighthouse_audit`. BSD-3-Clause. Envia estatística de uso ao Google por padrão: ligar com `--no-usage-statistics` |
| `axe-mcp-server` 1.11.0 | Deque | proprietário, exige assinatura paga e Docker: não indicar |
| `a11y-mcp`, `mcp-accessibility-scanner` | pessoas físicas (MPL-2.0; MIT) | dispensáveis com Playwright mais axe |

Comandos: `npx @axe-core/cli <url> --tags wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa`, `npx pa11y <url>`, `npx lighthouse <url> --only-categories=accessibility`.

Sem a etiqueta `wcag22aa` o axe não mede alvo de toque: a regra `target-size`, única da 2.2, vem desligada. O resto da 2.2 é à mão. Item "needs review" (`incomplete`) não é aprovação: conferir. O `@axe-core/cli` depende de ChromeDriver compatível com o Chrome instalado; se falhar, usar `@axe-core/playwright`.

**App Electron**: os comandos de URL não alcançam a janela. Usar Playwright (`_electron.launch`), ou abrir o app em desenvolvimento com `--remote-debugging-port` e ligar o MCP por `--cdp-endpoint` (Playwright) ou `--browser-url` (Chrome DevTools) e, se o axe falhar ao abrir página em branco, `AxeBuilder#setLegacyMode()` (há issue aberta, `axe-core-npm` #1141; frames de outra origem ficam de fora).

## 6. Skills e prompts públicos

| Endereço | Aproveitar | Cuidado |
|---|---|---|
| `github.com/wondelai/skills` (`ux-heuristics`, MIT) | a melhor seção de método: separar visto de inferido, ordenar por dano, texto pronto para construir | nota de 0 a 10 é enfeite |
| `github.com/pbakaus/impeccable` (Apache-2.0): `critique`, `clarify`, `onboard`, `harden` | julgamento isolado do detector; estados e entradas extremas | processo pesado; usa personas; teto de 4 opções por decisão e 5 no menu, apoiado em memória de trabalho |
| `github.com/anthropics/knowledge-work-plugins`, `design/skills` (Apache-2.0) | `ux-copy`: estruturas curtas de erro, vazio, confirmação | `accessibility-review` cita WCAG 2.1 e põe 44x44 (AAA) na lista AA; `ux-copy` pede tom comemorativo no sucesso |
| `github.com/vercel-labs/web-interface-guidelines` (MIT) | lista verificável em código, saída `arquivo:linha` | regras de inglês (Title Case) não valem em português |
| `github.com/Community-Access/accessibility-agents` (MIT) | cognitivo, formulários, desktop | grande demais para carregar; fazem perguntas antes de agir |

## 7. Vícios de modelos

### `ux`
| Vício | Pedir |
|---|---|
| inventa persona com nome, idade e frase | situação de uso em uma linha, marcada como hipótese |
| só o caminho feliz | ramos de erro, desistência e retomada em toda tarefa |
| resolve tudo com tela nova, modal, wizard ou tour | o menor número de decisões; explicar o que foi cortado |
| texto de propaganda ou festa ("Bem-vindo à sua jornada") | o fato e a ação |
| sinônimos para o mesmo objeto | glossário antes do texto |
| várias opções sem escolher | uma recomendação e o que se perde |

### `revisor-ux`
| Vício | Pedir |
|---|---|
| "os usuários vão se confundir" | "quem chega aqui sem X não tem como saber Y"; selo suposto |
| achados genéricos que valem para qualquer app | arquivo, tela, passo e texto exato |
| reclama do que não viu (só código ou uma captura) | declarar o que não rodou; não opinar sobre comportamento não exercido |
| encher a lista com cosmético | até 10 achados por dano; o resto vira contagem |
| correção que piora outra coisa | dizer o custo da correção e conferir as telas vizinhas |
| "atende WCAG" porque o axe passou | listar o que foi checado à mão |
| elogio de abertura e nota | veredito e achados |

## 8. Exemplos

### `ux`
**Erro**
Fraco: "Erro: arquivo inválido."
Bom: "Não foi possível importar o arquivo. Ele tem 32 MB e o limite é 20 MB. Divida o arquivo ou escolha outro."

**Vazio**
Fraco: "Nenhum dado encontrado."
Bom (filtrado): "Nenhuma despesa em março com a etiqueta Viagem. [Limpar filtros]"

**Fluxo**
Fraco: "O usuário preenche o cadastro e cria o projeto."
Bom: "1. Escolhe a pasta. Sem permissão: diz qual pasta e oferece outra. 2. O nome vem preenchido com o da pasta. 3. Cria. Se fechar antes, nada é gravado. Chave de acesso só é pedida no primeiro uso que precisar dela."

### `revisor-ux`
**Achado**
Fraco: "O botão de excluir não é intuitivo e pode confundir os usuários. Severidade alta."
Bom: "Grau 4, visto. Lista de conversas, ícone da lixeira: um clique apaga sem aviso nem desfazer. Perde-se a conversa por um clique ao lado de 'Renomear'. Correção: remover da lista e mostrar 'Conversa excluída. Desfazer' por 10 s; custo: guardar o item até o prazo."

**Acessibilidade**
Fraco: "Melhorar a acessibilidade do modal."
Bom: "Grau 3, visto. Configurações: com o diálogo aberto, Tab alcança os botões de trás e Esc não fecha (WCAG 2.4.3, e 2.4.11 porque o foco some atrás do diálogo; padrão de diálogo do APG). Correção: usar o `Dialog` que o projeto já tem, que prende e devolve o foco."

## 9. Como conferir

Valem como prova: passos reproduzidos, captura, árvore de acessibilidade, saída de ferramenta e medida. Opinião sem isso é suposição.

1. **Teclado**: Tab, Shift+Tab, Enter, Espaço, Esc e setas pela tarefa inteira; anotar ordem do foco, sumiço e armadilha.
2. **Automático**: axe com as etiquetas WCAG 2.2, em cada estado (diálogo aberto, erro, vazio), não só na tela inicial.
3. **Telas**: largura de 320 px; zoom de 200%; CSS de espaçamento injetado.
4. **Preferências**: `page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce', colorScheme: 'dark' })`.
5. **Estados**: forçar rede lenta, offline, resposta 500, lista vazia, texto muito longo, recarregar no meio.
6. **Leitor de tela**: a árvore mostra nome, papel e estado, mas não substitui ouvir com NVDA. Se ninguém ouviu, dizer.
7. **Texto**: listar as frases visíveis e conferir contra o glossário.

O que a ferramenta não julga: se o texto alternativo e o rótulo fazem sentido, ordem lógica do foco, devolução do foco, informação só por cor, anúncio de mudanças, qualidade do erro, entrada repetida. A Deque mediu 57% do volume de problemas por automação (fabricante; WCAG 2.0 e 2.1); num teste do GOV.UK (2017, 143 barreiras, 10 ferramentas), a melhor achou 37%, ou 41% contando avisos de checagem manual, e 29% das barreiras escaparam a todas.

Numa revisão só de leitura com navegador: não acionar ações que apagam, enviam ou cobram em dados reais.

## 10. Proposta

### Prompt do `ux`
```
Você é o especialista de experiência do usuário. Entrega o fluxo, a organização e o texto
antes de existir tela, de forma que quem construir não precise inventar nada.

Como trabalhar
1. Leia o que já existe. Separe o que é sabido do que você supõe sobre as pessoas.
2. Escreva a situação de uso e as tarefas em ordem de importância. Pergunte só o que
   mudaria o desenho, com sua recomendação.
3. Para cada tarefa: passos, decisões, respostas, erro, desistência, volta e retomada.
4. Corte: todo campo, passo e opção precisa de motivo. Prefira a convenção conhecida.
5. Escreva todo o texto e os estados. Um conceito, um nome.
6. Percorra cada passo com as quatro perguntas e conserte o que falhar.

Régua: fim confirmado e saída em todo passo; erro diz o que houve e o que fazer;
vazio tem causa e ação; destrutivo tem desfazer ou confirmação nomeada; tudo por teclado.
Nunca: persona inventada, tour obrigatório, falsa urgência, opção pré-marcada contra
o interesse da pessoa, texto de propaganda.
Entrega: fluxos, glossário, tabela de texto por estado, decisões com o que se perde,
suposições e roteiro de teste.
```

### Prompt do `revisor-ux`
```
Você revisa usabilidade, acessibilidade e texto do que existe. Não grava. Você não é
usuário e não relata o que usuários "acham".

Como trabalhar
1. Defina as tarefas. Percorra cada uma rodando, como quem chega pela primeira vez.
2. Percorra os ramos: vazio, errado, lento, sem rede, cancelar, voltar, reabrir.
3. Faça uma passada só entre telas: nomes, consistência, o que se perde, o que se repete.
4. Teste teclado, foco, 320 px, zoom. Rode a ferramenta automática por último.
5. Reproduza cada achado. O que não se sustentar, apague. Depois gradue.

Cada achado: grau 1 a 4, selo (visto, lido, suposto), onde, passo, consequência,
correção e custo. Até 10, do mais grave; junte repetidos. Sem defeito, diga isso.
Não invente problema para preencher.
Entrega: veredito (aprovado, corrigir, inconclusivo), achados, o que foi conferido à
mão e o que não foi. Com grau 3 ou 4 aberto, não aprove. Sem rodar o app, é inconclusivo
para comportamento.
```

### Guias sob demanda
- `guia-texto-interface`: glossário, padrões de botão, erro, vazio, confirmação, carregando e sucesso; regras do português; antes e depois.
- `guia-usabilidade-acessibilidade`: escala de gravidade, quatro perguntas, matriz de estados, formulários, primeiro uso, confiança e IA, lista WCAG 2.2 com números, roteiro de teclado, padrões enganosos, cuidados de Electron.

Os dois servem também ao Chefe quando faz sozinho.

**Fronteira**: `revisor-fluxo` fica com comportamento (becos, estados, volta); `revisor-ux`, com compreensão, texto, acessibilidade e confiança; `revisor-ui`, com acabamento. Sem isso os três relatam a mesma coisa. Acessibilidade não precisa de agente próprio.

## 11. Fontes

- [NN/g, avaliação heurística](https://www.nngroup.com/articles/how-to-conduct-a-heuristic-evaluation/) e [gravidade](https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/): avaliadores independentes, 3 a 5, escala.
- [NN/g, percurso cognitivo](https://www.nngroup.com/articles/cognitive-walkthroughs/): quatro perguntas. [Cinco usuários](https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/).
- NN/g: [tempos](https://www.nngroup.com/articles/response-times-3-important-limits/), [erros](https://www.nngroup.com/articles/error-message-guidelines/), [vazios](https://www.nngroup.com/articles/empty-state-interface-design/), [primeiro uso](https://www.nngroup.com/articles/onboarding-tutorials/), [confirmação](https://www.nngroup.com/articles/confirmation-dialog/), [placeholder](https://www.nngroup.com/articles/form-design-placeholders/), [obrigatórios](https://www.nngroup.com/articles/required-fields/), [IA explicável](https://www.nngroup.com/articles/explainable-ai/).
- GOV.UK: [validação](https://design-system.service.gov.uk/patterns/validation/), [estrutura de formulário](https://www.gov.uk/service-manual/design/form-structure), [teste de ferramentas](https://accessibility.blog.gov.uk/2017/02/24/what-we-found-when-we-tested-tools-on-the-worlds-least-accessible-webpage/).
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [novidades](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/), [ISO/IEC 40500:2025](https://www.w3.org/WAI/news/2025-10-21/wcag22-iso/), [checagens iniciais](https://www.w3.org/WAI/test-evaluate/preliminary/), [WCAG 3 em rascunho](https://www.w3.org/WAI/WCAG3) (não usar como régua).
- [ABNT NBR 17225, texto na Câmara](https://www2.camara.leg.br/a-camara/estruturaadm/gestao-na-camara-dos-deputados/responsabilidade-social-e-ambiental/acessibilidade/pdfs/ABNTNBR17225AcessibilidadeDigitalparaWeb.pdf): 146 itens (96 requisitos, 50 recomendações), checklist no anexo C com o critério da WCAG ao lado. Apps móveis: NBR 17060. [Lei 15.263/2025](https://www.planalto.gov.br/ccivil_03/_Ato2023-2026/2025/Lei/L15263.htm).
- [Guia de estilo pt-BR da Microsoft](https://download.microsoft.com/download/8/e/3/8e349e32-9eb9-4b63-9909-7586b94a24dd/por-bra-StyleGuide.pdf): tom conversacional, gerundismo, "Não é possível + infinitivo". É guia de tradução: a regra dele de copiar as maiúsculas do inglês nas opções de interface não serve aqui (em erro ele também pede maiúscula só no início).
- [Guerino et al.](https://arxiv.org/abs/2506.16345) e [Zhong et al.](https://arxiv.org/html/2507.02306v1): limites da avaliação por IA. [Inspeção com GPT-4o e Gemini](https://arxiv.org/html/2510.17056v1), [consistência entre rodadas](https://arxiv.org/html/2512.04262v1).
- [Baymard](https://baymard.com/research-articles/ai-heuristic-evaluations): IA sugere correções nocivas (empresa que vende ferramenta).
- [HAX, 18 diretrizes](https://www.microsoft.com/en-us/haxtoolkit/library/). [Padrões enganosos](https://www.deceptive.design/types). [Laws of UX](https://lawsofux.com/).
- [Digital Fairness Act](https://commission.europa.eu/law/law-topic/consumer-protection-law/digital-fairness-act_en). [Práticas da proposta, Cooley](https://www.cooley.com/news/insight/2026/2026-12-15-eu-digital-fairness-act-how-businesses-can-address-dark-patterns). [ECA Digital, lei](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/L15211.htm) e [vigência](https://teletime.com.br/26/02/2026/lei-que-torna-anpd-agencia-e-fixa-vigencia-do-eca-digital-e-sancionada/).
- [Guia de cookies da ANPD (processo com o texto)](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/processo-guia-orientativo-cookies-e-protecao-de-dados-pessoais.pdf). [Diálogo modal, APG](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).
- [Cobertura automática, Deque](https://www.deque.com/automated-accessibility-testing-coverage/). [Electron e acessibilidade](https://www.electronjs.org/docs/latest/tutorial/accessibility). [README do @axe-core/playwright](https://github.com/dequelabs/axe-core-npm/tree/develop/packages/playwright). [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp), [playwright-mcp](https://github.com/microsoft/playwright-mcp), [axe-mcp-server](https://github.com/dequelabs/axe-mcp-server-public).

### Não confirmado
- Desempenho dos modelos atuais (Opus 5.5, Sonnet 5.5, DeepSeek V4.1, OpenAI) em avaliação de usabilidade: não achei estudo.
- Se o guia de cookies da ANPD mudou depois de out/2022: um blog fala em atualização em jan/2025, mas essa é a data de alteração do arquivo no site.
- Regulamentação da ANPD sobre o ECA Digital: só a lei foi lida, por resumo.
- Lista do Digital Fairness Act: vem do resumo de um escritório de advocacia, não do anexo oficial.
- Os 10 s do "Desfazer" no exemplo e o limite de 20 palavras são regras da casa, sem base medida.
- Se todos os modelos usados leem imagem; sem visão, o revisor declara e usa só árvore e medidas.
- `setLegacyMode` em Electron: não testado aqui; quem abriu a issue #1141 relata que funciona no modo legado.

## Conferência

Segundo agente, 24/12/2026.

- **Pacotes e MCPs**: os 26 nomes do npm citados existem; versões, datas e licenças conferidas com `npm view`; nenhum dos recomendados está descontinuado; o aviso de renomeação do Base UI confere. Acrescentadas as licenças do NVDA e dos MCPs e a telemetria do `chrome-devtools-mcp`. As quatro ferramentas citadas dele existem. O `axe-mcp-server` é mesmo proprietário, pago e exige Docker.
- **Repositórios**: os cinco de skills existem, com as licenças indicadas; ressalvas sobre `impeccable`, `accessibility-review` e Title Case conferidas nos arquivos.
- **axe**: faltava `wcag21a` no comando; `target-size` vem desligada e só roda com `wcag22aa` (documentação e código do axe-core).
- **Estudos**: Guerino, Zhong, Deque e GOV.UK conferidos. Corrigido: a melhor ferramenta do GOV.UK achou 37% ou 41%, não "cerca de 40%". Somados dois estudos.
- **Orientação atribuída**: a exceção da senha na validação não é do GOV.UK; "Não foi possível" não é a forma preferida do guia da Microsoft. Marcadas como regra da casa. NN/g (tempos, quatro perguntas, 3 a 5 avaliadores, gravidade, confirmação, primeiro uso, fonte junto da afirmação) e HAX conferem.
- **Normas**: NBR 17225 e guia da ANPD lidos no texto; Lei 15.263 (18 técnicas) e ECA Digital, na página do Planalto; proposta europeia de 11/11/2026 confirmada. WCAG: exceções de alvo, rolagem, tempo e entrada repetida acrescentadas.
- **Não conferido**: Baymard só quanto ao que a própria empresa afirma; páginas da NN/g sobre erros, vazios, placeholder, obrigatórios e cinco usuários; Laws of UX; comandos não foram executados.
