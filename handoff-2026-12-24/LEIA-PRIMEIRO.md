# Leia primeiro: implementar o ambiente dos agentes e os cinco níveis no Armes

## Primeira mensagem para a conversa nova

A conversa precisa ser do Claude Code, aberta em `C:\Users\breno\Projects\armes`, porque vai programar. Cole:

```text
Implemente os planos da pasta handoff-2026-12-24. Comece por LEIA-PRIMEIRO.md.
Antes de programar, me pergunte as decisões que estiverem em branco.
Faça uma etapa por vez, na ordem, com testes, e diga o que ficou pronto e o que não foi verificado.
```

## O que é o pedido

O Armes (TypeScript, Node e Electron) deve funcionar como o Claude Code: um chat por projeto, com um agente
principal ("Chefe") que tem quase todas as ferramentas, MCPs e skills e chama especialistas quando precisa. Em
cima disso, cinco níveis à escolha (Baixo a Máximo) e a chave ultracode, cada um com estratégia, modelos,
especialistas e tetos próprios.

## Onde está hoje (24/12/2026)

- O chat simples existe (`src/conversa/`, `agentes/`), testado **só em modo demo**: etapas E0 a E5 do plano da versão
  simples. E6 (medir com modelo real) e E7 (apagar o fluxo antigo) não foram feitas.
- As **nove falhas** da seção 10.1 do plano dos níveis **já estão corrigidas**, com testes em
  `test/conversa-falhas.test.ts`. Não refazer. Elas adiantam parte das etapas A, C, D, E e F: olhe o código antes.
- Tudo no commit `d9c2c39`, na `main` local, não enviado. `npm run typecheck` passa; `npm test`: 935 passam, 1 pulado.
- **Os dois planos (ambiente e níveis) não foram implementados.**
- Os números de linha citados nos planos são de antes das correções: procure pelo nome, não pela linha.

## Ordem de leitura

1. [PLANO-NIVEIS.md](PLANO-NIVEIS.md): **manda na ordem de construção** (etapas A a H, seção 10.2).
2. [PLANO-AMBIENTE-AGENTICO.md](PLANO-AMBIENTE-AGENTICO.md): o que são as etapas F0 a F5 que entram dentro das letras.
   Onde os dois divergirem, vale a seção 13 do plano dos níveis.
3. [PLANO-AMBIENTE-AGENTICO-PROMPTS.md](PLANO-AMBIENTE-AGENTICO-PROMPTS.md): os textos prontos dos prompts.
4. [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md): o desenho de base, para contexto.
5. [estudos/niveis-2026-12/](estudos/niveis-2026-12/): a pesquisa e a conta do custo, para consultar quando precisar.

Estes arquivos são cópias. Se `docs/` e esta pasta divergirem, vale `docs/`, e é lá que se atualiza. O plano da versão
simples cita três documentos anteriores que não estão aqui; eles ficam em `docs/`.

## Ordem de trabalho

A, B, C, D, E, F, G, nesta ordem. **H (especialistas gravando em paralelo) só se a medição mandar**, e medir custa
dinheiro. F4 (skills e MCP) e F5 (web e Pesquisador) não travam nenhum nível e entram depois.

## Decisões em aberto

Preencha a coluna da direita antes de mandar, ou deixe em branco para a conversa perguntar. "Usa o recomendado"
também é uma resposta.

| # | Pergunta | Recomendação | Sua resposta |
|---|---|---|---|
| 1 | Chefe em Opus 5.6 em todos os níveis? | Sim; trocar se a medição mostrar Sonnet 5.6 alto empatando por menos | Gemini 4 Carbon em High, em todos os níveis |
| 2 | No nível Baixo, Opus em esforço baixo ou Sonnet em esforço baixo (cerca de metade do custo, confere menos)? | Opus, até medir | O mesmo: Gemini 4 Carbon em High |
| 3 | No Máximo, todos os especialistas sempre, ou os pertinentes marcados? | Pertinentes marcados | Só os pertinentes |
| 4 | Um autor só no código do app até o nível Extra? | Sim | Não: continua como hoje (escrita em paralelo em áreas separadas) |
| 5 | Segundo revisor de outro fabricante no Máximo (seu código vai para outra empresa)? | Disponível e desligado | Ligado no Máximo |
| 6 | Opus 5.6 exige 30 dias de retenção de dados. Serve? | Sim; projeto com retenção zero usa Opus 5.5 | Não: sem Opus 5.6 |
| 7 | Os tetos de partida e o valor a partir do qual o app pede ok? | Os da seção 1 do plano dos níveis; ok acima de US$ 10 | Sem teto por tarefa; limite mensal de US$ 30 |
| 8 | Quanto gastar para medir com modelo real? | Primeira rodada com 1 repetição, cerca de US$ 180, ou menos tarefas | Nada por enquanto |
| 9 | API e Banco de dados viram skills, ou continuam agentes? | Skills | Especialistas com guias, para todas as áreas |
| 10 | Trocar para os Claude 5.6 e atualizar a biblioteca de modelos? | Sim, medindo antes e depois | Não: ficam os modelos de hoje nos especialistas |
| 11 | Rede e instalação passam a pedir permissão em vez de negar? | Sim | Sim |
| 12 | Qual serviço de busca na web (chave e custo)? | Decidir só na F5 | O da OpenRouter |

## Regras do dono

- **Nada pago roda** (modelo real, medição) sem um teto de gasto dado por ele.
- **Push só com aprovação dele.** Os commits vão na `main` local.
- A E7 (apagar o fluxo antigo) só com ok dele, depois da medição. Ela não pode apagar `src/projects/` inteira, e as
  peças de cascata e divisão têm de ser guardadas antes.
- Nunca gravar chaves ou segredos.

## Como conferir

```text
npm run typecheck
npm test
npx tsx scripts/demo-navegador.ts 5190     (app em modo demo, sem custo, em http://127.0.0.1:5190/)
```

## Pendências que sobraram das correções

- O app não compara os testes com o estado de antes: o que já falhava aparece como "Testes falhando".
- Fechar o app com uma pergunta aberta faz a resposta começar um trabalho novo, com tetos novos (etapa B).
- Só a reserva do Revisor mudou para o nível pesado. Os outros especialistas usam o nível leve como reserva, que na
  configuração atual é o DeepSeek.
- A continuação de resposta cortada também vale para as bancadas; o ajuste na leitura do parecer delas
  (`src/core/session.ts`) não tem teste.
