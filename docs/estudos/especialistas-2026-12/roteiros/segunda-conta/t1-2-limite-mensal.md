# T1.2 limite mensal

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T1.2 do plano (Limite mensal e o gancho no Llm), inteira. Arquivos só seus: src/tecnicas/limite-mensal.ts, src/core/llm.ts, src/core/falhas.ts, test/limite-mensal.test.ts. O contrato ContaDoMes está em src/core/conta-mes.ts. Leia no plano a seção 2.6 (linhas 480-487), a 3.1 e a 3.5 (941-1011) e os riscos (2082-2115). É dinheiro: cuide de gasto registrado uma vez só, reserva em paralelo, virada de mês com reserva aberta e troca de demo para real com o app aberto.

## Mensagens do coordenador, em ordem

12-24T23:30
O limite de uso que interrompeu você foi liberado: continue a T1.2 de onde parou. É uma das tarefas que mais seguram as outras. Seus arquivos parciais estão na pasta (src/tecnicas/limite-mensal.ts, src/core/llm.ts, src/core/falhas.ts); ainda não há teste seu. Confira o que está escrito, termine, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.2 de onde parou. É uma das tarefas que mais seguram as outras. Seus arquivos parciais estão na pasta (src/tecnicas/limite-mensal.ts, src/core/llm.ts, src/core/falhas.ts); ainda não há teste seu. Confira o que está escrito, termine, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-24T23:42
Aviso da T1.1 para a sua T1.2, sem mudar o escopo: pela OpenRouter, uma conexão que cai antes do último pedaço chega ao Llm como erro sem `usage`. Se já saiu texto ou ferramenta nessa chamada, esse gasto precisa entrar na conta do mês estimado, e não sumir. Se o seu código já faz isso, só diga no relatório qual teste cobre.

---


Aviso da T1.1 para a sua T1.2, sem mudar o escopo: pela OpenRouter, uma conexão que cai antes do último pedaço chega ao Llm como erro sem `usage`. Se já saiu texto ou ferramenta nessa chamada, esse gasto precisa entrar na conta do mês estimado, e não sumir. Se o seu código já faz isso, só diga no relatório qual teste cobre.

---

12-25T04:32
O limite de uso renovou: feche a T1.2, com prioridade máxima. test/limite-mensal.test.ts passa (29 casos) e o typecheck está limpo. Não releia tudo: compare com a lista de entrega e de testes da T1.2 no plano, complete só o que faltar (inclusive o erro sem `usage` depois de já ter saído texto), rode os testes antigos do Llm que você tocou e entregue o relatório final curto.

---


O limite de uso renovou: feche a T1.2, com prioridade máxima. test/limite-mensal.test.ts passa (29 casos) e o typecheck está limpo. Não releia tudo: compare com a lista de entrega e de testes da T1.2 no plano, complete só o que faltar (inclusive o erro sem `usage` depois de já ter saído texto), rode os testes antigos do Llm que você tocou e entregue o relatório final curto.

## Entrega do agente

T1.2 pronta. O typecheck está limpo e `test/limite-mensal.test.ts` passa com 32 casos em cerca de 8 s. Depois da última mudança rodei 12 arquivos antigos que tocam o `Llm` (126 casos, todos verdes). Nada commitado.

**O que ficou pronto**
- `src/tecnicas/limite-mensal.ts`: `LimiteMensal`, com duas contas separadas (real e simulada), reservas em memória, semente aplicada uma vez na vida do banco e aviso de 80% persistido. Se o banco recusa a gravação, o gasto conta em memória e entra uma vez só quando ele volta.
- `src/core/llm.ts`: `LlmOptions.mes`, `projeto`, `reservaMes` e `contarNoMes`. `agentDriver` e `run` deixam uma linha por chamada, inclusive com falha paga ou Parar.
- `src/core/falhas.ts`: o texto do limite vira tipo `orcamento`, com "Aumente o limite mensal em Configurações."

**Aviso da T1.1 (queda sem `usage`):** não estava coberto; agora está. Se já saiu texto, ferramenta ou raciocínio no turno, o gasto entra estimado; se não saiu nada, não inventa valor. São os três testes "conexão que cai sem contagem…", com o `PiProvider` de verdade e HTTP falso.

**Testes:** todos os da lista do plano. A mais: limite baixado no meio, valores NaN e negativos, dois processos no mesmo arquivo, tentativas pagas em `run` e fusos São Paulo e Tóquio. Quebrei o código de propósito em 12 pontos numa cópia (antes da parte da queda sem `usage`), e os testes acusam todos.

**Desvios do plano**
- Os textos do limite não trazem valores: "US$ 500" seria lido como erro HTTP 500, e o laço repetiria a chamada. O "(US$ 30)" da T2.6 não vem no erro; `session.ts` teria de pôr o valor só no texto do cartão, nunca no erro lançado.
- Turno parado sem contagem estimava a imagem pelo tamanho do base64, o que daria dólares falsos por captura. Agora conta 1.500 tokens por imagem.

**Para outros donos**
- `conta-mes.ts`: falta `simulado?` em `reservar`. O `Llm` já manda o campo e a classe aceita. Sem ele, um agente real que segue depois de a chave sair seria conferido na conta demo.
- T2.3: chamar `mes.limiteMudou()` ao pôr ou tirar a chave, senão a tela só troca de conta no próximo gasto.
- T2.2: não passar por `contarNoMes` o que veio de `agentDriver`, porque cobraria duas vezes.
- `src/providers/chain.ts` (defeito antigo): Parar durante a espera entre tentativas perde o custo das que já falharam.

**Não conferido ou não coberto**
- Nada foi testado com modelo real.
- Em `run`, queda sem contagem quando só saiu raciocínio não é vista, porque a cadeia não informa esses eventos.
- Perfil `openai-compatible` pago e sem preço na tabela continua registrando custo zero no turno.
