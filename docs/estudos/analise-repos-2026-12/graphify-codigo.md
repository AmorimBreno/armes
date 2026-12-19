# graphify (código) — análise para uma reimplementação nativa em TypeScript no Armes

Escopo: o CÓDIGO do graphify (`graphify/*.py`, `graphify/extractors/`, `graphify/exporters/`, `pyproject.toml`), lido no clone em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/graphify` (versão `0.9.130`, `pyproject.toml:7`). Nada foi executado. Caminhos citados como `arquivo:linha` são relativos à raiz do clone, salvo quando começam com `src/` ou `tecnicas/` (Armes). Inferências estão marcadas como **[inferência]**.

Decisão do dono que orienta tudo: o Armes NÃO roda o graphify. O que segue serve para decidir **o que reimplementar em TypeScript, em que ordem e o que descartar**.

---

## 1. Objetivo e público do repositório (no escopo)

- O graphify transforma uma pasta (código, docs, papers, imagens, vídeo) num grafo consultável. O pacote se descreve como skill para vários assistentes de código (Claude Code, Codex, Cursor, Gemini CLI etc.), `pyproject.toml:8`. A arquitetura declara que a skill orquestra uma biblioteca Python que também roda sozinha (`ARCHITECTURE.md`, seção inicial).
- Público: quem usa agente de código em repositório médio/grande e quer (a) respostas estruturais baratas ("onde está definido", "quem chama", "o que quebra se eu mudar") e (b) uma visão de arquitetura (comunidades, nós centrais, conexões surpreendentes).
- No meu escopo, o núcleo útil para o Armes é a parte **determinística de código**: varredura → extração por AST → resolução entre arquivos → grafo → consultas curtas (`terse`), impacto (`affected`), cache por hash e atualização incremental. A parte semântica (LLM sobre docs/imagens), a visualização HTML, wiki, Obsidian, Neo4j e integração com PRs do GitHub são periféricas para o objetivo do Armes.

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

### 2.1 Pipeline

`ARCHITECTURE.md` define a cadeia `detect() → extract() → build() → cluster() → analyze → report.generate() → export.to_*()`, com os estágios trocando dicts simples e grafos NetworkX. Mapa de módulos (todos conferidos):

| Módulo | Papel | Determinístico? |
|---|---|---|
| `detect.py` (3554 linhas) | Varre a pasta, classifica arquivos (código/doc/paper/imagem/vídeo), aplica `.gitignore`/`.graphifyignore`, pula segredos (`detect.py:143` `_SENSITIVE_PATTERNS`, `detect.py:297` `_is_sensitive`), conta palavras | Sim |
| `extract.py` (15 738) + `extractors/engine.py` (16 100) + `extractors/resolution.py` (6 404) + ~40 extratores | Extração estrutural por AST e resolução entre arquivos | Sim (`extract.py:1`: a docstring diz que a extração estrutural é determinística) |
| `build.py` (3 792) | Monta o grafo NetworkX, deduplica em três camadas (comentário em `build.py:1-25`) | Sim |
| `cluster.py` + `_louvain.py` | Comunidades: Leiden (graspologic, opcional) ou Louvain; divide comunidades com mais de 25% do grafo (`cluster.py:452-453`); coesão = arestas internas / máximo possível (`cluster.py:756`) | Sim (semente fixa; `_louvain.py:1-20` replica o networkx passo a passo para ser byte-idêntico) |
| `analyze.py` | God nodes (`analyze.py:123`), conexões surpreendentes (`:164`), perguntas sugeridas (`:715`), diff de grafos (`:869`), ciclos de import (`:987`) | Sim |
| `report.py` | Gera `GRAPH_REPORT.md` (`report.py:144`) | Sim, exceto os nomes das comunidades |
| `dedup.py` (1 859) | Funde entidades quase idênticas: normalização → entropia → MinHash/LSH → Jaro-Winkler → reforço por comunidade → union-find (`dedup.py:1-3`) | Sim, com desempate opcional por LLM (`dedup.py:1729`) |
| `cache.py` (2 732) | Cache por hash de conteúdo, índice de `stat`, namespaces por versão/gramática/prompt | Sim |
| `terse.py` | Consultas `file:line` baratas (`def`, `callers`, `callees`, `chain`, `importers`, `tests`, `outline`) | Sim |
| `affected.py` | Travessia reversa (impacto de mudança) | Sim |
| `serve.py` (4 450) | Servidor MCP (stdio/HTTP) com 13 ferramentas e 6 recursos | Sim (lê o grafo) |
| `watch.py` (4 929) | Observa a pasta e reconstrói; atualização incremental AST-only | Sim |
| `llm.py` (4 204) | Chamadas a provedores para extração semântica de docs/imagens | **Não** |
| `reflect.py` + `ingest.save_query_result` | "Memória de trabalho": respostas salvas viram docs; reflexão agrega sinais útil/beco/corrigido | Sim |
| `querylog.py` | Log JSONL de consultas, desligado por padrão (`querylog.py`, comentário sobre opt-in #1797) | Sim |
| `global_graph.py` | Grafo global em `~/.graphify/` juntando repositórios | Sim |
| `security.py` | Validação de URL (SSRF), teto de tamanho do grafo (512 MiB, `security.py:32`), redação de segredos (`:439`), saneamento de rótulos (`:451`) | Sim |
| `validate.py` | Esquema mínimo do JSON de extração (`validate.py:4-7`) | Sim |
| `hooks.py` + `cli.py:_run_hook_guard` | Hooks git (post-commit/checkout) e hook PreToolUse que "empurra" o agente a usar o grafo | Sim |

### 2.2 Ciclo de vida e gatilhos

1. **Construção** (`/graphify .` pela skill, `graphify-out/` como saída): a skill (`graphify/skill.md`, 836 linhas) roda os passos 0-5. Código vai para a extração AST (Parte A, `skill.md:184`); docs/papers/imagens vão para subagentes LLM em paralelo (Parte B, `skill.md:214`); funde (Parte C, `skill.md:433`); constrói, agrupa, analisa (`skill.md:479`); roda um **health check** só-leitura (`skill.md:543`); e o próprio agente nomeia as comunidades (`skill.md:570`).
2. **Atualização**: `graphify update .` (AST-only, sem LLM), disparada por hook git post-commit/post-checkout (`hooks.py`), pelo `watch` (debounce 3 s, `ARCHITECTURE.md` tabela) ou manualmente. O incremental deriva o conjunto mudado do manifesto de hashes (`watch.py:3126` `_rebuild_code`, docstring sobre `incremental`).
3. **Consulta**: CLI (`graphify query/path/explain/affected/def/callers/...`), MCP (`serve.py:3424-3620`) ou leitura do `GRAPH_REPORT.md`.
4. **Empurrão ao agente**: blocos "sempre ativos" instalados em `CLAUDE.md`/`AGENTS.md` etc. (`graphify/always_on/*.md`) mandam consultar o grafo antes de grep/leitura; um hook PreToolUse (`cli.py:1690`) injeta lembretes em Read/Grep/Bash, com orçamento por sessão (`cli.py:1299`).

## 3. Inventário do escopo

### 3.1 Linguagens e como são extraídas

**Mecanismo**: tree-sitter (runtime `tree-sitter>=0.25,<0.26` e ~25 gramáticas obrigatórias, `pyproject.toml:17-55`; outras como extras: SQL, Pascal, DM, HCL, OCaml, Common Lisp, VB.NET, R/Erlang via language-pack, Solidity, `pyproject.toml:95-140`). O despacho é por extensão em `_DISPATCH` (`extract.py:12526`), com desvios por nome de arquivo (configs MCP, manifests de pacote, temas Shopify) e por "farejo" de conteúdo (`.h` C/C++/ObjC, `.m` ObjC vs MATLAB, shebang para arquivos sem extensão) em `_get_extractor` (`extract.py:12792`).

Extensões despachadas (conferidas no `_DISPATCH`): Python, JS/JSX/MJS/CJS, TS/TSX/MTS/CTS, Go, Rust, R, Solidity, Java, Groovy/Gradle, C/C++/CUDA/Metal, Ruby, C#, COBOL, Liquid, CSS, VB.NET, Kotlin, Scala, PHP, Swift, Lua/Luau, Zig, PowerShell, Elixir, Erlang, ObjC, Julia, Fortran, Vue, Svelte, Astro, EJS, Dart, OCaml, Common Lisp, Verilog/SystemVerilog, SQL, Markdown/MDX/QMD, Pascal/Delphi/Lazarus. Mais XAML, csproj/sln/slnx, Razor/Blade, Terraform, Bash, JSON/YAML (extratores próprios em `extractors/`).

**Não são consultas `.scm` por linguagem.** O padrão é um **caminhador genérico de AST dirigido por configuração**: `LanguageConfig` (`extractors/models.py:15-55`) lista, por linguagem, os tipos de nó de classe, função, import, chamada, o campo do nome, do corpo, do callee, os nós de acesso a membro e as fronteiras de função. Exemplo TS: `_TS_CONFIG` (`extract.py:1580`) trata `class_declaration`, `abstract_class_declaration`, `interface_declaration`, `enum_declaration`, `type_alias_declaration` como "classes" e usa o handler de import JS. TSX usa a gramática `language_tsx` e conta `<Comp />` como chamada (`extract.py:1611`). O motor é `_extract_generic` (`extractors/engine.py:9747`), que emite nós com `add_node` (`engine.py:10034`) e arestas com `add_edge` (`engine.py:10066`). Consultas tree-sitter (`Query/QueryCursor`) aparecem só como otimização pontual (9 usos, ex. `extractors/resolution.py:3562`, captura de imports/definições Python em C).

Em cima do caminhador há uma montanha de casos especiais por linguagem: normalizações de fonte antes do parse (C++/CLI, macros de export, `#if` de C#, tipos em tags de template TS), mais de 20 resolvedores de chamadas de membro (`extract.py:7294` `_resolve_typescript_member_calls`, `:8129` C#, `:9167` Java, `:10665` Go...), despacho de interface por linguagem (`csharp_dispatch.py`, `go_dispatch.py`, `java_dispatch.py`...). O `_AST_CACHE_SCHEMA = 67` (`cache.py:44`) e os números de issue acima de #6000 nos comentários mostram o volume de correções.

**Pós-passes de "racional"**: comentários `# NOTE:`, `# WHY:`, `# HACK:`, `# TODO:`... viram nós `rationale` (`extract.py:1966`, `:2010` para Python; `:2737` e `:2753` para JS/TS), e tokens `ADR-NNN`/`RFC NNN` em comentários viram nós de referência (`extract.py:2747`). Segredos são redigidos antes de virar rótulo (`security.py:439`).

### 3.2 Determinístico vs LLM (e quanto custa)

| Parte | LLM? | Detalhe |
|---|---|---|
| Código (AST, resolução, build, cluster, análise, terse, affected, query, update, watch, reflect) | Não | Grafo de código custa zero crédito de LLM; a skill diz que corpus só de código pula a Parte B inteira (`skill.md:169-175`) |
| Docs/papers/imagens/transcrições | Sim | Subagentes do agente hospedeiro (lotes de 20-25 arquivos, até ~6000 linhas, `skill.md:222-227`) ou backend direto (`llm.py`: Gemini, Claude API, `claude -p`, OpenAI-compatível, Bedrock, Ollama). Cada arquivo é cortado em 20 000 caracteres (`llm.py:34`) e embrulhado como dado não confiável (`llm.py:672`) |
| Nomes das comunidades | Sim | Na skill, o próprio agente escreve 2-5 palavras por comunidade (`skill.md:570`); na CLI, lote de 100 comunidades por chamada, com fallback para o nome do hub (`README.md:446`, `cluster.py:458` `label_communities_by_hub`) |
| Dedup | Opcional | `--dedup-llm` só para pares com similaridade entre 75 e 92 (`dedup.py:1729-1740`) |
| Modo `deep` | Sim | Acrescenta arestas INFERRED arquiteturais (`llm.py:600`) |

Custo: o grafo de código é grátis; a extração semântica é registrada em `graphify-out/cost.json` (`cli.py:1055`) e aparece no relatório ("Token cost"). Não há número fixo de custo para código porque não há chamada. Nos benchmarks, a ingestão de memória LOCOMO custou ~US$1,40 e a consulta de código com um agente Opus custou ~140 mil tokens por pergunta (`BENCHMARKS.md`, seção de código).

### 3.3 Formato do `graph.json`

Formato node-link do NetworkX, escrito por `export.to_json` (`export.py:386`). Conferido no exemplo `worked/httpx/graph.json`: chaves de topo `directed`, `multigraph`, `graph`, `nodes`, `links` (mais `hyperedges` quando houver).

- **Nó**: `id`, `label`, `file_type` (`code|document|paper|image|rationale|concept`, `validate.py:4`), `source_file` (relativo à raiz), `source_location` (`"L17"`), opcionais `type`, `metadata` (namespace, `scope_chain`, aridade, assinatura), e, após o cluster, `community`, `community_name`, `norm_label` (`export.py:508-513`). Campos obrigatórios: `id,label,file_type,source_file` (`validate.py:6`).
- **Aresta**: `source`, `target`, `relation`, `confidence` (`EXTRACTED|INFERRED|AMBIGUOUS`), `confidence_score` (padrão por confiança se ausente, `export.py:523-526`), `source_file`, `source_location` (a LINHA DO USO, não da definição), `weight`, opcionais `context` e `metadata`. Obrigatórios: `source,target,relation,confidence,source_file` (`validate.py:7`).
- **Relações** vistas no código: `contains`, `method`, `defines`, `imports`, `imports_from`, `re_exports`, `dynamic_import`, `calls`, `indirect_call`, `references`, `uses`, `inherits`, `extends`, `implements`, `mixes_in`, `embeds`, `requires` (`affected.py:14-41`, `extract.py:856`). No exemplo httpx: 330 arestas, 53% EXTRACTED e 47% INFERRED.
- **IDs**: `make_id` junta partes com `_` e normaliza (`ids.py:221`); o prefixo é o caminho inteiro sem extensão (`ids.py:231`, ex. `docs/v1/api/README.md` vira `docs_v1_api_readme`). Esse esquema é com perdas (`/`, `.`, maiúsculas somem) e gerou uma família inteira de correções de colisão e desambiguação (`dedup.py:745` `_disambiguate_defining_collisions`, `:811`, `:984`; `extract.py` "id-remap"). **Lição para o Armes: usar IDs sem perdas** (ver §8).
- **Escrita defensiva**: ordena chaves e listas para saída estável (`export.py:534-545`), e **recusa sobrescrever** um grafo existente se o novo tiver menos nós sem explicação (`export.py:484-496`) ou se nós semânticos salvos sumirem (`export.py:462-473`).

### 3.4 `affected` — impacto de mudança

`affected.py`:
1. **Resolução da semente** (`resolve_seed`, `affected.py:208`): id exato → formas qualificadas `caminho::Símbolo` ou `pkg.mod.func` → rótulo exato único → nome sem `()` único → `source_file` exato (preferindo o nó-arquivo, `_prefer_file_node`) → substring única. Ambíguo ou ausente devolve `None`, com códigos de saída 3 (ambíguo) e 4 (não encontrado) e a lista de rivais (`resolve_seed_outcome`, `affected.py:484`). Nunca chuta entre empatados.
2. **Membros entram como sementes**: se a semente é classe/arquivo, todos os filhos via `method`/`contains` entram com profundidade 0 (`affected.py:383-410`).
3. **BFS reversa** sobre arestas de entrada cuja relação está em `DEFAULT_AFFECTED_RELATIONS` (`affected.py:14-41`, inclui `defines` para linguagens em que a única aresta ao símbolo vem do arquivo), até `depth` (padrão 2).
4. **Override**: se o nó é método de uma classe que herda, os métodos de mesmo nome dos supertipos entram como "pedras de passagem" (`_overridden_members`), filtrados por aridade/assinatura Java (`_overload_compatible`), porque uma chamada tipada no supertipo pode executar o override.
5. **Saída**: cada impacto cita o **local do uso** (arquivo e linhas da aresta percorrida), não a definição do nó (`AffectedHit.via_file/via_lines`, `format_affected` em `affected.py:505`).

O MCP expõe isso como a ferramenta `affected` (`serve.py:3458`). Em PRs, há uma versão grossa: arquivos mudados → nós e comunidades tocados (`prs.py:379` `compute_pr_impact`).

### 3.5 `terse` — consultas curtas

`terse.py:1-19`: a motivação declarada é que `query` devolve um subgrafo de ~1,6k a 3,9k tokens mesmo para pergunta pequena, enquanto uma busca estrutural cabe em dezenas de tokens. Os comandos imprimem uma resposta por linha no formato do `rg` (`arquivo:linha  rótulo`), sem JSON nem banners, e só leem o grafo.

- `def NOME`, `callers NOME [--depth N]`, `callees NOME`, `chain DE PARA`, `importers ARQUIVO`, `tests NOME` (chamadores em caminhos de teste, `terse.py:753`), `outline ARQUIVO` (símbolos do arquivo, `terse.py:789`).
- Ambiguidade falha fechada (códigos 3/4), com a lista dos candidatos.
- **Ponto importante medido por eles**: `callers` **sempre** cruza com `rg` (`terse.py:466-530`, `_run_rg` em `:345`), porque o grafo sub-reporta chamadas: o docstring registra um caso com 12 chamadas em 3 arquivos no grafo enquanto o `rg` achou chamadas em ~9 arquivos (`terse.py:13-18`). A saída final diz "rg agrees" ou lista as linhas que o grafo não tem. Ou seja: **o próprio autor não confia no grafo sozinho para "quem chama"**.

### 3.6 Cache por hash e incremental

- **Chave de conteúdo**: SHA-256 do conteúdo + caminho relativo como "sal" (`cache.py:594` `_content_digest`, `:600`, `:555` `_file_salt`). Markdown ignora o frontmatter no hash semântico (`cache.py:232`).
- **Atalho por `stat`**: índice `(size, mtime_ns)` evita reler arquivos (`cache.py:609` `file_hash`), com a guarda "racily clean" do git: só confia se a leitura ocorreu pelo menos uma granularidade de mtime depois da escrita (2 s por padrão, cobrindo NTFS/FAT/ext4) (`cache.py:285-330`).
- **Namespaces**: o cache AST mora em `cache/ast/v{versão}-s{schema}-g{gramáticas}` (`cache.py:1426-1470`), onde `g` é o hash das versões de todos os pacotes tree-sitter instalados (`cache.py:52`). Assim, atualizar extrator, esquema ou gramática invalida tudo sem confusão. O cache semântico não é versionado (refazer custa LLM), mas é separado por **impressão digital do prompt** (`cache.py:155` `prompt_fingerprint`, normalizando CRLF para não recobrar no Windows) e avisa quando reaproveita entradas de prompt desconhecido (`cache.py:1967-2050`).
- **Nunca cacheia resultado vazio** de arquivo extraível (pode ser falha transitória) (`extract.py:12932-12941`).
- **O ponto sutil do incremental**: o cache por arquivo guarda a extração daquele arquivo, mas a resolução de imports depende dos vizinhos. Por isso o `extract()` separa (1) extração por arquivo (cacheável) de (2) resolução entre arquivos (sempre refeita), aceitando `resolution_context_nodes/edges` dos arquivos não mudados como índice só-leitura (`extract.py:13227-13300`, docstring). E o `watch` re-extrai "parceiros" de cada arquivo mudado: colisões de id, importadores de arquivos apagados, importadores que um arquivo novo passa a satisfazer ou a sombrear, importadores de barrels (`watch.py:889` `_incremental_partners`). Um cache hit nesses parceiros "repetiria" a resolução antiga (`extract.py`, docstring de `refresh_paths`).
- **Robustez**: lock por repositório para hooks concorrentes (`watch.py:966`), estado de build e digest da varredura para pular rebuild quando nada mudou (`watch.py:2769`, `:2848`, `:2872`).

### 3.7 Dedup

Três camadas (`build.py:1-25`): dentro do arquivo (`seen_ids`), entre arquivos (`add_node` idempotente; semântico sobrescreve AST de propósito), e fusão da skill. Para entidades semânticas há o pipeline fuzzy (`dedup.py:1-3`, `:1134`): normalização Unicode, portão de entropia, MinHash/LSH para blocos, Jaro-Winkler para verificar, bônus se mesma comunidade, union-find. Muitos bloqueios explícitos para não fundir coisas diferentes: números diferentes (`v1` vs `v2`, `dedup.py:124`), rótulos curtos (`:104`), entidades de arquivos diferentes ancoradas no arquivo (`:237`). Dedup entre repositórios é proibido (`dedup.py:1160-1168`). **Para código vindo do AST com IDs sem perdas, o Armes não precisa de dedup fuzzy.**

### 3.8 MCP (`serve.py`)

- Ferramentas (`serve.py:3424-3620`): `query_graph` (pergunta em linguagem natural ou palavras-chave; BFS/DFS; `depth` 1-6; `token_budget` padrão 2000; filtro por contexto; `seeds` explícitas que nunca são chutadas), `affected`, `get_node`, `get_section` (texto de uma seção Markdown), `get_neighbors`, `get_community`, `god_nodes`, `graph_stats`, `shortest_path` (informa a confiança do elo mais fraco), `import_cycles`, `list_prs`, `get_pr_impact`, `triage_prs`. Todas aceitam `project_path` opcional (multi-projeto).
- Recursos: relatório, estatísticas, god nodes, surpresas, auditoria de confiança, perguntas (`serve.py:4031-4036`).
- **Ranking de `query`**: termos tokenizados (com segmentação chinesa opcional), IDF, índice de trigramas para candidatos, níveis exato/prefixo/substring, peso por caminho que rebaixa docs (`serve.py:889`, `:939`).
- **Orçamento de saída**: ~3 caracteres por token; a renderização põe as sementes primeiro, depois ordena por distância às sementes e agrupa por arquivo (`serve.py:1620`). Ao cortar, anuncia o corte **no topo e no fim**, com o orçamento necessário para ver tudo e uma dica para estreitar (`serve.py:1908` `_cut_lines_to_budget`).
- **Cache de contexto**: LRU de grafos por caminho, recarrega quando muda o arquivo e aquece o índice de trigramas antes de servir (`serve.py:142`).

### 3.9 Outros itens relevantes

- **Validação de extração** (`validate.py`): pega id não-string, `file_type` inválido, aresta para nó inexistente. **Health check** (`diagnostics.py:156`, usado em `skill.md:543`): arestas penduradas, extremidades ausentes, laços, arestas colapsadas. Nunca aborta, mas o aviso tem de aparecer no resumo final.
- **Avisos de perda silenciosa** no `extract()`: arquivo aceito que gerou zero nós (#1666), extensão de código sem extrator (#1689), dependência ausente (#1745), parse com erro de recuperação e a linha do erro (#2551), arquivo só com o nó-arquivo (#3946). Ficam em `extract.py`, logo após a fase 2, dentro de `extract()`. E esses arquivos **não** são marcados como atualizados no manifesto, para tentar de novo depois (#2543).
- **Âncora de evidência para LLM** (`llm.py:790` `_bind_node_evidence`): todo nó `code` produzido pelo LLM a partir de um doc precisa ter algum identificador do rótulo/id presente no texto lido; senão recebe `verification: unverified`, uma marca reversível que não apaga o nó. É uma defesa barata contra alucinação.
- **Injeção de prompt**: conteúdo envolto em `<untrusted_source path sha256>`, tokens de template de chat neutralizados com espaço de largura zero (`llm.py:647-685`) e regra explícita no prompt de sistema (`llm.py:555-575`).
- **Desempate de chamadas ambíguas** (`paths.py:483`): prefere não-teste quando quem chama não é teste (e vice-versa), depois proximidade de caminho; se sobrar mais de um, não cria aresta.
- **Memória de trabalho**: `save-result` grava pergunta, resposta, nós citados e desfecho (`useful|dead_end|corrected`) como Markdown com frontmatter em `graphify-out/memory/` (`ingest.py:322`, `cli.py:2736`). `reflect` agrega com decaimento (meia-vida de 30 dias) e exige 2 resultados distintos para "preferir" um nó (`reflect.py:51-52`), gerando `LESSONS.md` (`reflect.py:1-25`). Tudo sem LLM.
- **Hook de "empurrão"** (`cli.py:1690`, `:1299`): o lembrete era reinjetado em toda chamada Read/Grep e passou a ter teto de 5 por agente (o comentário diz que custava mais tokens que as consultas que pedia, #3435), sendo silenciado se houve consulta recente. Modo estrito opcional nega a primeira leitura crua.
- **Pi/OMP**: há uma extensão TypeScript (`graphify/pi/index.ts`, 190 linhas) só com built-ins do Node que traduz eventos de ferramenta do Pi para o hook. O Pi é da mesma família `@earendil-works` que o Armes usa (`package.json` do Armes: `@earendil-works/pi-ai`). Serve de referência de integração, não de extração.

## 4. Fluxo de desenvolvimento que ele impõe ou sugere (pontos de decisão humana)

1. Construir o grafo uma vez (`/graphify .`). Decisão humana: incluir docs/imagens (custa LLM) ou só código (grátis); modo `deep` ou não.
2. Instalar regras sempre-ativas e hooks (`graphify install`, `hook install`): o agente passa a consultar o grafo antes de grep/leitura (`always_on/claude-md.md`).
3. Durante o trabalho: perguntas estruturais por `terse`; perguntas amplas por `query`; impacto por `affected` antes de mudar; leitura de arquivo só nas linhas apontadas.
4. Depois de mudar código: `graphify update .` (ou hook post-commit) mantém o grafo atual, AST-only.
5. Revisão: `GRAPH_REPORT.md` (comunidades, god nodes, conexões surpreendentes, perguntas sugeridas e auditoria de arestas INFERRED/AMBIGUOUS); PRs com raio de impacto (`list_prs`, `triage_prs`).
6. Memória: o humano (ou o agente) marca respostas como úteis/beco sem saída/corrigidas; `reflect` gera lições para a próxima sessão.

Decisões humanas explícitas: escopo do corpus, aceitar `--force` quando o grafo encolhe (o graphify recusa por padrão, `export.py:484`), resolver ambiguidades (o sistema lista rivais em vez de escolher), nomes de comunidades (o agente propõe), sinais de desfecho na memória.

## 5. Economia e eficiência

- **Zero LLM para código** é o maior ganho econômico e é real: tudo em §3.2 é determinístico.
- **Respostas no tamanho da pergunta**: `terse` (dezenas de tokens) vs `query` (orçamento de 2000 tokens padrão) vs relatório inteiro. As regras sempre-ativas mandam ler o relatório só para revisão ampla.
- **Orçamento rígido com corte anunciado**: corta em limite de linha, avisa no topo e no fim e informa o orçamento para ver tudo (`serve.py:1908`).
- **Progressive disclosure da skill**: o `SKILL.md` instalado é enxuto, com referências por tema em `skills/<host>/references/*.md` (comentário em `pyproject.toml`, seção package-data).
- **Cache**: hash + `stat` + namespaces (§3.6); paralelismo por processo acima de 20 arquivos não cacheados, um worker por 500 kB de fonte (`extract.py:12999-13030`, `:13210`).
- **Custo do próprio empurrão**: eles mediram que o lembrete repetido gastava mais que as consultas e puseram teto (§3.9). Isso conversa com a lição do Armes de que texto repetido no prompt não paga.
- **O que mediram**: `benchmark.py` estima tokens do corpus inteiro contra tokens da resposta de `query_graph` para 5 perguntas genéricas (`benchmark.py:1-50`), ou seja, compara com "despejar o repositório", não com um agente que lê seletivamente. Em `BENCHMARKS.md`: ~140 mil tokens por pergunta na suíte de código e a afirmação de que encher o contexto com o repositório custa ~20x mais.
- **Limites duros**: arquivo para LLM cortado em 20 000 caracteres (`llm.py:34`); JSON do LLM com teto de 10 MB (`llm.py:1089`); grafo com teto de 512 MiB antes do parse (`security.py:32`); rótulo com 256 caracteres (`security.py:406`); metadados limitados (`security.py:~470`).

## 6. Qualidade e verificação

- **Confiança por aresta** (`EXTRACTED/INFERRED/AMBIGUOUS` + `confidence_score`) em todo o grafo; o relatório mostra a proporção e lista as arestas inferidas para auditoria ("estas 12 relações inferidas estão certas?", visto em `worked/httpx/GRAPH_REPORT.md`). `shortest_path` informa a confiança do elo mais fraco.
- **Prefere nenhuma aresta a uma aresta errada**: desambiguação conservadora (`paths.py:483`), aresta de chamada só quando o candidato é único, "chamadas estacionadas" quando não resolve (`extract.py:6390-6410`, até 64 por nó), BENCHMARKS registra que o resolvedor prefere não criar aresta.
- **Falha fechada em ambiguidade** nas consultas (códigos 3/4 com rivais) em vez de chutar.
- **Cruzamento com `rg`** para chamadores (§3.5), admitindo publicamente a sub-cobertura do grafo.
- **Guardas contra perda silenciosa**: avisos de arquivo vazio/sem extrator/sem dependência/erro de parse; não marca como atualizado o que falhou; não cacheia vazio; recusa sobrescrever grafo menor; health check.
- **Evidência para saída de LLM**: `_bind_node_evidence` (§3.9).
- **Determinismo verificável**: ordenação estável na exportação; Louvain idêntico ao networkx; leitura de fonte com fallback fixo de codificação, nunca o locale da máquina (`extractors/base.py:153-156`); `tests/test_architecture_doc.py` importa todo símbolo citado no ARCHITECTURE para a doc não divergir do código (`ARCHITECTURE.md`).
- **Contra AI slop**: não se aplica no sentido de texto; aqui o equivalente é ruído no grafo. Eles filtram builtins e nomes de mock dos god nodes (`analyze.py:~20-50`), tipos de `java.lang` das referências (comentário em `extract.py:~870`), e marcam stubs de referência.

## 7. Evidências de efeito e limitações

| Evidência | O que diz | Limitação |
|---|---|---|
| `BENCHMARKS.md`, suíte de código ERPNext | Um agente com uma ferramenta do graphify subiu a cobertura de fatos-chave de 70,8% para 82,0% | **n = 6 perguntas**, harness próprio, juiz LLM (Kimi), ~140 mil tokens por pergunta; não compara custo com o baseline grep/read na mesma tabela |
| Precisão de arestas INFERRED (FastAPI) | 12 de 12 arestas inferidas entre arquivos de produção corretas | Checagem manual pontual e datada, 12 arestas; admite que em `tests/` as chamadas inferidas são mais ruidosas |
| LOCOMO / LongMemEval | Melhor recall@10 e boa acurácia por dólar em memória conversacional | Fora do escopo de código; mesmo autor rodou os concorrentes como adaptadores |
| `terse.py:13-18` | O grafo sub-reporta chamadores (12 sítios em 3 arquivos contra ~9 arquivos no `rg`) | É evidência **contra** confiar só no grafo; virou cruzamento obrigatório |
| `cli.py:1299-1320` | Lembretes repetidos custavam mais tokens que as consultas | Medição citada em comentário, sem número publicado |
| `worked/httpx/review.md` | "Avaliação" do pipeline | O cabeçalho diz que foi simulação analítica por LLM sem executar Bash: **não é evidência** |
| `benchmark.py` | Redução de tokens vs corpus inteiro | Baseline irrealista (nenhum agente lê o repositório inteiro) |

Conclusão: há evidência de que **consultas estruturais determinísticas ajudam** e de que **o grafo sozinho erra por omissão**. Não há evidência publicada de redução de custo contra um agente que já lê de forma seletiva, que é a comparação que interessa ao Armes. O Armes precisa medir isso no próprio bench.

## 8. O que trazer para o Armes (forma concreta, arquivo, custo, medição)

### 8.0 Contexto do Armes que condiciona o desenho (conferido)

- Ferramentas do agente: `read_file`, `write_file`, `edit_file`, `list_dir`, `bash` em ordem canônica "crítica para reaproveitar o prefixo de cache" (`src/agent/profile.ts`, comentário de `profileTools`); descrições ricas em `RICH` (mesmo arquivo); execução em `src/agent/tools.ts` (`run`, switch por nome); permissões em `src/agent/permissions.ts` (`decideTool`, que nega nome de ferramenta fora da política).
- `.armes/` dentro do projeto já é pasta protegida contra o agente (`src/agent/permissions.ts:359-368`). É o lugar natural para o mapa.
- SQLite nativo já em uso (`node:sqlite` em `src/agent/permissions.ts:3`, `src/core/store.ts:3`, `src/core/banco.ts:23`).
- `typescript ^5.9.0` está só em `devDependencies` (`package.json` do Armes). Para usar a API do compilador em runtime precisa ir para `dependencies` (aumenta o pacote do Electron; tamanho exato não conferido, **[inferência]** na casa de dezenas de MB descompactado).
- Verificadores com custo declarado `free|cheap|medium|expensive` e funil do mais barato ao mais caro (`src/core/loop/verifier.ts`). Encaixa direto com os três níveis de verificação.
- Memória do projeto no prefixo estável: bloco `<memoria_projeto>` com teto de 12 000 caracteres (`src/workbench/project-context.ts`, `DEFAULT_MAX_CHARS`).
- Técnicas versionadas com `tipo`, `versao`, `ativa`, `escopo`, `ferramentas` (`tecnicas/ferramentas-ricas/tecnica.yaml`).
- Snapshots git por execução de bancada com `diffSnapshot` (`src/workbench/git-snapshot.ts:339`): entrega a lista de arquivos mudados para a análise de impacto.

### 8.1 Desenho do mínimo viável em TypeScript

Módulo novo `src/mapa/` no núcleo Node (roda no processo do núcleo, não no renderer do Electron):

```
src/mapa/
  varredura.ts      # lista arquivos (git ls-files quando houver git; senão walk), ignora, pula segredos, hash
  hash.ts           # sha256(conteúdo) + atalho stat com guarda "racily clean"
  extrator-ts.ts    # TS/JS via API do compilador (ts.createSourceFile, só sintaxe)
  resolucao.ts      # imports -> arquivo (ts.resolveModuleName + tsconfig), nome importado -> símbolo exportado, chamadas
  armazenamento.ts  # SQLite em <projeto>/.armes/mapa.db (tabelas abaixo)
  incremental.ts    # mudados + parceiros (importadores) -> re-extrai/re-resolve só isso
  consultas.ts      # def, quem_usa, usa, importadores, esboco, impacto, testes_relacionados, ciclos
  resumo.ts         # resumo curto e determinístico para o prefixo estável
  verificacoes.ts   # verificadores "free" baseados no mapa (imports quebrados, export removido em uso, ciclo novo)
  extrator-ts-wasm.ts (fase 2) # outras linguagens via web-tree-sitter
```

**Formato do mapa** (SQLite, um arquivo por projeto; exportável para JSON só para depuração):

| Tabela | Colunas | Observações |
|---|---|---|
| `meta` | `versao_extrator`, `versao_esquema`, `versao_typescript`, `raiz`, `gerado_em` | Muda a versão → reconstrução total (equivale aos namespaces `v/s/g` de `cache.py:1426`) |
| `arquivos` | `caminho` (POSIX relativo, PK), `hash`, `tamanho`, `mtime_ns`, `lido_em_ns`, `linguagem`, `status` (`ok|erro|sem_extrator|vazio`), `erro` | `status != ok` nunca conta como "atualizado" (lição #2543) |
| `simbolos` | `id` (PK), `arquivo`, `nome`, `qualificado` (`Classe.metodo`), `tipo` (`funcao|classe|interface|tipo|enum|variavel|metodo|propriedade`), `linha_ini`, `linha_fim`, `exportado` (`nao|nomeado|default`), `assinatura` curta, `pai` | **ID sem perdas**: `caminho#Qualificado` (ex. `src/agent/tools.ts#ToolRunner.exec`). Evita toda a maquinaria de colisão do graphify (§3.3) |
| `arestas` | `origem`, `destino`, `relacao` (`importa|reexporta|chama|herda|implementa|referencia|contem`), `confianca` (`extraida|inferida|ambigua`), `arquivo`, `linha` | `arquivo/linha` = local do USO, como no graphify. Índices por `destino` (impacto) e por `origem` |
| `pendentes` | `arquivo`, `linha`, `especificador` ou `nome_chamado`, `motivo` (`nao_resolvido|ambiguo|externo`) | Equivale às "chamadas estacionadas"; base do verificador de import quebrado |

Por que SQLite e não `graph.json`: atualização incremental vira `DELETE ... WHERE arquivo IN (...)` + `INSERT`, transacional, sem reescrever um JSON inteiro nem precisar das guardas de "grafo encolheu" que o graphify teve de inventar (`export.py:484`). O `watch.py` do graphify tem 4 929 linhas em boa parte por fundir JSON de forma incremental. Consultas de impacto são CTE recursiva ou BFS em memória sobre os índices.

**Extrator TS/JS com a API do compilador (não tree-sitter) na fase 1**, porque:
- `ts.createSourceFile` só de sintaxe é rápido, não exige `Program` e cobre `.ts/.tsx/.mts/.cts/.js/.jsx/.mjs/.cjs` com `ScriptKind`. Dispensa WASM, gramáticas e o problema de ABI entre runtime e gramática que o próprio graphify documenta (`pyproject.toml:21-27`).
- `ts.resolveModuleName` com `ts.parseJsonConfigFileContent` resolve `paths`, `baseUrl`, `moduleResolution`, `exports` de pacotes e extensões. O graphify reimplementa isso à mão (caches `_TSCONFIG_ALIAS_CACHE`, `_load_tsconfig_aliases`, `_resolve_workspace_import` importados em `extract.py:120-200`).
- Fatos a extrair por arquivo: declarações de topo e membros de classe (com linhas), `export` nomeado/default/`export *`/`export { a as b } from`, imports (incluindo `import type`, que vira relação `importa` com marca de tipo), `import()` dinâmico com literal, `require()` literal, `extends/implements`, chamadas `f()`, `obj.m()`, `new C()`, JSX `<Comp/>`, e comentários `// NOTE|WHY|HACK|TODO|FIXME` como racional (`extract.py:2737`).
- **Modo preciso sob demanda** (só no nível FORTE ou em consulta pontual): `ts.LanguageService.findReferences` ou `TypeChecker.getSymbolAtLocation` dão chamadores exatos, inclusive via tipos e overrides, sem a heurística de `_overridden_members`. É caro (monta o programa inteiro), então não entra no caminho padrão.

**Resolução entre arquivos (conservadora, igual ao espírito do graphify)**:
1. Import → arquivo do projeto (via `resolveModuleName`); se for pacote externo, marca `externo` e não cria nó.
2. Nome importado → símbolo exportado do arquivo alvo, seguindo `reexporta` em barrels até N saltos com detecção de ciclo.
3. Chamada `f()`: local do arquivo → importada → senão `pendentes`. `obj.m()`: só resolve quando `obj` é `this` dentro de classe conhecida, ou um import de namespace (`import * as x`), ou `new C()` local; o resto vai para `pendentes` como `ambiguo`. **Nunca escolher entre empatados** (`paths.py:483`). Desempate permitido: não-teste vs teste e proximidade de caminho, iguais ao graphify, e só se sobrar um.

**Atualização incremental por hash**:
1. Detecta mudados por `stat` + hash (guarda racily-clean de 2 s, `cache.py:302`).
2. Para cada mudado/novo/apagado: re-extrai os fatos do arquivo (cacheável pelo hash).
3. Re-resolve **os mudados mais os parceiros**: quem importava o arquivo mudado/apagado, quem tinha import pendente que um arquivo novo pode satisfazer, quem importa um barrel afetado (simplificação de `watch.py:889`). A resolução usa o índice dos não mudados como contexto só-leitura (`extract.py:13227`).
4. Gatilhos no Armes: (a) antes de cada execução de bancada/tarefa (barato: só `stat`); (b) depois de cada `write_file/edit_file` aprovado, em lote no fim do turno (não a cada chamada); (c) no fim da execução, junto do snapshot. Sem `watch` de sistema de arquivos no MVP (evita um processo vivo a mais no Electron).

**Ferramentas do agente** (respostas no formato `arquivo:linha  rótulo`, uma por linha, como `terse.py`):

| Ferramenta | Faz | Notas |
|---|---|---|
| `mapa_def(nome)` | Onde está definido | Ambíguo → lista candidatos com `caminho#Qualificado`; nunca chuta |
| `mapa_quem_usa(nome, profundidade=1)` | Chamadores/importadores/referências | **Cruza sempre com busca textual** (`git grep -n`/varredura própria) e lista linhas que o mapa não tem, como `terse.py:466`. No nível FORTE, usa `findReferences` |
| `mapa_usa(nome)` | O que o símbolo chama/importa | |
| `mapa_esboco(arquivo)` | Símbolos do arquivo com linhas | Substitui ler o arquivo inteiro para se orientar |
| `mapa_impacto(alvo, profundidade=2)` | Travessia reversa + testes relacionados | Alvo pode ser símbolo, arquivo ou "mudanças desta execução" (usa `diffSnapshot`) |

Integração: uma ferramenta de leitura do mapa é "somente leitura" e pode entrar em `PermissionPolicy.tools` como `allow` (`src/agent/permissions.ts:771`). As regras de uso ("consulte o mapa antes de ler arquivos grandes", "leia só as linhas apontadas", "quem_usa já cruzou com grep, não repita") vão **dentro das descrições** das ferramentas (lição medida: +13 pontos), não no prompt geral (lição medida: prosa no prompt não ajudou). Ficam em `src/agent/profile.ts` (novo bloco no `RICH`), anexadas ao fim da lista canônica para não reordenar as 5 atuais, e ativadas por uma técnica nova `tecnicas/mapa-codigo/tecnica.yaml` (`tipo: tool-perfil`, `ativa: false` até medir).

**Resumo curto para o prefixo estável** (`src/mapa/resumo.ts`, consumido por `src/workbench/project-context.ts`):
- Gerado **uma vez antes da execução** e congelado durante ela (o mapa muda no meio da execução, mas o prefixo não; mudanças chegam só por resultado de ferramenta). Isso respeita as lições medidas: mexer no prefixo por turno quebrou o cache (2,8x o custo).
- Conteúdo determinístico e ordenado (sem data/hora): linguagens e contagens; pontos de entrada (arquivos sem importadores + `main/bin` do `package.json`); 10-15 arquivos mais importados; 10 símbolos com mais referências de entrada, filtrando nós-arquivo e builtins como `analyze.py:123`; pastas de testes; e avisos (`N imports não resolvidos`, `N arquivos com erro de parse`). Teto de ~1 500 caracteres, separado do orçamento de 12 000 do `<memoria_projeto>`.
- Bloco próprio `<mapa_projeto>` depois de `<memoria_projeto>`, para que a mudança de um não invalide o outro além do necessário.

**Análise de impacto para o verificador** (`src/mapa/verificacoes.ts`, adaptado à interface `Verifier` de `src/core/loop/verifier.ts`):
- `mapa-imports` (`free`): depois das escritas, re-resolve os mudados e parceiros; reprova se surgiu import relativo não resolvido, nome importado que o alvo não exporta mais, ou ciclo de import novo (comparando com o mapa do início, como `analyze.py:869` `graph_diff` e `:987`).
- `mapa-exports-em-uso` (`free`): símbolo exportado removido/renomeado que ainda tem referências fora dos arquivos mudados → reprova com a lista `arquivo:linha` dos usos.
- `mapa-impacto` (`cheap`): gera o **pacote de impacto** (arquivos/símbolos mudados, chamadores até profundidade 2 com local do uso, testes relacionados) e o anexa ao feedback do funil e ao verificador de outro provedor. Não reprova sozinho; seleciona os testes a rodar.
- `ts-referencias` (`medium`, só FORTE): `findReferences` para cada assinatura alterada; reprova se algum chamador não foi revisado/editado e o `tsc --noEmit` do projeto falha.

Encaixe com os três níveis (decisão 2 do dono; o que o MAPA contribui em cada um):

| Nível | O que o mapa roda |
|---|---|
| ECONÔMICA | Atualização incremental + `mapa-imports` + `mapa-exports-em-uso` (custo zero de LLM). O pacote de impacto só aparece no resumo da entrega para o humano |
| EQUILIBRADA | O de cima + `mapa-impacto` escolhendo testes relacionados para rodar e alimentando o funil; `mapa_quem_usa` cruzado com grep para cada assinatura alterada |
| FORTE | O de cima + `ts-referencias` (LanguageService) e `tsc --noEmit`; o verificador de outro provedor recebe o pacote de impacto estruturado, não só o diff |

Pode mudar por bancada: o nível fica no plano da execução e cada bancada lê o seu; o mapa só expõe verificadores com custo declarado, e o funil (`runVerifiers(vs, maxCost)`) corta pelo nível.

### 8.2 Ordem, esforço e risco por parte

Estimativas para uma pessoa experiente no código do Armes (**[inferência]**, sem medição):

| # | Parte | Arquivos do Armes | Esforço | Risco | Por que o risco |
|---|---|---|---|---|---|
| 1 | Varredura + hash + ignore + segredos | `src/mapa/varredura.ts`, `hash.ts`; reaproveitar `isBlockedProjectContextPath` de `src/workbench/project-context.ts:31` | 2-3 dias | Baixo | Lógica conhecida; atenção a symlinks/junctions no Windows (o Armes já tem `findReparsePoints`, `src/workbench/git-snapshot.ts:139`) |
| 2 | Extrator TS/JS (API do compilador, só sintaxe) | `src/mapa/extrator-ts.ts`; `package.json` (typescript para `dependencies`) | 4-6 dias | Médio | Formas de export (default anônimo, `export =`, merges de declaração), JSX, arquivos gerados enormes |
| 3 | Resolução entre arquivos | `src/mapa/resolucao.ts` | 4-6 dias | Médio-alto | Barrels, aliases de monorepo/workspaces, re-export em cadeia; precisão das chamadas de membro (aceitar baixa cobertura e marcar pendentes) |
| 4 | SQLite + incremental com parceiros | `src/mapa/armazenamento.ts`, `incremental.ts` | 3-5 dias | Médio | Esquecer um tipo de parceiro deixa arestas velhas; mitigar com reconstrução total quando a versão muda e um teste que compara incremental vs total |
| 5 | Consultas + ferramentas do agente | `src/mapa/consultas.ts`, `src/agent/profile.ts`, `src/agent/tools.ts`, `src/agent/permissions.ts`, `tecnicas/mapa-codigo/tecnica.yaml` | 3-4 dias | Baixo-médio | Novo esquema de ferramenta muda o prefixo uma vez; manter ordem canônica e descrições estáveis |
| 6 | Verificadores do mapa + pacote de impacto | `src/mapa/verificacoes.ts`, `src/core/loop/verifier.ts`, `src/projects/fases.ts` (anexar pacote ao verificador) | 3-4 dias | Médio | Falso positivo de "import quebrado" em projeto com resolução exótica; começar como aviso e só reprovar depois de medir |
| 7 | Resumo no prefixo estável | `src/mapa/resumo.ts`, `src/workbench/project-context.ts` | 1-2 dias | Médio | Pode não ajudar (prosa no prompt não ajudou no bench); medir como técnica separada e desligável |
| 8 | Modo preciso (LanguageService/TypeChecker) | `src/mapa/preciso.ts` | 3-5 dias | Médio | Memória e tempo em projetos grandes; rodar em processo filho com timeout |
| 9 | Outras linguagens via `web-tree-sitter` (WASM), começando por Python | `src/mapa/extrator-wasm.ts`, gramáticas `.wasm` empacotadas | 5-8 dias a primeira, 2-4 cada seguinte | Alto | Empacotar WASM no Electron, versões de gramática vs runtime (o próprio graphify fixa faixas por causa de ABI, `pyproject.toml:21-27`), consultas por linguagem; funcionamento do WASM no Electron não foi conferido aqui |
| 10 | Comunidades/god nodes/relatório | — | 1-2 dias (Louvain simples) | Baixo valor | Ver §8.4 |

Total do MVP útil (1-7): **~3 a 5 semanas**. Linguagem extra (9) só depois de medir 1-7.

### 8.3 Como medir (no bench do Armes, antes de promover; promoção sempre humana)

- **Tarefas**: um conjunto com mudanças que cruzam arquivos (renomear/alterar assinatura usada em 3+ arquivos, mover função entre módulos, adicionar parâmetro obrigatório), mais as tarefas atuais do bench como controle.
- **Variantes**: base (v17) vs `+mapa-ferramentas` vs `+mapa-ferramentas+resumo` vs `+verificadores-mapa`, cada uma como técnica separada, para isolar efeitos (o bench já mostrou que prosa e ferramenta têm efeitos diferentes).
- **Métricas**: taxa de acerto nos testes ocultos; custo total e taxa de acerto do cache (o resumo não pode baixar a taxa de cache hit); turnos até a primeira edição correta; número de `read_file`/`cat` de arquivos inteiros; regressões em chamadores (mutações semeadas: alterar assinatura e ver se o agente corrige todos os usos).
- **Qualidade do mapa** (teste automatizado, sem LLM): precisão e cobertura de `quem_usa` contra `findReferences` do TypeScript no próprio repositório do Armes; equivalência entre reconstrução incremental e total depois de sequências aleatórias de edições.
- **Verificadores**: taxa de falso positivo dos verificadores `free` nas execuções reais do Armes e quanto do custo do verificador LLM é evitado quando eles pegam o erro antes.
- **Critério de corte**: se `+mapa-ferramentas` não melhorar acerto ou custo além do ruído medido no bench, a técnica fica desligada e só os verificadores `free` permanecem (eles valem por si como checagem determinística).

### 8.4 O que NÃO trazer (e por quê)

- **Rodar o graphify (Python) ou o servidor MCP dele**: proibido pela decisão do dono; e o núcleo TS/JS que interessa cabe em poucos milhares de linhas com a API do compilador.
- **Extração semântica por LLM de docs/imagens/vídeo** (`llm.py`, Parte B da skill): custo por token, cache por prompt, risco de injeção, ganho incerto para guiar desenvolvimento. Os docs do projeto no Armes (plano, guias) já são lidos como texto pelos agentes.
- **Comunidades Leiden/Louvain, god nodes, "conexões surpreendentes", perguntas sugeridas, HTML/wiki/Obsidian/Neo4j**: são para exploração humana de repositório alheio. Para o Armes, "arquivos mais importados" e "símbolos mais referenciados" no resumo cobrem o útil. As "surpresas" do exemplo httpx são, na prática, arestas `uses` inferidas de imports (ex. `Timeout --uses--> URL`), isto é, ruído.
- **Dedup fuzzy (MinHash/Jaro-Winkler)**: só existe porque o LLM e os IDs com perdas criam duplicatas. Com AST + IDs `caminho#Qualificado`, não há o que deduplicar.
- **Regras "sempre ativas" em prosa e hook que empurra o agente a cada leitura**: o bench do Armes mediu que prosa no prompt geral não ajuda, e o próprio graphify registrou que o empurrão repetido custava mais que as consultas. Pôr a regra na descrição da ferramenta.
- **`watch` com observador de sistema de arquivos**: um processo vivo a mais no Electron, locks, debounce. Atualizar sob demanda nos pontos do ciclo da bancada basta.
- **Integração com PRs do GitHub (`prs.py`)**: fora do fluxo do Armes e exige `gh` e rede.
- **Grafo global entre repositórios (`global_graph.py`)**: o chat global consulta os chefes; não precisa de grafo unificado.
- **`query` em linguagem natural com IDF/trigramas como ferramenta principal**: devolve subgrafos de milhares de tokens (o próprio `terse.py:1-8` admite) e duplica o que o agente já faz com grep. Trazer só as consultas estruturais.
- **Memória de trabalho do graphify (`save-result`/`reflect`)**: a decisão do dono cobre memória entre sessões no estilo claude-mem, analisada em outro relatório. A ideia útil (sinais útil/beco/corrigido com decaimento e corroboração mínima, `reflect.py:51-52`) deve ser considerada lá, não no mapa.

### 8.5 Ideias pequenas e baratas que valem trazer mesmo sem o mapa completo

1. **Corte anunciado no topo e no fim** das saídas grandes, com o tamanho necessário para ver tudo (`serve.py:1908`). O Armes corta saída em 30 mil caracteres; vale conferir se o aviso aparece também no início. Custo: horas. Medir: re-leituras do mesmo arquivo depois de corte.
2. **Falha fechada com lista de candidatos** em qualquer resolução por nome (ferramentas, chefe ao escolher bancada por nome). Custo: horas.
3. **Avisos de perda silenciosa** (extrator sem suporte, erro de parse com linha, arquivo vazio) no relatório da execução, em vez de sucesso aparente. Custo: junto da parte 2.
4. **Âncora de evidência** (`llm.py:790`) aplicada a saídas de agentes que citam símbolos/arquivos (ex. plano dizendo "alterar `fooBar` em `x.ts`"): conferir lexicalmente que o identificador existe; se não, marcar como "não verificado" em vez de apagar. É um detector determinístico de alucinação de nome barato para o verificador. Custo: 1 dia. Medir: taxa de nomes inexistentes nos planos.
5. **Guarda "racily clean"** no atalho por `stat` de qualquer cache por arquivo do Armes (`cache.py:302`).

## 9. Riscos e antipadrões

- **Complexidade explosiva por linguagem**: `extract.py` + `engine.py` + `resolution.py` somam ~38 mil linhas e o esquema de cache está na versão 67. Cada linguagem nova traz dezenas de casos de borda. Antipadrão para o Armes: prometer "todas as linguagens". Mitigação: TS/JS primeiro, uma linguagem por vez, com teste de equivalência e medição.
- **Confiar no grafo como verdade**: o graphify sub-reporta chamadores e admite isso (§3.5). Um verificador que conclui "nada depende disso" a partir do mapa pode aprovar quebra. Mitigação: cruzar com busca textual e, no nível FORTE, com o TypeChecker; tratar ausência de aresta como "desconhecido", não como "zero".
- **IDs com perdas**: geraram colisões e passes de desambiguação sem fim. Mitigação: `caminho#Qualificado`, sensível a maiúsculas.
- **Incremental incorreto**: cache por arquivo com resolução dependente de vizinhos repete resultados velhos (§3.6). Mitigação: separar fatos por arquivo (cacheáveis) de resolução (refeita para mudados + parceiros); teste incremental vs total.
- **Quebra de cache do prefixo**: resumo do mapa que muda a cada turno ou ferramentas que mudam de ordem repetiriam o erro medido (2,8x o custo). Mitigação: resumo congelado por execução; ferramentas novas no fim da lista canônica.
- **Ruído de arestas inferidas**: as arestas `uses` "class-level" do graphify inflam o grafo (47% INFERRED no exemplo httpx). Mitigação: no MVP, só arestas com evidência sintática direta; `inferida` só quando houver regra explícita e medida.
- **Empacotamento**: `typescript` em runtime aumenta o app; WASM no Electron exige cuidado com caminho de arquivos `.wasm` no `asar` (**[inferência]**, não conferido).
- **Desempenho em monorepos**: a varredura deve respeitar `.gitignore` e pular `node_modules`, `dist`, gerados; arquivos gigantes (bundles) devem ser ignorados por tamanho, como os tetos do graphify.
- **Segurança**: o mapa guarda nomes, comentários de racional e caminhos; redigir segredos em comentários (`security.py:439`) e nunca indexar `.env`, chaves, credenciais (`detect.py:143`). O mapa mora em `.armes/`, que o agente não pode escrever (`src/agent/permissions.ts:359`), e é lido só pelas ferramentas.
- **Evidência fraca de ganho**: os números de código do graphify vêm de 6 perguntas e de comparação com "despejar o repositório". Não assumir ganho de custo sem medir no bench do Armes.

## 10. Licença e cuidados para adaptar

- Licença **Apache-2.0** (`pyproject.toml:10`, `LICENSE`), com `NOTICE` (copyright 2026 de Safi Shamsi e contribuidores) e trechos anteriores sob MIT mantidos em `LICENSE-MIT` (`NOTICE`).
- Reimplementar ideias e algoritmos (BFS reversa, guarda racily-clean, namespaces de cache, formato `arquivo:linha`) não exige atribuição. **Se algum trecho for portado de forma reconhecível** (ex. listas de padrões de segredo, a regex de redação, a lista de relações, textos de descrição), manter aviso de copyright, citar a origem e registrar a mudança, como pede a Apache-2.0 (seção 4), e incluir o conteúdo pertinente do `NOTICE`.
- Princípio do Armes de execução zero para conteúdo importado: nada do repositório é executado; regras, listas e textos trazidos entram como dados revisados por humano, versionados como técnica e medidos antes de promover.
- Os textos de prompt do graphify (extração semântica, blocos sempre-ativos) não devem ser copiados literalmente; além da licença, o bench do Armes indica que regra em prosa no prompt não ajuda.
