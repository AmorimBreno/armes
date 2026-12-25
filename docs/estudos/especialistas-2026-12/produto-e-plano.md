# Produto e plano: `produto`, `critico-plano`, `conferente`

24/12/2026. **[M]** medido pela fonte, **[I]** proposta minha, **[V]** conferido aqui no código. Números entre colchetes: seção 11.

## 1. Resumo: o que muda nos prompts

1. `produto` olha a pasta, abre com pergunta sem opções sobre um caso real e só depois oferece opções com recomendação.
2. Fato se procura, decisão se pergunta, o resto vira suposição visível.
3. Fica o `plano/produto.md`, enxuto, com o molde EARS nos 5 campos atuais. Sem instalar spec-kit.
4. `critico-plano` confere por cenários; cada problema traz alvo, caso e menor mudança.
5. `conferente` tenta rodar o caso e tem três saídas.
6. Há ajustes de código e de plano a fazer antes (seção 9.1).

## 2. Método

### 2.1 `produto`

| Passo | O que faz | Por quê |
|---|---|---|
| 1. Olhar | plano, pasta e pedido | não perguntar o que já está respondido [1][2] |
| 2. Medir | pedido claro: sem entrevista. Função: até 5 decisões. Produto novo: intenção, depois decisões | cerimônia desproporcional é crítica conhecida [3]; 5 é o teto do `clarify` [4] |
| 3. Devolver | o que entendeu e o que achou que muda o pedido (conflito, caminho mais barato) | erro de leitura aparece cedo [1] |
| 4. Intenção | pergunta aberta: "Conte a última vez que..." | história passada traz contexto [5]; opção dada cedo conduz a resposta [1] |
| 5. Decidir | uma por vez, por impacto × incerteza e dependência | [4][2] |
| 6. Gravar | a cada resposta: decisão, motivo, opção recusada | especificação contada aos poucos degrada: GPT-4o fez 93,0 com tudo junto e 59,1 em partes, média de quatro tarefas [6] [M] |
| 7. Cortar | uma jornada P0 que funciona sozinha; fora de escopo; buracos que engolem tempo | [4][7] |
| 8. Ler como construtor | "o que eu teria de adivinhar, e errar custaria?" | [1] |
| 9. Fechar | entra, fica fora, suposições para o usuário rejeitar, aberto | suposição não mostrada não pode ser recusada [1] |

Uma por vez, e não em rodadas como no `grilling` [2]: o app mostra um cartão por vez [V].

**Quando perguntar:** só se a resposta muda o que se constrói. O que não tem volta (dados, preço, publicação, contrato com terceiro) sempre se pergunta; o reversível se decide e se registra [8].

**Formato.** Do spec-kit: prioridade por jornada, suposições, marca do que falta [4]. Do EARS: a ordem das cláusulas [9]. Do OpenSpec: em produto existente, só a diferença: Acrescenta, Muda, Remove ou Renomeia [10]. Do ADR: 1 a 3 frases, e registro à parte só se for difícil de reverter, surpreendente e fruto de escolha real [2].

**EARS nos campos atuais** [I]: `Cenário` = Enquanto; `Ação` = Quando; `Esperado` = o app deve; `Não pode` = Se (situação ruim), então; `Verificação` = comando, tela ou manual, os tipos de `ProvaContrato` [V]. Assim os P0 viram o contrato do Extra sem reescrita.

### 2.2 `critico-plano`

1. Ler pedido e decisões **antes** do plano e anotar os requisitos, para não adotar o recorte dele [I].
2. Supor que foi seguido à risca e deu errado (pré-mortem [11]).
3. Passar por cenários, não por lista de temas. Em inspeção de requisitos, cenários acharam mais que checklist e leitura livre [12] [M]; réplicas de leitura por perspectiva muitas vezes não tiveram significância [13].
   - requisito → parte → prova;
   - cada par de partes com arquivo ou interface em comum: o que um produz é o que o outro espera;
   - cada suposição sobre o código: abrir e conferir;
   - cada P0: entrada vazia, falha no meio, reabrir o app;
   - passo sem volta (migração, exclusão, formato de arquivo, API pública, publicação, gasto): parando no meio, como se volta?
   - caminho menor: o que o projeto ou a plataforma já tem e tira uma parte inteira.
4. Filtrar: fica o que tem cenário e efeito sobre o pedido. Uma rodada, sem reescrever.

### 2.3 `conferente`

1. Reescrever a alegação como caso falseável: com X no estado Y, o código faz Z; deveria W, pela regra R.
2. Separar: acontece? é defeito (contraria pedido, regra ou funcionamento)? qual a gravidade?
3. Rodar o menor caso que passa pelo código do projeto e conferir que falha pelo motivo alegado [14].
4. Se não der, seguir da entrada ao efeito com `arquivo:linha`.
5. Proteção só derruba se foi lida e cobre todos os caminhos.
6. Ver se a mudança criou o problema ou se já existia [15].
7. Sem prova para nenhum lado: inconclusivo. Não reproduzir não é refutar.

## 3. Régua

**`produto`**
- [ ] Nenhuma pergunta que a pasta responderia.
- [ ] Um assunto por pergunta, sem jargão, sem pedir solução técnica [16].
- [ ] Depois da intenção: 2 a 4 opções excludentes, recomendação, porquê e o que muda.
- [ ] 3 a 10 comportamentos P0, o tamanho do contrato [V].
- [ ] Cada critério com os 5 campos, sem adjetivo sem medida.
- [ ] Cada jornada P0 tem um caso de falha e diz o que sobrevive a fechar o app.
- [ ] No máximo 3 itens `A DECIDIR` na entrega [4].
- [ ] Suposições listadas à parte do que o usuário disse.
- [ ] Função cabe em cerca de 1 página [I].

**`critico-plano`**
- [ ] Cada problema: alvo, caso (entrada → resultado errado), menor mudança, gravidade.
- [ ] Zero genéricos ("considerar segurança").
- [ ] Não reabre decisão do usuário sem fato novo.
- [ ] Todos os que bloqueiam, sem teto; no máximo 3 menores [I].
- [ ] "Pode seguir" vale, mostrando cobertura, pares e o que abriu.

**`conferente`**
- [ ] Um de três vereditos, com comando e saída ou as linhas que decidem.
- [ ] Gravidade na escala do código: `grave`, `importante`, `menor` [V].
- [ ] Diz o que mudaria a resposta.
- [ ] Julga só aquele caso.

## 4. Bibliotecas e ferramentas

| Nome | Pacote ou endereço | Serve para | Não usar quando | Licença | Última versão |
|---|---|---|---|---|---|
| Validador de aceite | `src/projects/aceite.ts` (`lerAceites`) | campo faltando, termo vago, id repetido | antes de corrigir 9.1 | do projeto | |
| EARS | alistairmavin.com/ears | frase de requisito | texto de visão | notação | de 2009 |
| Spec Kit | `specify-cli` do PyPI (`uv tool install specify-cli`); o `specify-cli` do npm é outro projeto | referência de modelos | dentro do projeto do usuário: muito Markdown [3] | MIT | v1.5.1, 15/12/2026 |
| OpenSpec | `@fission-ai/openspec` | deltas em produto existente | produto novo pequeno | MIT | 2.4.2, 21/12/2026 |
| BMAD | `bmad-method` | método por papéis | aqui: repete o Chefe [I] | MIT (npm e `LICENSE`); a API do GitHub não classifica | 7.3.0, 23/12/2026 |
| Task Master | `task-master-ai` | PRD em tarefas | aqui: cláusula comercial | MIT + Commons Clause | 0.43.1, 31/03/2026 |
| MADR | github.com/adr/madr | modelo de decisão | decisão reversível | MIT ou CC0 | 4.0.0, 17/09/2024 |
| markdownlint-cli2 | `markdownlint-cli2` | formato | não julga conteúdo | MIT | 0.25.0, 18/12/2026 |
| Vale | vale-cli/vale | regras de prosa | se o `rg` da seção 9 bastar | MIT | v3.33.1, 22/12/2026 |

**Padrão:** nenhum pacote novo. Guia próprio e o validador corrigido.

## 5. MCPs e linhas de comando

Nenhum MCP é obrigatório. Sob aprovação, quando o caso pedir:

| Pacote | Mantém | Quando |
|---|---|---|
| `@playwright/mcp` 0.0.88 (Apache-2.0) | Microsoft | `conferente` reproduzir achado de tela |
| `chrome-devtools-mcp` 1.17.0 (BSD-3) | equipe Chrome DevTools | achado de console, rede ou desempenho; envia estatísticas de uso por padrão (`--no-usage-statistics`) |
| `@upstash/context7-mcp` 4.9.20, de 25/12/2026 (MIT) | Upstash | crítico conferir se a API citada existe |
| `github/github-mcp-server` v2.4.2 (MIT) | GitHub | plano ligado a issues |

Hoje a T5.3 deixa `critico-plano` e `conferente` só de leitura, sem `bash`: não conte com MCP que executa nem com `npm view`, `gh` ou `git diff` no texto deles.

Sem MCP de "pensamento sequencial" ou memória: o esforço e `plano/` já fazem isso [I]. Linhas de comando: `rg`, `git diff`, `npm view`, `gh`.

## 6. Skills e prompts públicos

| Endereço | Aproveitar | Não copiar |
|---|---|---|
| github.com/obra/superpowers `522986d` (v7.1.0, MIT): `brainstorming`, `builder-check-prompt.md`, `writing-plans`, `receiving-code-review` | olhar antes; aberta até saber o porquê; leitura de construtor; conferir crítica antes de aceitar | portão de aprovação em toda mudança |
| github.com/mattpocock/skills `688f28b` (MIT): `grilling`, `ADR-FORMAT.md`, `code-review` | fato × decisão; dependências; requisitos e padrões julgados em separado | rodadas; lista "extensiva" de histórias do `to-spec` |
| github.com/github/spec-kit, `templates/commands/` (MIT): `clarify`, `analyze`, `checklist`, `converge` | categorias de lacuna; cobertura; testar o requisito, não o código | ganchos e scripts |
| github.com/openai/codex, `codex-rs/prompts/templates/review/rubric.md` (Apache-2.0) | defeito provado, discreto, introduzido | filtrar na origem em revisor Claude |
| github.com/anthropics/claude-plugins-official, `code-review` e `feature-dev` (Apache-2.0) | validar cada achado com agente novo | "só alto sinal" no crítico: perderia requisito faltante |

Nada precisa entrar em `skills-externas` [I].

## 7. Vícios e o que pedir

### `produto` (Sonnet 5.5)

| Vício | No lugar |
|---|---|
| várias perguntas num turno | uma decisão por cartão |
| menu de recursos antes do motivo | pergunta aberta sobre o último caso |
| somar login, painel, exportação (o modelo soma arquivos e testes não pedidos [17]; aqui o risco é somar recurso [I]) | "depois", fora da v1 |
| perguntar tecnologia a quem fala de resultado | decidir e registrar |
| recomendar a opção maior | a menor que cumpre a intenção, com a perda |
| concordar com tudo | dizer quando o pedido não alcança o objetivo |
| "tanto faz" virar decisão validada | marcar como suposição |
| inventar persona, métrica, volume | `a validar: <como>` |
| preencher todo o modelo | apagar o que não se aplica |

Com GPT-4o, as falhas mais comuns em perguntas de acompanhamento foram não considerar alternativas e misturar tipos de requisito; mandar evitar os 14 erros de uma vez quase nunca deu pergunta limpa [16] [M]. No prompt vão poucos.

### `critico-plano` (Opus 5.5)

| Vício | No lugar |
|---|---|
| achar algo de qualquer jeito [18] | "pode seguir" é resposta válida |
| pedir camadas, abstração, fases | caminho menor ou caso de falha |
| "pode causar problemas se..." | entrada, passo, resultado errado |
| reescrever o plano | menor mudança por problema |
| aprovar sem mostrar o que olhou | tabelas e arquivos abertos |

### `conferente` (Opus 5.5)

| Vício | No lugar |
|---|---|
| ser levado pela forma (juízes favorecem formatação, de 0,10 a 0,76 conforme o modelo; o viés de tamanho varia [19] [M]) | abrir o código antes de pesar os textos |
| preferir a própria família | autoria omitida; fabricante diferente do revisor, quando houver [I] |
| comentário aceito como proteção | localizar a checagem |
| "os dois têm um ponto" | um dos três vereditos |
| procurar outros defeitos | uma linha em pendências |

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
- **Esperado**: nada é gravado; aparece "Falta o telefone" e o foco vai para o campo.
- **Não pode**: apagar o que já foi digitado.
- **Verificação**: tela
```

### `critico-plano`

Fraco: "O plano deveria considerar erros, testes e escalabilidade."
Bom: "grave. Alvo: P2 e P3. P2 grava a data como `dd/mm`; P3 ordena por esse texto. Com 05/01 e 20/12, janeiro vem antes, e o AC-003 pede a mais antiga primeiro. Menor mudança: gravar em ISO 8601 e formatar só na tela."

### `conferente`

Fraco: "Procede, validar entrada é boa prática."
Bom: "Procede, importante. `npx tsx .scratch/conferencia/a1.ts` grava uma linha sem telefone pela importação (`importar.ts:18`). A checagem de `form.ts:41` cobre só o formulário. Nada se perde, então não é grave. Mudaria se a importação ficasse fora da v1."

## 9. Como conferir

### 9.1 Ajustar antes [V]

1. **O guia ensina um formato que o validador não lê.** A linha de `modelo-plano-produto` começa com crase antes do id; um critério escrito assim foi ignorado sem erro. Usar o formato de título da seção 8.
2. **O filtro de termo vago deixa passar** "salva corretamente e é rápido": `salva`, `mostra` e `exibe` contam como prova. Com adjetivo vago, exigir número com unidade, texto literal ou estado observável.
3. **O validador só é usado pelo fluxo antigo** (`manager.ts`). Ligar no chat novo.
4. **`perguntar` exige 2 a 4 opções** (`cartoes.ts`, `conversa.ts` e o esquema em `ferramentas/descricoes.ts`; `prompt.ts` diz o mesmo ao especialista), o que impede a abertura aberta. Aceitar zero; com opções, exigir `porque`.
5. `DecisaoDoConferente` tem só `vale: boolean`. Trocar por `procede | nao_procede | inconclusivo`; o último abre cartão ao usuário.
6. A tarefa T5.3 deixa o `conferente` sem gravar e sem `bash`: não roda nada. Proposta [I]: `bash` sob as permissões normais e escrita só em `.scratch/conferencia/**`.
7. `critica.achados` usa `AchadoRevisao` (`arquivo`, `como_reproduzir`), e plano não tem arquivo. Criar `AchadoPlano { alvo, gravidade, problema, cenario, mudanca }` [I].
8. O crítico recebe "só pedido e plano": incluir `plano/produto.md`, senão reabre o que já foi respondido.

### 9.2 Provas

```bash
# critérios (testado nesta máquina); a contagem deve bater com a escrita
npx tsx -e "import('./src/projects/aceite.ts').then(async m=>{const fs=await import('node:fs');const r=(m.lerAceites??m.default.lerAceites)(fs.readFileSync(process.argv[1],'utf8'));console.log(r.criterios.length,r.erros.map(e=>e.mensagem))})" plano/produto.md
# termos vagos e pendências
rg -niw "corretamente|adequadamente|rápido|intuitivo|robusto|fácil|etc" plano/
rg -c "A DECIDIR" plano/produto.md
```

Comportamento, sem verba (modo demo e agentes da sessão):
- `produto`: 3 pedidos (claro, função, vago). Contar perguntas por turno e respondíveis pela pasta; ver recomendação e suposições.
- `critico-plano`: 5 planos com um defeito plantado cada (requisito faltando, interface trocada, suposição falsa, passo sem volta, caminho menor) e 1 bom. Medir acertos e alarmes falsos.
- `conferente`: 3 achados verdadeiros e 3 falsos, cada um em duas versões, trocando qual lado escreve melhor. O veredito não pode mudar.

## 10. Proposta

### `produto`

**Prompt** (a abertura "sem opções" só funciona depois do item 4 da seção 9.1; hoje `perguntar` recusa)

```text
Você descobre com o usuário o que construir e mantém plano/produto.md. Não escreve código. O resultado é um plano que
outra pessoa constrói sem adivinhar o que importa.

Antes de perguntar, leia o plano e a pasta. Fato você procura; decisão é do usuário; o resto vira suposição escrita.
Ajuste ao tamanho: pedido claro não tem entrevista; uma função pede poucas decisões; produto novo começa pela intenção.

Abra dizendo em poucas linhas o que entendeu e pergunte, sem opções, sobre a última vez que o problema aconteceu.
Depois, uma decisão por vez, a que mais muda o produto primeiro: opções concretas, a que você recomenda, por quê e o
que muda. Pergunte sempre o que não tem volta; o reversível você decide e registra. Grave antes da próxima pergunta.

A v1 é a menor jornada que já resolve o problema; o resto vai para "fora de escopo", com o motivo. Não acrescente o
que ninguém pediu. Se o pedido não alcança o objetivo que o usuário contou, diga.
Critérios: título AC-NNN [P0] e os campos Cenário, Ação, Esperado, Não pode, Verificação (comando, tela ou manual).
Cada jornada tem um caso de falha.

Feche quando der para construir: o que entra, o que fica fora, as suposições para ele rejeitar e o que está aberto.
```

**Guia `guia-produto`:** triagem de tamanho; aberturas; categorias de lacuna (objetivo, papéis, dados e ciclo de vida, jornadas, vazio/carregando/erro, limites, privacidade, integrações, termos, pronto); molde EARS; pares da seção 8; reversibilidade; registro de decisão; delta; leitura de construtor. No modelo do plano, separar núcleo (visão, público, escopo, fora, critérios, decisões, suposições) do opcional.

### `critico-plano`

**Prompt** (parte de `orquestracao.md` 10.5; muda: sem teto no que bloqueia, decisões como entrada, casos do usuário)

```text
Você recebe o pedido, as decisões do usuário e um plano não construído. Suponha que foi seguido à risca e deu errado:
ache por quê. Leia o pedido antes do plano.
Confira: cada requisito tem parte e prova; partes que dividem arquivo ou interface combinam; o que o plano supõe do
código existe (abra); cada P0 resiste a entrada vazia, falha no meio e reabrir; passo sem volta tem retorno; há caminho
menor para o mesmo pedido.
Para cada problema: alvo, caso (entrada e resultado errado), menor mudança e gravidade. "grave" e "importante" são os
que fariam refazer trabalho ou descumprir o pedido: relate todos. Some no máximo três menores que valham a pena.
Não reescreva, não acrescente escopo e não reabra decisão do usuário sem fato novo. Se está bom, diga "pode seguir" e
mostre o que conferiu.
```

**Guia:** tabelas de cobertura e de pares, lista de passos sem volta, par da seção 8.

### `conferente`

**Prompt** (parte de `orquestracao.md` 10.6; muda: caso falseável, três perguntas, problema preexistente)

```text
Há um desacordo sobre um possível defeito. Você recebe a afirmação, a contestação, o pedido e o código.
Reescreva a afirmação como um caso: entrada, estado, o que o código faz e o que deveria fazer, e por qual regra.
Abra o código antes de pesar os argumentos. Rode o menor caso que passa pelo código do projeto, em .scratch/conferencia.
Se não der, siga da entrada ao efeito, com arquivo e linha. Uma proteção só vale se você a leu e ela cobre todos os
caminhos.
Responda procede, não procede ou inconclusivo, com a prova, a gravidade que o código sustenta, se o problema já existia
e o que mudaria a resposta. Não conseguir reproduzir não basta para "não procede". Julgue só este caso.
```

**Guia:** escala de gravidade; como provar por tipo (lógica, tela, dados, corrida, requisito); proteções que enganam.

## 11. Fontes

| Nº | Fonte | Sustenta |
|---|---|---|
| 1 | superpowers (seção 6) | olhar antes, pergunta aberta, suposição dita, leitura de construtor |
| 2 | mattpocock/skills (seção 6) | fato × decisão, dependências, ADR curto |
| 3 | https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html | excesso de Markdown, agente ignorando a especificação |
| 4 | spec-kit (seção 6) | 5 perguntas, 3 marcas, jornadas, cobertura |
| 5 | https://www.producttalk.org/story-based-customer-interviews/ | histórias passadas |
| 6 | https://arxiv.org/abs/2505.06120 | queda em várias voltas |
| 7 | https://basecamp.com/shapeup/1.5-chapter-06 | buracos e fora de escopo |
| 8 | https://www.aboutamazon.com/news/company-news/2016-letter-to-shareholders | decisão reversível pede processo leve |
| 9 | https://alistairmavin.com/ears/ | padrões e ordem das cláusulas |
| 10 | https://github.com/Fission-AI/OpenSpec (`schemas/spec-driven`) | deltas; especificação é comportamento |
| 11 | Klein, "Performing a Project Premortem", HBR, set/2007 | pré-mortem (resumo de busca) |
| 12 | https://dblp.org/rec/journals/tse/PorterVB95 (Porter, Votta, Basili, TSE 21(6), 1995) | cenários × checklist (resumo, visto por busca) |
| 13 | https://www.cs.umd.edu/users/basili/publications/technical/T136.pdf | réplicas com pouca significância |
| 14 | `orquestracao.md`, seções 2 e 9 | rodar antes de discutir; prova contaminada |
| 15 | rubrica do Codex (seção 6) | introduzido × preexistente |
| 16 | https://arxiv.org/html/2507.02858v1 | 14 erros de entrevistador |
| 17 | `prompts-claude-e-outros.md`, seção 7 | vícios por modelo |
| 18 | https://code.claude.com/docs/en/best-practices | entrevista, sessão nova, revisor sempre acha algo |
| 19 | https://arxiv.org/abs/2604.23178 | viés de juiz (autor único, TMLR 2026) |

## Não confirmado

- Tamanho do efeito em [12]. O "30%" atribuído à pré-mortem só vi em fonte secundária.
- [6] e [16] mediram modelos antigos; nada foi medido em Sonnet 5.5 ou Opus 5.5 nestes papéis.
- Não pesquisei medição de quanto a recomendação ancora a resposta do usuário.
- "Até 5 decisões", "3 menores" e "1 página" são ajuste inicial meu.
- Os prompts propostos não foram testados com modelo (sem verba).
- Outros agentes estavam mudando `src/` durante a pesquisa: reconferir 9.1 antes de implementar.

## Conferência

Segundo agente, 25/12/2026.

- **Pacotes**: `npm view` para `@fission-ai/openspec`, `bmad-method`, `task-master-ai`, `markdownlint-cli2`, `@playwright/mcp`, `chrome-devtools-mcp` e `@upstash/context7-mcp`; PyPI para `specify-cli`. Nomes, licenças e versões conferem. Mudou: Context7 saiu em 4.9.20 hoje; o `specify-cli` do npm (0.1.0, `dev-thug`) não é o Spec Kit.
- **Repositórios** (`gh api`): `spec-kit`, `OpenSpec`, `BMAD-METHOD`, `claude-task-master`, `madr`, `markdownlint-cli2`, `vale`, `github-mcp-server`, `superpowers`, `mattpocock/skills`, `codex`, `claude-plugins-official`, `playwright-mcp`, `chrome-devtools-mcp` e `context7`: nenhum arquivado, todos com envio em dezembro de 2026. Licenças de BMAD, Task Master e MADR lidas no repositório. Os commits `522986d` e `688f28b` e os arquivos citados na seção 6 existem.
- **Orientação atribuída**, lida na fonte: `clarify` (máximo 5 perguntas) e `specify` (3 marcas); `grilling` e ADR; `builder-check` e `brainstorming`; rubrica do Codex; comando `code-review` da Anthropic; EARS (2009, ordem das cláusulas); deltas do OpenSpec (faltava Renomeia); Böckeler; boas práticas do Claude Code (entrevista, sessão nova, revisor sempre acha algo); Product Talk; Shape Up; carta da Amazon de 2016.
- **Números**: [6] 93,0 e 59,1 são média de quatro das seis tarefas; [16] 14 erros, GPT-4o, 1 de 30 perguntas sem erro; [19] 0,10 a 0,76; no [13], as duas réplicas não deram significância contra checklist.
- **Código** (lido e rodado): o formato com crase de `modelo-plano-produto` é ignorado sem erro; "salva corretamente e é rápido" passa sem erro; `lerAceites` só é importado por `manager.ts`; `perguntar` exige 2 opções; `DecisaoDoConferente`, `AchadoRevisao`, `Contrato` (3 a 10 itens) e a T5.3 conferem.
- **Não deu para conferir**: o tamanho do efeito em [12] (só o sentido, por resumo de busca); [11] só por busca, sem o texto da HBR; comandos `rg` da seção 9.2 não foram rodados.
