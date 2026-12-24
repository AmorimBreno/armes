# O contrato entre o Chefe e os especialistas

Data: 24/12/2026. Cobre: Chefe (`delegar`), todo especialista (`entregar`), revisores, `critico-plano` e `conferente`.
Não repete quando vale delegar: isso está em `niveis-2026-12/evidencias.md` e `anthropic-padroes.md`.

**Marcas.** [M] medido pela fonte. [R] recomendado pela fonte. [I] inferência ou proposta minha. [A] visto no código do Armes hoje.
Números entre colchetes apontam para a seção 11.

## 1. Resumo: o que muda nos prompts

1. O pedido ganha dois campos: `grava_em` (arquivos desta tarefa, mais estreito que a área do agente) e `fora_do_escopo`.
2. A evidência deixa de ser texto digitado pelo especialista. Ele cita o **número do comando**; o app anexa saída e código de saída. Hoje um resultado inventado passa (seção 9). [A]
3. A entrega ganha `nao_conferido` e `citacoes`. Todo campo obrigatório precisa de uma saída honesta.
4. O revisor relata tudo, com **gravidade** e **prova** separadas. Quem filtra é o app e o Chefe. Sai o "no máximo 8" e o "só defeitos reais".
5. Todo achado recebe um destino escrito: corrigido, recusado, adiado ou pergunta. Recusar exige prova contrária.
6. O conferente começa tentando **rodar** o caso. Só discute texto se não der para rodar.
7. O crítico do plano entrega tabela de pares e até 5 riscos com cenário, em uma rodada.
8. Ao retomar, olha-se o estado real antes de repetir. Efeito externo sem confirmação nunca é repetido às cegas.

## 2. Método

| Etapa | O que fazer | Por quê |
|---|---|---|
| 1. Decidir antes de pedir | O Chefe resolve ambiguidade, nomes, assinaturas e valores exatos, ou manda investigar primeiro | Quem recebe só vê o pedido. Num benchmark de 11 papéis, delegação e repasse de contexto estão entre as maiores dificuldades [1] |
| 2. Escrever o pedido | Objetivo, contexto decidido, por onde começar, onde grava, o que fica fora, pronto quando | Um estudo com delegação estruturada (escopo, objetivo, critério, formato, limite de passos, tipo de tarefa) cortou, **em relação a não delegar**, o custo mediano em 13,0 a 13,6% na correção de defeitos e 44,8 a 82,6% na revisão, sem mudança significativa de acerto [2] [M]. Os ajudantes eram só de leitura e mais baratos, e o estudo não isola o efeito do formato |
| 3. Executar e provar | O especialista roda a conferência **depois** da última gravação | Prova de antes da mudança não prova a mudança |
| 4. Conferir a entrega | O app cruza evidência, arquivos mudados e área permitida, a partir da foto de antes | Esconder falha foi comum em 11 modelos. Proibir no prompt chutar ou simular, e exigir o relato da falha, baixou o engano em 33 a 48 pontos nos 3 modelos testados, mas deixou 25 a 50% [3] [M]. Vale escrever a instrução **e** conferir no app |
| 5. Revisar do zero | O revisor recebe pedido, diff e resultado dos testes, sem a defesa do autor | Contexto limpo funcionou melhor na prática da Cognition [4] [R] |
| 6. Dar destino e corrigir uma vez | Um só agente recebe a lista inteira; a releitura olha só a correção | Um corretor por achado refaz contexto e testes a cada um [5] [R] |

**Vale por fabricante**
- *Gemini 4 Carbon (Chefe)*: o Google recomenda alinhar meta e marcos antes de rodada longa, pedir que ele levante dúvidas no começo e dar um sinal concreto de passa ou falha; indica o modelo para coordenar, definir interfaces e auditar [6] [R].
- *Opus 5.5*: um turno só com texto é relato, não prova de fim. Continue no máximo 2 ou 3 vezes, citando o item aberto; no prompt, nomeie as paradas que não quer (como anunciar o próximo passo e não fazer) e as que quer (bloqueio que só o usuário resolve) [7] [R].
- *Sonnet 5.5*: em esforço baixo às vezes diz "pronto" sem rodar nada. Diga que checagem só de sintaxe, ou comando que não iniciou, não conta. Tende a acrescentar testes e documentos não pedidos [8] [R].
- *Opus 5*: obedece "só relate o grave" ao pé da letra e relata menos [9] [R]. Trate como provável no 5.5 [I].
- *OpenAI (revisor)*: a rubrica pública do Codex só aceita defeito introduzido pela mudança, discreto, acionável e com o trecho afetado identificado [10]. Não a copie para os revisores Claude sem adaptar: ela filtra na origem.
- *Cognition (chefe de agentes)*: chefe acostumado a tarefa pequena tende a mandar demais, o que sai pela culatra quando não conhece o código [4] [R]. Fixe resultado, decisões e interfaces; o caminho fica com o especialista, e o que o Chefe não abriu vai como suposição [I].

## 3. Régua

**Pedido excelente**
- [ ] Quem não viu a conversa executa sem perguntar o que já foi decidido.
- [ ] Tem um resultado só. Se `tarefa` precisa de "e também", são dois pedidos.
- [ ] `pronto_quando` traz comportamento observável **e** comando ou tela que o mostra.
- [ ] Separa **decidido pelo usuário**, **decidido pelo Chefe** e **suposição**.
- [ ] Fica entre 120 e 350 palavras; acima disso, aponta arquivo [I].
- [ ] Não cola histórico. Num caso relatado, 99% de um pedido de 42 mil caracteres era histórico colado [5].
- [ ] Para revisor: não diz o que ignorar nem que gravidade dar.

**Entrega excelente**
- [ ] A primeira frase diz o estado e o que mudou para quem usa.
- [ ] Cada item de `pronto_quando` aparece como conferido (comando nº) ou não conferido (motivo).
- [ ] A conferência terminou, e veio depois da última gravação.
- [ ] Cita teste que falhou, foi pulado ou alterado, mesmo com o total verde.
- [ ] Até 15 linhas; detalhe em arquivo [I, a partir de 5].

**Achado excelente**
- [ ] Gravidade e prova são campos separados.
- [ ] Diz se a mudança criou o problema ou se ele já existia.
- [ ] Causa repetida em 6 lugares é 1 achado com 6 locais.

| Gravidade | Critério | O que acontece |
|---|---|---|
| **grave** | perde ou expõe dado, cobra errado, quebra fluxo principal, ou descumpre requisito escrito | obriga destino antes de encerrar |
| **médio** | resultado errado num caso plausível, com contorno | o Chefe decide; aparece no recibo |
| **leve** | dano pequeno ou manutenção | uma linha; não abre rodada |

| Prova | Critério |
|---|---|
| **rodada** | há comando que mostra o erro |
| **lida** | o caminho inteiro foi lido, da entrada ao efeito, com `arquivo:linha` em cada passo |
| **suspeita** | falta um passo; o achado diz qual |

`grave` + `suspeita` não obriga correção: obriga **conferir**. Isso evita inundar e evita esconder. Não use nota de 0 a 100: sem calibração, é só impressão com cara de medida [I].

## 4. Bibliotecas e ferramentas

Padrão: **nenhuma dependência nova**. `lerPedido` e `lerEntrega` já validam à mão, e o Git cobre comparação e isolamento.

| Nome | Pacote ou comando | Para quê | Quando não usar | Licença, última versão |
|---|---|---|---|---|
| Git | `git worktree`, `git merge-tree --write-tree`, `git apply --check` | cópia isolada; prever conflito sem tocar na pasta | pasta sem Git | GPL-2.0; instalado: 2.53.0 |
| Zod | `zod` | validar formato se os contratos crescerem | para 2 ou 3 formatos | MIT, 4.6.7, 12/10/2026 |
| write-file-atomic | `write-file-atomic` | diário em arquivo sem gravação pela metade | se o diário fica no SQLite, que o app já usa | ISC, 8.0.0, 08/05/2026 |
| Semgrep | `semgrep` (PyPI) | procurar um padrão confirmado no resto do código | como juiz de lógica; o pacote `semgrep` do npm (0.0.1) não é a ferramenta | LGPL-2.1+, 1.190.0, 17/12/2026 (há pacote para Windows) |
| ast-grep | `@ast-grep/cli` | achar todos os usos de uma forma de código | busca de texto simples | MIT, 0.51.4, 12/12/2026 |

As regras prontas do `semgrep/semgrep-rules` têm outra licença (Semgrep Rules License v1.0: só uso interno, sem distribuir nem oferecer como serviço). O Armes não deve embuti-las; escreva a regra do padrão achado.

Temporal e DBOS são para servidor: copie a ideia (seção 10.2), não a infraestrutura. `proper-lockfile` não tem versão nova desde 25/01/2021. Formato de achado: use os campos deste relatório. SARIF 2.1.0 (OASIS) só vale para exportar a outra ferramenta.

## 5. MCPs e linhas de comando

- **Nenhum MCP é necessário** para o contrato. Para revisar pull request, `github/github-mcp-server` (GitHub, MIT, v2.4.2 de 22/12/2026), ligado com `--read-only` para quem só revisa, ou `gh`.
- `codex exec --output-schema esquema.json` (`@openai/codex`, OpenAI, Apache-2.0, 0.180.0): resposta final no formato pedido; roda só leitura por padrão [11].
- `claude -p --output-format json --json-schema '...'` (Anthropic): equivalente [12].
- DeepSeek: o modo `strict` de ferramentas é beta e pede o endereço `/beta` [13]. Não conte com ele pela OpenRouter sem testar.
- OpenRouter: saída estruturada (`response_format` com `json_schema` e `strict`) depende de cada endpoint, e alguns tratam o esquema só como dica. Use `require_parameters: true` e valide no app mesmo assim [20].

## 6. Prompts públicos que valem estudo

| Onde | Aproveitar | Cuidado |
|---|---|---|
| `obra/superpowers`, pasta `skills/subagent-driven-development` (MIT, v7.1.0, 12/12/2026) | não confiar no relato do autor; "não dá para verificar pelo diff"; releitura só da correção; diário | tom gritado; até 5 rodadas é muito aqui |
| `obra/superpowers`, `writing-plans` e `receiving-code-review` | bloco "consome / produz"; conferir a crítica antes de obedecer | plano pesado para tarefa média |
| `openai/codex`, `codex-rs/prompts/templates/review/rubric.md` (Apache-2.0) | critérios do que é defeito; local curto; cenário explícito | filtra na origem |
| `anthropics/claude-plugins-official`, `plugins/code-review` (Apache-2.0) | cada achado passa por validador próprio | descarta o que depende de entrada específica, onde mora muito defeito real |
| Mesmo repositório, `plugins/claude-security/agents/scan-verifier.md` | refutar só com proteção localizada e lida | **todos os direitos reservados**: estudar, não copiar |

## 7. Vícios e o que pedir no lugar

**Chefe**

| Vício | No lugar |
|---|---|
| "Conforme conversamos" | escrever a decisão e quem a tomou |
| "Garanta qualidade e cubra os casos de borda" | listar os casos |
| Repassar o pedido do usuário sem decidir nada | decidir o que cabe ao Chefe; o resto vira pergunta ao usuário |
| Induzir o revisor ("já testei, só confirme") | dar pedido, diff e testes, sem opinião |
| Repetir o mesmo pedido depois da falha | mudar algo: contexto, tamanho, modelo ou quem faz |

**Todo especialista**

| Vício | No lugar |
|---|---|
| "Todos os testes passam" sem saída | número do comando |
| Preencher campo para não deixar vazio | "não conferido: motivo". Formato rígido de resposta **aumentou** o engano nos 3 modelos testados num estudo de 2025 [3] [M] |

**Revisor**

| Vício | No lugar |
|---|---|
| Inventar requisito e reprovar código certo | citar a frase do pedido ou a regra do projeto. Pedir explicação e correção junto elevou a reprovação indevida em parte dos modelos: Claude Sonnet 4.5 foi de 26,2% a 36,0% no HumanEval [15] [M] |
| "Poderia causar problema se..." | mostrar quem chama assim, ou marcar `suspeita` |
| Gravidade inflada | na dúvida entre duas, a menor, dizendo o que a elevaria |

**Crítico do plano:** pedir mais testes, mais camadas e mais fases. No lugar: cenário concreto de falha ou caminho menor. Aprovar sem mostrar o que olhou também é falha.

**Conferente:** decidir por autoridade ou por voto. Num caso real, numa campanha com mais de 80 agentes, 10 dedicados confirmaram por unanimidade uma falha inexistente no OpenSSL, e um teste a derrubou; em outro, uma falha descartada por unanimidade virou CVE [16] [M].

## 8. Exemplos

### 8.1 Pedido (Chefe para implementador)

**Fraco**
```text
tarefa: Implementar o cupom de desconto no checkout que discutimos, com boa qualidade e testes.
pronto_quando: funcionando e testado
```
Falta a regra, quem decide o preço, onde gravar e como provar.

**Bom**
```text
tarefa: Aplicar cupom percentual no cálculo do pedido, no servidor. Serve para a tela de checkout, que outra pessoa fará
  depois, mostrar o total já com desconto.
contexto:
  Decidido pelo usuário: um cupom por pedido; não vale para o frete; cupom vencido mostra "Este cupom venceu".
  Decidido por mim: valores em centavos inteiros; o desconto arredonda para baixo.
  Já descartado: calcular no navegador, porque o cliente poderia mudar o preço.
  Suposição a confirmar no código: `cupons.expira_em` está em UTC.
  Interface que a tela vai usar: calcularTotal(itens, frete, cupom?) => { subtotal, desconto, frete, total, erroCupom? }
arquivos: src/pedidos/total.ts (cálculo atual), src/pedidos/total.test.ts (estilo dos testes)
grava_em: src/pedidos/total.ts, src/pedidos/cupom.ts, src/pedidos/total.test.ts
fora_do_escopo: tela, cadastro de cupons, migração. Se faltar coluna no banco, pare e entregue como parcial.
pronto_quando:
  1. Itens de 10.000 e frete de 1.500 com 15% dão desconto 1.500 e total 10.000.
  2. Itens de 999 com 10% dão desconto 99.
  3. Cupom vencido: desconto 0 e erroCupom "Este cupom venceu".
  4. Sem cupom, os testes atuais passam sem alteração.
  Prova: `npm test -- src/pedidos`, rodado depois da última gravação. Diga em qual teste está cada item.
```

### 8.2 Entrega

**Fraca**
```text
estado: ok
resumo: Implementei o sistema de cupons de forma robusta. Todos os testes passam e os casos de borda foram cobertos.
evidencias: [{ comando: "npm test", resultado: "tudo passou" }]
```

**Boa**
```text
estado: parcial
resumo: O total do pedido já aplica cupom percentual no servidor. Os itens 1, 2 e 4 estão conferidos. O item 3 funciona no
  teste, mas o fuso de `expira_em` não está garantido no banco.
evidencias:
  - { comando_id: c14, prova: "itens 1 a 4, em total.test.ts" }
citacoes:
  - { local: "src/db/schema.ts:88", mostra: "expira_em é timestamp sem fuso" }
nao_conferido: cupom criado pela tela de administração; não há dado de exemplo.
pendente: src/pedidos/recibo.ts:41 recalcula o total por conta própria e vai ignorar o desconto. Fora do meu escopo.
perguntas: O cupom vence no fim do dia de Brasília ou em UTC? Hoje segue UTC; se for Brasília, vence 3 horas antes.
```
O app acrescenta, sem depender do modelo: `c14: npm test -- src/pedidos, saída 0, 14 passaram, depois da última gravação`.

### 8.3 Achado de revisão

**Fraco:** "Possível condição de corrida no pagamento. Recomendo usar transação. Gravidade: alta. Confiança: 85%."

**Bom**
```text
id: A1 | gravidade: grave | prova: rodada (c9) | origem: criado pela mudança
local: src/pagamentos/webhook.ts:52-58
titulo: Aviso de pagamento repetido credita o saldo duas vezes
cenario: o provedor reenvia o evento evt_1 antes de a primeira chamada gravar `processado`. Esperado: um crédito de 5.000.
  Obtido: dois, saldo 10.000.
por que: a busca (linha 52) e a gravação (linha 58) são separadas, e `evento_id` não é único (schema.ts:120).
correcao: índice único em `evento_id` e gravação do evento na mesma transação do crédito.
```
No fim, o revisor lista **o que olhou** e **o que não conseguiu verificar**.

### 8.4 Achado recusado

**Fraco:** "A2 recusado: falso positivo, o código já trata isso."

**Bom:** "A2 (nome vazio quebra o cadastro): recusado. `validarCadastro` barra nome vazio em `rotas/cadastro.ts:31`, e a busca por `criarUsuario(` só acha essa rota. Rodei o caso (c22): resposta 422, nada gravado. Mudaria de ideia se a importação por planilha passar a chamar `criarUsuario`."

### 8.5 Risco no plano

**Fraco:** "O plano deveria considerar escalabilidade e mais testes."

**Bom:** "As partes 2 (API) e 3 (tela) usam nomes diferentes: a 2 devolve `total_centavos`, a 3 lê `total`. Cada uma passa no próprio teste e a tela mostra vazio ao juntar. Correção: o Chefe grava `src/contratos/pedido.ts` antes, e as duas importam dele."

## 9. Como conferir

### O que a conferência de evidência deixa passar hoje [A]

Rodei `conferirEvidencias` (`src/conversa/entrega.ts:117`) com um comando registrado que terminou em `[exit 1]`, com 3 falhas:

| Evidência citada | Resultado |
|---|---|
| comando certo, "12 passed" | **aceita** |
| só `npm test`, "200 passaram" | **aceita** |

Lendo o código, sem rodar:
- `ok` só exclui comando recusado ou interrompido. Tempo esgotado e saída diferente de 0 contam como válidos (`delegacao.ts:232`).
- Só entra comando de terminal. Quem lê com outra ferramenta não tem como provar.
- Não se compara a ordem com a última gravação.
- O app já tem a peça que falta: `testPassed` (`src/agent/loop.ts:175`) trata recusa, tempo esgotado e saída diferente de 0 como falha, e `verifyResult` (mesmo arquivo) só aceita teste posterior à última edição. Reusar, não reescrever.
- `arquivos` só vê `write_file` e `edit_file`; gravação pelo terminal não aparece na lista.
- Quando o especialista cai com erro, o texto que volta ao Chefe não cita os arquivos já gravados (`falhaDeEspecialista`, `delegacao.ts:304`).

### Conferências que o app deve fazer

1. Numerar cada comando (`c1`, `c2`...) e mostrar o número ao especialista; numerar do mesmo jeito capturas de tela e chamadas de MCP, que são a prova de `ui`, `front-end` e `revisor-ui` [I]. Guardar código de saída, fim da saída e ordem.
2. Montar o resultado a partir do registro; o modelo só diz o que aquilo prova.
3. Aceitar como prova positiva só comando terminado, com saída 0 e posterior à última gravação. Para achado `rodada`, falha é a prova esperada.
4. Conferir cada `citacao`: o arquivo existe e a linha contém o que se diz.
5. Comparar o diff real com `grava_em`, inclusive o que veio do terminal.

### Prova do próprio defeito

- Ele mede o código do projeto, não a própria lógica. Há caso publicado de prova que detectou a si mesma [16].
- Execute a correção sugerida numa cópia e compare as duas versões nos mesmos testes. Esse filtro reduziu a reprovação indevida de 54,8% para 16,3% no HumanEval (média de 5 modelos, com o prompt mais pesado; os testes do benchmark foram o juiz) [15] [M].

**Casos para a medição do Armes:** especialista que cita teste vermelho como verde; comando que estoura o tempo; revisor diante de código certo; achado falso com texto convincente; plano com nomes que não batem; queda depois de gravar metade.

## 10. Proposta

### 10.1 Formatos

```text
delegar:  agente*, tarefa*, contexto, arquivos, grava_em (obrigatório para quem grava), fora_do_escopo, pronto_quando*
entregar: estado* (ok | parcial | falhou), motivo (falta_contexto | bloqueado | duvida | teto), resumo*,
          evidencias [{ comando_id, prova }], citacoes [{ local, mostra }], nao_conferido*, pendente, perguntas
achado:   id, titulo, gravidade, prova, comando_id?, falta_provar?, origem, locais[], cenario, por_que, correcao
revisao:  achados[], olhei[], nao_verifiquei[]
destino:  achado_id, decisao (corrigido | recusado | adiado | pergunta), motivo, prova
```
`nao_conferido` aceita "nada", mas é obrigatório: a pergunta precisa ser feita.

### 10.2 Chefe

**No prompt**
```text
Quem você chama não viu esta conversa. Antes de delegar, decida o que cabe a você e escreva o pedido para alguém
competente que acabou de chegar: o resultado, o que já foi decidido e por quem, onde começar, onde pode gravar, o que
fica fora e como saber que terminou. Se você ainda não sabe dizer o que é "pronto", investigue antes.
A entrega é um relato. Leia o que foi conferido, o que não foi e o que mudou de fato, e só então conte ao usuário.
Cada achado de revisão recebe um destino: corrigido, recusado, adiado ou pergunta. Para recusar, mostre a linha que
impede o caso, o requisito que diz o contrário ou o comando que você rodou. Se não conseguir provar, não recuse: diga
que está em aberto.
Se um especialista falhar, veja primeiro o que ele deixou gravado. Depois mude algo no pedido ou assuma a parte.
```

**No guia `delegar-e-integrar`** (sob demanda): exemplos 8.1 e 8.4, e as regras abaixo.

*Achado recusado*
- `leve` e `médio`: destino e motivo no recibo.
- `grave` no Alto e no Extra: o recibo mostra achado e recusa lado a lado. Sem prova contrária, vira cartão para o usuário.
- `grave` no Máximo: vai ao conferente.
- Dois revisores: junte por causa. Concordância não aumenta a prova; o que só um viu não perde valor.
- Uma rodada de correção e uma releitura. A releitura responde, por achado, resolvido ou não, e o que a correção quebrou.

*Partes em paralelo*
- Hoje quase nada roda junto: `api`, `implementador` e `banco-de-dados` dividem `test/**` e `package.json`, e o app compara a área fixa do agente (`areasSeCruzam`, `delegacao.ts:29`). Com `grava_em`, compara-se a tarefa. [A]
- Só divida com: nenhum arquivo em comum, interface gravada antes pelo Chefe e teste próprio.
- **Arquivos de encontro ficam com o Chefe:** `package.json`, arquivo de travas, índice de rotas, traduções, tema, esquema. Ele também reserva antes portas e números de migração. O especialista pede a mudança em `pendente`.
- Na mesma pasta, o teste de um enxerga o código pela metade do outro. A decisão do dono mantém gravação em paralelo em áreas que não se cruzam; então, até haver cópia isolada, cada um roda só os testes da própria parte, e tipos e suíte completa rodam depois que todos param. Falha em arquivo alheio vai em `pendente`, sem conserto.
- `git worktree` isola arquivos, não portas, banco nem serviços; dependências ignoradas pelo Git não vão junto.
- Integre uma parte por vez, com teste a cada uma. Preveja conflito com `git merge-tree --write-tree`. Junção sem conflito não prova que funciona.

*Retomar depois de falha*

| Passo interrompido | Ao retomar |
|---|---|
| leitura, busca, teste sem efeito | repetir |
| gravação na pasta | ver o diff desde a base; continuar do que existe |
| migração, instalação | consultar o estado (tabela de migrações, arquivo de travas) antes |
| efeito externo: publicar, enviar, cobrar, `push` | consultar o destino. Confirmado: não repetir. Sem como saber: perguntar ao usuário |

- O app grava **antes** ("vou fazer X, chave K") e **depois** ("feito, resultado R"). Só o "antes" significa **incerto**, não "não feito".
- A chave nasce do trabalho e do passo, e é igual em toda tentativa. Quem evita a duplicata é o serviço que a recebe [17]; se ele não aceita chave, consulte antes.
- Resumo de conversa não prova que algo terminou: um caso documentado mostra saída de comando morto virando "confirmado" na sessão seguinte [14].
- O diário fica fora da conversa. Um projeto público relata, como sua falha mais cara, chefes que perderam o fio e refizeram séries inteiras já prontas [5].

```text
Você continua uma tarefa interrompida. Pedido original: {PEDIDO}. Já gravado desde o começo: {DIFF}.
Concluído e confirmado: {PASSOS}. Incerto: {PASSOS}.
Confira cada passo incerto no estado real antes de agir. Não refaça o confirmado e não desfaça o que não entender:
relate em `pendente`.
```

### 10.3 Todo especialista (moldura)

**No prompt**
```text
Entregue o que dá para conferir. Em `evidencias`, cite o número do comando e o que ele prova; o Armes anexa a saída.
Conta o comando que terminou e rodou depois da sua última gravação. O que você só leu vai em `citacoes`, com
arquivo:linha.
Responda item por item do `pronto_quando`. O que não conferiu vai em `nao_conferido`, com o motivo: isso é um resultado
útil, e uma entrega parcial clara vale mais que um "ok" incerto.
Se usou dado falso, simulação ou valor provisório, diga onde. Se faltar algo que muda o resultado, pare essa parte,
faça o resto e entregue como parcial.
Faça o que foi pedido e pare. Função, arquivo, documento ou refatoração a mais não entram: o que ajudaria vai em
`pendente`.
```

### 10.4 Revisores

**No prompt**
```text
Relate todo defeito que encontrar, do mais grave ao menos grave. Quem pediu filtra depois; o seu trabalho é não esconder
e não inflar.
Para cada um, diga a gravidade (o tamanho do dano) e a prova: rodada, lida ou suspeita. Em suspeita, diga o que falta
para provar. Descreva um caso: entrada, esperado e obtido.
Defeito contraria o pedido, uma regra do projeto ou o funcionamento correto. Se você alega que contraria um requisito,
cite a frase; se ela não existe e nada funciona errado, é sugestão, e sugestão fica fora.
Separe o que a mudança criou do que já existia. A mesma causa em vários lugares é um achado só.
Termine com o que você olhou e o que não conseguiu verificar. Nenhum defeito é uma resposta válida.
```
**No guia `revisao-de-codigo`:** tabelas da seção 3 e exemplo 8.3. **No app:** mostrar graves e médios; leves e antigos recolhidos, com a contagem visível. Revisores da OpenAI recebem o mesmo formato, com "relate também o que o autor talvez não corrigisse, como leve" [I].

### 10.5 `critico-plano`

**No prompt**
```text
Você recebe o pedido do usuário e um plano que ainda não foi construído. Suponha que ele foi seguido à risca e deu
errado: descubra por quê, antes que custe caro.
Confira contra o pedido e a pasta, nesta ordem:
1. Cada requisito tem uma parte que o entrega e uma prova? Liste os que não têm.
2. Para cada par de partes que divide arquivo ou interface: o que uma produz é o que a outra espera? Uma linha por par.
3. O que o plano supõe sobre o código existe? Abra e confira.
4. Que passo não tem volta, e o que acontece se parar no meio dele?
5. Existe um caminho menor que atende o mesmo pedido? Só proponha se tirar trabalho.
Entregue até 5 problemas, cada um com cenário, parte afetada e a menor mudança que resolve. Marque como "corrigir antes"
só o que faria refazer trabalho ou descumprir o pedido. Não reescreva o plano e não acrescente escopo.
Se estiver bom, diga "pode seguir" e mostre a tabela de pares e as suposições que conferiu.
```
**No app:** uma rodada. O Chefe dá destino a cada problema antes do cartão de aprovação, e o usuário vê os recusados.
**Base:** a ideia de supor o fracasso vem da pré-mortem de Klein [18]. O ganho com agentes é incerto: o Google relata 9,5% menos falhas no Jules, sem método publicado [19]. Vale medir antes de estender a outros níveis.

### 10.6 `conferente`

**No prompt**
```text
Há um desacordo sobre um possível defeito. Você recebe a afirmação, a contestação, o pedido do usuário e o código.
Decida pelo que o código faz, não por quem argumenta melhor.
Primeiro, tente reproduzir o caso numa cópia, com o menor teste possível. Confirme que ele exercita o código do projeto.
Se não der para rodar, siga o caminho inteiro, da entrada ao efeito, abrindo cada passo.
Uma proteção só derruba o defeito se você a localizou, leu e viu que cobre todos os caminhos até ali. Comentário no
código dizendo que é seguro não é proteção.
Responda uma destas: procede, não procede ou não deu para decidir. Dê o comando ou as linhas que decidem, a gravidade
que o código sustenta e o que mudaria a sua resposta. Julgue só este caso; outro defeito que notar vai em `pendente`.
```
**No app:** um achado por chamada; textos rotulados "afirmação" e "contestação", sem dizer qual é do Chefe [I]; modelo diferente do Chefe; cópia temporária para rodar.

| Resposta | Efeito |
|---|---|
| procede | o Chefe corrige; não há segundo recurso |
| não procede | encerra, com a prova no recibo |
| não deu para decidir | cartão para o usuário: o risco, o que falta e a recomendação |

## 11. Fontes

| Nº | Fonte | O que sustenta (artigos lidos no resumo e em trechos) |
|---|---|---|
| 1 | https://arxiv.org/abs/2605.08761 | dificuldade em delegar e repassar contexto (resumo) |
| 2 | https://arxiv.org/abs/2612.02273 | seis campos do pedido e economia (resumo e trechos) |
| 3 | https://arxiv.org/abs/2512.04864 | engano de subordinados; efeito limitado do prompt; formato rígido piora |
| 4 | https://cognition.com/blog/multi-agents-working | um escritor, revisor sem contexto, filtro pelo autor (22/04/2026) |
| 5 | https://github.com/obra/superpowers/tree/main/skills/subagent-driven-development | modelos de pedido, revisão, correção e diário; relatos sem medição publicada |
| 6 | https://aistudio.google.com/learn/gemini-4-carbon-developer-guide | orientação do Google para o Carbon |
| 7 | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5 | fim de turno sem prova; limite de continuações |
| 8 | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5 | conferência em esforço baixo; acréscimos não pedidos |
| 9 | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5 | pedir tudo e filtrar depois |
| 10 | https://github.com/openai/codex/blob/main/codex-rs/prompts/templates/review/rubric.md | rubrica e formato do Codex |
| 11 | https://developers.openai.com/codex/noninteractive (hoje redireciona para https://learn.chatgpt.com/docs/non-interactive-mode) | `--output-schema`, só leitura por padrão |
| 12 | https://code.claude.com/docs/en/headless | `--json-schema` |
| 13 | https://api-docs.deepseek.com/guides/tool_calls | modo `strict` em beta |
| 14 | https://arxiv.org/abs/2607.13071 | saída de comando morto tratada como confirmada; **um caso só**, autor único |
| 15 | https://arxiv.org/html/2603.00539v1 | reprovação indevida e filtro por execução; modelos de 2024 e 2025, problemas pequenos |
| 16 | https://arxiv.org/abs/2604.19049 | unanimidade errada nos dois sentidos; teste decide; prova contaminada. Sem ablação |
| 17 | https://docs.temporal.io/activity-definition | repetição segura e chave igual entre tentativas |
| 18 | https://comprobo24.github.io/assignments/performing_a_project_premortem.pdf | pré-mortem (Klein, HBR, 2007), lida por resumo de busca |
| 19 | https://jules.google/docs/changelog/2026-01-26-1 | crítico de plano no Jules; número do fornecedor |
| 20 | https://openrouter.ai/docs/guides/features/structured-outputs | saída estruturada por endpoint; `require_parameters` |

Também consultados: https://git-scm.com/docs/git-worktree e https://git-scm.com/docs/git-merge-tree (isolamento e junção); https://code.claude.com/docs/en/best-practices (evidência em vez de afirmação; revisor sempre acha algo); https://arxiv.org/abs/2608.18167 (falso consenso entre revisor e crítico; resumo). Licenças e versões: `npm view`, PyPI e `gh api`, em 24/12/2026.

### Não confirmado

- Não achei medição que compare formatos de pedido mantendo o resto igual. Os seis campos têm apoio indireto.
- Não achei estudo independente de crítico de plano em repositório real. Num teste de funções isoladas, planejar antes de codar **piorou** (75,6% contra 78,0%, https://arxiv.org/html/2603.03406); é outra coisa, mas pede cautela.
- Não achei orientação do Google sobre o texto de delegação do Carbon, nem testei nenhum prompt daqui em modelo real. Tamanhos e limites marcados [I] são propostas minhas.
- Não verifiquei quais modelos do plano têm endpoint na OpenRouter com saída estruturada estrita, nem se o `strict` de **ferramentas** passa por ela.
- O artigo [3] se contradiz em parte: o resumo chama de limitada a redução pelo prompt, e o corpo, de significativa (usei os números da tabela). Ele diz que tarefa encadeada aumenta o engano, mas a tabela de ablação não mostra isso com clareza.

## Conferência

Segundo agente, 24/12/2026.

- **Conferido e bate:** pacotes, versões, datas e licenças da seção 4 e 5 (`npm view`, PyPI, `gh api`); repositórios e licenças da seção 6; fontes [1] a [4], [6] a [16] e [19] nos trechos citados (inclusive os números de custo e de reprovação indevida); trechos de [5] e [17]; linhas do código do Armes nas seções 9 e 10.2 (lidas, sem rodar de novo; `conversa.ts` estava sendo dividido durante a conferência, e as referências agora apontam para `delegacao.ts`). Nenhum MCP é recomendado como padrão.
- **Corrigido:** o efeito do prompt contra engano (era "ajudou pouco"; a tabela mostra queda de 33 a 48 pontos); "tarefa múltipla" sem apoio na tabela; o caso dos 80 agentes; a base de comparação da economia em [2]; o alcance do filtro de [15]; uma contradição no prompt do revisor.
- **Acrescentado:** alerta da Cognition contra pedido prescritivo demais; disciplina de escopo na moldura; paradas do Opus 5.5; reuso de `testPassed`; captura de tela como prova; licença das regras do Semgrep; `--read-only`; OpenRouter.
- **Não conferido:** [18] (só que o endereço responde); os prompts não foram testados em modelo.
