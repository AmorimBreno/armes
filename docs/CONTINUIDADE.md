# Continuidade: agentes, prompts e níveis do Armes

Este é o documento para retomar o trabalho em outra conta ou outra conversa. Ele diz o que foi decidido, o que está
pronto, o que falta e onde está cada relatório. Quem o mantém é o agente cronista; a cada marco ele confere o código e
o git antes de escrever aqui.

## Como retomar

Cole numa conversa nova do Claude Code, aberta em `C:\Users\breno\Projects\armes`:

```text
Continue o trabalho descrito em docs/CONTINUIDADE.md. Leia esse arquivo primeiro, confira o estado com git log e
npm test, e siga da primeira etapa que não estiver pronta. As decisões já estão tomadas: não pergunte de novo.
```

Regras que valem para quem retomar:

- Commits na `main` local. **Push só com ok do dono.**
- **Nenhuma chamada paga à API** (modelo real, medição) até o dono liberar uma verba.
- Nunca gravar chaves ou segredos. A E7 (apagar o fluxo antigo) só com ok dele.
- Conferir com `npm run typecheck` e `npm test`. Ver a tela sem custo: `npx tsx scripts/demo-navegador.ts 5190`.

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

## Em andamento agora

Atualizado em 24/12/2026, às 14h30. Duas rodadas de agentes na conversa de origem; a dos repositórios terminou.

| Rodada | Grava em | Como retomar se parar |
|---|---|---|
| 1. Pesquisa: **22 relatórios** (4 sobre prompts e orquestração, 18 de área), cada um conferido na fonte por um segundo agente | `docs/estudos/especialistas-2026-12/<id>.md` | o roteiro completo, com o pedido de cada relatório, está em `docs/estudos/especialistas-2026-12/roteiros/pesquisa-especialistas.js`. Refazer só os ids sem arquivo; conferir os que não passaram pelo segundo agente |
| 2. Especificação das etapas A a G, com dois críticos | `docs/PLANO-IMPLEMENTACAO-NIVEIS.md` (**primeira versão gravada às 14h23**; os dois críticos e a revisão ainda não passaram) | roteiro em `docs/estudos/especialistas-2026-12/roteiros/arquitetura-niveis.js`: rodar só as fases dos críticos e da revisão |

- Os roteiros são scripts da ferramenta Workflow do Claude Code: dá para passar o arquivo em `scriptPath`, tirando da
  lista o que já está pronto.
- **O limite de uso de 5 horas da conta estava em 83% às 14h25** (renova às 18h10). Se os agentes pararam no meio, foi
  por isso: retomar pelos arquivos que faltam.
- **Em commit na `main` local, sem push:** `3536cda` (skills de terceiros) e `01f438c` (documentos, estudos e handoff).

## Estado do código

Conferido em 24/12/2026. Nenhum código mudou depois de `d9c2c39`; só documentos.

- `test/conversa-falhas.test.ts`, sozinho: 24 passam, 0 falham.
- `npm test` completo **não passou limpo** (936 testes, 25 falhas, com cerca de 20 agentes rodando na máquina; o
  handoff registra 935 de 936 com a máquina livre): falha `HTTP: restaurar snapshot pela rota` em
  `test/projetos-recursos.test.ts` (esperava 200, veio 409). Falhou de novo rodando só esse arquivo (11 passam,
  1 falha). Causa não investigada. O teste demorou 24 s, com agentes rodando na máquina: pode ser lentidão, mas isso
  não foi verificado. Repetir com a máquina livre antes de começar a etapa A.
- `npm run typecheck`: passa (24/12/2026, 13h58).
- As 25 falhas eram de máquina cheia: rodando os dez arquivos um a um, 218 de 219 passam. A que sobra é `overhead da
  decisão por chamada é pequeno` (`test/permissions.test.ts`), que mede tempo. A espera do teste de restaurar snapshot
  passou de 15 s para 60 s. **Não há defeito conhecido na base.**

Pendências que sobraram das correções (vêm do handoff, não conferidas no código):

- O app não compara os testes com o estado de antes: o que já falhava aparece como "Testes falhando".
- Fechar o app com uma pergunta aberta perde o trabalho que esperava; a resposta começa outro, com tetos novos (etapa B).
- Só a reserva do Revisor mudou para o nível pesado; os outros especialistas usam o leve como reserva.
- O ajuste na leitura do parecer das bancadas (`src/core/session.ts`) não tem teste.

## Estado das etapas

| Etapa | Estado | Onde |
|---|---|---|
| Pesquisa por área e de prompts | em andamento | `docs/estudos/especialistas-2026-12/` |
| Skills externas | **trazidas**: 12 repositórios, 40 entradas, sem alteração, com licença, commit, hash e aviso. Falta o app saber abri-las (`usar_skill`) | `agentes/skills-externas/manifesto.json`; `node scripts/skills-externas.mjs conferir`; vereditos em `docs/estudos/especialistas-2026-12/repos/vereditos.json` |
| Catálogo de MCPs | a fazer, a partir de `mcps.md` | `agentes/mcp/catalogo.yaml` |
| Prompts do Chefe e dos especialistas | a fazer (o desenho está no PLANO-ESPECIALISTAS; `agentes/` segue como antes) | `agentes/` |
| A. Base | a fazer. As **nove** falhas da seção 10.1 do PLANO-NIVEIS já foram corrigidas em `d9c2c39` (adiantam partes de A, C, D, E e F): não refazer, olhar o código antes | `test/conversa-falhas.test.ts` |
| B. Registro | a fazer | |
| C. Limite mensal | a fazer | |
| D. Níveis Baixo e Médio | a fazer | |
| E. Revisão (Alto) | a fazer | |
| Análise de imagem e captura de tela | a fazer | |
| F. Extra | a fazer | |
| G. Máximo e ultracode de leitura | a fazer | |
| H. Paralelo com cópia isolada | só se a medição mandar | |

## Relatórios e documentos

| Documento | Para quê |
|---|---|
| [PLANO-NIVEIS.md](PLANO-NIVEIS.md) | cinco níveis; manda na ordem A a H |
| [PLANO-ESPECIALISTAS.md](PLANO-ESPECIALISTAS.md) | quem são os especialistas, formato dos prompts, guias, MCPs e análise de imagem |
| [PLANO-AMBIENTE-AGENTICO.md](PLANO-AMBIENTE-AGENTICO.md) | ambiente e ferramentas (etapas F0 a F5) |
| [PLANO-AMBIENTE-AGENTICO-PROMPTS.md](PLANO-AMBIENTE-AGENTICO-PROMPTS.md) | textos de partida dos prompts |
| [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md) | desenho de base do chat |
| [estudos/niveis-2026-12/](estudos/niveis-2026-12/) | evidências e conta de custo dos níveis |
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
