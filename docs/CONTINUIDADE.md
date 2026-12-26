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
- Nunca gravar chaves ou segredos. A E7 (apagar o fluxo antigo) só com ok dele.
- Conferir com `npm run typecheck` e `node scripts/suite-paralela.mjs` (suíte inteira em cerca de 4 minutos; aceita nomes de
  arquivo). Ver a tela sem custo: `npx tsx scripts/demo-navegador.ts 5190`.
- Regras que cada agente recebe: `regras-codigo.md` e `regras-texto.md`, em `docs/estudos/especialistas-2026-12/roteiros/`.

## Onde parou (25/12/2026, 23h15, commit `8d93880`)

**Funciona no app, em modo demo:** os cinco níveis (Baixo, Médio, Alto, Extra, Máximo) e o ultracode de leitura; contrato, plano com aprovação,
marcos, dois revisores de fabricantes diferentes e conferente; trabalho salvo, limites e recibo; fechar e reabrir em qualquer etapa; limite do mês,
catálogo de MCP, busca na web; páginas do `designer` abertas pelo chat.

**Em commit:** todas as tarefas das ondas 0 a 7 (T7.1: `test/niveis-cenarios.test.ts`; T7.2: README, API e [NAO-CONFERIDO.md](NAO-CONFERIDO.md)), o MCP de
Configurações com ok e os consertos graves da revisão de segurança (`05e2bd2`).

**Revisão final feita** (núcleo, segurança, uso da tela). Os relatos, com como reproduzir cada defeito, estão em `roteiros/segunda-conta/rodada-3/`:
`revisao-nucleo.md`, `revisao-seguranca.md`, `revisao-tela.md`.

**Consertos da revisão, rodando:** `docs/estudos/especialistas-2026-12/roteiros/fecho-da-revisao.js` (execução `wf_32aab837-ac8`, sessão da primeira
conta). O limite cortou os quatro agentes às 22h49; o que eles gravaram foi aproveitado.

| Parte | Onde mexe | Commit |
|---|---|---|
| Núcleo (N1), depois recibo (N2) | `src/conversa/`, `src/projects/conversa-projeto.ts` | um de cada |
| Tela | `design/catalogo/components/app/`, `src/projects/artefatos.ts` | um |
| Desktop: WebRTC dos artefatos, captura com tema, voltar e recarregar | `desktop/`, `agentes/`, `src/conversa/ferramentas/` | um |
| Conferência por três agentes que não escreveram: núcleo, tela em uso, segurança | o que cada um achar | um, no fim |

Os pedidos estão em `rodada-3/` (`final-nucleo.md`, `final-divisao.md`, `final-tela.md`). O que os agentes combinaram, com o nome dos campos, e uma edição
que não chegou a rodar estão em `rodada-3/interrompidos/`.

Para retomar: veja no `git log` quais desses commits saíram e no `git status` o que ficou aberto, e siga pelo pedido do que falta.

**Falta depois disso:** a suíte inteira, uma volta na tela com os consertos dentro e este documento.
H (paralelo com cópia isolada) fica fora: só se a medição mandar. Esperam o ok do dono: push, medição com modelo real e a E7.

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

- Suíte conferida em 25/12, 13h50, numa cópia separada: typecheck passa; 116 arquivos, 1.686 testes, nenhuma falha. Rodou no commit
  `1b4f1bd`; os 44 arquivos que dependem dos textos foram repetidos depois que eles entraram (até `fba6289`). Para rodar sem atrapalhar os
  agentes: `git clone` da pasta para fora dela, junção de `node_modules` e `node scripts/suite-paralela.mjs`.
- As nove falhas da seção 10.1 do PLANO-NIVEIS já foram corrigidas (`d9c2c39`): não refazer.
- O ajuste na leitura do parecer das bancadas (`src/core/session.ts`) não tem teste.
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
