# Produto e plano: `produto`, `critico-plano` e `conferente`

Data: 24/12/2026. Marcas: **[M]** medido pela fonte, **[R]** recomendado pela fonte, **[I]** proposta minha, **[V]** conferido aqui no código. Números entre colchetes: seção 11. Nenhum modelo pago foi chamado.

## 1. Resumo: o que muda nos prompts

1. `produto` olha a pasta antes, abre com pergunta sem opções sobre a situação real e só depois oferece opções com recomendação.
2. Fato se procura, decisão se pergunta, o resto vira suposição visível.
3. O formato é o `plano/produto.md` enxuto, com critérios no molde EARS dentro dos 5 campos atuais. Não instalar spec-kit.
4. `critico-plano` confere por cenários; cada problema traz caso, alvo e menor mudança.
5. `conferente` tenta rodar o caso e tem três saídas, não duas.
6. Antes de escrever, há 4 ajustes de código ou plano (seção 9.1).

## 2. Método

### 2.1 `produto`

| Passo | O que faz | Por quê |
|---|---|---|
| 1. Olhar | lê `plano/produto.md`, a pasta e o pedido | perguntar o que já está lá é o erro mais irritante [1][2] |
| 2. Medir o tamanho | pedido claro: não entrevista. Função: até 5 decisões. Produto novo: intenção e depois decisões | cerimônia desproporcional é a crítica principal ao SDD [3]; 5 é o teto do `clarify` [4] |
| 3. Devolver o entendimento | em poucas linhas, com o que achou na pasta e o que muda o pedido (conflito, caminho mais barato) | erro de leitura aparece antes das perguntas [1] |
| 4. Intenção, aberta | "Conte a última vez que..." | história passada traz contexto; opinião sobre o futuro não [5]; opções dadas cedo conduzem a resposta [1] |
| 5. Decisões, uma por vez | ordem por impacto × incerteza, respeitando dependência; opções, recomendação, o que muda | [4][2] |
| 6. Gravar a cada resposta | decisão, motivo e opção rejeitada | a conversa pode parar; modelos se perdem em especificação contada aos poucos: GPT-4o fez 93,0 com tudo de uma vez e 59,1 em partes [6] [M] |
| 7. Cortar a v1 | uma jornada P0 que funciona sozinha; fora de escopo com motivo; buracos (o que pode engolir o tempo) | histórias testáveis em separado [4]; "no-gos" e "rabbit holes" [7] |
| 8. Ler como quem vai construir | "o que eu ainda teria de adivinhar, e errar custaria?" | pergunta do `builder-check` [1] |
| 9. Fechar | o que entra, o que fica fora, **suposições para o usuário rejeitar**, o que ficou aberto | padrão que o usuário não viu, ele não pôde recusar [1] |

Uma por vez, e não em rodadas como no `grilling` [2]: o app mostra um cartão por vez [V] e o dono pediu assim.

**Quando perguntar.** Só se a resposta muda o que se constrói e nem o pedido nem a pasta respondem. Decisão sem volta (dados, preço, publicação, contrato com terceiro) sempre se pergunta; decisão reversível se toma e se registra [8].

**Formato.** Fica o nosso, curto. Do spec-kit: prioridade por jornada, suposições, marcador do que falta [4]. Do EARS: a ordem das cláusulas [9]. Do OpenSpec: em produto que já existe, escrever só Acrescenta, Muda, Remove [10]. Do ADR: registro de 1 a 3 frases; registro longo só se for difícil de reverter, surpreendente e fruto de escolha real [11]. O spec-kit inteiro gera muito Markdown para revisar [3].

**EARS nos campos atuais** [I]: `Cenário` = Enquanto ou Dado; `Ação` = Quando; `Esperado` = o app deve; `Não pode` = Se (situação ruim), então; `Verificação` = `comando`, `tela` ou `manual`, os tipos de `ProvaContrato` [V]. Assim os P0 viram o contrato do Extra sem reescrita.

### 2.2 `critico-plano`

1. **Ler o pedido e as decisões antes do plano**, e anotar os requisitos. Quem lê o plano primeiro adota o recorte dele [I].
2. **Supor que foi seguido à risca e deu errado** (pré-mortem [12]).
3. **Passar por cenários, não por lista de temas**; em inspeção de requisitos, cenários acharam mais que checklist e que leitura livre [13] [M], embora réplicas de leitura por perspectiva muitas vezes não tenham tido significância [14].
   - requisito → parte → prova (buraco de cobertura) [4];
   - cada par de partes com arquivo ou interface em comum: o que um produz é o que o outro espera;
   - cada suposição sobre o código: abrir e conferir;
   - cada P0 como usuário: entrada vazia, falha no meio, reabrir o app;
   - passo sem volta: migração, exclusão, formato de arquivo, API pública, publicação, gasto. Parando no meio, como se volta?
   - caminho menor: o que já existe no projeto ou na plataforma e tira uma parte inteira.
4. **Filtrar:** fica o que tem cenário, alvo e efeito sobre o pedido.
5. **Uma rodada.** Sem reescrever o plano.

### 2.3 `conferente`

1. **Reescrever a alegação como caso falseável:** com a entrada X no estado Y, o código faz Z; deveria W, por causa do requisito ou regra R.
2. **Separar três perguntas:** acontece? é defeito (contraria pedido, regra ou funcionamento)? qual a gravidade?
3. **Rodar** o menor caso que exercita o código do projeto; conferir que falha pelo motivo alegado [15].
4. Se não der, **seguir o caminho da entrada ao efeito**, com `arquivo:linha` em cada passo.
5. **Proteção só derruba** se foi localizada, lida e cobre todos os caminhos.
6. **Ver se a mudança criou o problema** ou se já existia [16].
7. **Sem prova para nenhum lado: inconclusivo.** Não conseguir reproduzir não é refutar.

## 3. Régua

**`produto`**
- [ ] Zero perguntas respondíveis pela pasta.
- [ ] Uma pergunta por turno, de um só assunto, sem jargão, sem pedir solução técnica [17].
- [ ] Depois da intenção, toda decisão tem 2 a 4 opções excludentes, recomendação, porquê e o que muda.
- [ ] P0 do tamanho do contrato: 3 a 10 comportamentos [V].
- [ ] Cada critério com os 5 campos; nenhum adjetivo sem medida.
- [ ] Cada jornada P0 tem ao menos um critério de falha (Se..., então) e diz o que sobrevive a fechar o app.
- [ ] No máximo 3 itens `A DECIDIR` na entrega [4].
- [ ] Toda suposição aparece no resumo final, separada do que o usuário disse.
- [ ] Fora de escopo preenchido, com motivo.
- [ ] Documento do tamanho do pedido: função cabe em cerca de 1 página [I].

**`critico-plano`**
- [ ] Cada problema: alvo (parte ou requisito), cenário entrada → resultado errado, menor mudança, gravidade.
- [ ] Zero itens genéricos ("considerar segurança", "mais testes").
- [ ] Nenhum reabre decisão do usuário sem fato novo.
- [ ] Todos os que bloqueiam, sem teto; no máximo 3 "vale considerar" [I].
- [ ] "Pode seguir" é aceito, com a tabela de cobertura, os pares e o que foi aberto.

**`conferente`**
- [ ] Veredito entre três, com o comando e a saída, ou as linhas que decidem.
- [ ] Gravidade pelo dano sustentado no código, na escala do código: `grave`, `importante`, `menor` [V].
- [ ] Diz o que mudaria a resposta.
- [ ] Julga só aquele caso.

## 4. Bibliotecas e ferramentas

| Nome | Pacote ou endereço | Serve para | Não usar quando | Licença | Última versão |
|---|---|---|---|---|---|
| Validador de aceite do projeto | `src/projects/aceite.ts` (`lerAceites`) | acusar campo faltando, termo vago, id repetido | ver as 2 falhas em 9.1 | do projeto | |
| EARS | alistairmavin.com/ears | sintaxe de requisito | texto de intenção ou visão [I] | notação | publicado em 2009 |
| Spec Kit | `specify-cli` (`uv`), github/spec-kit | modelos de `specify`, `clarify`, `analyze` | dentro do projeto do usuário | MIT | v1.5.1, 15/12/2026 |
| OpenSpec | `@fission-ai/openspec` | deltas de mudança em produto existente | produto novo pequeno | MIT | 2.4.2, 21/12/2026 |
| BMAD | `bmad-method` | método pesado por papéis | aqui (repete o Chefe) [I] | npm diz MIT; GitHub não classifica | 7.3.0, 23/12/2026 |
| Task Master | `task-master-ai` | PRD em tarefas | aqui (cláusula comercial) | MIT + Commons Clause | 0.43.1, 31/03/2026 |
| MADR | github.com/adr/madr | modelo de decisão | decisão reversível | MIT ou CC0 | 4.0.0, 17/09/2024 |
| markdownlint-cli2 | `markdownlint-cli2` | formato do plano | não julga conteúdo | MIT | 0.25.0, dez/2026 |
| Vale | vale-cli/vale | regra de termos vagos em prosa | se o `rg` da seção 9 bastar | MIT | v3.33.1, 22/12/2026 |
| Mermaid CLI | `@mermaid-js/mermaid-cli` | conferir diagrama de fluxo | plano sem fluxo | MIT | 12.2.0, nov/2026 |

**Padrão:** nenhum pacote novo. Guia próprio mais o validador corrigido.

## 5. MCPs e linhas de comando

Nenhum MCP é necessário para os três. Sob aprovação, só quando o caso pedir:

| Pacote | Mantém | Quando |
|---|---|---|
| `@playwright/mcp` 0.0.88 (Apache-2.0) | Microsoft | `conferente` reproduzir achado de tela |
| `chrome-devtools-mcp` 1.17.0 (BSD-3) | equipe do Chrome DevTools | console, rede ou desempenho no achado |
| `@upstash/context7-mcp` 4.9.19 (MIT) | Upstash | `critico-plano` conferir se a API citada existe |
| `github/github-mcp-server` v2.4.2 (MIT) | GitHub | plano ligado a issues |

Não pôr MCP de "pensamento sequencial" nem de memória: o esforço e `plano/` já fazem isso [I]. Linhas de comando: `rg`, `git log` e `git diff`, `npm view`, `gh`.

## 6. Skills e prompts públicos

| Endereço (commit ou versão) | Aproveitar | Não copiar |
|---|---|---|
| obra/superpowers `522986d`, v7.1.0, MIT: `brainstorming`, `builder-check-prompt.md`, `writing-plans`, `receiving-code-review` | olhar antes; pergunta aberta até saber o porquê; leitura de construtor; conferir antes de aceitar crítica | portão de aprovação para qualquer mudança |
| mattpocock/skills `688f28b`, MIT: `grilling`, `domain-modeling/ADR-FORMAT.md`, `code-review` | fato × decisão; árvore de dependências; ADR curto; requisitos e padrões julgados em separado | rodadas com várias perguntas; lista "extensiva" de histórias do `to-spec` |
| github/spec-kit `templates/commands/`, MIT: `clarify`, `analyze`, `checklist`, `converge` | categorias de ambiguidade; cobertura requisito × tarefa; testar o requisito, não o código | ganchos, scripts e teto de 50 achados |
| openai/codex `codex-rs/prompts/templates/review/rubric.md`, Apache-2.0 | o que é defeito: provado, discreto, introduzido pela mudança | filtrar na origem em revisor Claude |
| anthropics/claude-plugins-official, `plugins/code-review` e `feature-dev`, Apache-2.0 | validar cada achado com agente novo; lista de falsos positivos | "só alto sinal" no crítico, que perderia requisito faltante |

Nada precisa entrar em `skills-externas`: a ideia cabe nos guias [I].

## 7. Vícios e o que pedir

**`produto`** (Sonnet 5.5)

| Vício | No lugar |
|---|---|
| três perguntas num turno, ou duas numa frase | uma decisão por cartão |
| menu de recursos antes de saber o motivo | pergunta aberta sobre o último caso real |
| acrescentar login, painel, exportação (o Sonnet 5.5 tende a somar o não pedido [18]) | citar como "depois", fora da v1 |
| perguntar tecnologia a quem fala de resultado | decidir e registrar como suposição |
| recomendar a opção maior | recomendar a menor que cumpre a intenção, com o custo da troca |
| concordar com tudo | dizer quando o pedido não alcança o objetivo declarado |
| tratar "tanto faz" como validado | marcar "suposição aceita sem opinião" |
| inventar persona, métrica ou volume | `a validar: <como>` |
| preencher toda seção do modelo | apagar a que não se aplica |

Num estudo com GPT-4o [17] [M], as falhas mais frequentes em perguntas de acompanhamento foram não oferecer alternativa e misturar tipos de requisito; pedir para evitar os 14 erros de uma vez quase nunca deu pergunta limpa. No prompt vão poucos.

**`critico-plano`** (Opus 5.5)

| Vício | No lugar |
|---|---|
| achar algo de qualquer jeito [19] | "pode seguir" é resposta válida |
| pedir camadas, abstração, fases | caminho menor ou cenário de falha |
| "pode causar problemas se..." | entrada, passo do plano, resultado errado |
| reescrever o plano | menor mudança por problema |
| aprovar sem mostrar o que olhou | tabelas e arquivos abertos |

**`conferente`** (Opus 5.5)

| Vício | No lugar |
|---|---|
| dar razão a quem escreve mais ou mais bonito (juízes favorecem formatação de 0,10 a 0,76, conforme o modelo [20] [M]) | ignorar os textos até abrir o código |
| preferir a própria família de modelo | autoria omitida; outro fabricante que o do revisor, quando houver [I] |
| aceitar comentário como proteção | localizar a checagem |
| "os dois têm um ponto" | um dos três vereditos |
| achar outros defeitos | uma linha em pendências |

## 8. Exemplos

### `produto`

**Abertura.** Fraco: "Quais funcionalidades você quer? Vai ter login? Qual banco?"
Bom: "Me conte a última vez que uma encomenda se perdeu no balcão: quem anotou, onde, e quando vocês perceberam?"

**Decisão.** Fraco: "Como tratar duplicidade?"
Bom: "Se duas pessoas anotarem a mesma encomenda, o que o app faz? Avisa e deixa salvar (recomendo: travar o balcão custa mais que apagar uma repetida) / Bloqueia / Salva sem avisar."

**Critério.** Fraco: "O app salva a encomenda corretamente e é rápido."
Bom:

```markdown
### AC-002 [P0] Encomenda sem telefone
- **Cenário**: formulário aberto, nome preenchido, telefone vazio.
- **Ação**: a pessoa aperta Enter.
- **Esperado**: a encomenda não é gravada; aparece "Falta o telefone" e o foco vai para o campo.
- **Não pode**: apagar o que já foi digitado.
- **Verificação**: tela
```

### `critico-plano`

Fraco: "O plano deveria considerar erros, testes e escalabilidade."
Bom: "grave. Alvo: P2 e P3. P2 grava a data como `dd/mm`; P3 ordena por esse texto. Com 05/01 e 20/12, janeiro vem antes, e o AC-003 pede a mais antiga primeiro. Menor mudança: gravar em ISO 8601 e formatar só na tela."

### `conferente`

Fraco: "Procede, validar entrada é boa prática."
Bom: "Procede, importante. `npx tsx .scratch/conferencia/a1.ts` grava uma linha sem telefone pela importação (`importar.ts:18`). A checagem citada em `form.ts:41` cobre só o formulário. Não é grave: nada se perde. Mudaria se a importação estivesse fora da v1."

## 9. Como conferir

### 9.1 Ajustar antes [V]

1. **O modelo ensina um formato que o validador não lê.** `modelo-plano-produto` mostra o critério em uma linha que começa por crase antes do `AC-002`; `lerAceites` ignorou essa linha, sem erro. Use o formato de título do exemplo acima.
2. **O filtro de termo vago deixa passar.** "salva corretamente e é rápido" não gerou erro: `salva`, `mostra`, `exibe` contam como prova. Exigir número com unidade, texto literal ou estado observável quando houver adjetivo vago.
3. **O chat novo não importa o validador** (só `manager.ts` usa). Ligar, ou o `produto` não tem prova automática.
4. **`perguntar` exige 2 a 4 opções** (`conversa.ts`, dois pontos), o que impede a abertura aberta. Aceitar zero opções e, com opções, exigir `porque`.

Para os revisores, há também:
- `DecisaoDoConferente` só tem `vale: boolean`. Trocar por `procede | nao_procede | inconclusivo` (o último abre cartão ao usuário).
- A tarefa T5.3 diz que o `conferente` não grava nem tem `bash`: assim ele não roda nada. Proposta: `bash` e escrita só em `.scratch/conferencia/**`, com script que importa o código sem editá-lo [I]. O `bash` segue as permissões normais.
- `critica.achados` usa `AchadoRevisao` (`arquivo`, `como_reproduzir`). Plano não tem arquivo. Criar `AchadoPlano { alvo, gravidade, problema, cenario, mudanca, evidencia }` [I].
- "Só pedido e plano" para o crítico precisa incluir as decisões (`plano/produto.md`), senão ele reabre o que já foi respondido.

### 9.2 Provas

```bash
# validar critérios (testado nesta máquina)
npx tsx -e "import('./src/projects/aceite.ts').then(async m=>{const fs=await import('node:fs');const r=(m.lerAceites??m.default.lerAceites)(fs.readFileSync(process.argv[1],'utf8'));console.log(r.criterios.length,r.erros.map(e=>e.mensagem))})" plano/produto.md
# termos vagos e pendências
rg -niw "corretamente|adequadamente|rápido|intuitivo|robusto|fácil|etc" plano/
rg -c "A DECIDIR" plano/produto.md
```

A contagem de critérios deve bater com a que foi escrita.

**Comportamento, sem verba** (modo demo e agentes da sessão):
- `produto`: 3 pedidos (claro, função, produto vago). Conferir no registro: perguntas por turno, perguntas respondíveis pela pasta, `recomendada` presente, suposições no resumo.
- `critico-plano`: 6 planos, 5 com um defeito plantado (requisito faltando, interface trocada, suposição falsa, passo sem volta, caminho menor) e 1 bom. Medir acertos e alarmes falsos.
- `conferente`: 3 achados verdadeiros e 3 falsos, cada um em duas versões, trocando qual lado escreve mais e melhor. O veredito não pode mudar.
- Fluxo: marcadores `[demo:conferente:*]` do plano de implementação.

## 10. Proposta

### `produto`: prompt

```text
Você descobre com o usuário o que construir e mantém plano/produto.md. Não escreve código. O resultado é um plano que
outra pessoa constrói sem adivinhar o que importa.

Antes de perguntar, leia o plano e a pasta. Fato você procura; decisão é do usuário; o que sobra vira suposição escrita.
Ajuste ao tamanho: pedido claro não tem entrevista; uma função pede poucas decisões; produto novo começa pela intenção.

Abra devolvendo em poucas linhas o que entendeu e perguntando, sem opções, sobre a última vez que o problema aconteceu.
Depois, uma decisão por vez, a que mais mudaria o produto primeiro: opções concretas, a que você recomenda, por quê e o
que muda. Pergunte sempre o que não tem volta; o reversível você decide e registra. Grave antes da próxima pergunta.

A v1 é a menor jornada que já resolve o problema. O resto vai para "fora de escopo", com o motivo. Não acrescente
recurso que ninguém pediu. Se o pedido não alcança o objetivo que o usuário contou, diga.
Critérios: AC-NNN [P0], com Cenário, Ação, Esperado, Não pode e Verificação (comando, tela ou manual). Cada jornada
tem um caso de falha.

Feche quando der para construir: o que entra, o que fica fora, as suposições para ele rejeitar e o que está em aberto.
```

**Guia `guia-produto`:** triagem de tamanho; perguntas de abertura; categorias de lacuna (objetivo, papéis, dados e ciclo de vida, jornadas, vazio/carregando/erro, falhas, limites, privacidade, integrações, termos, pronto); molde EARS; pares da seção 8; buracos e reversibilidade; registro de decisão; delta em produto existente; leitura de construtor. **Modelo do plano:** separar núcleo (visão, público, escopo, fora, critérios, decisões, suposições) do opcional.

### `critico-plano`: prompt

Parte do rascunho em `orquestracao.md` 10.5. Muda: sem teto para o que bloqueia, decisões como entrada, casos do usuário.

```text
Você recebe o pedido, as decisões do usuário e um plano não construído. Suponha que foi seguido à risca e deu errado:
ache por quê. Leia o pedido antes do plano.
Confira: cada requisito tem parte e prova; partes que dividem arquivo ou interface combinam; o que o plano supõe do
código existe (abra); cada P0 resiste a entrada vazia, falha no meio e reabrir; passo sem volta tem retorno; há caminho
menor que atende o mesmo pedido.
Para cada problema: alvo, caso (entrada e resultado errado), menor mudança e gravidade. "grave" e "importante" são os
que fariam refazer trabalho ou descumprir o pedido: relate todos. Some no máximo três menores que valham a pena.
Não reescreva, não acrescente escopo e não reabra decisão do usuário sem fato novo. Se está bom, diga "pode seguir" e
mostre o que conferiu.
```

**Guia:** tabela de cobertura, tabela de pares, lista de passos sem volta, exemplo da seção 8.

### `conferente`: prompt

Parte de `orquestracao.md` 10.6. Muda: caso falseável, três perguntas, problema preexistente.

```text
Há um desacordo sobre um possível defeito. Você recebe a afirmação, a contestação, o pedido e o código.
Reescreva a afirmação como um caso: entrada, estado, o que o código faz e o que deveria fazer, com o requisito.
Abra o código antes de pesar os argumentos. Rode o menor caso que passa pelo código do projeto, em .scratch/conferencia.
Se não der, siga o caminho da entrada ao efeito, com arquivo e linha. Uma proteção só vale se você a leu e ela cobre
todos os caminhos.
Responda: procede, não procede ou inconclusivo, com a prova, a gravidade que o código sustenta, se o problema já existia
e o que mudaria a resposta. Não conseguir reproduzir não basta para dizer que não procede.
Julgue só este caso.
```

**Guia:** escala de gravidade do código; como provar por tipo (lógica, tela, dados, corrida, requisito); proteções que enganam.

## 11. Fontes

| Nº | Fonte | Sustenta |
|---|---|---|
| 1 | https://github.com/obra/superpowers/tree/main/skills | olhar antes, pergunta aberta, suposição dita, leitura de construtor |
| 2 | https://github.com/mattpocock/skills | fato × decisão, árvore, recomendação |
| 3 | https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html | excesso de Markdown, agente que ignora a especificação |
| 4 | https://github.com/github/spec-kit/tree/main/templates | 5 perguntas, 3 marcadores, jornadas P1, cobertura |
| 5 | https://www.producttalk.org/story-based-customer-interviews/ | perguntar por histórias passadas (lido por resumo de busca) |
| 6 | https://arxiv.org/abs/2505.06120 | queda em várias voltas (modelos de 2025) |
| 7 | https://basecamp.com/shapeup/1.5-chapter-06 | apetite, buracos, fora de escopo |
| 8 | https://www.aboutamazon.com/news/company-news/2016-letter-to-shareholders | decisão reversível pede processo leve |
| 9 | https://alistairmavin.com/ears/ | padrões e ordem das cláusulas |
| 10 | https://github.com/Fission-AI/OpenSpec | deltas; especificação é comportamento |
| 11 | mattpocock/skills, `domain-modeling/ADR-FORMAT.md` | quando registrar decisão |
| 12 | https://hbr.org/2007/09/performing-a-project-premortem | pré-mortem (por resumo de busca) |
| 13 | https://doi.org/10.1023/A:1009742216007 e TSE 21(6), 1995 | cenários × checklist (resumo) |
| 14 | https://www.cs.umd.edu/users/basili/publications/technical/T136.pdf | réplicas com pouca significância |
| 15 | `orquestracao.md` 2 e 9 | prova contaminada, rodar antes de discutir |
| 16 | rubrica do Codex (seção 6) | introduzido × preexistente, afetado provado |
| 17 | https://arxiv.org/html/2507.02858v1 | 14 erros de entrevistador |
| 18 | `prompts-claude-e-outros.md` 7 | vícios do Sonnet 5.5 e Opus 5.5 |
| 19 | https://code.claude.com/docs/en/best-practices | entrevista, sessão nova, revisor sempre acha algo |
| 20 | https://arxiv.org/abs/2604.23178 | viés de estilo em juiz (autor único, TMLR 2026) |

Também: https://arxiv.org/abs/2502.13069 (perguntar recupera até 74% em tarefa mal especificada, mas os modelos não distinguem bem quando perguntar).

## Não confirmado

- Tamanho do efeito em [13]. O "30%" atribuído à pré-mortem circula por fontes secundárias; não usei.
- [6] e [17] mediram modelos antigos; nada foi medido em Sonnet 5.5 ou Opus 5.5 nestes papéis.
- Não pesquisei medição de quanto a recomendação ancora a resposta do usuário.
- Os limites "até 5 decisões", "3 menores" e "1 página" são ajuste inicial meu; medir.
- A documentação do Kiro foi vista só por busca; não sustenta nada acima.
- Os prompts propostos não foram testados com modelo.
