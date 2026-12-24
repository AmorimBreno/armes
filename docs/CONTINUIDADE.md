# Continuidade: agentes, prompts e níveis do Armes

Este é o documento para retomar o trabalho em outra conta ou outra conversa. Ele diz o que foi decidido, o que está
pronto, o que falta e onde está cada relatório. Quem o mantém é o agente cronista; a cada marco ele confere o código e
o git antes de escrever aqui.

## Como retomar

Cole numa conversa nova do Claude Code, aberta em `C:\Users\breno\Projects\armes`:

```text
Continue o trabalho descrito em docs/CONTINUIDADE.md. Leia esse arquivo primeiro, confira o estado com git log e
npm test, e siga da primeira onda que não estiver pronta (veja também git status). As decisões já estão tomadas: não pergunte de novo.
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

Atualizado em 24/12/2026, às 18h17.

**Próximo passo:** olhar `git status` e `git diff`; terminar e conferir a onda 0 (`npm run typecheck`, `npm test`);
fazer commit; seguir para a onda 1.

| Frente | Situação | Como retomar |
|---|---|---|
| Onda 0 do código (T0.1 divide `conversa.ts`; T0.2 tira o chat de `manager.ts` e `server.ts`) | rodando, **sem commit e não testada**. Mudanças em `src/` e `test/` agora: `src/agent/permissions.ts`, `src/projects/manager.ts`, `src/server/server.ts`, `src/workbench/git-snapshot.ts`, `src/projects/conversa-projeto.ts`, `src/server/conversa-api.ts` | ler o diff; continuar pelo roteiro `onda-0.js` ou descartar |
| Pesquisa | 16 de 22 relatórios; faltam `api-e-banco`, `mobile`, `testes-e-revisao`, `infra-e-desempenho`, `produto-e-plano`, `mcps` | roteiro `pesquisa-especialistas.js`, só com o que falta |
| Conferência da pesquisa (segundo agente, seção no fim do arquivo) | **nenhum** relatório tem a seção "Conferência" ainda (só títulos como "Como conferir", que são parte do relatório) | conferir todos os que não ganharem a seção |
| Plano de implementação | primeira versão em commit (`fe44e45`); dois críticos lendo; falta a versão final | roteiro `arquitetura-niveis.js`, só críticas e revisão |
| Prompts: guia e três exemplares (Chefe, ui, revisor-fluxo) | começou; ainda não há arquivo: nem `GUIA-DE-REDACAO.md`, nem a pasta `textos/`. Só vão para `agentes/` quando o código da onda 1 ler o cabeçalho novo | roteiro `guia-e-exemplares.js` |

- Roteiros em `docs/estudos/especialistas-2026-12/roteiros/`: scripts da ferramenta Workflow. Passe o arquivo em `scriptPath`, tirando o que já está
  pronto. `onda-0.js` e `guia-e-exemplares.js` ainda não estão em commit.
- **Pausa não é travamento.** O limite de 5 horas acabou às 14h26 e renovou às 18h10; os agentes esperaram e continuaram
  sozinhos. Ritmo: uma janela de 5 horas dá cerca de 1 hora com 14 agentes; a semana estava em 20% às 18h13.
- `main` local à frente de `origin/main`, sem push.

## Estado do código

- Base antes da onda 0: `npm run typecheck` passava (13h58). `npm test` com a máquina cheia: 936 testes, 25 falhas;
  rodando os dez arquivos com falha um a um, 218 de 219 passam. A que sobra mede tempo (`test/permissions.test.ts`,
  `overhead da decisão por chamada é pequeno`). A espera do teste de restaurar snapshot passou de 15 s para 60 s.
  **Não há defeito conhecido na base.** A suíte inteira não foi repetida com a máquina livre.
- As nove falhas da seção 10.1 do PLANO-NIVEIS já foram corrigidas (`d9c2c39`, `test/conversa-falhas.test.ts`): não refazer.
- Pendências das correções (vêm do handoff, não conferidas no código): testes não são comparados com o estado de antes;
  fechar o app com pergunta aberta perde o trabalho em espera; só o Revisor tem reserva no nível pesado; o ajuste no
  parecer das bancadas (`src/core/session.ts`) não tem teste.

## Estado das etapas

As ondas e tarefas estão no [PLANO-IMPLEMENTACAO-NIVEIS.md](PLANO-IMPLEMENTACAO-NIVEIS.md), seção 6 (primeira versão:
a numeração pode mudar na versão final). As listas de arquivos das tarefas de uma onda não se cruzam.

| Onda | O que entrega | Etapas | Prompts nesta onda | Estado |
|---|---|---|---|---|
| 0 (T0.1, T0.2) | código dividido, nada muda na tela | A | | **em andamento** |
| 1 (T1.1 a T1.13) | peças soltas: limite mensal, registro, cabeçalho novo, skills, MCP, imagem | A, B, C | | a fazer |
| 2 (T2.1 a T2.5) | **Baixo e Médio** | D | T2.5: Chefe e quem só lê | a fazer |
| 3 (T3.1 a T3.8) | peças de revisão, contrato, web, tela e MCP | E, F | T3.7 e T3.8: quem revisa, constrói e planeja | a fazer |
| 4 (T4.1 a T4.3) | **Alto e Extra** | E, F | | a fazer |
| 5 (T5.1 a T5.4) | peças do Máximo e do ultracode | G | T5.3: textos do Máximo | a fazer |
| 6 (T6.1 a T6.3) | **Máximo** e ultracode de leitura | G | | a fazer |
| 7 (T7.1 a T7.3) | cenários de ponta a ponta, documentação, instalador | | | a fazer |
| fora das ondas | H: paralelo com cópia isolada | H | | só se a medição mandar |

Skills de terceiros: **trazidas** (`3536cda`), 12 repositórios, 40 entradas, em `agentes/skills-externas/`;
`node scripts/skills-externas.mjs conferir` passou. Falta o app saber abri-las. Ficaram de fora: `shader-extract` e
`web-shader-extractor` (mandam extrair chave de API de site alheio), os 50 DESIGN.md Pro e os componentes do React Bits
(a licença proíbe redistribuir) e o AnyMachine (sem skill). Do taste-skill, imagens, vídeos e fontes não vieram.

## Relatórios e documentos

| Documento | Para quê |
|---|---|
| [PLANO-NIVEIS.md](PLANO-NIVEIS.md) | cinco níveis; manda na ordem A a H |
| [PLANO-IMPLEMENTACAO-NIVEIS.md](PLANO-IMPLEMENTACAO-NIVEIS.md) | o que programar: ondas 0 a 7 e tarefas. É o guia do código |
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
