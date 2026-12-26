# Continuidade: agentes, prompts e níveis do Armes

Este é o documento para retomar o trabalho em outra conta ou outra conversa. Ele diz o que foi decidido, o que está
pronto, o que falta e onde está cada relatório. Quem o mantém é o agente cronista; a cada marco ele confere o código e
o git antes de escrever aqui.

## Como retomar

Cole numa conversa nova do Claude Code, aberta em `C:\Users\breno\Projects\armes`:

```text
Continue o trabalho descrito em docs/CONTINUIDADE.md. Leia esse arquivo, rode git log e git status, veja quais tarefas
da lista já têm commit e continue da primeira que falta. As decisões já estão tomadas: não pergunte de novo.
```

1. `git log --oneline 0df161a..HEAD`: cada tarefa tem commit próprio, com o número no título (ex.: `(T2.1a)`).
2. `git status`: o que está sem commit é de tarefa em andamento. Ler antes de continuar ou descartar.
3. Ler o arquivo da tarefa em [estudos/especialistas-2026-12/roteiros/segunda-conta/](estudos/especialistas-2026-12/roteiros/segunda-conta/) (pedido, mensagens e entrega) e, se houver, a nota em `notas/`.

Regras:

- Commits na `main` local. **Push só com ok do dono.**
- **Nenhuma chamada paga à API** (modelo real, medição) até o dono liberar uma verba.
- Nunca gravar chaves ou segredos.
- Conferir com `npm run typecheck` e `node scripts/suite-paralela.mjs` (suíte inteira em cerca de 4 minutos; aceita nomes de
  arquivo). Ver a tela sem custo: `npx tsx scripts/demo-navegador.ts 5190`.
- Regras que cada agente recebe: `regras-codigo.md` e `regras-texto.md`, em `docs/estudos/especialistas-2026-12/roteiros/`.

## Onde parou (26/12/2026, 1h15)

**Funciona no app, em modo demo:** os cinco níveis (Baixo, Médio, Alto, Extra, Máximo) e o ultracode de leitura; contrato, plano com aprovação,
marcos, dois revisores de fabricantes diferentes e conferente; trabalho salvo, limites e recibo; fechar e reabrir em qualquer etapa; limite do mês,
catálogo de MCP, busca na web; páginas do `designer` abertas pelo chat.

**E7 feita em 26/12/2026:** o dono mandou apagar o fluxo de bancadas e os projetos de teste, sem esperar a medição. Todo projeto agora é o chat
(Chefe e especialistas). Fora de projeto quem responde é o próprio Armes, e cada projeto tem o seu chefe, com uma cor; o painel do chat global saiu em 26/12/2026. O roteador antigo ficou em `bench/commander/`.
Os projetos de teste e o banco antigo foram apagados de vez, a pedido dele; os gastos do mês continuam contando.

**Está tudo em commit**, sem agente rodando: as ondas 0 a 7, a revisão final e os consertos dela. Três agentes que não escreveram os consertos
conferiram cada um: 27 de 29 itens do núcleo, 22 de 23 da tela e 9 de 10 da segurança. O que eles acharam a mais e consertaram está em `e3ad4f0`.
Os relatos da revisão estão em `roteiros/segunda-conta/rodada-3/` (`revisao-nucleo.md`, `revisao-seguranca.md`, `revisao-tela.md`).

**Tela nova (26/12/2026, à tarde):** abrir o app mostra as boas-vindas (`inicio.js`), com os agentes em fila na borda da caixa de texto. Uma
conversa pode ser de um projeto (que agora tem várias), de uma pasta do computador ou sem pasta (`conversas.js`; contrato em `docs/API.md`,
"Conversas"). Há menu do botão direito na barra lateral, nas mensagens e no whiteboard. Conferência no app de desktop: `node tools/conversas-check.mjs`,
em `desktop/`.

**Cursor blob (26/12/2026):** o dono aprovou a galeria inteira. O desenho está em `components/cursor/cursor-kit.js` e a ligação com o app em
`components/app/cursor.js`: cada `cursor: X` do CSS ganha um `--cur: X` na partida, e uma regra pode pedir outra forma com `--cur: pencil`.
Desliga em Configurações > Aparência. No whiteboard, Alt ao soltar duplica e soltar fora do quadro desiste. Conferência: `node tools/cursor-check.mjs`,
em `desktop/`.

**Configurações e chat do quadro (26/12/2026):** as configurações são um modal por cima da tela aberta, com o menu das páginas à esquerda
(`abreCfg` e `PAGINAS` em `app.js`); a tela de baixo não é remontada. No whiteboard, o chat é o balão de fala do blob do chefe: lá dentro
o chefe não tem outro blob, e `onMood` anima o de fora. Saiu das boas-vindas o formulário de caminho de pasta: pasta se escolhe em
"Escolher uma pasta…", e o app pergunta se ela vira conversa ou projeto (`destinoDaPasta` em `conversas.js`; projeto usa
`POST /api/projects/open-folder`, e só ao enviar a primeira mensagem). Pasta que já é de um projeto não vira outro: a conversa nova entra
nele. A tela antiga de novo projeto (`#/new`, com nome e plataformas) foi apagada: Ctrl+N chama `ArmesInicio.novo()`, que abre as
boas-vindas em "Projeto novo"; nome e plataformas mudam depois, no menu do nome do projeto. Conferência: `node tools/config-check.mjs`,
`pasta-check.mjs`, `novo-check.mjs` e `barra-check.mjs`, em `desktop/`.

**Chefe trabalhando (26/12/2026):** a pedido do dono, a conversa mostra só o blob do chefe (e os dos especialistas), sem etapa, nível,
equipe nem valor ao lado (`paintNow` em `global-chat.js`). O mouse no blob diz a ação e o tempo; "Terminar mais simples" está no botão
direito dele. Conferência: `node tools/agora-check.mjs`, em `desktop/`.

**Aba Arquivos e `.gitignore` (26/12/2026):** a aba mostra em cima o que a conversa criou (`criadosNoChat` em `chat-view.js`: artefatos,
diagramas e arquivos gravados que ainda existem) e, embaixo, a pasta, quando há mais nela. O Armes só cria ou completa o `.gitignore` em
repositório Git: ao inicializar pela tela, antes de um `git init` do agente (`antesDoComando`) e a cada mensagem se já há `.git`. Sem ele, a
cópia de segurança deixa as senhas de fora sozinha (`EXCLUDES` em `git-snapshot.ts`), e `.armes/` se ignora por um `.gitignore` próprio.
O arquivo que versões antigas deixaram em pasta sem Git fica no disco e a aba não o mostra. Conferência: `node tools/arquivos-check.mjs`.

**HTML como página (26/12/2026):** toda página `.html` da pasta pode ser vista como artefato, também solta (`artefatos/animacoes-ui.html`), com
"Ver página" no código e "Ver código" na página ([ARTEFATOS.md](ARTEFATOS.md), "Abrir pelo caminho"). Conferência: `node tools/pagina-check.mjs`.

**Cartão de erro (26/12/2026):** erro do provedor aparece uma vez só, num cartão vermelho com causa, o que fazer e link; o texto cru fica em "Detalhes
técnicos". Quem traduz é `src/core/falhas.ts` (`mensagemDeFalha`); mensagem antiga ganha o cartão ao ser lida (`comFalha`, no `ProjectStore`). O 403 do
orçamento do workspace no OpenRouter não é mais lido como chave recusada. Conferência: `node tools/erro-check.mjs` (usa `[demo:erro]`).

**Aberto, para quem continuar:** só defeitos menores e o que ninguém testou, em [NAO-CONFERIDO.md](NAO-CONFERIDO.md).

**No GitHub:** a `main` foi enviada em 26/12/2026 até `c3f166a`, com o ok do dono. O repositório é público. Cada envio novo pede outro ok.

**Espera o dono:**

- uma verba para a primeira medição com modelo real. Até aqui nenhum modelo real rodou nos níveis novos;
- `docker` e `gh`: hoje o chat recusa sem perguntar. Sugestão: pedir ok, como já faz com rede e instalação;
- do Alto para cima, o que foi feito antes de uma pausa em que a pasta mudou não passa por revisão. O recibo diz isso. Sugestão: revisar.

H (paralelo com cópia isolada) fica fora: só se a medição mandar.

**Limite de uso:** quando a janela de 5 horas acaba, os agentes de um roteiro esperam e continuam sozinhos se o app ficar aberto; os
abertos um a um morrem. Trocar de conta interrompe todos, e o que não estava gravado se perde. Por isso cada agente grava cedo.

## Decisões do dono (24/12/2026)

| # | Assunto | Decisão |
|---|---|---|
| 1, 2 | Modelo do Chefe | **Gemini 4 Carbon** (`google/gemini-4-carbon`, pela OpenRouter), esforço **High em todos os cinco níveis** |
| 3 | Especialistas no Máximo | só os pertinentes: o cartão do plano lista todos, marca os que servem e diz por que os outros não; ele muda antes do ok |
| 4 | Um autor só até o Extra | **não aceita**: continua como hoje, com especialistas gravando em paralelo em áreas que não se cruzam |
| 5 | Segundo revisor de outro fabricante | **ligado no Máximo** |
| 6 | Retenção de 30 dias do Opus 5.6 | não aceita: não usar Opus 5.6 |
| 7 | Tetos de gasto | **sem teto por tarefa e sem pedido de ok por estimativa.** Limite **mensal** de US$ 30, como no Claude Code |
| 8 | Verba para medir com modelo real | **nada por enquanto.** Só modo demo e agentes da sessão |
| 9 | API, Banco e as outras áreas | **especialistas com guias**: cada área tem agente, prompt, guias, ferramentas e MCPs; o nível limita quantos o Chefe chama; em tarefa pequena ele só carrega o guia |
| 10 | Trocar para os Claude 5.6 | não: os especialistas seguem em Opus 5.5 (pesado), Sonnet 5.5 (médio) e DeepSeek V4.1 Flash (leve) |
| 11 | Rede e instalação | passam a **pedir permissão** |
| 12 | Busca na web | a da **OpenRouter**, com a chave que o app já tem |
| novo | Repositórios que ele mandou | as skills entram **como vêm**, cada uma no especialista da área, com licença e autor |
| novo | MCPs | **catálogo com aprovação**: cada especialista indica os seus; no primeiro uso o app mostra servidor e ferramentas e só liga com o ok |

### O que isso muda nos planos

- O esforço do Chefe deixa de diferenciar os níveis. O que muda entre eles: quantos especialistas, quais revisões, a
  prova exigida, turnos e tempo.
- As colunas "teto de partida" do PLANO-NIVEIS não valem. A etapa C vira o **limite mensal**, com aviso antes de
  acabar e reserva antes de cada agente começar. Os limites de turnos, tempo e repetição continuam, porque protegem
  contra laço sem fim.
- Fato conferido em 24/12/2026 no catálogo público da OpenRouter: Gemini 4 Carbon custa US$ 4 de entrada, US$ 20 de
  saída e US$ 0,20 de leitura de cache por milhão de tokens; contexto de 1.048.576; lê imagem; aceita esforço e
  ferramentas. A biblioteca instalada (pi-ai 1.7.0) já o conhece, então não precisa ser atualizada.

## Estado do código

- Suíte inteira em 26/12, 1h13, numa cópia separada com tudo o que está em commit até este marco: typecheck passa; 125 arquivos, 1.999 testes,
  1 pulado. Um falhou por tempo, com a máquina ocupada, e passou sozinho; o prazo dele foi aumentado. Para rodar sem atrapalhar os agentes:
  `git clone` da pasta para fora dela, junção de `node_modules` e `node scripts/suite-paralela.mjs`.
- As nove falhas da seção 10.1 do PLANO-NIVEIS já foram corrigidas (`d9c2c39`): não refazer.
- Skills de terceiros: 12 repositórios em `agentes/skills-externas/` (`3536cda`), catálogo no código (T1.8). Ficaram de fora, por
  segurança ou licença: `shader-extract`, `web-shader-extractor`, os 50 DESIGN.md Pro, os componentes do React Bits e o
  AnyMachine (sem skill).

## Relatórios e documentos

| Documento | Para quê |
|---|---|
| [PLANO-NIVEIS.md](PLANO-NIVEIS.md) | cinco níveis; manda na ordem A a H |
| [PLANO-IMPLEMENTACAO-NIVEIS.md](PLANO-IMPLEMENTACAO-NIVEIS.md) | o que programar: ondas 0 a 7 e tarefas (seção 6). É o guia do código |
| [PLANO-ESPECIALISTAS.md](PLANO-ESPECIALISTAS.md) | quem são os especialistas, formato dos prompts, guias, MCPs e análise de imagem |
| [PLANO-AMBIENTE-AGENTICO.md](PLANO-AMBIENTE-AGENTICO.md) | ambiente e ferramentas (etapas F0 a F5) |
| [PLANO-AMBIENTE-AGENTICO-PROMPTS.md](PLANO-AMBIENTE-AGENTICO-PROMPTS.md) | textos de partida dos prompts |
| [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md) | desenho de base do chat |
| [estudos/niveis-2026-12/](estudos/niveis-2026-12/) | evidências e conta de custo dos níveis |
| [orquestracao.md](estudos/especialistas-2026-12/orquestracao.md) | como o Chefe delega |
| [prompts-sistema.md](estudos/especialistas-2026-12/prompts-sistema.md) | como escrever prompts de sistema |
| [estudos/especialistas-2026-12/](estudos/especialistas-2026-12/) | um relatório por área; roteiros em `roteiros/` |
| [prompts-gemini.md](estudos/especialistas-2026-12/prompts-gemini.md) | como escrever prompt para o Gemini (Chefe) |
| [prompts-claude-e-outros.md](estudos/especialistas-2026-12/prompts-claude-e-outros.md) | como escrever prompt para os modelos dos especialistas |
| [../handoff-2026-12-24/LEIA-PRIMEIRO.md](../handoff-2026-12-24/LEIA-PRIMEIRO.md) | entrega anterior, com as respostas preenchidas. Os planos dessa pasta são cópias: vale `docs/`, e para retomar vale a mensagem deste documento |

Repositórios estudados (commit e licença em cada relatório; licenças como o relatório informa):

| Relatório | Para quê |
|---|---|
| [impeccable](estudos/especialistas-2026-12/repos/impeccable.md) | acabamento visual; Apache 2.0 |
| [taste-skill](estudos/especialistas-2026-12/repos/taste-skill.md) | gosto visual contra vícios de modelo; MIT |
| [hallmark](estudos/especialistas-2026-12/repos/hallmark.md) | telas novas e revisão visual; MIT |
| [emilkowalski-skills](estudos/especialistas-2026-12/repos/emilkowalski-skills.md) | animação e detalhe de interface; MIT |
| [animate](estudos/especialistas-2026-12/repos/animate.md) | vídeo e animação; MIT |
| [oil-motion](estudos/especialistas-2026-12/repos/oil-motion.md) | motion; MIT |
| [blender-to-web](estudos/especialistas-2026-12/repos/blender-to-web.md) | do Blender até a web; MIT |
| [site-clone](estudos/especialistas-2026-12/repos/site-clone.md) | extrair e refazer sites; MIT, com código de terceiro que pede atenção à licença |
| [blueprint](estudos/especialistas-2026-12/repos/blueprint.md) | skill Nyxera0x/blueprint; MIT |
| [juliobsz-skills](estudos/especialistas-2026-12/repos/juliobsz-skills.md) | ciclo de crítica com metas medíveis; MIT |
| [react-bits](estudos/especialistas-2026-12/repos/react-bits.md) | **MIT com Commons Clause**: não é código aberto; ler antes de redistribuir |
| [anymachine](estudos/especialistas-2026-12/repos/anymachine.md) | **não tem skill**: não há o que instalar |
| [awesome-design-md](estudos/especialistas-2026-12/repos/awesome-design-md.md) | **não tem skill**; o relatório diz que 50 dos 134 arquivos não podem ser redistribuídos |

## Diário

- **24/12/2026** Lidos os quatro planos e o código do chat. As decisões em branco foram respondidas pelo dono (tabela
  acima). Criado este documento.
- **24/12/2026, primeiro marco** Criados este documento e o PLANO-ESPECIALISTAS; respostas preenchidas no handoff e
  anotadas nos dois planos. Sem commit (último: `d9c2c39`). Rodando: pesquisa de áreas, estudo dos 13 repositórios
  (relatórios já gravados) e especificação das etapas A a G (arquivo ainda não existe). Falta: fechar as três rodadas,
  investigar o teste que falhou e começar a etapa A.
- **24/12/2026, segundo marco (14h30)** Skills de terceiros no repositório e em commit. Ficaram de fora: `shader-extract`
  e o `web-shader-extractor` (mandam extrair chave de API de site de terceiro), os 50 DESIGN.md Pro e os componentes do
  React Bits (a licença proíbe redistribuir) e o AnyMachine (não tem skill). Do taste-skill vieram texto e código; as
  imagens, os vídeos e as fontes (87 MB) não.
- **24/12/2026, terceiro marco (18h17)** Pausa pelo limite de 5 horas, das 14h26 às 18h10. Pesquisa: 16 de 22
  (último commit: `a43741b`). Plano de implementação em primeira versão. Começaram a onda 0 e a escrita dos prompts.
  Falta: terminar e testar a onda 0, fechar a pesquisa e a conferência, versão final do plano.
- **24/12/2026, quarto marco (19h30, segunda conta)** Onda 0 fechada e em commit, com os contratos completos. Pesquisa: 22 de 22 relatórios;
  a conferência que faltava em oito está com os redatores. Vinte e cinco agentes na onda 1, nas peças adiantadas e nos textos.
- **25/12/2026, quinto marco (02h11)** Onda 1 inteira e dez tarefas das ondas 2, 3 e 5 em commit (até `a5eebae`). Rodando: o
  restante das ondas 2 a 4 no núcleo e os textos dos especialistas. Falta: T3.7, T3.8, T4.1, T4.3, T5.3, ondas 6 e 7 e a
  prova dos prompts.
- **25/12/2026, sexto marco (13h45, de volta à primeira conta)** Ondas 2 e 3 fechadas, cada tarefa conferida por outro agente; T4.2, T4.3 e T7.3
  em commit; os 28 textos escritos e lidos por um segundo agente. Pausa pelo limite de uso das 3h12 às 12h43. Rodando: ondas 4 a 7 e o
  fecho dos textos com a prova prática.
- **25/12/2026, sétimo marco (13h55)** Textos no app (T3.7, T3.8, T5.3) e suíte inteira passando depois das ondas 2 e 3.
- **25/12/2026, oitavo marco (17h50, de volta à primeira conta)** Na outra conta, até 15h42: nível Alto de pé (T4.1a), rotas e tela do Máximo
  (T6.2, T6.3) e a prova prática montada, com os 14 candidatos entregues. Ficaram no meio, e foram retomados: as notas dos juízes, as
  páginas do designer e o Extra.
- **25/12/2026, nono marco (22h50)** Na outra conta e nesta: Extra, Máximo e ultracode ligados (T4.1b, T6.1a, T6.1b), cada um conferido por outro
  agente; cenários de ponta a ponta (T7.1), documentação (T7.2), páginas do `designer` pelo chat e a prova prática dos prompts fechada. A revisão
  final achou defeitos no núcleo, na segurança e na tela; os de segurança foram consertados (`05e2bd2`, `5f5848d`).
- **25/12/2026, décimo marco (23h15, de volta à primeira conta)** O estado interrompido compila. Relançados os consertos do núcleo, da tela e do desktop, com
  três conferentes no fim.
- **26/12/2026, décimo primeiro marco (1h)** Consertos da revisão final em commit e conferidos por três agentes; suíte inteira passando. O que a pessoa
  escreve enquanto o Chefe planeja agora muda o plano, e o `.env` de projeto novo fica fora do git (`fe57656`).
- **26/12/2026, décimo segundo marco (1h15)** A saída dos comandos esconde as senhas do projeto, por qualquer caminho que o comando use para chegar ao
  `.env`. A mensagem na fila diz que entra no plano, e o aviso ao reabrir só fala em arquivo gravado quando há algum.
