# graphify (Graphify-Labs/graphify): conceito, fluxo e uso pelo agente

Análise do repositório clonado em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/graphify` (versão 0.9.130, CHANGELOG.md:5, 13/12/2026), com foco em como o grafo é montado, consultado e usado por agentes, e no que vale reimplementar em TypeScript no Armes. Nada do repositório foi executado. Caminhos citados como `arquivo:linha` são relativos à raiz do clone, salvo quando começam com `armes/` (raiz do Armes em `C:/Users/breno/Projects/armes`). Inferências estão marcadas como **[inferência]**.

---

## 1. Objetivo e público (no escopo)

- **O que é**: um CLI Python (`graphifyy` no PyPI) com uma skill para assistentes de código (Claude Code, Codex, Cursor e mais de 20 outros) que transforma uma pasta (código, docs, PDFs, imagens, vídeo) num **grafo de conhecimento persistente** que o agente consulta "em vez de dar grep" (README.md:43, ARCHITECTURE.md:3).
- **Proposta de valor declarada**: (a) mapa do código gratuito e local via AST tree-sitter, sem LLM (README.md:45); (b) toda aresta marcada como `EXTRACTED` ou `INFERRED` (README.md:46); (c) não é índice vetorial, é grafo percorrível (README.md:47); (d) contexto reutilizável entre sessões (README.md:36).
- **Público**: devs que usam agentes de código em bases médias e grandes; times (grafo commitado e revisão de PR com contexto de grafo, README.md:518-520). Há um produto pago por cima (Graphify Cloud), e a própria skill manda o agente sugerir o produto uma vez por sessão (skills/graphify/SKILL.md:817-826). Isso é marketing dentro do prompt e não deve ser copiado.
- **Valores que importam para a análise** (VISION_VALUES.md:15-20): "Show, don't claim" (afirmação com evidência), dono responde pelo que entrega, cuidado com o código dos usuários. Na prática o código tem muita honestidade operacional (recusa ambiguidade, cobertura de leitura, guarda contra encolhimento), mas o benchmark de tokens mais citado é fraco (seção 7).

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

### 2.1 Pipeline

`detect() → extract() → build() → cluster() → analyze → report.generate() → export.to_*()` (ARCHITECTURE.md:7-9). Cada etapa é um módulo; elas trocam dicts e grafos NetworkX (ARCHITECTURE.md:31-48 tem a tabela de entradas e saídas, e um teste importa cada símbolo citado para a tabela não divergir do código, ARCHITECTURE.md:29).

Três passes (docs/how-it-works.md:3-22):

1. **Código (grátis, local)**: tree-sitter extrai classes, funções, imports, grafo de chamadas e comentários. Cerca de 40 linguagens (33 com gramática tree-sitter, 8 com parser próprio). SQL tem extração determinística de tabelas, FKs e JOINs. **Código nunca vai para o LLM** no pipeline normal; um corpus só de código pula o passe 3 (docs/how-it-works.md:10).
2. **Vídeo/áudio (local)**: faster-whisper, com o prompt de transcrição semeado pelos nós mais conectados do grafo (docs/how-it-works.md:12-13).
3. **Docs, papers, imagens (LLM, custa tokens)**: subagentes do próprio assistente em paralelo, ou um backend configurado (Gemini, Kimi, OpenAI, DeepSeek, Ollama). Cada subagente lê um lote e devolve um fragmento JSON com nós, arestas e hiperarestas (docs/how-it-works.md:15-16).

### 2.2 O que o grafo contém

- **Nós** (docs/how-it-works.md:85-89): `id` estável, `label`, `file_type` (um de `code`, `document`, `paper`, `image`, `rationale`, `concept`), `source_file`, `source_location` (`L42`). Nós de código incluem arquivo, classe, função, método, construtor, propriedade etc. Comentários `# NOTE:` / `# WHY:` e citações de ADR/RFC viram nós de primeira classe ligados ao código (README.md:139). IDs derivados do caminho relativo completo mais o nome do símbolo (skills/graphify/references/extraction-spec.md:82); tipos aninhados entram no ID (`Left.Builder` ≠ `Right.Builder`, ARCHITECTURE.md:185-190).
- **Arestas** (docs/how-it-works.md:94-100): `source`, `target`, `relation` (`calls`, `imports`, `imports_from`, `inherits`, `implements`, `defines`, `method`, `contains`, `references`, `uses`, `dynamic_import`, `re_exports`, `semantically_similar_to`, `rationale_for` etc.), `confidence`, `confidence_score`, `source_file`, `source_location` e `also_seen` (cópias repetidas da mesma relação com sua proveniência). A direção vale pela ordem do arco mesmo com `"directed": false` no JSON, o que exige um carregador próprio (ARCHITECTURE.md:412-416).
- **Hiperarestas**: relações de 3 ou mais nós (por exemplo todas as classes que implementam um protocolo), em `G.graph["hyperedges"]`, no máximo 3 por lote semântico (extraction-spec.md:59-63).
- **Níveis de confiança** (docs/how-it-works.md:34-49, ARCHITECTURE.md:418-424):
  - `EXTRACTED` = explícito na fonte, score 1.0.
  - `INFERRED` = dedução (resolução de chamada cruzando arquivos, tipo de receptor, ou inferência do LLM), com rubrica **discreta** 0.95 / 0.85 / 0.75 / 0.65 / 0.55. A spec explica por quê: com faixa contínua o modelo colapsava para 0.5 ou 0.85+ (extraction-spec.md:68-80).
  - `AMBIGUOUS` = incerto, 0.1-0.3, listado no relatório para revisão humana ("não omita", extraction-spec.md:36).
  - O resolvedor de AST segue a regra de **preferir nenhuma aresta a uma aresta errada** (BENCHMARKS.md:163-165); boa parte de ARCHITECTURE.md (linhas 202-302, 426-546) descreve casos que ficam **deliberadamente sem ligação** (alias sombreado, receptor desconhecido, overload ambíguo). Uma correção recente impede marcar como `EXTRACTED` uma aresta do LLM cujos extremos não vieram todos do AST (CHANGELOG.md:23-24).
- **Comunidades**: Leiden (graspologic) ou, sem o extra, Louvain do NetworkX, com divisão de comunidades grandes e score de coesão (graphify/cluster.py:1). Sem embeddings: as arestas `semantically_similar_to` já entram na topologia (docs/how-it-works.md:26-30). Rótulos de comunidade: o README fala em rótulo "LLM-free" (README.md:136), mas a skill manda o próprio agente escrever nomes de 2 a 5 palavras (SKILL.md:570-617), e o README cita um fallback `claude -p` para rotular (README.md:560). Ou seja, há três versões; o comportamento real depende do caminho. Rótulos sobrevivem a re-clusterização enquanto a assinatura de membros bate (README.md:448) ou há sobreposição majoritária (CHANGELOG.md:848). Partição cacheada por hash de topologia (graphify/cluster.py:18-60).

### 2.3 Saídas

- `graphify-out/graph.json`: grafo completo em node-link, com `schema_version` e `graphify_version` (README.md:84-92).
- `graphify-out/GRAPH_REPORT.md`: seções Corpus Check, Summary (nós, arestas, % EXTRACTED/INFERRED/AMBIGUOUS, custo em tokens), Graph Freshness (commit de origem), Community Hubs, God Nodes, Surprising Connections, Import Cycles, Hyperedges, Communities com coesão, Ambiguous Edges, Knowledge Gaps (nós isolados, comunidades finas, ambiguidade acima de 20%), Work-memory lessons, Suggested Questions separadas em confiança alta e baixa (graphify/report.py:198-503).
- `graph.html`: visualização interativa; acima de 5.000 nós agrega por comunidade (README.md:449).
- Opcionais: wiki markdown (um artigo por comunidade + `index.md`, graphify/wiki.py), Obsidian, SVG, GraphML, Cypher para Neo4j/FalkorDB, HTML de call-flow em Mermaid, servidor MCP (references/exports.md).
- Sidecars: `manifest.json` (hashes por arquivo), `cache/`, `cost.json` (tokens acumulados por execução, SKILL.md:694-715), `.graphify_learning.json` e `reflections/LESSONS.md` (memória de trabalho, seção 3.6), log de consultas em `~/.cache/graphify-queries.log` com pergunta, nós devolvidos e duração (README.md:562).

### 2.4 Gatilhos

| Gatilho | O que dispara | Onde |
|---|---|---|
| Usuário digita `/graphify <caminho>` | pipeline completo (ou fast path se o grafo já existe) | SKILL.md:54-64 |
| Pergunta sobre o código com grafo existente | skill pula direto para consulta, sem detect | SKILL.md:58 |
| `PreToolUse` em Read/Glob/Grep/Bash | `graphify hook-guard read|search` empurra o agente para o grafo | hooks/hooks.json, graphify/cli.py:1690-1900 |
| `SessionStart` com matcher `compact` | zera orçamento de lembretes e reafirma o grafo | graphify/cli.py:1731-1742 |
| Instrução sempre ativa (CLAUDE.md/AGENTS.md etc.) | regras de "consulte o grafo antes" | graphify/always_on/*.md |
| Git `post-commit`, `post-checkout`, `post-merge`, `post-rewrite` | rebuild só de código em segundo plano | graphify/hooks.py:184-718 |
| `graphify watch` | rebuild com debounce de 3 s; docs só marcam `needs_update` | references/add-watch.md:130-147 |

## 3. Inventário do escopo

### 3.1 Skill principal `/graphify` (skills/graphify/SKILL.md, idêntica a graphify/skill.md)

- **Descrição de disparo**: "use para qualquer pergunta sobre um codebase", com ênfase em responder pelo grafo antes de qualquer busca crua (SKILL.md:3).
- **Quando vale construir** (SKILL.md:50-52): AST é rápido e grátis; extração semântica custa minutos e dezenas de milhares de tokens. Sem grafo, uma busca pontual é mais barata com grep/Read. Construa quando houver muitas perguntas, corpus grande ou desconhecido, ligações que texto não vê (doc↔código) ou perguntas estruturais. **Boa regra de economia**, explícita e condicional.
- **Fast path** (SKILL.md:58): se `graph.json` existe e o pedido é pergunta, pula as etapas 1 a 5 e vai para a consulta; "não pergunte ao usuário para estreitar".
- **Passos de construção**:
  - Etapa 1: resolve o interpretador Python e grava `.graphify_python` e `.graphify_root` (o caminho passa por heredoc com aspas para não virar código de shell, SKILL.md:104-111).
  - Etapa 2: `detect` e resumo por categoria; arquivos sensíveis pulados são listados; acima de 500 arquivos ou 2 milhões de palavras, mostra as 5 maiores subpastas e **pergunta em qual rodar**, esperando resposta (SKILL.md:149-159). Único ponto de pergunta obrigatório do pipeline.
  - Etapa 3: AST (parte A) e semântica (parte B) **em paralelo na mesma mensagem** (SKILL.md:180). Parte B: cache primeiro (chave inclui o arquivo de prompt da extração, então mudar o prompt invalida o cache, SKILL.md:238); lotes de 20 a 25 arquivos e no máximo cerca de 6.000 linhas; arquivo acima de 2.000 linhas sozinho num lote; cada imagem num lote (SKILL.md:272-276); todos os subagentes no mesmo turno; tipo `general-purpose` porque o `Explore` não grava e perderia o resultado em silêncio (SKILL.md:282).
  - Etapa B3: o arquivo do lote no disco é o sinal de sucesso; lote faltando gera aviso; mais da metade falhando faz parar (SKILL.md:304-312).
  - **Etapa B3.5, verificação de cobertura** (SKILL.md:314-355): cada subagente informa quantas linhas leu de cada arquivo; o orquestrador compara com o tamanho real. Arquivo lido pela metade fica marcado como parcial e volta na próxima atualização; arquivo com cobertura 0 ou sem entrada teve os nós **descartados**, porque foram adivinhados pelo nome.
  - Etapa C: junta AST e semântica, carimbando `_origin: semantic` para que um nó de doc não seja confundido com AST e apagado numa atualização (SKILL.md:443-453).
  - Etapa 4: build, cluster, análise; **guarda contra grafo vazio** e **guarda contra encolhimento** (não sobrescreve `graph.json` se o novo tiver menos nós, salvo `--force`), e o relatório só é escrito se o grafo foi gravado, para não descrever um grafo que não existe (SKILL.md:503-524).
  - Etapa 4.5: verificação de saúde só leitura (arestas com extremo inexistente, laços, arestas colapsadas); se houver aviso, ele aparece no resumo final (SKILL.md:543-568).
  - Etapas 5 a 9: rótulos, HTML, exports, manifesto (só carimba arquivos semânticos que realmente produziram saída, SKILL.md:665-692), custo acumulado, limpeza.
  - **Fechamento** (SKILL.md:740-753): cola só God Nodes, Surprising Connections e Suggested Questions, e oferece rastrear a pergunta mais interessante. "O grafo é o mapa; seu trabalho é ser o guia."
- **Regras de honestidade** (SKILL.md:830-836): nunca inventar aresta (na dúvida, AMBIGUOUS); nunca pular o aviso de corpus; sempre mostrar custo em tokens; mostrar coesão como número cru; avisar antes de HTML com mais de 5.000 nós.
- **Progressive disclosure**: a skill central tem 836 linhas, mas fluxos raros ficam em `references/` carregados sob demanda (GitHub/merge, transcrição, update, query, exports, hooks, add/watch). A spec de extração só é carregada se houver doc/paper/imagem (SKILL.md:302). As variantes por plataforma são geradas de fragmentos (`tools/skillgen/platforms.toml`), mudando só o despacho de subagentes (Codex usa `spawn_agent`/`wait_agent` e aborta tudo se um lote falhar, graphify/skill-codex.md vs skill.md, diff nas linhas 278-300).

### 3.2 Spec de extração semântica (skills/graphify/references/extraction-spec.md)

Prompt dado verbatim a cada subagente. Pontos fortes para qualquer agente de leitura do Armes:
- Ler cada arquivo **até a última linha**, paginando, porque o Read corta em 2.000 linhas **sem avisar**; extração parcial é pior que nenhuma (linhas 12-19).
- Informar `coverage` por arquivo, inclusive 0 para o que não abriu; nunca derivar nó de nome de arquivo ou caminho (linhas 21-31).
- Rubrica discreta de confiança e AMBIGUOUS em vez de omitir (linhas 33-36, 68-80).
- `calls` só dentro da mesma linguagem; arestas entre linguagens são "fantasmas" (linha 41).
- IDs determinísticos, sem sufixo de lote (linha 82), e `source_file` copiado literalmente (linha 87).
- Inconsistência observada: a spec ainda instrui sobre "Code files" (linhas 38 e 41), embora código nunca vá para a extração semântica (docs/how-it-works.md:10; SKILL.md:247-250 filtra só documento/paper/imagem). Sobra de versão anterior.

### 3.3 Consulta (skills/graphify/references/query.md, graphify/serve.py, graphify/terse.py, graphify/affected.py)

| Comando | O que faz | Saída típica |
|---|---|---|
| `graphify query "<pergunta>"` | pontua nós por termos (substring + IDF, trigramas, sem stemming nem sinônimos), escolhe sementes, faz BFS (padrão, profundidade 2 no CLI e 3 no MCP) ou DFS, e renderiza o subgrafo **ordenado por arquivo** e cortado num orçamento de tokens (padrão 2.000) | 1,6 mil a 3,9 mil tokens (graphify/terse.py:3-5) |
| `graphify path A B` | menor caminho; termina com a confiança do **elo mais fraco** | poucas linhas (README.md:120-125) |
| `graphify explain X` | nó, arquivo, comunidade, grau e conexões com tags | dezenas de linhas (README.md:107-118) |
| `graphify affected X` | travessia **reversa** pelas relações de dependência (calls, imports, re_exports, inherits, implements, uses, defines, requires etc.), profundidade 2, com o local exato da chamada | lista `file:line` |
| `def`, `callers [--depth]`, `callees`, `chain`, `importers`, `tests`, `outline` | buscas "tersas" no formato do rg, sem banner nem JSON | dezenas de tokens (README.md:528-541) |
| `section "<título>"` | texto de uma seção markdown, calculado na hora a partir do arquivo atual (sem faixa velha), com segredos redigidos | só a seção (ARCHITECTURE.md:369-376) |

Regras de consulta que importam:
- **Nome ambíguo é recusado** com a lista de candidatos, nunca adivinhado; códigos de saída 0 resposta, 3 ambíguo, 4 não encontrado (README.md:526; graphify/cli.py:144-146).
- **Sementes explícitas** (`--seed`/`seeds`) permitem que outro ranqueador (grep, embeddings) escolha onde começar; semente que não resolve para exatamente um nó é relatada e pulada (graphify/serve.py:2030-2058).
- **Expansão de consulta restrita ao vocabulário do grafo** (query.md:23-59): o agente extrai os tokens dos rótulos, escolhe até 12 **só dessa lista**, imprime a expansão para auditoria e, se nada casar, diz que o corpus não tem vocabulário para a pergunta e para. É um antídoto contra o modelo inventar termos.
- **Responder só com o que o grafo contém** e citar `source_location`; se faltar informação, dizer (query.md:76-77).
- **Checagem de bypass** para perguntas sobre hubs (query.md:174): os vizinhos só mostram quem **usa** o hub; para achar quem **reimplementa** a função dele sem chamá-lo, o agente pega um literal característico do hub e faz grep nos arquivos sem aresta para ele, relatando "Bypasses" à parte. É detecção de duplicação, típica de código gerado por IA.
- **`callers` sempre cruza com rg** (graphify/terse.py:13-18): o próprio autor mediu que as arestas `calls` sub-reportam (um caso com 12 chamadas em 3 arquivos no grafo, enquanto o rg achou chamadas em cerca de 9 arquivos a mais). O comando imprime "rg agrees" ou lista as linhas que o grafo não tem.
- `affected` semeia também os membros do nó (métodos de uma classe) e caminha por overrides de supertipos (graphify/affected.py:383-481); `defines` entra nas relações para não ficar cego em linguagens onde o único elo de entrada do símbolo é o arquivo que o define (graphify/affected.py:31-38). Caminho relativo e absoluto resolvem igual, porque antes uma lista vazia "ninguém depende disso" era indistinguível de erro de digitação (graphify/affected.py:91-99).
- Servidor MCP expõe `query_graph`, `affected`, `shortest_path`, `get_node`, `get_neighbors`, `get_community`, `god_nodes`, `get_section`, `graph_stats` e ferramentas de PR (README.md:384-396; graphify/serve.py:3425-3560). As descrições das ferramentas MCP são curtas (graphify/serve.py:3426).

### 3.4 Instruções sempre ativas (graphify/always_on/)

`claude-md.md:5-10` (e as variantes para AGENTS.md, Gemini, Kiro, VS Code, Antigravity):
- Com `graph.json` presente, use o grafo **antes do primeiro grep, busca ou leitura** para perguntas de código, e **ponha esta regra no prompt de todo subagente** que explore código.
- Busca precisa: comandos tersos; pergunta ampla: `query`; leia arquivo cru só nas linhas apontadas.
- `GRAPH_REPORT.md` só para revisão ampla de arquitetura.
- Depois de modificar código, rode `graphify update .` (só AST, sem custo de API).
- Diff grande de `graph.json` em PR é esperado; não sinalize como ruído.
- Variante VS Code (vscode-instructions.md:9-15) lista gatilhos ("como faço", "onde fica", "adicionar/modificar componente") e quando ler fonte: ao modificar/depurar, quando o grafo não tem o detalhe, ou quando está ausente/velho.
- O AGENTS.md do próprio repositório acrescenta: não use o grafo como evidência quando a tarefa é sobre a correção do próprio grafo (AGENTS.md:6).

### 3.5 Hooks de ferramenta (hooks/hooks.json, graphify/cli.py:1690-1900)

- `PreToolUse` com matcher `Bash|Grep` → `hook-guard search`; `Read|Glob` → `hook-guard read`; `SessionStart` (compact) → `hook-guard compact`.
- **Lembrete leve** em `additionalContext`. Um `cat`/`head`/`sed -n` de arquivo de código no Bash é tratado como Read (graphify/cli.py:1747-1755).
- **Se o grafo pode estar velho** para aquele arquivo (mtime maior que `graph.json` e hash diferente do manifesto, ou flag `needs_update`), o lembrete muda para "pode estar desatualizado; ler direto é ok" (graphify/cli.py:59-81, 1767-1817).
- **Modo estrito** (opt-in): a **primeira** leitura de arquivo indexado ou Grep dedicado é **negada** com orientação para consultar o grafo; fica liberada depois, uma vez por sessão, e nunca com grafo velho (graphify/cli.py:95-122; README.md:289).
- **Lições embutidas no código** que valem ouro para o Armes:
  - Lembretes escritos como ordem ("MANDATORY", "You MUST") chegam no fluxo de resultado de ferramenta e **parecem injeção de prompt**: são ignorados ou sinalizados. Por isso os textos foram reescritos para **declarar fatos** (graphify/cli.py:30-33, issue #2202).
  - O lembrete reinjetado em **toda** chamada custava **mais tokens do que as consultas que ele pedia**. Virou orçamento por agente: o primeiro sempre dispara, depois só se ninguém consultou recentemente, no máximo 5 por sessão; subagentes têm orçamento próprio; compactação zera (graphify/cli.py:1299-1320, issue #3435). Isso conversa diretamente com a lição medida no Armes de que injetar informação a cada turno sai caro.
  - Tudo é **fail-open**: qualquer erro, nada é impresso e a ferramenta segue (graphify/cli.py:1694-1696).
- Para o Pi (mesma família do `@earendil-works/pi-ai` usado pelo Armes), há uma extensão em TypeScript que intercepta `read`, `grep`, `find` e `bash` e entrega o lembrete como mensagem de "steer" depois do lote de ferramentas, com limite de 2 s e 256 KiB de entrada (graphify/pi/index.ts:12-14, 104-112; README.md:291). Mostra que o padrão cabe num laço de agente TS.

### 3.6 Memória de trabalho (graphify/reflect.py, references/query.md:176-190)

- Depois de responder, o agente grava a pergunta, a resposta e os nós citados com `save-result`, mais um **desfecho**: `useful`, `dead_end` ou `corrected` (com a correção).
- `graphify reflect --if-stale` (determinístico, sem LLM) agrega isso em `reflections/LESSONS.md`: **fontes preferidas** (só com 2 ou mais resultados úteis distintos; um registro sozinho não cria lição confiável), tentativas, contestadas (sinais opostos, recência decide), **becos sem saída** e **correções**. Cada sinal decai com meia-vida de 30 dias; nós que sumiram do grafo são descartados (graphify/reflect.py:1-25, 47-48).
- O aprendizado fica num **sidecar**, nunca dentro de `graph.json`, para não misturar experiência com verdade estrutural (graphify/reflect.py:40-44).
- O hook de commit atualiza as lições em segundo plano (graphify/hooks.py:244-255).

### 3.7 Atualização incremental (references/update.md, ARCHITECTURE.md:88-183, graphify/hooks.py)

- **Manifesto** com hash SHA-256 do conteúdo por arquivo; só arquivos novos ou mudados são reextraídos; arquivos apagados são podados (docs/how-it-works.md:77-79; update.md:9-43).
- **Cache AST** com versão de esquema (`_AST_CACHE_SCHEMA = 67`, graphify/cache.py:44); mudar regra de extração invalida só as linguagens afetadas. **Cache semântico** com a spec de prompt na chave.
- **Substituir ao reextrair**: os nós de um `source_file` reextraído saem da base antes do merge; a poda vale só para arquivos apagados (update.md:113-119).
- **Falha preserva o último bom**: `failed_sources` mantém os registros AST anteriores e limpa o hash para tentar de novo (ARCHITECTURE.md:155-159). Arquivo parcial não é carimbado.
- Mudança em resolvedor JS/TS (tsconfig, package.json) reextrai todo o código no escopo, porque a resolução de imports depende disso (ARCHITECTURE.md:107-112). Barris (`index.ts` que reexporta) são seguidos a partir de módulos não mudados (ARCHITECTURE.md:167-172).
- Só mudanças de código → pula LLM inteiro (update.md:80).
- Depois da atualização, `graph_diff` mostra nós e arestas novos (update.md:193-221).
- Hooks git: `post-commit` reconstrói os arquivos do diff; `post-checkout`, `post-merge` (o merge driver une os dois lados e pode ressuscitar símbolo apagado, então refaz tudo) e `post-rewrite` (rebase). Rodam desacoplados em segundo plano, com timeout de 600 s, pulam worktrees, rebase em curso e `GRAPHIFY_SKIP_HOOK=1`, e fixam `PYTHONHASHSEED=0` para comunidades reprodutíveis (graphify/hooks.py:184-265, 615-718).

### 3.8 Outros recursos relevantes

- `graphify prs --conflicts`: PRs que tocam a **mesma comunidade** do grafo são risco de ordem de merge (graphify/prs.py:12, 595-628). Análogo direto a duas bancadas trabalhando no mesmo módulo.
- `find_import_cycles` e `graph_diff` (graphify/analyze.py:869, 987).
- Deduplicação de entidades vindas do LLM: normalização → filtro de entropia (rótulos curtos como "DB" não fundem) → MinHash/LSH → Jaro-Winkler ≥ 0,92 → bônus de mesma comunidade → union-find; desempate por LLM só opcional (docs/superpowers/specs/2026-05-04-incremental-updates-dedup-design.md:68-104).
- RFC de resumos de arquivo (docs/node-summaries-rfc.md): uma frase de 200 a 300 caracteres por arquivo, **determinística** a partir de docstring/comentário de topo, exports, imports e comunidade, guardada em sidecar ou no nó, mostrada em `explain` e no MCP. Ainda proposta.
- `docs/superpowers/` mostra que o próprio graphify foi desenvolvido no fluxo spec → plano por tarefas do superpowers (plano com mapa de arquivos, tarefas em checkbox e "Self-Review", docs/superpowers/plans/2026-05-04-incremental-updates-dedup.md:1-24, 1120).

## 4. Fluxo de desenvolvimento que ele impõe ou sugere

O graphify não impõe um processo de engenharia; ele impõe um **protocolo de navegação** ao agente, que muda a ordem das ações:

1. **Orientar antes de ler**: consulta ao grafo antes do primeiro grep/leitura; leitura crua só nas linhas apontadas (always_on/claude-md.md:6).
2. **Buscar com a ferramenta certa**: busca precisa → terso `file:line`; pergunta ampla → `query`; relação → `path`; conceito → `explain`; impacto → `affected`/`callers --depth 3`.
3. **Começar pelas lições**: `reflect --if-stale` e leitura de `LESSONS.md` no início do trabalho com o grafo (query.md:190).
4. **Fechar o ciclo**: gravar o resultado com o desfecho (query.md:176-188).
5. **Manter o mapa vivo**: `graphify update .` depois de mudar código; hooks fazem isso sozinhos.
6. **Revisão por impacto**: `affected` e `prs` para ver o raio de explosão antes de mudar ou mesclar.

**Pontos de decisão humana**:
- Corpus grande (mais de 500 arquivos ou 2 milhões de palavras): escolher a subpasta (SKILL.md:152-158).
- Encolhimento do grafo: só com `--force` explícito (SKILL.md:520-524).
- Arestas AMBIGUOUS e Knowledge Gaps: listadas para revisão (graphify/report.py:424-455).
- Arquivos sensíveis pulados: mostrados para o usuário corrigir falso positivo (SKILL.md:151).
- Exports e pushes para banco externo: só com flag explícita e URI do usuário (references/exports.md:23-25).
- Depois do build: o agente oferece explorar a pergunta mais interessante, e o usuário decide.

## 5. Economia e eficiência

- **Separação do caro e do barato**: código é AST determinístico e grátis; LLM só para o que AST não lê (docs, imagens) e nunca para código (docs/how-it-works.md:10). Corpus só de código não gasta token na construção.
- **Saídas em degraus de custo**: terso (dezenas de tokens) < `explain`/`path` < `query` com orçamento (2.000 por padrão, configurável em `.graphifyrc`, README.md:495-502) < `GRAPH_REPORT.md` < leitura crua. A orientação é sempre descer o mínimo necessário.
- **Orçamento na própria saída**: o renderizador ordena por arquivo e por distância das sementes, para que o nó que responde sobreviva ao corte (graphify/serve.py:1620-1680), e corta com aviso de "use --budget N".
- **Caches por conteúdo** com versão de esquema e de prompt; partição de comunidade cacheada por hash de topologia; transcrições cacheadas.
- **Paralelismo**: AST em `ProcessPoolExecutor` (1,66x mais rápido em 84 arquivos, docs/how-it-works.md:73); subagentes semânticos todos no mesmo turno; lotes limitados em arquivos **e** linhas para não diluir a atenção (SKILL.md:276).
- **Escolha de modelo**: Gemini Flash por padrão quando há chave (SKILL.md:176); `claude-cli` padrão Opus, com nota de que haiku/sonnet bastam para rotular comunidades e a extração semântica se beneficia de modelo maior (README.md:550). Cache de prompt da Anthropic ligado por padrão no backend Claude (README.md:549).
- **Progressive disclosure** na skill (referências sob demanda) e instruções sempre ativas curtas.
- **Lembretes com orçamento** (5 por sessão, por agente) depois de medir que lembrete em toda chamada custava mais do que economizava (graphify/cli.py:1302-1304).
- **Custo sempre visível**: `cost.json` acumulado e linha de custo no relatório (SKILL.md:694-715, 833).
- **O que mediram**: redução de tokens por consulta (benchmark.py), cobertura de fatos-chave no ERPNext, recall e QA em LOCOMO/LongMemEval, custo de ingestão. Ver limitações na seção 7.

## 6. Qualidade e verificação

Como o graphify evita os modos de falha que interessam ao Armes:

| Modo de falha | Mecanismo no graphify | Arquivo |
|---|---|---|
| Alucinação de relação | `EXTRACTED`/`INFERRED`/`AMBIGUOUS` em toda aresta; resolvedor prefere não ligar a ligar errado; confiança do caminho = elo mais fraco | docs/how-it-works.md:34-49; README.md:125; BENCHMARKS.md:163-165 |
| Alucinação de nó (inventado pelo nome do arquivo) | cobertura por arquivo; cobertura 0 → nós descartados | SKILL.md:314-355; extraction-spec.md:21-31 |
| Leitura truncada silenciosa | paginar até a última linha; comparar linhas lidas com o tamanho real; parcial volta na próxima atualização | extraction-spec.md:12-19 |
| Termos inventados na busca | expansão só com tokens do vocabulário do grafo, auditável | query.md:23-59 |
| Adivinhar entre homônimos | recusa com candidatos e código de saída 3 | README.md:526 |
| Grafo sub-reportando chamadas | `callers` cruza com rg e lista o que falta | graphify/terse.py:13-18 |
| Duplicação (reimplementar em vez de reutilizar) | checagem de bypass por literal característico | query.md:174 |
| Inconsistência entre execuções | guarda de encolhimento, guarda de grafo vazio, relatório só se o grafo foi gravado, verificação de saúde | SKILL.md:503-568 |
| Perda de proveniência | nó semântico com justificativa/autor não é fundido por rótulo; guarda contra perda de proveniência mesmo se o total cresce | ARCHITECTURE.md:394-410, 678-691 |
| Grafo velho guiando o agente | flag `needs_update`, mtime + hash no manifesto, lembrete "pode estar velho" | graphify/cli.py:1767-1817; references/hooks.md:268-281 |
| Entrega incompleta de subagentes | arquivo do lote no disco como sinal; aviso explícito; mais da metade falhando para tudo; no Codex qualquer falha aborta antes do merge | SKILL.md:304-312; skill-codex.md (diff 295-300) |
| Lacunas de conhecimento | seção Knowledge Gaps (isolados, comunidades finas, ambiguidade alta) | graphify/report.py:437-455 |

O que **não** existe no escopo: verificação do código do usuário (testes, tipos, lint). O graphify verifica o **próprio mapa** e dá ao agente informação de impacto; quem verifica a entrega é o agente ou o humano. A verificação formal de invariantes é recurso do produto pago (README.md:594).

## 7. Evidências de efeito e limitações

### 7.1 "71,5x menos tokens por consulta" (docs/how-it-works.md:53-65; graphify/benchmark.py)

**Método** (graphify/benchmark.py:32-102):
- Linha de base = tokens do corpus inteiro, `palavras × 100 / 75`; sem contagem de palavras, estima **50 palavras por nó** (linhas 75-79).
- Lado do grafo = tamanho em caracteres ÷ 4 da resposta de `query_graph` (BFS, profundidade 3, orçamento 2.000) para **5 perguntas genéricas fixas** ("how does authentication work", "what is the main entry point" etc., linhas 46-52).
- Pergunta que não casa com nenhum nó é **excluída** da média (linhas 84-86).

**Limitações** (avaliação própria):
- Compara com um espantalho: nenhum agente real lê o corpus inteiro a cada pergunta. A comparação justa seria contra grep + leitura dirigida.
- Não mede **qualidade da resposta**; uma resposta de 2.000 tokens que não responde conta como economia.
- O teto de 2.000 tokens do lado do grafo é fixo, então a "redução" cresce mecanicamente com o tamanho do corpus. O próprio texto admite: em 6 arquivos dá cerca de 1x e em 4 arquivos dá 5,4x (docs/how-it-works.md:59-65).
- A exclusão de perguntas sem resposta é viés de sobrevivência.
- Três corpora, sem variância nem repetição.
- A skill só roda esse benchmark se o corpus passar de 5.000 palavras, justamente porque abaixo disso o número é ruim (references/exports.md:83-91).

### 7.2 Código: ERPNext cross-tool (BENCHMARKS.md:143-150)

- Agente fixo (Claude Opus 4.8, até 14 turnos, ferramentas grep/read/list mais **uma** ferramenta de inteligência de código), cerca de 1 milhão de linhas.
- Cobertura de fatos-chave **70,8% → 82,0%** com o graphify, **n = 6 perguntas**, a cerca de **140 mil tokens por consulta**.
- Limitações: amostra minúscula; o custo da linha de base em tokens não aparece na tabela, então não dá para dizer se houve **economia**, só ganho de cobertura; a afirmação de que encher o contexto com o repo custa cerca de 20x não tem tabela; o harness (`crosstool/`, `memory/`) **não está no repositório** (conferi: as pastas não existem no clone), então não dá para reproduzir a partir daqui.

### 7.3 Memória conversacional (BENCHMARKS.md:95-141)

- LOCOMO n = 300: QA 45,3% (supermemory 49,7% com cerca de 11x o custo de ingestão; híbrido RRF 43,3% a custo zero; BM25 31,3%; mem0 27,3%), recall@10 0,497.
- Ablação: só sementes, sem expansão pelo grafo, dá **42,7%**; a expansão pelo grafo acrescenta **2,6 pontos** (BENCHMARKS.md:125-127).
- LongMemEval-S n = 50: 76%, empatado com RAG denso.
- Juiz Kimi K2.6 validado contra um segundo juiz (90,6% de concordância, kappa 0,81); cada veredito cita trecho literal da resposta. Isso é boa prática e contrasta com a lição do Armes de que o juiz LLM que só lê texto reprovou 58% das soluções certas.
- Limitações: memória de conversa, não código; o comando de reprodução roda a linha SurrealDB (43,3%), não a manchete de 45,3% (BENCHMARKS.md:196-199); o embedder do supermemory é diferente (eles mesmos avisam, BENCHMARKS.md:115-118).

### 7.4 Precisão das arestas INFERRED (BENCHMARKS.md:152-165)

Auditoria manual das 12 arestas `INFERRED` entre arquivos de produção do FastAPI: todas corretas. Amostra pequena e datada; admitem que homônimos em `tests/` geram arestas mais ruidosas.

### 7.5 Admissões honestas no código

- Arestas `calls` sub-reportam (graphify/terse.py:13-18), por isso o cruzamento com rg.
- `query` devolve 1,6 mil a 3,9 mil tokens mesmo para pergunta pequena, por isso os tersos (graphify/terse.py:3-5).
- Lembretes reinjetados custavam mais que as consultas (graphify/cli.py:1302-1304).

**Conclusão**: a evidência sólida é qualitativa e de engenharia (resolvedor conservador, cobertura, recusas). A evidência de economia de tokens em **código** é fraca. O ganho de cobertura no ERPNext é plausível, mas n = 6. Para o Armes, a regra de "medir antes de promover" é obrigatória: nada do que segue deve ser promovido com base nos números do graphify.

## 8. O que trazer para o Armes

Premissas obrigatórias aplicadas: (1) reimplementação **nativa em TypeScript**, sem rodar graphify; (2) nível de verificação **perguntado ao usuário** (forte, equilibrada, econômica); (3) perguntas só do que muda o produto, o resto vira suposição visível; mais as lições medidas do bench (regras em descrição de ferramenta ajudam, prosa no prompt geral não; não quebrar o cache de prefixo; verificador final independente não discriminou).

Contexto do Armes verificado: o Armes já registra a ideia de "mapa do repositório (tree-sitter + ranking de grafo)" como pendência de pesquisa (armes/docs/pesquisa/areas-restantes-do-harness.md:90, 98, 102, 378; armes/docs/IMPLEMENTACAO.md:181). As ferramentas do agente são só `read_file`, `write_file`, `edit_file`, `list_dir` e `bash`, em ordem fixa por causa do cache (armes/src/agent/profile.ts:32-38, 72-74). O funil de verificadores já tem níveis de custo `free`/`cheap`/`medium`/`expensive` e para no primeiro que reprova (armes/src/core/loop/verifier.ts:7-29). O snapshot sombra já sabe listar o diff por execução (`diffSnapshot`, `DiffEntry`, armes/src/workbench/git-snapshot.ts:37-40, 339). O pacote `typescript` existe só como devDependency (armes/package.json), e não há tree-sitter instalado (conferi `node_modules`).

### 8.1 Mapa do código nativo (núcleo, prioridade alta)

- **Forma**: módulo `src/mapa/` com `extrair.ts` (por linguagem), `construir.ts` (nós, arestas, confiança), `manifesto.ts` (hash SHA-256 por arquivo + versão de esquema), `consultar.ts`, `afetados.ts`, `relatorio.ts`. Grafo em `<projeto>/.armes/mapa/mapa.json` (ao lado dos snapshots), com `schemaVersion`.
- **Extração**:
  - TS/JS/TSX/JSX (a maior parte do que as bancadas front-end e api produzem): **API do compilador TypeScript** (`ts.createSourceFile`, sem type-checker na primeira versão), que lê sem binário nativo. Isso exige mover `typescript` para `dependencies` e empacotá-lo no Electron **[inferência: aumenta o pacote em dezenas de MB; alternativa é web-tree-sitter em WASM, que não verifiquei]**.
  - Nós: arquivo, função, classe, método, `const` com função, tipo/interface, componente React (função que devolve JSX), rota HTTP (`app.get('/x')`, `router.post`), chamada HTTP (`fetch('/api/x')`).
  - Arestas: `imports`, `re_exports`, `defines`, `contains`, `calls`, `extends`, `implements`, `uses_type`, `renders` (JSX), `testa` (arquivo de teste → símbolo).
  - CSS/HTML: imports e classes por regex; Python/C (bancadas firmware e afins) por regex de import, marcado `INFERRED` 0.65. Linguagem sem extrator fica só com o nó de arquivo, sem inventar.
- **Regras copiadas do graphify**: confiança `EXTRACTED`/`INFERRED`/`AMBIGUOUS` com rubrica discreta; **preferir não ligar a ligar errado** (homônimo ou receptor desconhecido ficam sem aresta); IDs determinísticos pelo caminho completo; direção explícita (sem a armadilha do JSON não dirigido).
- **Incremental**: depois de cada execução de bancada, pegar os arquivos de `diffSnapshot` e reextrair só esses; substituir os nós de cada arquivo reextraído; podar apagados; mudança em `tsconfig.json`/`package.json` reextrai tudo. Falha de extração preserva o último bom. **Guarda de encolhimento**: se o mapa novo perde mais que X% dos nós sem arquivos apagados que expliquem, não sobrescreve e avisa o chefe.
- **Arquivos do Armes**: novo `src/mapa/*`; gancho no fim da execução em `src/workbench/bancada.ts` (ou onde a execução fecha o snapshot); `src/workbench/git-snapshot.ts` só fornece o diff.
- **Custo esperado**: zero token na construção. CPU: segundos para apps de centenas de arquivos **[inferência]**. Disco: alguns MB.
- **Como medir**: tempo de construção e atualização por projeto; tamanho do mapa; teste de precisão com fixtures (arestas esperadas vs obtidas, como o `tests/fixtures` do graphify); taxa de arestas `INFERRED`.

### 8.2 Ferramenta `mapa` para os agentes, com regras na descrição (prioridade alta)

- **Forma**: uma ferramenta nova (`mapa`) com `acao` ∈ {`def`, `chamadores`, `chamados`, `importadores`, `esboco`, `afetados`, `caminho`, `consulta`} e saída **tersa** `arquivo:linha` (como os comandos tersos). `chamadores` sempre cruza com `rg`/`grep` e diz "busca textual concorda" ou lista as linhas que faltam (lição de graphify/terse.py:13-18). Nome ambíguo → recusa com candidatos. `consulta` sem casamento → devolve termos próximos do **vocabulário do mapa** (equivalente determinístico da expansão restrita, sem gastar LLM).
- **Regras dentro da descrição** (é o que o bench do Armes mediu que funciona, +13 pontos), por exemplo: "Antes de abrir arquivos para entender onde algo está ou quem usa algo, consulte aqui; leia o arquivo só nas linhas apontadas. `afetados` antes de mudar assinatura exportada." Nada disso vai para a prosa do prompt geral (4 tentativas no ruído).
- **Cache**: a ferramenta entra **sempre** na lista, numa posição fixa no fim de `TOOLS` (armes/src/agent/profile.ts:32-38), mesmo em projeto sem mapa (aí ela responde "mapa indisponível; use busca"). Assim o prefixo fica estável entre execuções. Não injetar o mapa nem lembretes a cada turno.
- **Descrição de `read_file`**: acrescentar uma frase factual ("em projeto com mapa, `mapa esboco` mostra os símbolos de um arquivo com linhas"). Lembretes no resultado de ferramenta, só se o A/B mostrar ganho, com orçamento (no máximo N por execução) e em tom de **fato**, nunca de ordem (lições #2202 e #3435 do graphify).
- **Arquivos**: `src/agent/profile.ts` (esquema e descrição rica), `src/agent/tools.ts` (execução, chamando `src/mapa/consultar.ts`), `src/workbench/bancada.ts` (ferramenta disponível para papéis com leitura).
- **Custo esperado**: algumas centenas de tokens fixos no prefixo cacheado; cada consulta tersa, dezenas de tokens.
- **Como medir**: A/B no bench com as mesmas tarefas, comparando tokens de entrada lidos via `read_file`/`cat`, turnos, custo e taxa de sucesso; contar consultas ao mapa por execução (log análogo a `graphify-queries.log`, gravado em `metricas_execucoes`). Promoção só se custo cair sem perder sucesso.

### 8.3 Impacto de mudança (`afetados`) como verificador determinístico (prioridade alta)

- **Forma**: um `Verifier` de custo `free` no funil (armes/src/core/loop/verifier.ts):
  1. Pega os arquivos mudados na execução (snapshot) e os símbolos cujas **assinaturas exportadas** mudaram (comparando mapa antes/depois, como o `graph_diff`).
  2. Roda a travessia reversa (calls, imports, re_exports, extends, implements, uses_type, renders, defines), profundidade 2, semeando os membros do símbolo (lição de graphify/affected.py:395-402).
  3. **Reprova com feedback concreto** quando um dependente direto de assinatura alterada não foi tocado na mesma execução e o typecheck/teste correspondente falha ou não rodou: lista os `arquivo:linha` dos chamadores.
  4. **Escala ao chefe** quando o dependente está **fora do `gravarEm`** da bancada (pertence a outra bancada): isso é exatamente o erro de continuidade entre bancadas que o dono quer eliminar.
  5. Seleciona os testes a rodar pelas arestas `testa` dos afetados (análogo a `graphify tests NAME`), mais barato que a suíte inteira.
- **Coerência front-end ↔ api**: arestas `INFERRED` entre `fetch('/api/x')` do front e a rota `/api/x` da api (casamento de método e caminho normalizados). Chamada sem rota correspondente, ou rota cujo formato de resposta mudou, vira item do verificador. **[inferência: o graphify OSS não faz isso; é extensão própria do Armes, de alto valor para as bancadas api e front-end.]**
- **Arquivos**: `src/core/loop/verifier.ts` (novo verificador), `src/mapa/afetados.ts`, `src/projects/fases.ts` (o parecer entra no ciclo de até 2 rodadas de correção), `src/projects/orquestracao.ts` (escalada ao chefe).
- **Custo esperado**: zero token para o cálculo; o custo vem só das rodadas de correção que ele dispara.
- **Como medir**: contar quebras pegas antes do usuário (falhas de typecheck/teste introduzidas e corrigidas na própria rodada), retrabalho depois da entrega e custo por tarefa, em A/B. Atenção à lição v19 (verificador final dobrou o custo sem discriminar): este é determinístico e só reprova com evidência `arquivo:linha`, mas mesmo assim precisa de A/B.

### 8.4 Níveis de verificação (decisão 2 do dono) com o mapa como peça barata

Proposta de conteúdo de cada nível, sempre perguntado pelo agente:

| Etapa | Econômica | Equilibrada | Forte |
|---|---|---|---|
| Atualizar mapa e guarda de encolhimento | sim | sim | sim |
| `afetados` determinístico + typecheck dos arquivos afetados | sim | sim | sim |
| Testes | só os ligados aos afetados | afetados + suíte da bancada | suíte inteira |
| Conflito entre bancadas (seção 8.5) | só aviso | escala ao chefe antes de rodar em paralelo | serializa automaticamente bancadas que caem na mesma área |
| Verificador LLM | só se um determinístico falhar | verificador da bancada recebe o **subgrafo afetado** (não arquivos inteiros) | verificador de outro provedor recebe o subgrafo e lê os chamadores afetados |
| Duplicação (bypass) e código órfão (seção 8.6) | não | relatório no fim da fase | bloqueia a entrega até justificar ou remover |
| Relatório de diff do mapa ao usuário | não | resumo de uma linha | lista de símbolos novos, removidos e assinaturas mudadas |

- **Onde e quando perguntar**: o chefe pergunta **uma vez** ao criar o projeto (ou na primeira bancada), com as três opções e uma recomendação baseada no tipo de projeto; grava em `projeto.verificacao`. Cada bancada pode ter recomendação própria em `bancada.yaml` (por exemplo a front-end já usa verificador de design de outro provedor), mas **quem decide é o usuário**: o chefe só pergunta de novo por bancada se a recomendação dela diferir do nível do projeto. Mudança a qualquer momento pelo chat. Arquivos: `src/projects/chefe.ts`, `src/projects/manager.ts`, `src/workbench/bancada.ts` (campo opcional `verificacaoRecomendada`), `src/core/loop/verifier.ts` (o `maxCost` do funil passa a vir do nível).
- **Custo**: a econômica é quase só CPU; a forte multiplica turnos do verificador. Medir custo e defeitos pegos por nível em `metricas_execucoes`.

### 8.5 Conflito entre bancadas antes de rodar em paralelo (prioridade média)

- **Forma**: análogo a `graphify prs --conflicts` (PRs na mesma comunidade = risco de ordem de merge). Antes de iniciar duas bancadas ao mesmo tempo, o chefe compara (a) a interseção dos `gravarEm` e (b) os módulos do mapa que cada tarefa deve tocar (pelos arquivos citados no plano). Se cair no mesmo módulo, serializa ou avisa conforme o nível.
- **Módulos**: no Armes, agrupar por pasta + componentes conexos de imports é suficiente; Leiden não é necessário para apps de centenas de arquivos **[inferência]**.
- **Arquivos**: `src/projects/orquestracao.ts`, `src/projects/manager.ts`.
- **Custo**: zero token. **Medir**: conflitos de escrita e reversões por snapshot antes e depois.

### 8.6 Relatório do mapa como sensor de AI slop estrutural (prioridade média)

- **Forma**: `src/mapa/relatorio.ts` gera, no fim de cada fase de implementação, um bloco curto (para o chefe e para o verificador) com:
  - **Símbolos órfãos novos** (exportados e nunca importados ou chamados, exceto pontos de entrada e testes): indício de código gerado e esquecido. Equivale à seção Knowledge Gaps.
  - **Duplicação por bypass**: função nova cujo corpo repete o literal característico de um hub existente sem chamá-lo (query.md:174), ou rótulos quase iguais (o pipeline de dedup do graphify, só a parte determinística: normalização, filtro de entropia, Jaro-Winkler).
  - **Ciclos de import novos** (`find_import_cycles`).
  - **Hubs** (os nós mais conectados), para o plano registrar as abstrações centrais.
- **Arquivos**: `src/mapa/relatorio.ts`; consumo em `src/projects/fases.ts` (parecer do verificador) e no plano (`plano/<bancada>.md`, seção de arquitetura gerada).
- **Custo**: zero token para gerar; algumas centenas de tokens quando entra no contexto do verificador. **Medir**: quantos itens o usuário ou o verificador aceitam como reais (precisão do sensor) antes de transformar qualquer item em bloqueio.

### 8.7 Esboço com resumo determinístico do arquivo (prioridade média)

- **Forma**: `mapa esboco <arquivo>` devolve os símbolos com linhas **e** uma frase de propósito tirada do comentário de topo e dos exports (RFC docs/node-summaries-rfc.md, opção de sidecar). O código do Armes e o que as bancadas geram tendem a ter cabeçalhos ricos, então a frase sai de graça.
- **Arquivos**: `src/mapa/consultar.ts`. **Custo**: zero token. **Medir**: leituras de arquivo inteiro evitadas por execução.

### 8.8 Disciplina de leitura e cobertura para agentes que "conferem" (prioridade média)

- **Forma**: o verificador e o designer do Armes afirmam ter conferido artefatos. Copiar a ideia da etapa B3.5: o harness cruza o que o agente diz ter verificado com o **log de ferramentas** (arquivos efetivamente lidos e até que linha). Afirmação sobre arquivo não lido, ou lido pela metade num arquivo longo, vira item de correção. A saída cortada em 30 mil caracteres do Armes (armes/src/agent/profile.ts:24) deve avisar explicitamente no resultado da ferramenta quando cortar, porque o graphify sofreu com o Read que corta sem avisar.
- **Arquivos**: `src/projects/fases.ts` (`lerParecer`), `src/core/tool-events.ts` (fonte do log), `src/agent/tools.ts` (aviso de corte, se ainda não houver).
- **Custo**: zero token. **Medir**: pareceres com afirmação sem leitura correspondente.

### 8.9 Suposições visíveis com nível de confiança (decisão 3 do dono)

- **Forma**: as decisões técnicas menores que o agente toma sozinho são registradas como suposições com a mesma gramática de confiança do graphify: `EXTRACTED` (veio do usuário ou do plano), `INFERRED` (decidi com base em X, com nota discreta), `AMBIGUOUS` (vai para a lista de revisão do usuário). A rubrica discreta evita o colapso em "tudo 0,85" que o graphify observou (extraction-spec.md:76-79). As perguntas na descoberta continuam só para o que muda o produto, uma por vez, com opções e recomendação.
- **Arquivos**: modelo do plano (`bancadas/*/modelo-plano.md`), ferramenta `perguntar`/`concluir_fase` em `src/projects/fases.ts`.
- **Custo**: tokens marginais. **Medir**: suposições revertidas pelo usuário (sinal de que deveriam ter sido perguntas).

### 8.10 Memória de trabalho com desfecho, decaimento e corroboração (para casar com a análise do claude-mem)

- **Forma**: ao fim de cada execução, registrar consultas e fontes com desfecho `util` / `beco_sem_saida` / `corrigido`; agregar deterministicamente em "fontes preferidas" (só com 2 ou mais confirmações), "becos sem saída" e "correções", com meia-vida (30 dias no graphify). Guardar em sidecar, separado do mapa (graphify/reflect.py:40-44). Entra no início da próxima execução da bancada, como o plano já entra hoje.
- **Arquivos**: o módulo de memória que a decisão 1 já prevê (por exemplo `src/memoria/`), lendo `src/mapa/` para descartar nós que sumiram.
- **Custo**: zero token para agregar; algumas centenas para injetar no início (fora do prefixo estável, ou no prefixo se for fixo por execução). **Medir**: repetição de becos sem saída entre execuções.

### 8.11 Proteção de continuidade do plano (guarda de encolhimento aplicada ao plano)

- **Forma**: o plano é a memória entre execuções. Aplicar a mesma guarda que o graphify aplica ao grafo: se uma execução remove seções aprovadas ou reduz muito o plano sem decisão registrada, o harness recusa a gravação ou pede confirmação ao usuário.
- **Arquivos**: onde o plano é gravado (`src/projects/fases.ts` / `src/projects/files.ts`). **Custo**: zero. **Medir**: regressões de plano detectadas.

### 8.12 O que NÃO trazer, e por quê

- **Rodar graphify (Python) ou o servidor MCP dele**: proibido pela decisão 1; além disso exige Python 3.11+ e uv no Windows do usuário.
- **Extração semântica por LLM de docs e do plano**: cara (o próprio graphify fala em minutos e dezenas de milhares de tokens), e os documentos do Armes (plano, guias) são pequenos e estruturados; o próprio graphify mede cerca de 1x de economia em corpus pequeno (docs/how-it-works.md:63-65).
- **Leiden/Louvain, HTML interativo, Obsidian, Neo4j/FalkorDB, transcrição de vídeo, ingestão de URL**: peso de dependência e manutenção desproporcional para apps de centenas de arquivos. Pasta + componentes conexos bastam **[inferência]**; diagramas o Armes já tem.
- **Modo estrito que nega leitura**: risco de travar o agente; o próprio graphify limita a uma negação por sessão e nunca com grafo velho. No Armes, o caminho medido é melhorar o ambiente e as descrições das ferramentas.
- **Lembrete em toda chamada de ferramenta** e **relatório do mapa no prompt a cada turno**: o graphify mediu que o lembrete constante custava mais do que economizava, e o Armes mediu que injetar informação por turno quebra o cache (2,8x o custo).
- **Usar o "71,5x" como justificativa**: o método compara com ler o corpus inteiro e não mede qualidade (seção 7.1).
- **Gravar perguntas e respostas dentro do grafo**: mistura experiência com estrutura; o próprio graphify recuou para sidecar.
- **Sugestão de produto pago dentro do prompt** (SKILL.md:817-826) e a mensagem de patrocínio no fim (SKILL.md:734): ruído e conflito de interesse.
- **Skill monolítica de 836 linhas com blocos Python colados**: no Armes a lógica vai para código TS e o agente recebe só ferramentas com descrições boas.

## 9. Riscos e antipadrões

- **Mapa velho guiando errado**: mitigar com atualização ao fim de cada execução, hash por arquivo e um aviso factual "mapa pode estar desatualizado para este arquivo" quando o mtime for mais novo (o graphify suaviza o lembrete nesse caso).
- **Falsa sensação de cobertura**: arestas de chamada sub-reportam (o próprio autor mediu); `afetados` vazio **não** prova que nada depende. Sempre cruzar com busca textual e dizer isso na descrição da ferramenta.
- **Lista vazia indistinguível de erro**: o graphify teve esse bug com caminhos (graphify/affected.py:91-99). No Armes, toda consulta devolve explicitamente "não encontrado" ou "ambíguo", nunca silêncio.
- **Arestas inventadas por heurística agressiva**: manter a regra de preferir não ligar; arestas de casamento HTTP são `INFERRED` com nota e nunca bloqueiam sozinhas.
- **Quebra do cache de prefixo**: adicionar a ferramenta uma vez, em posição fixa; não variar descrição por projeto; resumo do mapa, se houver, fora do prefixo estável ou fixo por execução.
- **Custo de verificação crescente**: o verificador de impacto pode disparar rodadas de correção em cascata. Limitar ao teto de rodadas já existente (2) e medir.
- **Dependência pesada no pacote**: mover `typescript` para dependência de execução aumenta o instalador; avaliar web-tree-sitter (não verificado) ou um extrator mínimo.
- **Instruções em tom de ordem dentro de resultado de ferramenta**: tratadas como injeção pelo modelo (graphify/cli.py:30-33). Escrever fatos.
- **Conteúdo importado**: se algum dia o Armes importar texto de regras do graphify como técnica, vale a política de execução zero; nenhum script ou hook deles deve rodar.
- **Inconsistências internas do graphify a não herdar**: três versões de como as comunidades ganham nome (README.md:136 vs SKILL.md:570 vs README.md:560); spec de extração falando de código que nunca chega a ela (extraction-spec.md:38, 41); skill dizendo que nenhuma chave além do Gemini é lida (SKILL.md:171) enquanto o CLI headless lê várias (README.md:559). Escolher uma fonte de verdade por comportamento.

## 10. Licença e cuidados para adaptar

- **Licença**: Apache-2.0 (LICENSE; `license = "Apache-2.0"` em pyproject.toml:10), com partes antigas também sob MIT, texto em LICENSE-MIT; NOTICE: "Copyright 2026 Safi Shamsi and the Graphify contributors".
- **Reimplementar conceitos** (grafo, confiança, travessia reversa, cobertura, guarda de encolhimento, orçamento de lembretes) não exige atribuição: ideias não são protegidas. **Copiar código ou textos** (por exemplo a spec de extração, os textos de lembrete, trechos de `affected.py`) exige manter o aviso de licença Apache-2.0 e o NOTICE, e marcar as mudanças.
- **Marca**: "graphify" e o logo são marcas da Graphify Labs (README.md:629); não usar o nome em recursos do Armes. Chamar de "mapa do código".
- **Execução zero**: o clone é conteúdo de terceiros; nada de rodar `uvx graphify hook-guard`, hooks git ou scripts dele. O `hooks/hooks.json` fixa uma versão via `uvx --from graphifyy[...]==0.9.130`, ou seja, baixaria e executaria um pacote do PyPI a cada chamada de ferramenta: exatamente o que o Armes não deve fazer.
- **Privacidade**: o graphify registra todas as consultas em `~/.cache` por padrão (README.md:562). No Armes, o log de consultas ao mapa fica dentro do projeto/SQLite do núcleo, sem conteúdo de código, só métricas.
