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

Atualizado em 24/12/2026, às 20h35, já na segunda conta. O limite de 5 horas parou os 25 agentes no meio; os 17 de código foram
retomados às 20h30 com o que já tinham gravado, e os 8 de texto entram conforme aqueles terminam.

**Próximo passo:** `git status` e `git log`. O que estiver sem commit é das tarefas marcadas como "rodando" abaixo: conferir cada uma
com o teste dela (`test/<nome>.test.ts`, citado no plano), completar o que faltar e fazer commit da onda.

| Frente | Situação | Como retomar |
|---|---|---|
| Onda 0 | **pronta** (`0df161a`): módulos divididos e todos os contratos da seção 2 escritos em `tipos.ts` e `conta-mes.ts` | |
| Onda 1 (T1.1 a T1.14) | rodando, um agente por tarefa ou par de tarefas | tarefa sem arquivo ou com teste vermelho: refazer pelo plano |
| Adiantadas, por não dependerem da conversa: T2.4 e T2.6; T3.2 a T3.6; T5.1, T5.2 e T5.4 | rodando | igual |
| Textos (T2.5, T3.7, T3.8, T5.3) | **parada antes de escrever**: nenhum texto novo gravado. Oito redatores por área gravam em `docs/estudos/especialistas-2026-12/textos/` e conferem a pesquisa que ainda não tinha segunda leitura | mover para `agentes/` quando a T1.6 estiver pronta |
| Depois | T2.1a → T2.1b → T2.1c em fila, com T2.2 e T2.3 ao lado; T3.1; T4.1 a T4.3; T6.1 a T6.3; T7.1 a T7.3 | |

- Regras que todo agente recebe: `docs/estudos/especialistas-2026-12/roteiros/regras-codigo.md` e `regras-texto.md` (os roteiros .js da
  primeira conta ficaram só como registro).
- Suíte inteira em cerca de 4 minutos: `node scripts/suite-paralela.mjs`. Aceita nomes de arquivo para rodar só alguns.
- `main` local à frente de `origin/main`, sem push.

## Estado do código

- Depois da onda 0: `npm run typecheck` passa; 951 testes, 950 passam. A que falha mede tempo (`test/permissions.test.ts`,
  `overhead da decisão por chamada é pequeno`) e só falha com a máquina cheia.
- As nove falhas da seção 10.1 do PLANO-NIVEIS já foram corrigidas (`d9c2c39`, `test/conversa-falhas.test.ts`): não refazer.
- Pendências das correções (vêm do handoff): fechar o app com pergunta aberta perde o trabalho em espera (T2.1a resolve); testes não são
  comparados com o estado de antes (T2.1b resolve); o ajuste no parecer das bancadas (`src/core/session.ts`) não tem teste.

## Estado das etapas

As ondas e tarefas estão no [PLANO-IMPLEMENTACAO-NIVEIS.md](PLANO-IMPLEMENTACAO-NIVEIS.md), seção 6 (primeira versão:
a numeração pode mudar na versão final). As listas de arquivos das tarefas de uma onda não se cruzam.

| Onda | O que entrega | Etapas | Prompts nesta onda | Estado |
|---|---|---|---|---|
| 0 (T0.1, T0.2) | código dividido, nada muda na tela | A | | **pronta** |
| 1 (T1.1 a T1.14) | peças soltas: limite mensal, registro, cabeçalho novo, skills, MCP, imagem | A, B, C | | **em andamento** |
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
- **24/12/2026, quarto marco (19h30, segunda conta)** Onda 0 fechada e em commit, com os contratos completos. Pesquisa: 22 de 22 relatórios;
  a conferência que faltava em oito está com os redatores. Vinte e cinco agentes na onda 1, nas peças adiantadas e nos textos.
