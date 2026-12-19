# ECC: arquitetura do próprio repositório, catálogo completo de skills e comparação com o que o Armes já importou

Escopo deste relatório: `ecc2/` (Rust), `src/llm/` (Python), `pi/` (perfil para o Pi), `integrations/`, `plugins/`, `scripts/` (por cima, com foco em instaladores, curadoria e avaliação), `examples/`, `docs/` (arquitetura, seleção e posicionamento de skills, perfis de instalação, custo), o **catálogo inteiro de 328 skills** e a **importação do Armes** (`bancadas/ecc/`, `scripts/import-ecc.mjs`, `src/workbench/ecc-sanitizer.ts`, `src/workbench/loader.ts`, `src/tecnicas/registry.ts`).

Não repito o que já está em `ecc-filosofia-agentes.md`, `ecc-skills-planejamento.md`, `ecc-skills-verificacao.md`, `ecc-skills-contexto-economia.md`, `ecc-skills-frontend-qualidade.md` e `ecc-commands-hooks-rules.md`; quando um ponto já foi tratado lá, cito o relatório e só acrescento o que falta.

Versão analisada: ECC 2.2.3 (`VERSION`), commit `bf100d5` de 15/12/2026. Os cartões do Armes são de 08/12/2026 (commits `abab6f7` e `746ec0c`).

Convenções: "inferência" marca o que deduzi sem conferir no código; trechos literais têm menos de 15 palavras; caminhos do ECC são relativos à raiz do clone.

---

## 1. Objetivo e público (no meu escopo)

- **O que o ECC diz ser hoje**: um "sistema operacional de agentes nativo de harness" para Codex, OpenCode, Cursor, Gemini, Claude Code e terminal (`package.json`, campo `description`). Ele começou como coleção de skills, agentes, comandos e hooks para o Claude Code e virou um pacote multi-harness com instalador seletivo, perfis e adaptadores.
- **O ECC 2.0** quer ser a camada acima das instalações: gerir muitas sessões de agentes num só lugar, com estado, saída e risco visíveis, worktrees e controles de revisão (`ecc2/README.md:23-34`). A arquitetura de referência fala em "harness operating system" com cinco camadas: superfície do operador, adaptadores de harness, runtime de worktree/sessão/fila, observabilidade e avaliação, e plataforma comercial e de segurança (`docs/ECC-2.0-REFERENCE-ARCHITECTURE.md:28-50`).
- **Público**: o operador individual ou time pequeno que roda vários agentes de código em paralelo e quer controle (sessões, worktrees, fila de merge, orçamento), mais quem instala o ECC em harnesses diferentes. Há também um público comercial (ECC Tools, AgentShield, billing), visível nos roteiros e nas exclusões de curadoria.
- **Diferença de natureza em relação ao Armes**: o ECC é **conteúdo e instalador** para harnesses alheios, mais um painel de controle alfa. O Armes é **o próprio harness**, com laço de agente, chefe e bancadas. Por isso, quase tudo que no ECC é "instalar/adaptar para o harness X" não tem análogo no Armes, e quase tudo que no ECC é "contrato de evidência" tem.

---

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

### 2.1 Mapa do repositório (no meu escopo)

| Parte | O que é | Linguagem e tamanho | Estado declarado |
|---|---|---|---|
| `ecc2/` | Painel de controle (TUI ratatui), daemon, sessões em SQLite, worktrees, risco de chamadas de ferramenta, orçamento, fila de merge, registro de avaliação de configuração | Rust, 56.564 linhas (`main.rs` 13 mil, `tui/dashboard.rs` 15,7 mil, `session/manager.rs` 8,9 mil, `session/store.rs` 9 mil) | Alfa; "não anunciar como pronto" (`ecc2/README.md:112-124`) |
| `src/llm/` | Camada de abstração de provedores (Claude, OpenAI, Ollama, compatíveis, MiniMax, Atlas, Astraflow), construtor de prompt, executor de ferramentas, seletor interativo | Python, 2.584 linhas | Utilitário; `__version__ = "0.1.0"` (`src/llm/__init__.py`) |
| `pi/core/` | Perfil curado do ECC para o agente de código Pi: 138 de 328 skills e 24 de 99 comandos, sem hooks, sem rede, sem downloads | Markdown gerado; `package.json` com chave `pi.skills`/`pi.prompts` | Gerado por `scripts/build-pi-core.js` a partir de `manifests/pi-core.json`; CI confere se está atualizado (`pi/core/README.md`) |
| `integrations/aura/` | Adaptador opcional, somente leitura, de reputação de contraparte (DID) por um GET | Python stdlib | Opt-in; modelo de ameaças próprio (`integrations/aura/THREAT_MODEL.md`) |
| `plugins/` | `README.md` com marketplaces e plugins recomendados do Claude Code; `plugins/ecc/plugin.json` com metadados experimentais para Antigravity | JSON/MD | Experimental |
| `scripts/` | ~100 scripts Node: instaladores (`install-plan.js`, `install-apply.js`, `install-guided.js`, `lib/install-lifecycle.js` com 2.130 linhas), curadoria (`build-pi-core.js`, `catalog.js`, `consult.js`), auditoria (`harness-audit.js`, `skills-health.js`, `doctor.js`), memória (`memory.js`, `memory-mcp.mjs`, `lib/memory-vault.js`), orquestração (`orchestrate-worktrees.js`, `worktree-lifecycle.js`), avaliação (`eval-harness.js`) | JS/Python/Shell | Variado |
| `examples/` | `CLAUDE.md` de projeto por stack; `eval-harness/` (tarefas e variantes, execução desligada); `gan-harness/`; `unified-memory/` (teste de conformidade com 24 checagens); `evaluator-rag-prototype/` (corpus de cenários com rastro, relatório, playbook e veredito) | JSON/MD/CJS | Exemplos |
| `docs/` | Guias por harness, políticas (posicionamento e adaptação de skills, MCP), arquitetura (avaliação, sessão, observabilidade, itens de trabalho verificados), design (memória, perfis de contexto, carriers), traduções em 20 idiomas | MD | Variado |

### 2.2 `ecc2/` por dentro

O que o código faz de verdade (conferido):

1. **Sessões como registros em SQLite, com processos separados** (`ecc2/README.md:16-20`). Cada sessão tem tarefa, projeto, grupo de tarefa, tipo de agente, pasta, estado, pid, worktree, heartbeat e métricas de tokens de entrada e saída, chamadas de ferramenta, arquivos alterados, duração e custo em dólar (`ecc2/src/session/mod.rs:305-411`).
2. **Heartbeat e sessões paradas**: se o último heartbeat passou do tempo limite, a sessão vira `Stale`, ou é encerrada e marcada `Failed` se a configuração mandar (`ecc2/src/session/manager.rs:801-840`).
3. **Orçamento com teto rígido**: soma tokens e custo de todas as sessões; se passar do teto global (`token_budget`, `cost_budget_usd`) ou do teto do perfil, pausa as sessões ativas (`ecc2/src/session/manager.rs:1229-1310`).
4. **Detecção de conflito por atividade de arquivo**: lê as últimas 64 atividades de arquivo de cada sessão ativa; se duas sessões escreveram o mesmo caminho (leituras não contam), cria incidente e, conforme a estratégia, pausa uma delas (`ecc2/src/session/manager.rs:1322-1420`).
5. **Fila de merge**: ordena sessões com worktree; bloqueia as que ainda rodam, as com conflito (mostra prévia do patch com 18 linhas) e as sujas (`ecc2/src/session/manager.rs:2177-2230`).
6. **Atribuição de trabalho**: cada tarefa nova termina em `Spawned`, `ReusedIdle`, `ReusedActive` ou `DeferredSaturated` (`ecc2/src/session/manager.rs:3835-3847`), ou seja, reaproveita sessão ociosa antes de criar outra e adia quando está saturado.
7. **Mensagens tipadas entre agentes**: `TaskHandoff{tarefa, contexto, prioridade}`, `Query{pergunta}`, `Response{resposta}`, `Completed{resumo, arquivos_alterados}`, `Conflict{arquivo, descrição}` (`ecc2/src/comms/mod.rs:30-50`).
8. **Risco de cada chamada de ferramenta, determinístico**: base por ferramenta (bash 0,20; write 0,15; edit 0,10) mais sensibilidade do arquivo (segredos 0,25; infraestrutura compartilhada 0,15), raio de impacto (histórico compartilhado 0,35; muitos arquivos 0,25) e irreversibilidade (0,40 a 0,45), limitado a 1; ação sugerida pelos limiares 0,35 revisar, 0,60 confirmar, 0,85 bloquear (`ecc2/src/observability/mod.rs:60-235`, `ecc2/src/config/mod.rs:326-329`).
9. **Registro de avaliação de configuração com portão de promoção** (`ecc2/src/harness_eval.rs`, `ecc2/README.md:79-92`): o candidato é um JSON canonicalizado, identificado pelo SHA-256, com referências imutáveis de rastro e evidência; candidato e linha de base são medidos **com as mesmas sementes explícitas**; a promoção exige número mínimo de pares, diferença média mínima e taxa mínima de vitória por semente (`harness_eval.rs:489-566`); a troca do ponteiro ativo e a auditoria são atômicas; se a checagem de saúde do candidato falhar, volta ao anterior e registra o rollback; gatilhos do SQLite proíbem UPDATE e DELETE nas tabelas de candidatos, avaliações e auditoria (`ecc2/src/session/store.rs:505-512`). O próprio README avisa que as notas são afirmações do operador e que a aritmética não estabelece significância estatística (`ecc2/README.md:92`).

Ciclo de vida: `start` (opcionalmente com worktree) → sessão `Pending/Running` com heartbeat → o daemon aplica heartbeat, orçamento e conflito em laço → `stop`/`resume` → fila de merge para sessões com worktree. O ECC 2.0 não tem ainda "delegação explícita com resumos" nem "memória e planejamento cientes do roteiro" (`ecc2/README.md:101-110`).

### 2.3 `src/llm/`

Abstração fina com tipos (`LLMInput`, `LLMOutput`, `Message`, `ToolCall`, `ToolDefinition`), provedores e um executor de ferramentas. Dois detalhes de engenharia:

- `providers/reasoning.py` remove o bloco de raciocínio `<think>...</think>` que modelos locais deixam no conteúdo **só quando o formato é declarado** por variável de ambiente; preserva JSON completo mesmo que tenha a tag dentro de uma string e não corta raciocínio sem fechamento.
- `providers/model_config.py` trata aspas e espaços no nome do modelo vindo do ambiente como sintaxe de configuração.

O Armes já usa `@earendil-works/pi-ai` 1.7.0 para isso; conferi que o `pi-ai` trata `<think>` pelo menos no caminho llama.cpp (`node_modules/@earendil-works/pi-ai/dist/api/llama-cpp-classify.js`). Não conferi os outros caminhos locais.

### 2.4 `pi/core/` e a curadoria gerada

Este é o ponto do ECC mais parecido com o que o Armes fez em `bancadas/ecc/`, e é bem mais rigoroso:

- **Manifesto com regras escritas** (`manifests/pi-core.json:12-31`): incluir linguagem/framework, testes/TDD, revisão de código, revisão de segurança não ofensiva, planejamento, refatoração, docs e git/PR; excluir o que faz chamada de rede ou baixa coisa em tempo de execução, embrulha SaaS, integra produto comercial, depende de mecânica exclusiva do Claude Code (hooks, rosters de agentes, aprendizado contínuo, laços, orçamento, salvar/retomar sessão), é de empreendimento específico ou é pacote de nicho/segurança ofensiva.
- **`CURATION.md` gerado lista cada exclusão com motivo**: 190 skills e 75 comandos excluídos, cada um com uma linha (`pi/core/CURATION.md`).
- **O gerador falha a build** (`scripts/build-pi-core.js:15-31` e `:255-330`) se encontrar: URL cujo host não está na allowlist (links de documentação permitidos, placeholders `example.com` e nomes internos sem ponto também); formas de baixar e executar (`curl|sh`, `npx -y`, `npx pkg@versão`, `npx create-*`, `degit`, `skills add`, `pipx install`); segredos (AWS, GitHub PAT, chaves estilo OpenAI, Slack, Google, chave privada, JWT); caminho absoluto de pasta de usuário (`/Users/`, `/home/`, `C:\Users\`); links simbólicos; `SKILL.md` sem frontmatter ou com `name` diferente da pasta; nomes duplicados. Exceções para menções legítimas (exemplos de antipadrão) ficam numa allowlist com caminho, trecho e motivo.
- **Modo `--check`**: reconstrói e falha se o que está no repositório divergiu do que o manifesto gera. O CI roda isso, e também um carregamento offline no Pi (`pi/core/README.md`).

### 2.5 `scripts/` (por cima)

- **Instalação seletiva**: catálogo de módulos, perfis (`minimal` sem hooks, `opencode`, `core`, `developer`, `security`, `research`, `full`, em `manifests/install-profiles.json`), adaptadores por alvo e um **contrato de estado de instalação** que responde o que foi pedido, resolvido, copiado, transformado e o que o ECC pode remover depois (`docs/SELECTIVE-INSTALL-ARCHITECTURE.md:3-18`).
- **`consult.js`**: recomenda componentes do catálogo por pontuação léxica (5 pontos para o primeiro token, 4 para os seguintes, 1 para correspondência parcial, mais preferência), limite padrão 5 e máximo 20 (`scripts/consult.js:10-14`, `:267-293`).
- **`harness-audit.js`**: já analisado em `ecc-commands-hooks-rules.md` (quase só checa existência de arquivo).
- **`lib/skill-evolution/`**: rastreio de execuções de skills, taxa de sucesso em 7 e 30 dias, agrupamento de causas de falha, versões e emendas. Um comentário registra um bug real: skill sem execuções aparecia como saudável porque "não está caindo"; a correção separa **não medida** de **saudável** (`scripts/lib/skill-evolution/health.js:30-40`).
- **`lib/powershell-destructive-command.js`** (2.244 linhas): detecção de comandos destrutivos no PowerShell. Não li por inteiro; cito só o tamanho, porque o Armes roda no Windows e tem a sua própria análise de bash em `src/agent/permissions.ts`.

### 2.6 `examples/` e `docs/` de arquitetura

- **`examples/eval-harness/`**: 12 tarefas de slugify, 3 marcadas como reservadas (`held_out`), variantes `baseline`, `candidate` e `reward-hack`. A execução de candidatos está **desligada em qualquer sistema operacional**: o ECC concluiu que copiar diretórios e interceptar em JavaScript não isola leituras do host, e que o modelo de permissões e o `vm` do Node não substituem isolamento (`docs/architecture/eval-harness-frameworks.md:245-290`). Ficaram utilitários estáticos: journal NDJSON encadeado por SHA-256, classes de efeito SE0 a SE4, replay que recusa SE3+ e recibos offline.
- **`docs/architecture/evaluator-rag-prototype.md`**: contrato de cinco artefatos por cenário (especificação, rastro, relatório, playbook candidato, veredito do verificador) e regras de promoção. Duas regras se destacam: só promove se **ao menos um candidato rejeitado provar que o verificador sabe dizer não**; e, no cenário de eficiência de orquestração, exige controle com agente único equivalente e pares sequenciais repetidos; se as diferenças por par mudarem de sinal, o resultado é **inconclusivo** e nada é promovido (`:26-31`, `:130-137`, `:164-174`).
- **`docs/architecture/verified-work-item-outcomes.md`**: o item de trabalho declara o validador e o artefato **na criação**; a tarefa fornece um caminho de artefato, não um comando de shell; o validador é independente do artefato; sucesso vira `done`, falha ou erro desconhecido vira `blocked` (`:40-80`).
- **`docs/design/ecc-memory-vault.md`**: o desenho de memória mais cuidadoso do ECC (detalhado na seção 3.4).
- **`docs/SKILL-PLACEMENT-POLICY.md`** e **`docs/skill-adaptation-policy.md`**: skills curadas no repositório não precisam de arquivo de proveniência; skills aprendidas ou importadas ficam fora do repositório e **precisam** de `.provenance.json` com origem, data, confiança e autor; ao adaptar algo de fora, copiar a ideia e não a identidade do produto, renomear quando o escopo mudar, e nunca deixar uma dependência externa virar o caminho padrão sem justificativa.
- **`docs/SKILL-DEVELOPMENT-GUIDE.md:437-445`**: recomenda skills de 200 a 500 linhas, no máximo 800. Isso é 2 a 7 vezes o teto de 110 linhas do Armes.

### 2.7 `integrations/aura/` e `plugins/`

AURA: reputação de contraparte para agentes que pagam ou delegam; somente leitura, sem dependências, desligado por padrão, falha fechada quando o serviço não responde, e um modelo de ameaças honesto que diz o que o veredito **não** prova (`integrations/aura/THREAT_MODEL.md`). Fora do objetivo do Armes; o formato do modelo de ameaças ("o que prova / o que não prova / modos de falha / dados tratados") é a única coisa reaproveitável.

`plugins/README.md` é uma lista de marketplaces e plugins do Claude Code com link para um post no X; `plugins/ecc/plugin.json` é metadado experimental. Nada a trazer.

---

## 3. Inventário do escopo

### 3.1 Componentes de arquitetura com valor para o Armes

| Componente | O que faz | Quando dispara | Como (passos, regras, formato) | Arquivos |
|---|---|---|---|---|
| Portão de promoção pareado | Compara configuração candidata e ativa nas mesmas sementes e só promove se passar de 3 limiares | `harness-eval run` manual | Candidato por hash do JSON canônico; `min_samples`, `min_mean_delta`, `min_win_rate`; auditoria imutável; rollback se a saúde falhar | `ecc2/src/harness_eval.rs:193-566`, `ecc2/src/session/store.rs:505-512`, `ecc2/README.md:79-92` |
| Risco por chamada de ferramenta | Nota 0 a 1 com motivos e ação sugerida | Cada chamada registrada | Soma de 4 componentes por padrões de texto; limiares 0,35/0,60/0,85 | `ecc2/src/observability/mod.rs:60-235` |
| Conflito por arquivo | Detecta duas sessões escrevendo o mesmo caminho | Laço do daemon | Últimas 64 atividades por sessão, ignora leituras, incidente e pausa | `ecc2/src/session/manager.rs:1322-1420` |
| Mensagens tipadas | Handoff, pergunta, resposta, conclusão com arquivos, conflito | Entre sessões | JSON serializado com tipo | `ecc2/src/comms/mod.rs:30-60` |
| Orçamento rígido | Pausa sessões acima do teto | Laço do daemon | Teto global de tokens e dólares e teto por perfil | `ecc2/src/session/manager.rs:1229-1310` |
| Curadoria gerada e verificada | Perfil filtrado com motivo por exclusão e varredura de segurança | Build e CI (`--check`) | Manifesto com regras; varreduras de URL, download, segredo, caminho de usuário, symlink, frontmatter | `manifests/pi-core.json`, `scripts/build-pi-core.js`, `pi/core/CURATION.md` |
| Proveniência de skill | Exige origem, data, confiança e autor para skill aprendida/importada | Escrita da skill | `.provenance.json` validado por esquema | `docs/SKILL-PLACEMENT-POLICY.md`, `schemas/provenance.schema.json` |
| Política de adaptação | Copiar ideia, não produto; quando renomear; dependência externa nunca vira padrão | Revisão de contribuição | 5 perguntas de revisão | `docs/skill-adaptation-policy.md` |
| Saúde de skill | Sucesso 7d/30d, causas de falha, versões | Painel | "Não medida" separado de "saudável" | `scripts/lib/skill-evolution/health.js`, `dashboard.js` |
| Cofre de memória | Memória em Markdown com escopo, proveniência e confiança não revisada | CLI ou MCP local | Detalhado em 3.4 | `docs/design/ecc-memory-vault.md`, `scripts/lib/memory-vault.js`, `examples/unified-memory/` |
| Item de trabalho verificado | Conclusão só por validador declarado na criação | `work-items verify` | Validador registrado, artefato fixo, `done`/`blocked` | `docs/architecture/verified-work-item-outcomes.md` |
| Avaliador com RAG (protótipo) | Cenário → rastro → relatório → playbook → veredito | Manual, só leitura | Regras de promoção com candidato rejeitado obrigatório e sinal consistente por par | `docs/architecture/evaluator-rag-prototype.md`, `examples/evaluator-rag-prototype/*/` |
| Remoção de raciocínio | Tira `<think>` do conteúdo só com formato declarado | Resposta de modelo local | Preserva JSON e raciocínio sem fechamento | `src/llm/providers/reasoning.py` |

### 3.2 Skills de relevância alta que os outros relatórios **não** cobriram

Conferi por busca exata do nome em todos os `ecc-*.md` (com fronteira de palavra). Das 46 skills de relevância alta, só três não aparecem em nenhum relatório anterior:

**`agent-security-hardening`** (177 linhas, `skills/agent-security-hardening/SKILL.md`). Para quem constrói runtime de agente que processa conteúdo não confiável, chama ferramentas e escreve arquivos. É sobre o **código do próprio Armes**, não sobre o app do usuário.
- Regras centrais: tratar saída do modelo, conteúdo recuperado, saída de ferramenta, memória e mensagens entre agentes como entrada não confiável; validar **na fronteira da ação** mesmo que o prompt ou o esquema já tenham validado; falhar fechado antes do efeito quando identidade, destino, posse ou contenção não puderem ser provados; antes de ação irreversível, o ponto de entrada real da ferramenta autoriza aquela operação naquele recurso e exige confirmação ou pré-aprovação com escopo; nunca inventar um limite plausível: se nem o requisito nem a configuração definem, é uma decisão pendente e o teste deve provar que configuração sem teto é rejeitada.
- Fluxo em 5 passos, cada um com critério de pronto: (1) mapear fronteiras como `origem → parser → validador → efeito`, com identidade, validador imediato, tamanho máximo, evidência de auditoria e caminho de recuperação; (2) validar identificadores, variáveis de ambiente e URLs (allowlist, argv com fim de opções, URL sem credencial embutida, bloqueio de rede privada e de DNS rebinding); (3) conter o sistema de arquivos, **incluindo componentes inseguros no Windows em qualquer plataforma**: nomes reservados (`CON`, `NUL`, `COM1`, `LPT1`, também com extensão como `nul.txt`), nomes terminados em ponto ou espaço e `:` (unidade relativa ou fluxo alternativo NTFS); (4) proteger temporários e credenciais (permissões 0o600/0o700, nomes imprevisíveis criados atomicamente, limpeza em `finally`, segredo fora de argumentos, logs, rastros e contexto do modelo); (5) limitar e higienizar saída de ferramenta (limite em bytes, remover caracteres de controle, marcador de truncamento com o tamanho original, hash para forense, erro tipado em vez de sucesso vazio).
- Portão de verificação com 6 comportamentos provados pelo ponto de entrada real, e o aviso de que teste só com mock não prova permissões do sistema, symlink, isolamento de subprocesso nem saída de rede.
- **Lacuna concreta no Armes** (conferida): `resolveFrom` em `src/agent/permissions.ts:97-113` faz realpath do trecho existente e checa contenção por `relative`, mas **não rejeita** nomes reservados do Windows, `:` de fluxo alternativo nem componentes terminados em ponto ou espaço. Num Windows, um agente que grave `relatorio.txt:oculto` cria um fluxo alternativo invisível no Explorer; `nul.txt` pode virar o dispositivo nulo, conforme a API usada (inferência sobre o efeito exato; o caminho passa pela checagem de contenção porque fica dentro da pasta).
- A parte de saída de ferramenta já está bem coberta no Armes: o bash longo é cortado mantendo começo e fim e a saída completa vai para `.scratch/saida-N.txt` (`src/agent/loop.ts:337-338`, `src/agent/profile.ts:98`). Não conferi se caracteres de controle de terminal são removidos.

**`ck`** (Context Keeper, 165 linhas, origem comunitária, `skills/ck/SKILL.md`). Memória por projeto para retomar sessões.
- Dados: `projects.json` mapeia caminho → nome; `context.json` é a fonte da verdade e `CONTEXT.md` é uma visão gerada que não se edita à mão (`:23-30`).
- O único passo que exige o modelo é o **salvar**: um esquema exato com `summary` (uma frase de até 10 palavras), `leftOff` (o que estava sendo feito, com arquivo, feature ou bug), `nextSteps` (lista ordenada), `decisions` (lista de `{what, why}`) e `blockers` (`:63-81`). O rascunho é mostrado ao usuário para confirmar antes de gravar.
- O hook de início de sessão injeta **cerca de 100 tokens** (resumo de 5 linhas) e detecta sessão não salva, atividade no git desde o último salvamento e divergência entre o objetivo salvo e o `CLAUDE.md` (`:155-156`).
- Executa scripts Node (viola execução zero se importado como está); o valor é o **esquema** e o **brief curto com detecção de deriva**, que se reimplementam em TypeScript conforme a decisão 1.

**`terminal-ops`** (110 linhas, `skills/terminal-ops/SKILL.md`). Fluxo de execução com prova.
- Guardas: inspecionar antes de editar; não dizer "corrigido" antes de rodar de novo o comando que prova; não dizer "enviado" se o branch não andou.
- **Vocabulário exato de estado** (`:72-79`): inspecionado, alterado localmente, verificado localmente, commitado, enviado, bloqueado. Formato de saída: superfície (repo, branch, modo), evidência (comando, diff ou teste que falhou), ação, estado.
- Estreitar a correção: um defeito dominante por vez; o menor comando que prova primeiro; se o mesmo erro se repete com a mesma assinatura, parar de tentar em largura e estreitar.
- É exatamente o que falta no aviso de fim de bancada do Armes, que hoje leva "nome + uma frase" ao chefe (`armes-fluxo.md`, seção de fluxo). O vocabulário fechado de estado impede o "pronto" que não foi verificado.

As demais 43 de relevância alta já foram tratadas nos outros relatórios; a tabela completa do catálogo (Apêndice A) mostra em qual.

### 3.3 Estatísticas do catálogo que importam para o Armes

Medi com um laço de leitura sobre `skills/*/SKILL.md` (resultado em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/work/ecc-catalog.txt`):

- 328 skills; **269 têm mais de 110 linhas** e **55 têm mais de 16.000 bytes**; só **59 (18%) cabem** nos limites de skill do Armes (`docs/TECNICAS.md:48`, `src/tecnicas/registry.ts:59-61`).
- Das 138 skills do `pi/core`, só **19 cabem**; a média do `pi/core` é cerca de 11 KB (≈ 2.700 tokens por skill, estimando 4 caracteres por token).
- Frontmatter: 328 têm `name` e `description`; 292 `metadata`; 10 `tools` e 2 `allowed-tools` (metadados de autoridade que o sanitizador do Armes **não** remove, porque não estão na lista de chaves perigosas em `src/workbench/ecc-sanitizer.ts:83-98`).
- Comentários HTML aparecem em 10 skills (`security-review`, `codebase-onboarding`, `story-lifecycle`, entre outras); são instruções de edição ou exemplos, não injeção. Não encontrei caracteres Unicode invisíveis ou bidirecionais. Uma busca ingênua por frases de injeção acusou `story-lifecycle:87`, que só **cita** a frase como exemplo do que ignorar: busca por frase gera falso positivo, e é por isso que o `pi-core` usa allowlist com motivo.
- Classificação (Apêndice A): **46 alta, 64 média, 218 baixa ou nenhuma**. A maioria das baixas é pacote de linguagem condicional à stack (cerca de 70), nicho de domínio (saúde, logística, homelab, redes, ciência, cripto, vídeo, marketing) ou autorreferência e operação do próprio ECC.

### 3.4 O cofre de memória do ECC (insumo para a decisão 1)

`docs/design/ecc-memory-vault.md` e `examples/unified-memory/README.md`. O relatório de contexto e economia (`ecc-skills-contexto-economia.md:139`, `:310`, `:459`) já resumiu a skill `unified-memory` e recomendou trazer só os princípios. O que acrescento é o **contrato de implementação**, que serve de especificação para a memória nativa em TypeScript:

- **Markdown é a fonte da verdade**; SQLite, grafos e embeddings são índices ou adaptadores, nunca a única cópia (`:15-16`).
- **Memória é contexto, não instrução**: toda entrada nasce `trust: "unreviewed"` e não vira regra, skill ou política em silêncio (`:17-19`). A revisão humana **não muda** o campo `trust`: o conhecimento aceito é promovido para um artefato governado (regra, ADR, runbook). Não existe transição automática de promoção, porque um agente com shell não pode ser tratado como aprovação humana independente.
- **Escrita só de criação**: nunca sobrescreve um ID; substituição é um documento novo com link explícito (`:24-25`).
- **Rejeita formatos conhecidos de credencial e chaves privadas antes de gravar** (`:26-28`); leitores não seguem symlinks.
- **Busca léxica limitada** na primeira versão; adaptador semântico pode reordenar depois sem mudar o contrato.
- **Completude da leitura**: uma varredura limitada pode ser incompleta; leitura direta recusa varredura truncada ou com documento inválido **antes de afirmar ausência**, com erro próprio (`ECC_MEMORY_INCOMPLETE`). Isso evita o agente concluir "não existe decisão sobre X" porque a busca parou cedo.
- **Escopos**: projeto (com `.gitignore` que falha fechado), time (revisado antes do commit) e usuário (só quando pedido explicitamente).
- **Documento**: frontmatter JSON-válido com `schema`, `id`, `title`, `kind` (contexts, decisions, facts, handoffs, lessons, notes, preferences, runbooks), `scope`, `trust`, `status`, harness de origem e alvos, `tags`, `links`, timestamps.
- **Conformidade testada**: 24 checagens (`examples/unified-memory/README.md`), entre elas paridade CLI/MCP, reprodutibilidade após reinício, rejeição de tentativa do cliente de trocar a própria identidade ou promover confiança, rejeição de marcador sintético de chave privada e "arquivos de código e HEAD do git inalterados após a execução".

---

### 3.5 A importação do Armes, peça por peça

#### 3.5.1 O que existe

- `bancadas/ecc/manifest.json`: 10 itens com `id`, `title`, `path`, `sha256`, `lines` (36 a 49) e `estTokens` (659 a 783, total ≈ 7.200 tokens), `license: MIT`, `zeroExecutionPolicy: true` e a lista `blockedArtifacts`.
- `bancadas/ecc/skills/01..10-*.md`: cartões em pt-BR com frontmatter (`id`, `title`, `license`, `source`), seções "Princípios/Regra", "Faça", "Evite" e "Contraexemplo (Errado vs. Correto)".
- `bancadas/ecc/LICENSE`: texto MIT com a linha de copyright **do Armes** ("Armes Project, curadoria..."), não a do ECC.
- `scripts/import-ecc.mjs` (434 linhas): modos `--sync-manifest`, `--verify` e `--import <pasta>`.
- `src/workbench/ecc-sanitizer.ts` (388 linhas): `ECC_BLOCKLIST`, `isBlockedEccArtifact`, `sanitizeEccMarkdown`, `verifyEccManifest`.
- `src/workbench/loader.ts` (178 linhas): `index()`, `indexText()`, `load(nome)` com orçamento de 8.000 caracteres.
- `src/tecnicas/registry.ts:59-86`: `MAX_SKILL_CHARS = 16_000`, `MAX_SKILL_LINES = 110`, `sanitizarSkill` usa o mesmo sanitizador para skills do usuário.
- `src/workbench/bancada.ts:352-385` (`promptDoAgente`): as skills da bancada entram **só como uma linha de índice** ("peça o conteúdo pelo nome quando precisar"); as skills do usuário entram **inteiras**, até 12.000 caracteres somados.

#### 3.5.2 Como o conteúdo chega (ou não) ao modelo

Confirmo o que os relatórios do Armes dizem: `load()` não tem chamador em `src/` (busquei `.load(`: só a definição em `loader.ts:150`). O índice usa `description` do frontmatter, senão `title`, senão a primeira linha (`loader.ts:125`); como os cartões não têm `description`, o agente vê só o título, por exemplo "Padrões Postgres/PGlite e Drizzle ORM". O texto do prompt promete algo que nenhuma ferramenta entrega. Na prática, **os 7.200 tokens de cartões curados não influenciam nenhuma execução**, e qualquer medição de bancada até hoje mediu as bancadas **sem** os cartões.

Há uma inversão: o conteúdo de origem mais conhecida e revisada (cartões curados) nunca chega; o conteúdo do usuário chega inteiro.

#### 3.5.3 Os cartões não são importações, são reescritas

Comparei cada cartão com a provável origem no ECC atual. A conclusão geral: **os cartões são conteúdo original do Armes inspirado em temas do ECC**, e em vários pontos melhores que a origem (mais densos, presos a uma stack, com contraexemplo). Por exemplo, o ECC usa um envelope de erro próprio (`{error:{code,message,details[]}}`, `skills/api-design/SKILL.md:152-173`) e **não** RFC 9457; não tem `Idempotency-Key`; não tem matriz BOLA/BFLA; não fala de Drizzle em `postgres-patterns`. O campo `source: everything-claude-code` do frontmatter não diz de qual skill nem de qual commit veio cada cartão, o que impede saber se algo ficou desatualizado.

| Cartão | Origem provável no ECC | Mantido | Cortado (valor perdido) | Desatualizado ou contraditório |
|---|---|---|---|---|
| 01 API REST/OpenAPI | `skills/api-design` (524 linhas) | Nomes plurais em kebab-case, sub-recurso verbal, semântica de status, 201 + `Location`, paginação cursor/offset com teto | Convenções de filtro, ordenação, busca e campos esparsos; cabeçalhos de rate limit; estratégia de versionamento; checklist final (`api-design:249-400`, `:509`) | Erro em RFC 9457 é escolha do Armes (o ECC usa envelope próprio); falta o array de erros por campo, que o ECC tem e o RFC 9457 permite como extensão. O relatório de front-end já notou os cortes (`ecc-skills-frontend-qualidade.md:672`) |
| 02 Autorização BOLA/BFLA | Nenhuma skill direta; `agents/security-reviewer.md:52` cita IDOR em uma linha | Conteúdo é do Armes | Não se aplica | **Contradição interna**: "Evite" (linha 24) proíbe buscar por ID e depois decidir com `if`; o "CORRETO" (linhas 36-42) faz exatamente isso. E o predicado do DELETE usa `target.ownerId`, lido da própria linha, e não o ator: é tautológico e não fecha a corrida que o "Faça" (linha 16) promete fechar |
| 03 Postgres/Drizzle | `skills/postgres-patterns` (148 linhas, baseada nas práticas da Supabase) | FK sem índice automático, `timestamptz`, `check()`, SQLSTATE → HTTP | Índice parcial, índice de cobertura (`INCLUDE`), ordem do índice composto (igualdade antes de intervalo), `UPSERT ... ON CONFLICT`, fila com `FOR UPDATE SKIP LOCKED`, consulta que acha FK sem índice, `REVOKE ALL ON SCHEMA public` (`postgres-patterns:20-138`) | Conflitos já apontados pelo relatório de front-end: dinheiro em centavos contra `numeric(10,2)`; IDs `bigint` contra UUID (`ecc-skills-frontend-qualidade.md:578`) |
| 04 Segurança OWASP | `skills/security-review` (609 linhas) e `agents/security-reviewer.md` | Mass assignment, hash de senha, JWT com algoritmo fixo, cabeçalhos, caminhos | Rate limit e operações caras (§7), CSRF com token (§6), segurança de dependências e lockfile (§10), validação de upload (§2), e o bloco "Verification Steps" de cada seção, que torna o item checável | Nada contraditório; só incompleto |
| 05 TDD/contrato | `skills/tdd-workflow` (594 linhas) | Nunca afrouxar teste, `inject()` em processo, matriz de casos por endpoint | **Prova RED/GREEN**: o teste precisa falhar antes pelo motivo certo, e cada tarefa do plano mapeia para alvo de teste, evidência RED e evidência GREEN (`tdd-workflow:22-39`, `:162-206`); commits de checkpoint por estágio (`:72-84`) | O cartão não exige ver o teste falhar; sem isso, o "teste primeiro" vira só "teste junto" |
| 06 Erros/observabilidade | `skills/error-handling` (377 linhas) | Erro de domínio tipado, handler central, não vazar stack | Retry com backoff exponencial e jitter (`:301-346`, aparece só de passagem no cartão 10), mensagens para o usuário final (`:347-365`), padrão Result, checklist (`:366`) | Fastify, Pino e graceful shutdown são escolhas do Armes |
| 07 Migrações | `skills/database-migrations` (502 linhas) | Expand-and-contract, `CONCURRENTLY`, `NOT VALID` + `VALIDATE`, não editar migração aplicada | Princípios forward-only em produção e "UP e DOWN ou marcada irreversível"; checklist de segurança (`:20-38`); `drizzle-kit push` só em desenvolvimento (`:256`); remover código antes de dropar coluna (`:502`) | **Contradição**: o "CORRETO" (linhas 33-36) chama de "Fase 1 Expand" um bloco que faz `UPDATE` sem lote e `SET NOT NULL` na mesma migração. Isso mistura DDL e DML, que o próprio cartão manda evitar (linha 25) e que o ECC proíbe (princípio 3), e antecipa o passo de contrato |
| 08 Revisão anti-slop | `agents/code-reviewer.md` (323 linhas) | Achado com arquivo, linha e contraexemplo; catch mudo; evasão de tipos | Lista de falsos positivos comuns, "zero achados é válido", prova obrigatória para HIGH/CRITICAL (já cobertos em `ecc-filosofia-agentes.md:128-133`) | **Conflito**: o item 5 (promessa sem `await` é bloqueador absoluto) contradiz o falso positivo do ECC para chamadas intencionalmente destacadas com `void` (`code-reviewer.md:99-101`). Como "proibição absoluta", gera achados inventados em log e métricas |
| 09 Arquitetura e MADR | `skills/architecture-decision-records` (180 linhas); `agents/architect.md` foi bloqueado | MADR, drivers mensuráveis, alternativas reais, consequências | Ciclo de vida `proposto → aceito → [obsoleto, substituído por]` com link obrigatório para o substituto; índice dos ADRs; **sinais de detecção de decisão** explícitos e implícitos, com a regra de sugerir o ADR implícito sem criá-lo sem confirmação (`architecture-decision-records:119-162`) | Monólito-primeiro e a aritmética de matriz por script são do Armes |
| 10 Limites de recursos | `agents/performance-optimizer.md` (455 linhas, muito de front: bundle, Lighthouse) | Tetos de payload, paginação, timeouts de banco e de chamadas externas, concorrência limitada, cache com teto | Orçamentos de performance e Web Vitals (são de front-end, cabem na bancada front-end); detecção de vazamento de memória | Nada contraditório |

Itens valiosos que faltam no conjunto e que o catálogo tem (sem repetir as propostas de cartões de front-end de `ecc-skills-frontend-qualidade.md:605-615`):

1. **TypeScript estrito** (`typescript-patterns`, 477 linhas, já citada no relatório de front-end como teste de exemplos): é a stack padrão dos projetos e o lugar natural para as regras de `as any`, `unknown`, uniões discriminadas e `exactOptionalPropertyTypes` que hoje estão espalhadas pelos cartões 04 e 08.
2. **Prova RED/GREEN** (de `tdd-workflow`) e **vocabulário de estado** (de `terminal-ops`): mais úteis como regra na descrição de ferramenta (`concluir_fase`, `definir_tarefas`) do que como cartão, seguindo a lição medida.
3. **Sinais de decisão** (de `architecture-decision-records`): servem à decisão 3 (suposição visível), não só ao cartão 09.
4. **Cartões condicionais à stack**: `react-testing`, `vite-patterns`, `prisma-patterns`, `nestjs-patterns`, `redis-patterns` só fazem sentido depois que o plano fixa a stack (a ideia `DAILY` vs `LIBRARY` do `agent-sort`).

#### 3.5.4 Problemas do importador e do sanitizador

Conferidos no código; a simulação abaixo replica a lógica de casamento do importador num script meu, só de leitura (`C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/tools/sim-import.mjs`), sem executar nada do ECC nem do Armes.

1. **`--import` contra o ECC atual sobrescreve cartões bons com arquivos errados.** Os aliases esperam nomes planos como `api-design.md` (`scripts/import-ecc.mjs:55-66`), mas o ECC guarda skills como `skills/<nome>/SKILL.md`. Resultado da simulação: os slots 01, 02, 03, 04, 07 e 09 não casam com nada; o 05 casa com `.opencode/commands/tdd.md`, o 06 com `skills/openclaw-persona-forge/references/error-handling.md` (referência de um gerador de personas), o 08 com `.kiro/agents/code-reviewer.md` e o 10 com `.kiro/steering/performance.md`. Como 4 slots casaram, o fallback não roda, e `importFromSource` grava esses 4 arquivos por cima dos cartões curados em pt-BR (`:351-363`), cortados em 95 linhas, e depois `syncManifest` recalcula os hashes. O `--verify` seguinte **passa**, porque compara com o hash recém-gravado. Se nenhum slot casasse, o fallback copiaria os 10 primeiros `.md` em ordem de pasta (`:366-373`), que no ECC são `SKILL.md` de `.agents/skills/` com o mesmo nome base `skill.md`, sobrescrevendo uns aos outros.
2. **`--sync-manifest` reescreve os cartões em silêncio** (`:223-225`): se o texto sanitizado difere do arquivo, grava por cima. O equivalente no ECC (`build-pi-core.js --check`) só **compara e falha**.
3. **Três limites de linha diferentes**: importação e sincronização cortam em 95 (`:222`, `:360`), a verificação aceita até 110 (`:323`), o sanitizador TS corta em 110 (`ecc-sanitizer.ts:236`). Um cartão de 100 linhas passa na verificação e é cortado na próxima sincronização.
4. **Corte silencioso em vez de recusa**: `sanitizeEccMarkdown` faz `slice(0, maxLines)` (`ecc-sanitizer.ts:257-258`). Um cartão longo perde o fim sem erro, e o fim é justamente onde ficam "Evite" e "Contraexemplo", e às vezes o fechamento de um bloco de código. Para skills do usuário, `sanitizarSkill` recusa acima de 16.000 caracteres mas corta acima de 110 linhas (`registry.ts:83-84`).
5. **Varredura fraca comparada ao `pi-core`**: o sanitizador remove comentários HTML e chaves de frontmatter executáveis. Não verifica URLs fora de allowlist, segredos, caminhos de pasta de usuário, formas de baixar e executar, Unicode invisível ou bidirecional, nem metadados de autoridade (`tools`, `allowed-tools`). O `build-pi-core.js` cobre os cinco primeiros.
6. **Bloqueio de conteúdo por nome de arquivo**: `architect.md` é bloqueado pelo motivo "empurra microsserviços cedo demais" (`ecc-sanitizer.ts:16-20`). É uma política de conteúdo implementada como regra de sistema de arquivos. Efeitos: (a) `agents/code-architect.md` passa, porque o nome é outro; (b) `src/tecnicas/registry.ts:70` aplica a mesma lista a **qualquer técnica**, então uma técnica do usuário com um arquivo `architect.md` é recusada com uma mensagem sobre o ECC.
7. **Duas listas de bloqueio duplicadas** (`import-ecc.mjs:21-35` e `ecc-sanitizer.ts:15-81`): já apontado em `armes-docs.md:230`. Acrescento a causa: o `.mjs` não importa o `.ts` sem build, por isso a duplicação; a saída é gerar um JSON único que os dois leem.
8. **Aviso de licença trocado**: o MIT pede que o aviso de copyright acompanhe cópias substanciais. O `bancadas/ecc/LICENSE` tem o corpo MIT, mas a linha de copyright é do Armes; a do ECC ("2026 Affaan Mustafa") não aparece. Como os cartões são reescritas, a obrigação é pequena (inferência jurídica, não sou advogado), mas o arquivo que diz servir de atribuição deveria manter o aviso original.
9. **Proveniência sem âncora**: nenhum campo liga o cartão a `skills/<nome>/SKILL.md` e a um commit do ECC. O `SKILL-PLACEMENT-POLICY.md` do próprio ECC exige origem, data, confiança e autor para tudo que é importado.

#### 3.5.5 Execução zero e o limite de 16 mil caracteres e 110 linhas ainda servem?

**Execução zero: sim, e o próprio ECC chegou à mesma conclusão por outro caminho.** O `pi-core` exclui tudo que baixa e executa ou depende de hooks; a avaliação de candidatos foi **desligada** porque interceptar em JavaScript e copiar diretórios não isolam código (`docs/architecture/eval-harness-frameworks.md:245-290`); o cofre de memória não executa nada e não tem ferramenta de promoção. Ajustes que proponho: incluir na política os metadados de autoridade (`tools`, `allowed-tools`) e as formas de download (`npx -y` e outras) como texto proibido dentro de cartões, não só como extensão de arquivo.

**Limite por arquivo: serve como teto de segurança, mas mede a coisa errada.**
- 110 linhas não é tamanho: 110 linhas de 145 caracteres dão 16 mil caracteres, perto de 4 mil tokens. Os cartões atuais têm 36 a 49 linhas e cerca de 700 tokens; o teto real de custo deveria ser **tokens por agente no prefixo** (soma dos cartões ligados ao papel), não linhas por arquivo.
- Ele força a curadoria, o que é bom: só 18% do catálogo cabe. Sem o limite, alguém colaria skills de 20 KB e encheria o prefixo.
- O que precisa mudar: (a) **recusar** em vez de cortar; (b) um único número em todo lugar; (c) um teto por agente em tokens estimados, verificado ao carregar a bancada; (d) se algum dia o Armes quiser skills maiores, o caminho é divulgação progressiva (corpo curto no prefixo e referência carregada sob demanda por ferramenta), não subir o limite.

---

## 4. Fluxo de desenvolvimento que o ECC impõe ou sugere (no meu escopo) e pontos de decisão humana

O fluxo de construção de software (pesquisa, plano, TDD, revisão, commit) já foi descrito em `ecc-skills-planejamento.md` e `ecc-commands-hooks-rules.md`. No meu escopo, o ECC impõe um **fluxo de evolução do próprio harness**, que é o que mais interessa ao Armes como produto medido:

1. **Observar**: rastro e estado (sessões, ferramentas, risco, custo) gravados antes de qualquer proposta (`ECC-2.0-REFERENCE-ARCHITECTURE.md`, seção de laço de autoaperfeiçoamento).
2. **Propor**: cada melhoria é um candidato com hash e referências de rastro e evidência, nunca um arquivo editado direto (`harness_eval.rs:193-214`).
3. **Verificar**: mesmas sementes para candidato e base; limiares explícitos; pelo menos um candidato rejeitado para provar que o verificador discrimina; sinal consistente por par, senão inconclusivo.
4. **Promover**: ponteiro ativo trocado de forma atômica, com auditoria imutável. **Decisão humana**: o operador ativa a base inicial e decide rodar a promoção; nada muda configuração de harness em execução (`ecc2/README.md:92`).
5. **Reverter**: checagem de saúde depois de promover; falha volta ao anterior com evidência.

Outros pontos de decisão humana no escopo:
- **Memória**: o agente grava como não revisada; só o humano promove para regra, ADR ou runbook. Escopo de usuário só com opt-in.
- **Curadoria**: incluir ou excluir uma skill é decisão registrada com motivo (`CURATION.md`); exceção de varredura exige motivo na allowlist.
- **Orçamento e conflito** no `ecc2`: pausam sessões sozinhos; retomar é humano (`resume`).
- **ADR implícito**: sugerir, não criar sem confirmação (`architecture-decision-records:129`).

---

## 5. Economia e eficiência

- **Tamanho do catálogo como custo**: 328 skills com média de cerca de 11 KB. Carregar descrições de todas no contexto custaria dezenas de milhares de caracteres; por isso o ECC investiu em perfis de instalação (`manifests/install-profiles.json`), perfis de contexto (`lean@1` com 3 skills de cara e o resto roteado, já analisado em `ecc-commands-hooks-rules.md:188`) e recomendação léxica (`consult.js`, limite 5).
- **O Armes já é mais barato no formato**: cartões de cerca de 700 tokens contra 1 a 6 mil tokens de uma skill do ECC (confirmado em `ecc-skills-frontend-qualidade.md:284`). Com 2 a 4 cartões por papel, o custo de pôr o corpo inteiro no prefixo seria de 1.400 a 3.000 tokens por agente, lidos do cache na maioria dos turnos (inferência sobre o efeito no preço; depende do provedor e da regra de cache de cada um).
- **`ecc2` mede por sessão**: tokens de entrada e saída, chamadas de ferramenta, arquivos alterados, duração e custo; e aplica **teto rígido** global e por perfil. A decisão 2 do dono proíbe fixar teto de custo; esse mecanismo **não** deve virar padrão.
- **Risco por padrão de texto custa zero token**: a nota de risco do `ecc2` é determinística. Serve para decidir quando gastar verificação, sem perguntar a um modelo.
- **Reaproveitar antes de criar**: a atribuição prefere sessão ociosa a sessão nova (`ReusedIdle` antes de `Spawned`), o que preserva contexto e cache. O Armes já faz algo parecido com sessões de chefe persistentes.
- **"Não medida" não é "saudável"**: o bug do painel de saúde de skills (#2463, citado em `health.js:30-37`) mostrava verde para skill sem dados; o relatório de comandos e hooks lembra outro caso, o cost-tracker com 2.340 linhas zeradas (`ecc-commands-hooks-rules.md:272`). Telemetria sem checagem de sanidade mente.
- **O que o ECC não mediu**: nenhum dos documentos do meu escopo traz medida de efeito das skills na qualidade da entrega nem do custo de carregá-las. O `pi-core` prova que carrega offline, não que melhora o resultado.

---

## 6. Qualidade e verificação

| Problema | Mecanismo do ECC (no escopo) | Onde |
|---|---|---|
| Conteúdo importado perigoso ou com dependência escondida | Curadoria com regras escritas, motivo por exclusão, varredura que falha a build e `--check` no CI | `manifests/pi-core.json`, `scripts/build-pi-core.js`, `pi/core/CURATION.md` |
| Melhoria do harness que só parece melhor | Mesmas sementes, mínimo de pares, diferença média, taxa de vitória, candidato rejeitado obrigatório, inconclusivo se o sinal muda | `harness_eval.rs`, `evaluator-rag-prototype.md:164-174` |
| Alucinação de estado ("não existe decisão sobre X") | Leitura de memória recusa varredura incompleta antes de afirmar ausência | `ecc-memory-vault.md`, seção de completude |
| Memória que vira instrução | `trust: unreviewed` fixo; promoção só para artefato governado, por humano | `ecc-memory-vault.md:17-23` |
| Entrega dada como pronta sem prova | Item de trabalho com validador fixo na criação; vocabulário fechado de estado | `verified-work-item-outcomes.md`, `skills/terminal-ops/SKILL.md:72-79` |
| Dois agentes estragando o trabalho um do outro | Conflito por atividade de arquivo, fila de merge que bloqueia worktree suja ou em conflito | `ecc2/src/session/manager.rs:1322`, `:2177` |
| Ação destrutiva do agente | Nota de risco com motivo e ação sugerida; agent-security-hardening exige validação na fronteira da ação | `observability/mod.rs`, `skills/agent-security-hardening/SKILL.md` |
| Painel verde mentiroso | "Não medida" como balde próprio | `health.js:30-40` |
| Exemplo de skill que não compila | Teste que compila os exemplos (já em `ecc-skills-frontend-qualidade.md:331`) | `tests/skills/typescript-patterns.test.js` |

O que o ECC **não** resolve no meu escopo: não há verificação de que uma skill carregada muda o comportamento do agente; o `skill-comply` (já coberto em `ecc-skills-verificacao.md`) é o único que tenta, rodando agentes.

---

## 7. Evidências de efeito e limitações

- **`ecc2`**: testes unitários de integridade de candidato, de limiares e de ordem de chamada do avaliador (`harness_eval.rs:1-190`). Provam que a aritmética e a imutabilidade funcionam, não que alguma configuração melhorou algo. O README diz que notas e evidências são afirmações do operador e que não há significância estatística (`ecc2/README.md:92`).
- **`pi-core`**: CI prova que o perfil está atualizado e carrega offline no Pi. Não mede efeito.
- **`unified-memory`**: 24 checagens de conformidade estrutural; o próprio README diz que não é resultado da suíte inteira nem recibo de implantação.
- **`eval-harness`**: execução desligada; o exemplo só inspeciona código-fonte e verifica recibos. Nenhuma nota.
- **`evaluator-rag-prototype`**: os cenários mais novos dizem que as decisões são ilustrativas, não checagens executadas.
- **Catálogo**: nenhuma skill do meu escopo traz eval de efeito. As estatísticas de tamanho deste relatório são medidas minhas, não do ECC.
- **Limitação geral**: o ECC é honesto ao separar evidência estrutural (arquivo existe, hash confere) de evidência de comportamento (o agente fez melhor). Quase toda a evidência que ele tem é do primeiro tipo. O Armes tem bench com efeito medido; nesse ponto está à frente, e não deve trocar medida de efeito por checagem estrutural.

---

## 8. O que trazer para o Armes

Ordem pensada por dependência: primeiro consertar o que está quebrado (cartões contraditórios, importador destrutivo), depois fazer o conteúdo chegar ao modelo com medida, depois o resto. Custos em tokens são estimativas (4 caracteres por token); custo de engenharia é ordem de grandeza.

### 8.1 Corrigir os cartões contraditórios antes de ligá-los

- **Origem**: comparação da seção 3.5.3 com `skills/database-migrations`, `agents/code-reviewer.md`, `skills/tdd-workflow`.
- **Forma no Armes**:
  - Cartão 02: trocar o "CORRETO" por uma única consulta com o predicado do ator no `WHERE` (`and(eq(id), eq(tenantId, ator.tenantId))`), conferindo `rowCount` para decidir entre 404 e 403 conforme o contrato; e tirar a contradição com o "Evite".
  - Cartão 07: dividir o "CORRETO" em três migrações rotuladas (expand com coluna nula; backfill em lotes como migração de dados separada; contract com `SET NOT NULL` em release posterior) e incluir "forward-only em produção" e "`drizzle-kit push` só em desenvolvimento".
  - Cartão 08: rebaixar o item 5 de "proibição absoluta" para "exige `void` explícito e comentário quando a chamada é destacada de propósito" e acrescentar uma linha "zero achados é válido".
  - Cartão 05: acrescentar a prova RED: rodar o teste novo e registrar que falhou pelo motivo esperado antes de implementar.
- **Arquivos**: `bancadas/ecc/skills/02-*.md`, `05-*.md`, `07-*.md`, `08-*.md`; `bancadas/ecc/manifest.json` (hashes, depois da 8.3).
- **Custo**: algumas horas de edição; zero token em execução.
- **Medir**: o teste de typecheck dos blocos "CORRETO" proposto em `ecc-skills-frontend-qualidade.md:683` pega erro de compilação, mas não contradição; para isso, revisão humana com uma pergunta por cartão: "o exemplo correto obedece a todas as linhas do Evite?".

### 8.2 Fazer os cartões chegarem ao modelo, decidido por medida

- **Origem**: o achado de que `load()` não tem chamador (seção 3.5.2) e o formato barato dos cartões.
- **Forma no Armes**: duas variantes para o bench decidir, sem adotar nenhuma antes da medida:
  - (A) **Corpo no prefixo**: em `promptDoAgente`, depois do prompt do papel, uma seção "Cartões desta função" com o corpo sanitizado dos cartões ligados ao papel (2 a 4), com teto em tokens por agente (por exemplo 3.000) checado ao carregar a bancada em `src/workbench/bancada.ts:194`. É estável por agente, então fica no prefixo em cache, o que respeita a lição medida sobre não quebrar o cache.
  - (B) **Ferramenta `ler_skill(nome)`** que chama `loader.load` (proposta já registrada em `armes-docs.md:60`). Custa um turno e depende de o modelo decidir chamar.
  - Corrigir também o texto "peça o conteúdo pelo nome" enquanto nenhuma das duas existir: hoje é uma instrução impossível.
- **Arquivos**: `src/workbench/bancada.ts:352-385`, `src/workbench/loader.ts:150-173`, `docs/TECNICAS.md:48`.
- **Custo**: (A) mais 1.400 a 3.000 tokens de prefixo por agente, lidos do cache depois do primeiro turno; (B) um turno extra por cartão lido.
- **Medir**: rodada pareada na bancada API (mesmas tarefas, mesmo modelo, com e sem cartões) contando violações detectáveis por busca ou AST no código gerado, cada uma ligada a uma linha de "Evite" (`as any`, `catch {}` vazio, objeto de entrada sem `additionalProperties: false`, `limit` sem `maximum`, `inArray` sem guarda de vazio), mais sucesso nos testes, custo e taxa de acerto de cache. Usar o portão da 8.10. Se não houver diferença, os cartões ficam como documentação, e a lição "prosa no prompt não ajuda" ganha mais um dado.

### 8.3 Importador seguro e com âncora no upstream

- **Origem**: `scripts/build-pi-core.js --check`, `docs/SKILL-PLACEMENT-POLICY.md` (proveniência) e os defeitos da seção 3.5.4.
- **Forma no Armes**:
  - Retirar o modo `--import` (ou fazê-lo recusar quando o destino já tem cartões). No lugar, um modo `--diff-upstream <pasta-do-ECC>` **só de leitura**, que compara o hash atual de cada skill de origem com o hash gravado na curadoria e lista o que mudou no upstream, para um humano decidir se recura o cartão.
  - `manifest.json` versão 2: cada item ganha `upstream: { skill: "skills/api-design/SKILL.md", commit: "bf100d5", sha256: "...", curadoEm: "2026-12-08" }` e `tipo: "reescrita"`.
  - `--sync-manifest` passa a só comparar e falhar quando o arquivo diverge; gravar exige `--write`.
  - Um único limite de linhas (o mesmo do sanitizador) e uma única lista de bloqueio, num JSON que o `.mjs` e o `.ts` leem.
- **Arquivos**: `scripts/import-ecc.mjs`, `src/workbench/ecc-sanitizer.ts`, `bancadas/ecc/manifest.json`, testes em `test/`.
- **Custo**: um a dois dias; zero token.
- **Medir**: teste que monta uma pasta com o layout do ECC (`skills/<nome>/SKILL.md`, `.kiro/`, `.opencode/`) e prova que os cartões não mudam; teste que edita um cartão à mão e prova que `--verify` e `--sync-manifest` (sem `--write`) falham.

### 8.4 Varredura no padrão do `pi-core`, recusando em vez de cortar

- **Origem**: `scripts/build-pi-core.js:255-330` e `manifests/pi-core.json` (allowlist com motivo).
- **Forma no Armes**: no `sanitizeEccMarkdown` (que também serve às skills do usuário), acrescentar: host de URL fora de allowlist; formatos de segredo; caminho absoluto de pasta de usuário (Windows incluso); formas de baixar e executar (`curl|sh`, `npx -y`, `npx pkg@versão`, `npx create-*`, `pipx install`); caracteres invisíveis e bidirecionais; remoção de `tools` e `allowed-tools` do frontmatter; allowlist com caminho, trecho e motivo para menções legítimas. Acima do limite de linhas ou caracteres, **recusar com erro** (hoje corta em silêncio em `ecc-sanitizer.ts:257-258`).
- **Arquivos**: `src/workbench/ecc-sanitizer.ts`, `src/tecnicas/registry.ts:83-84`, testes.
- **Custo**: um dia; zero token.
- **Medir**: um caso de teste por regra; zero falsos positivos nos 10 cartões e nas skills de usuário que já existirem; contar recusas reais no registro de técnicas.

### 8.5 Curadoria explícita no lugar do bloqueio por nome

- **Origem**: `pi/core/CURATION.md` e `docs/skill-adaptation-policy.md`.
- **Forma no Armes**: `bancadas/ecc/curadoria.json` com uma entrada por skill do commit fixado do ECC (decisão: virou cartão N, candidata, ou excluída com motivo) e um `bancadas/ecc/CURATION.md` gerado dele. O Apêndice A deste relatório serve de primeiro rascunho. A lista de bloqueio fica só para tipos executáveis; `architect.md` sai da lista, e o motivo (monólito primeiro) passa a ser uma linha de exclusão de curadoria. O registro de técnicas para de recusar arquivo de usuário chamado `architect.md` (`src/tecnicas/registry.ts:70`).
- **Arquivos**: `bancadas/ecc/curadoria.json`, `bancadas/ecc/CURATION.md`, `src/workbench/ecc-sanitizer.ts:15-21`.
- **Custo**: meio dia; zero token.
- **Medir**: teste que falha quando o `--diff-upstream` encontra uma skill nova no upstream sem decisão de curadoria, para nada entrar ou sumir sem registro.

### 8.6 Aviso de licença e proveniência corretos

- **Forma no Armes**: `bancadas/ecc/LICENSE` com o aviso original do ECC ("Copyright (c) 2026 Affaan Mustafa") seguido da linha do Armes; frontmatter dos cartões com `origem: skills/<nome>@bf100d5` e `adaptacao: reescrita`.
- **Custo**: minutos. **Medir**: o `--verify` passa a exigir os dois avisos e o campo `origem`.

### 8.7 Endurecer o runtime do Armes com `agent-security-hardening`

- **Origem**: `skills/agent-security-hardening/SKILL.md`, passos 3 e 5 e o portão de verificação.
- **Forma no Armes**:
  - Em `resolveFrom` (`src/agent/permissions.ts:97-113`), para caminhos de escrita: recusar componentes com nome reservado do Windows (com ou sem extensão), `:` fora do prefixo de unidade e componentes terminados em ponto ou espaço, em qualquer plataforma.
  - Teste com segredo sentinela: pôr um valor falso numa variável de `scrubEnv` e provar que ele não aparece em log do núcleo, rastro, saída de ferramenta guardada nem contexto do modelo.
  - Para as ferramentas com efeito irreversível que existirem (apagar, publicar), a autorização fica no ponto de entrada da ferramenta, não no prompt.
- **Arquivos**: `src/agent/permissions.ts`, testes de permissões.
- **Custo**: um dia; zero token.
- **Medir**: os 6 comportamentos do portão da skill viram testes; contar recusas em execuções reais (esperado perto de zero, para mostrar que não atrapalha).

### 8.8 Aviso de fim de bancada estruturado e com estado exato

- **Origem**: `ecc2/src/comms/mod.rs:30-50` (`Completed{resumo, arquivos_alterados}`, `Conflict`) e o vocabulário de `skills/terminal-ops/SKILL.md:72-79`.
- **Forma no Armes**: o aviso bancada → chefe deixa de ser "nome + uma frase" e vira um registro montado **pelo núcleo**, não pelo modelo: `estado` (inspecionado, alterado, verificado, bloqueado), `arquivosAlterados` (do snapshot git da execução), `comandoDeProva` e resultado (da verificação antes de parar), `pendencias` e uma frase do modelo. Na descrição da ferramenta de conclusão, uma regra curta: "verificado" só com o comando que prova e o resultado dele; sem isso, use "alterado". Segue a lição medida de pôr a regra na descrição da ferramenta, não no prompt geral.
- **Arquivos**: `src/projects/orquestracao.ts`, `src/projects/manager.ts`, `src/workbench/git-snapshot.ts`, `src/projects/fases.ts` (descrição de `concluir_fase`), `src/agent/profile.ts`.
- **Custo**: cerca de 50 a 120 tokens a mais por aviso no contexto do chefe.
- **Medir**: auditoria por amostra: de cada aviso "verificado", re-rodar o comando de prova e contar quantos passam; pedidos de correção do usuário depois de um "pronto".

### 8.9 Conflito de escrita entre bancadas do mesmo projeto

- **Origem**: `ecc2/src/session/manager.rs:1322-1420`.
- **Forma no Armes**: o núcleo já sabe o que cada execução escreveu (snapshot git por execução). Se duas bancadas ativas no mesmo projeto escreverem o mesmo arquivo na mesma janela, o chefe recebe um aviso de conflito com os dois diffs e a segunda bancada fica parada até o chefe decidir. Leituras não contam.
- **Arquivos**: `src/workbench/git-snapshot.ts`, `src/projects/manager.ts`, `src/projects/orquestracao.ts`.
- **Custo**: zero token, a não ser quando há conflito.
- **Medir**: conflitos detectados por projeto e regressões por sobrescrita que escaparam (comparar com o histórico de commits).

### 8.10 Portão de promoção pareado para técnicas

- **Origem**: `ecc2/src/harness_eval.rs:460-566` e as regras de `docs/architecture/evaluator-rag-prototype.md:164-174`.
- **Forma no Armes**: em `src/tecnicas/metricas.ts` e no bench, um relatório de comparação "candidata contra ativa" com: mesmas tarefas e sementes para as duas; número de pares; diferença média de sucesso, custo e turnos; taxa de vitória por par; **inconclusivo se as diferenças por par mudam de sinal**; e a exigência de que a rodada tenha pelo menos um caso reprovado pelo verificador, para provar que ele discrimina (o bench do Armes já mediu um verificador final que não discriminou). A saída é uma recomendação (promover, recusar, inconclusivo); **a promoção continua humana**. A tabela de resultados fica só de acréscimo (gatilhos que proíbem UPDATE e DELETE, como em `ecc2/src/session/store.rs:505-512`).
- **Arquivos**: `src/tecnicas/metricas.ts`, `docs/TECNICAS.md:75-76`, `bench/lib/`.
- **Custo**: o das rodadas do bench, que já existem.
- **Medir**: promoções desfeitas depois (deve cair); rodadas declaradas inconclusivas em vez de promovidas por ruído.

### 8.11 "Sem medida" não pode parecer saudável

- **Origem**: `scripts/lib/skill-evolution/health.js:30-40`.
- **Forma no Armes**: na interface de técnicas, `taxaSucesso: null` (que a API já devolve sem amostras, `docs/TECNICAS.md:69`) aparece como "sem medida", nunca em verde e nunca ordenado junto das medidas. Os cartões ECC entram nessa categoria até a 8.2 rodar.
- **Custo**: horas. **Medir**: nenhuma técnica sem amostras com selo positivo.

### 8.12 Memória nativa em TypeScript com o contrato do cofre e o esquema do `ck` (decisão 1)

- **Origem**: `docs/design/ecc-memory-vault.md`, `examples/unified-memory/README.md`, `skills/ck/SKILL.md:63-81` e `:155-156`.
- **Forma no Armes**:
  - **Fonte da verdade em Markdown** dentro do projeto (por exemplo `plano/memoria/<tipo>/<id>.md`), com índice no SQLite do núcleo; tipos mínimos: decisão, fato, lição, passagem (handoff) e suposição.
  - **Confiança fixa "não revisada"**; promover é um ato humano que move o conteúdo para o plano ou para um ADR (um cartão no chat: "levar para o plano?"). O núcleo não oferece ferramenta de promoção ao agente.
  - **Só criação**: substituição é documento novo com link; a busca normal devolve só os ativos.
  - **Recusar segredos antes de gravar**, com a varredura da 8.4.
  - **Passagem no fim de cada execução** com o esquema do `ck`: resumo de até 10 palavras, onde parou (arquivo, feature ou bug), próximos passos em ordem, decisões com o que e por que, bloqueios. Gerada **dentro** da chamada final da bancada (um campo da ferramenta de conclusão), sem chamada extra de modelo.
  - **Brief curto na abertura da sessão do chefe** (100 a 200 tokens), com detecção de deriva: commits e arquivos alterados no git desde a última passagem, fora do Armes. Entra no começo da sessão, não no meio, para não quebrar o cache (lição medida).
  - **Busca que truncou não afirma ausência**: o resultado diz "busca incompleta" em vez de "não existe".
  - O mapa do código fica com os relatórios de graphify; aqui só registro que o `codebase-onboarding` e o `content-hash-cache-pattern` (cache por hash de conteúdo, para atualizar o mapa só onde o arquivo mudou) são as skills do catálogo que servem de insumo.
- **Arquivos**: um módulo novo `src/memoria/` (cofre e índice), `src/projects/chefe.ts`, `src/projects/fases.ts`, `src/projects/orquestracao.ts`.
- **Custo**: 100 a 200 tokens por sessão de chefe; cerca de 150 tokens de saída por execução de bancada; engenharia de uma a duas semanas.
- **Medir**: perguntas repetidas ao usuário (pergunta igual a uma já respondida) por projeto; retrabalho por erro de continuidade (correção que desfaz decisão registrada); custo por projeto.

### 8.13 Sinais de decisão viram suposições visíveis (decisão 3)

- **Origem**: `skills/architecture-decision-records/SKILL.md:119-134` (sinais explícitos e implícitos; implícito é sugerido, não criado sem confirmação).
- **Forma no Armes**: quando o agente toma uma decisão técnica menor que casa com um sinal implícito (comparou duas bibliotecas e escolheu, escolheu desenho de esquema, estratégia de autenticação, infraestrutura), ele grava uma entrada "suposição" na memória (8.12), com status "proposta", o que e por que; a interface mostra a lista para o usuário revisar. Se a decisão muda o produto, vira pergunta (`perguntar`), uma por vez, com opções e recomendação. A regra entra na descrição da ferramenta `perguntar` e da ferramenta de conclusão, não no prompt geral.
- **Arquivos**: `src/projects/fases.ts` (descrições de ferramenta), `src/memoria/`, interface do chat.
- **Custo**: dezenas de tokens por suposição.
- **Medir**: proporção de suposições revertidas pelo usuário (se for alta, o critério de "muda o produto" está frouxo); perguntas por projeto.

### 8.14 Nota de risco determinística para escolher onde gastar verificação (decisão 2)

- **Origem**: `ecc2/src/observability/mod.rs:60-235`.
- **Forma no Armes**: uma nota de risco por diff de execução, calculada sem modelo: caminhos sensíveis (migrações, autenticação, `package.json`, workflows de CI, `.env`), raio (muitos arquivos) e irreversibilidade (comandos destrutivos no rastro). A nota não muda o nível escolhido pelo usuário; ela só decide **onde** o nível gasta.
- **Arquivos**: `src/core/loop/` (detectores), `src/workbench/git-snapshot.ts`.
- **Custo**: zero token para calcular.
- **Medir**: defeitos achados por token de verificação, por faixa de risco.

### 8.15 Onde cada item roda nos três níveis de verificação

A pergunta do nível é do chefe, uma vez, na abertura do projeto, com "Equilibrada" como recomendação, e pode ser trocada por bancada nos ajustes (`src/ajustes/index.ts`). Só listo o que é deste relatório; os outros relatórios tratam do resto.

| Item | Econômica | Equilibrada | Forte |
|---|---|---|---|
| Varredura de cartões e skills (8.4) | Sempre, ao carregar | Sempre | Sempre |
| Cartões no prefixo (8.2), se a medida aprovar | Sim (geração, não verificação; custo em cache) | Sim | Sim |
| Aviso estruturado com estado exato (8.8) | Sim | Sim | Sim, e re-execução do comando de prova por outro processo |
| Conflito de escrita entre bancadas (8.9) | Sim | Sim | Sim |
| Nota de risco (8.14) | Calcula; risco alto só dispara as checagens determinísticas do projeto (build, tipos, testes) e um aviso ao usuário | Risco "revisar" ou acima: revisor do mesmo provedor com o cartão 08 corrigido e o portão de 4 perguntas | Todos os diffs: verificador de outro provedor (o que já existe em `src/projects/fases.ts`) |
| Detecção de deriva da memória (8.12) | Sim (git, sem modelo) | Sim | Sim |
| Portão pareado (8.10) | Fora dos níveis: é do bench | | |

### 8.16 O que NÃO trazer, e por quê

| Item do ECC | Por que não |
|---|---|
| `ecc2` como produto (TUI ratatui, daemon, sessões em processos separados, tmux) | O Armes já é o painel (Electron) com chefe e bancadas; reescrever em Rust ou rodar ao lado viola a decisão de tudo nativo em TypeScript e duplica o núcleo |
| Teto rígido de orçamento que pausa sessões (`enforce_budget_hard_limits`) | A decisão 2 proíbe fixar teto de custo; no máximo um limite opcional que o usuário liga |
| Mostrar risco e orçamento a cada turno no contexto | O bench mediu 2,8 vezes o custo ao mostrar orçamento por turno (quebra o cache); risco vai para a interface e para o núcleo, não para o prompt |
| Instalação seletiva, perfis de instalação, carriers, adaptadores por harness | O Armes não se instala em harness alheio; a bancada referencia cartões, não copia |
| `src/llm` (Python) | O `pi-ai` cobre a abstração; só a regra de remover `<think>` com formato declarado merece conferência nos caminhos locais do `pi-ai` que não conferi |
| Cofre de memória como servidor MCP e o `ck` com scripts Node e hook | Decisão 1: reimplementar o contrato em TypeScript; executar os scripts viola execução zero |
| `eval-harness` com cápsulas e classes de efeito | O próprio ECC desligou a execução; o bench do Armes já mede efeito, que é o que falta no ECC |
| Avaliador com RAG e base vetorial | Infraestrutura sem necessidade; as regras de promoção (8.10) bastam |
| `consult.js` (recomendação léxica de componentes) | O chefe já escolhe a bancada; um pré-filtro léxico só faria sentido com centenas de bancadas |
| AURA, x402, plugins e marketplaces | Fora do objetivo |
| Catálogo inteiro ou pacotes de linguagem por padrão | 218 skills são de baixa relevância; o ECC precisou de roteadores (`agent-sort`, `ecc-guide`, `prompt-optimizer`) para navegar no próprio catálogo, o que é um aviso contra inchar as bancadas |
| `council`, `santa-method` e verificador final como padrão | O bench mediu verificador final que dobrou o custo sem discriminar; ficam, no máximo, no nível Forte e só depois de passar pelo portão 8.10 |
| `security-scan`, `repo-scan`, `ui-to-vue`, `ios-icon-gen` e afins | Executam pacote de terceiros ou baixam coisas em tempo de execução |

---

## 9. Riscos e antipadrões

1. **Ligar cartões contraditórios**: se a 8.2 vier antes da 8.1, o agente aprende o "CORRETO" do cartão 02 (o mesmo padrão que o cartão proíbe) e o do 07 (DDL e DML juntos). Conteúdo curado errado é pior que nenhum, porque ganha autoridade.
2. **Importador que "funciona" e destrói**: o `--import` atual grava arquivos errados por cima dos cartões e o `--verify` passa logo depois. Verificação que compara com o hash que acabou de gravar não protege de nada.
3. **Corte silencioso**: cortar em 95 ou 110 linhas sem erro produz guia incompleto, às vezes com bloco de código aberto. Recusar é mais seguro.
4. **Bloqueio por nome como política de conteúdo**: dá falsa segurança (`code-architect.md` passa) e atrapalha o usuário (técnica com `architect.md` recusada).
5. **Cartões presos a uma stack** (Fastify, TypeBox, Drizzle, PGlite): se o plano escolher outra stack, o exemplo engana (já apontado em `ecc-skills-frontend-qualidade.md:577`). Agravante deste relatório: quase todo o conteúdo específico de stack dos cartões é do Armes, não do ECC; não há upstream para atualizar, então a manutenção é toda do Armes.
6. **Inchaço do catálogo**: só 18% das skills do ECC cabem nos limites, e mesmo assim o próprio ECC precisou de roteadores. Cada cartão novo precisa passar pela 8.2 e pela 8.10 antes de ficar.
7. **Memória que vira instrução**: se a passagem de uma execução for lida como regra na seguinte, um erro se propaga. O contrato "não revisada" e a promoção só por humano existem para isso.
8. **Telemetria otimista**: painel verde sem dados (bug do ECC) e contadores zerados que ninguém confere. Toda métrica nova precisa de "sem medida" e de checagem de sanidade.
9. **Goodhart na varredura**: busca por frase de injeção gera falso positivo (`story-lifecycle:87` só cita o exemplo). Allowlist com motivo, não lista de palavras crescente.
10. **Confundir evidência estrutural com efeito**: hash conferido, arquivo presente e perfil que carrega não dizem nada sobre qualidade da entrega. O ECC é explícito sobre isso; o Armes deve manter a medida de efeito do bench como critério.

---

## 10. Licença e cuidados para adaptar

- **ECC**: MIT, "Copyright (c) 2026 Affaan Mustafa" (`LICENSE`). `ecc2/Cargo.toml` e `pi/core/package.json` também declaram MIT. Permite copiar, modificar e redistribuir, desde que o aviso e a permissão acompanhem cópias substanciais.
- **Origens de terceiros dentro do catálogo**: `react-performance` adapta as práticas da Vercel (citado na própria skill); `postgres-patterns` diz seguir as práticas da Supabase; `ck` é de origem comunitária (autor e repositório no frontmatter; não conferi a licença do repositório original). Ao reescrever ideias dessas skills, citar a origem no `curadoria.json`.
- **Para o Armes**:
  - Reimplementar contratos (memória, portão de promoção, mensagens tipadas, varredura) em TypeScript, com testes próprios, não exige nada da licença: são ideias.
  - Os cartões atuais são reescritas em pt-BR com conteúdo majoritariamente próprio; manter o aviso original do ECC no `bancadas/ecc/LICENSE` (8.6) resolve qualquer dúvida sobre os trechos que vieram do upstream.
  - Nada de executar código do ECC: hooks, scripts (`ck/commands/*.mjs`, `memory-mcp.mjs`, `build-pi-core.js`), instaladores e pacotes baixados ficam fora, como manda a política de execução zero.
  - Parafrasear e encurtar; não colar blocos longos em inglês (o bench do Armes mostrou que prosa genérica no prompt não ajuda).

---

## Apêndice A. Catálogo completo das 328 skills, classificado

Critério: **Alta** = muda diretamente a qualidade do fluxo de desenvolvimento guiado, a verificação, a continuidade, a memória ou a economia do Armes, ou é origem de um cartão; **Média** = útil em situação específica, condicional à stack provável (TypeScript, React, Vite) ou com custo que pede medida antes; **Baixa/nenhuma** = pacote de outra stack, nicho de domínio, marketing, SaaS, ou mecânica do próprio ECC ou do Claude Code. "Já citada em" lista os relatórios anteriores que mencionam a skill pelo nome (busca exata); "**nenhum**" marca as não cobertas. Linhas e bytes são do `SKILL.md`. Para as de relevância baixa, a coluna de cobertura foi omitida.

#### Alta (46)

| Skill | Linhas / bytes | Motivo | Já citada em |
|---|---|---|---|
| `accessibility` | 162 / 7104 | WCAG 2.2 AA com checagens concretas; insumo direto do verificador da bancada front-end | skills-frontend-qualidade |
| `agent-architecture-audit` | 257 / 10278 | audita 12 camadas de app de agente (memória poluída, laços de reparo ocultos); o Armes é um app de agente | skills-planejamento |
| `agent-eval` | 147 / 4696 | comparação cabeça a cabeça com taxa de acerto, custo e consistência; molde para o bench | skills-verificacao |
| `agent-harness-construction` | 100 / 3438 | espaço de ações e formato de observação; casa com a lição medida de regras dentro das ferramentas | skills-contexto-economia, skills-planejamento |
| `agent-introspection-debugging` | 154 / 5627 | captura, diagnóstico e recuperação contida de falha de execução em vez de só repetir | skills-contexto-economia |
| `agent-security-hardening` | 177 / 10678 | fronteiras do runtime de agente (caminhos, saída de ferramenta, segredos, ação irreversível); NÃO coberto pelos outros relatórios | **nenhum** |
| `agentic-engineering` | 141 / 5527 | execução eval-first, decomposição e roteamento por custo | skills-planejamento |
| `ai-regression-testing` | 386 / 11659 | pontos cegos quando o mesmo modelo escreve e revisa; reforça verificador de outro provedor | skills-verificacao |
| `api-design` | 524 / 13224 | origem do cartão 01; tem filtros, ordenação, rate limit e versionamento que o cartão cortou | skills-frontend-qualidade |
| `architecture-decision-records` | 180 / 7182 | origem do cartão 09; sinais de detecção de decisão e ciclo de vida do ADR | skills-contexto-economia, skills-planejamento |
| `benchmark-optimization-loop` | 158 / 8050 | laço guiado por benchmark: base, uma hipótese por variante, promover o melhor admissível | skills-verificacao |
| `blueprint` | 97 / 5153 | plano multi-sessão em passos do tamanho de um PR com brief autocontido | filosofia-agentes, skills-planejamento |
| `browser-qa` | 105 / 4101 | verificação de UI no navegador (console, Web Vitals, fluxos); precisa ser reimplementada sem MCP externo | skills-frontend-qualidade, skills-verificacao |
| `change-impact` | 86 / 6216 | análise de impacto antes de mudar e comparação com o diff real depois | skills-verificacao |
| `ck` | 165 / 5862 | memória por projeto com esquema fixo (resumo, onde parou, próximos passos, decisões, bloqueios) e brief de ~100 tokens; NÃO coberto | **nenhum** |
| `click-path-audit` | 245 / 7975 | rastreia cada botão até o estado final; pega bugs de continuidade em UI | skills-verificacao |
| `codebase-onboarding` | 234 / 8235 | mapa de arquitetura e pontos de entrada; base do mapa do código (decisão 1) | skills-planejamento |
| `context-and-decisions` | 92 / 8318 | separa glossário do domínio (CONTEXT.md) de decisões (ADR); evita deriva de termos | skills-contexto-economia |
| `contract-first` | 287 / 9761 | um contrato verificável por máquina entre front e back, com tipos gerados | skills-planejamento |
| `cost-aware-llm-pipeline` | 188 / 5992 | roteamento por complexidade, orçamento e cache; casa com a origem do Armes | skills-contexto-economia |
| `database-migrations` | 502 / 16232 | origem do cartão 07; princípios forward-only e DDL separado de DML que o cartão contradiz | skills-frontend-qualidade |
| `design-system` | 83 / 2815 | tokens e auditoria de consistência visual; insumo do verificador de design | skills-frontend-qualidade |
| `error-handling` | 377 / 10984 | origem do cartão 06; retry com backoff e mensagens ao usuário que o cartão não tem | skills-verificacao |
| `eval-harness` | 305 / 8738 | eval-driven development com pass@k e pass^k | filosofia-agentes, skills-contexto-economia, skills-planejamento, skills-verificacao |
| `frontend-a11y` | 443 / 12861 | acessibilidade em React com checagens; verificador de front | skills-frontend-qualidade |
| `gan-style-harness` | 279 / 12431 | gerador e avaliador separados com rubrica; o Armes já tem o padrão nas fases | filosofia-agentes, skills-contexto-economia, skills-planejamento |
| `gateguard` | 764 / 46209 | portão que força fatos antes de editar (importadores, esquema, instrução literal) | commands-hooks-rules, filosofia-agentes, skills-verificacao |
| `inherit-legacy-style` | 157 / 8416 | varre convenções implícitas e resolve conflitos com o usuário um por vez | skills-planejamento |
| `intent-driven-development` | 438 / 20774 | critérios de aceite verificáveis antes de implementar | skills-planejamento |
| `living-docs-governance` | 147 / 9042 | papéis de documentação (constituição, mapa, status, histórico) contra docs que apodrecem | skills-contexto-economia |
| `loop-design-check` | 143 / 11941 | laço com objetivo decidível por máquina; evita girar e enganar o verificador | skills-planejamento, skills-verificacao |
| `make-interfaces-feel-better` | 152 / 4795 | detalhes concretos de acabamento de UI; anti-slop visual | skills-frontend-qualidade |
| `module-regression` | 99 / 8124 | livro de regressão entre módulos com comando de aceite executável | skills-verificacao |
| `orch-pipeline` | 121 / 6402 | motor dos orch-*: classificador de tamanho e dois portões humanos (plano e commit) | commands-hooks-rules, filosofia-agentes, skills-planejamento |
| `postgres-patterns` | 148 / 3914 | origem do cartão 03; índices parciais e de cobertura, UPSERT, SKIP LOCKED que o cartão cortou | skills-frontend-qualidade |
| `product-capability` | 142 / 4436 | traduz intenção de produto em plano com invariantes e decisões em aberto | skills-planejamento |
| `product-lens` | 93 / 3373 | valida o porquê antes de construir (go/no-go) | skills-planejamento |
| `production-audit` | 207 / 7727 | prontidão para produção com evidência local | skills-verificacao |
| `prompt-caching-strategy` | 187 / 10109 | estrutura de prompt para cache; casa com o cache de prefixo do Armes | skills-contexto-economia |
| `security-review` | 609 / 19929 | origem do cartão 04; rate limit, CSRF e dependências que o cartão não tem | skills-verificacao |
| `skill-comply` | 75 / 3865 | mede se skills e regras são seguidas em cenários; é o que falta para os cartões | skills-contexto-economia, skills-verificacao |
| `tdd-workflow` | 594 / 23172 | origem do cartão 05; prova RED/GREEN por tarefa que o cartão não exige | commands-hooks-rules, skills-planejamento, skills-verificacao |
| `test-collaboration` | 170 / 11127 | liga requisitos e riscos a TEST-IDs com evidência executável | skills-verificacao |
| `typescript-patterns` | 477 / 20318 | TypeScript estrito; stack padrão dos projetos e do próprio Armes | skills-frontend-qualidade |
| `unified-memory` | 199 / 7871 | cofre de memória entre harnesses com escopo, proveniência e trust unreviewed (decisão 1) | skills-contexto-economia |
| `verification-loop` | 200 / 7087 | seis fases (build, tipos, lint, testes, segurança, diff) com relatório PASS/FAIL | commands-hooks-rules, filosofia-agentes, skills-planejamento, skills-verificacao |

#### Média (64)

| Skill | Linhas / bytes | Motivo | Já citada em |
|---|---|---|---|
| `agent-self-evaluation` | 191 / 8303 | autonota em 5 eixos; o bench do Armes mostrou que juiz que só lê texto erra muito | filosofia-agentes, skills-verificacao |
| `agent-sort` | 216 / 5922 | corta o catálogo ao que o repositório usa (DAILY vs LIBRARY); ideia útil para escolher cartões por projeto | skills-contexto-economia |
| `ai-first-engineering` | 52 / 1454 | modelo de operação de time com IA; princípios de portões de revisão | skills-planejamento |
| `api-connector-builder` | 121 / 2664 | casar o padrão de integração existente sem inventar segunda arquitetura (erro de continuidade) | skills-frontend-qualidade |
| `backend-patterns` | 562 / 13349 | padrões Node/Express genéricos; sobrepõe os cartões 01, 03 e 10 | skills-frontend-qualidade |
| `benchmark` | 95 / 2630 | linhas de base de Web Vitals e latência; útil na fase de verificação de front | filosofia-agentes, skills-frontend-qualidade, skills-planejamento, skills-verificacao |
| `brownfield-retrospective` | 177 / 11440 | reaplica o processo a um projeto existente e gera registro de lacunas | filosofia-agentes, skills-planejamento |
| `canary-watch` | 108 / 3115 | verificação pós-deploy; serve à bancada publicação | skills-verificacao |
| `code-tour` | 254 / 8030 | tours com âncoras de arquivo e linha; útil para explicar o projeto ao usuário | skills-planejamento |
| `coding-standards` | 551 / 12866 | convenções genéricas; prosa geral não ajudou no bench | skills-verificacao |
| `content-hash-cache-pattern` | 162 / 5732 | cache por hash de conteúdo; útil para o mapa do código incremental | skills-contexto-economia |
| `context-budget` | 133 / 6225 | auditoria de orçamento de contexto; o Armes já mede custo por execução | commands-hooks-rules, skills-contexto-economia |
| `continuous-agent-loop` | 46 / 1190 | laço contínuo com portões e recuperação; o Armes já tem regras de parada | skills-planejamento |
| `continuous-learning-v2` | 404 / 15619 | instintos com confiança; ideia de aprendizado com portão humano | commands-hooks-rules, skills-contexto-economia |
| `conventional-commit-review` | 106 / 4647 | mensagem de commit padronizada; útil no snapshot git por execução | skills-verificacao |
| `cost-tracking` | 107 / 5102 | rastreio de gasto do Claude Code; o Armes já tem métricas próprias | skills-contexto-economia |
| `council-multi-model` | 167 / 5987 | crítica opcional de outro modelo sobre a decisão; parecido com o verificador de outro provedor | skills-planejamento |
| `council` | 204 / 6358 | quatro vozes para decisão ambígua; caro, usar só em decisão de alto impacto | skills-planejamento |
| `delivery-gate` | 133 / 6129 | impede parar antes das checagens; o Armes já verifica antes de parar | skills-contexto-economia, skills-verificacao |
| `deployment-patterns` | 428 / 11113 | CI/CD, health checks, rollback; serve à bancada publicação | skills-frontend-qualidade |
| `docker-patterns` | 559 / 16807 | Dockerfile e Compose; serve à publicação | skills-frontend-qualidade |
| `docs-governance` | 120 / 6016 | roteia e audita papéis de documentação | skills-contexto-economia |
| `documentation-lookup` | 91 / 4912 | docs atualizadas em vez de memória de treino; depende do Context7 (SaaS) | skills-contexto-economia |
| `dynamic-workflow-mode` | 166 / 8062 | harness por tarefa com portões de eval | skills-planejamento |
| `e2e-testing` | 327 / 8170 | Playwright e POM; útil se a stack de teste for Playwright | skills-verificacao |
| `enterprise-agent-ops` | 51 / 1536 | ciclo de vida, kill switch e rollback de agentes longos | skills-contexto-economia |
| `frontend-design-direction` | 172 / 8820 | direção de design específica do ECC | skills-frontend-qualidade |
| `frontend-patterns` | 657 / 15432 | padrões React genéricos | skills-frontend-qualidade |
| `git-workflow` | 720 / 17226 | branches e commits; apoio ao snapshot git | commands-hooks-rules, skills-verificacao |
| `growth-log` | 128 / 7034 | lição reutilizável (causa, regra, sinal) em vez de diário; molde para memória de lições | skills-contexto-economia, skills-verificacao |
| `hexagonal-architecture` | 277 / 11520 | portas e adaptadores; útil quando o plano pedir costuras | skills-planejamento |
| `i18n-sync` | 141 / 7051 | sincroniza locales; útil para app pt-BR com outros idiomas | skills-frontend-qualidade |
| `issue-review` | 313 / 22972 | revisão de issue contra o código; útil se o usuário trouxer bugs | commands-hooks-rules, skills-verificacao |
| `iterative-retrieval` | 212 / 6786 | refinar contexto de subagente em passadas | skills-planejamento |
| `knowledge-ops` | 155 / 6752 | base de conhecimento multi-camada; ideias para memória, mas com vetores externos | skills-contexto-economia |
| `mcp-dependency-review` | 177 / 10245 | revisão estática de MCP sem executar; casa com execução zero | skills-contexto-economia |
| `module-governance` | 130 / 6659 | instruções locais por módulo e dono de interface | skills-verificacao |
| `motion-foundations` | 300 / 9797 | tokens de movimento e acessibilidade (reduced motion) | skills-frontend-qualidade |
| `operator-approval-loop` | 238 / 13126 | aprovação com hash do rascunho e recibo; molde para aprovação de fase | skills-planejamento |
| `orch-add-feature` | 45 / 1803 | fluxo pesquisa, plano, TDD, revisão e commit para feature nova | commands-hooks-rules, filosofia-agentes, skills-planejamento |
| `orch-build-mvp` | 49 / 2399 | MVP em fatias verticais com laço gerador-avaliador | commands-hooks-rules, skills-planejamento |
| `orch-change-feature` | 43 / 1711 | alterar feature: testes primeiro para o novo comportamento | commands-hooks-rules, filosofia-agentes, skills-planejamento |
| `orch-fix-defect` | 43 / 1684 | bug vira teste de regressão que falha antes | commands-hooks-rules, filosofia-agentes, skills-planejamento |
| `orch-refine-code` | 44 / 1819 | refatoração com testes verdes antes e depois | commands-hooks-rules, filosofia-agentes, skills-planejamento |
| `parallel-execution-optimizer` | 173 / 8598 | lanes paralelas com escrita isolada; útil para várias bancadas ao mesmo tempo | skills-planejamento |
| `plan-canvas` | 198 / 8676 | aprovação anotada do plano no navegador; o Armes já tem cartões | commands-hooks-rules, skills-frontend-qualidade, skills-planejamento |
| `plankton-code-quality` | 328 / 12896 | formatação e lint na escrita via hooks; reimplementável no núcleo | skills-planejamento, skills-verificacao |
| `ralphinho-rfc-pipeline` | 68 / 1837 | RFC vira DAG de unidades com teste de aceite e fila de merge | skills-planejamento |
| `react-patterns` | 342 / 11466 | condicional à stack React (padrão provável do front-end) | skills-frontend-qualidade |
| `react-performance` | 451 / 15588 | 70 regras priorizadas; condicional a React | skills-frontend-qualidade |
| `react-testing` | 424 / 13168 | RTL, MSW e axe; condicional a React | skills-frontend-qualidade |
| `recursive-decision-ledger` | 81 / 2803 | livro append-only de tentativas com portão de promoção | skills-contexto-economia |
| `regex-vs-llm-structured-text` | 221 / 6749 | regex primeiro e LLM só no caso de baixa confiança; economia | skills-contexto-economia |
| `rules-distill` | 265 / 9586 | princípios repetidos viram regra; no Armes, viram regra na descrição de ferramenta | skills-contexto-economia |
| `safety-guard` | 65 / 2533 | modos careful/freeze/guard; o Armes já tem permissões estáticas | skills-verificacao |
| `santa-method` | 307 / 12991 | dois revisores independentes; caro e o bench mediu verificador final sem discriminar | commands-hooks-rules, filosofia-agentes, skills-planejamento, skills-verificacao |
| `search-first` | 183 / 8210 | procurar solução existente antes de escrever; depende de busca em rede | skills-planejamento |
| `seo` | 155 / 4320 | SEO técnico; útil para landing pages da bancada front-end | filosofia-agentes |
| `skill-stocktake` | 246 / 12389 | auditoria periódica de skills por hash | skills-contexto-economia |
| `story-lifecycle` | 385 / 17744 | épico, história e sprint em arquivos; parecido com definir_tarefas | skills-planejamento |
| `team-agent-orchestration` | 111 / 4897 | itens de trabalho com dono, escopo e portão de merge | skills-planejamento |
| `terminal-ops` | 110 / 2997 | execução com prova exata do que rodou e foi verificado; NÃO coberto | **nenhum** |
| `ui-canvas` | 234 / 12227 | edição direta de mockup pelo humano; o Armes tem fases de design | commands-hooks-rules, skills-frontend-qualidade |
| `vite-patterns` | 450 / 17115 | condicional à stack Vite (provável no front) | skills-frontend-qualidade |

#### Baixa/nenhuma (218)

| Skill | Linhas / bytes | Motivo | Já citada em |
|---|---|---|---|
| `agent-payment-x402` | 592 / 36610 | pagamentos de agente em cripto; fora do objetivo | - |
| `agent-runtime-gateway-smoke-test` | 83 / 5556 | teste de túnel e gateway remoto; operação, não desenvolvimento guiado | - |
| `agentic-os` | 388 / 12349 | SO de agentes sobre slash commands do Claude Code; mecânica alheia ao Armes | - |
| `android-clean-architecture` | 340 / 8887 | condicional à stack Android | - |
| `angular-developer` | 155 / 11021 | condicional à stack Angular | - |
| `article-writing` | 80 / 2926 | conteúdo de marketing | - |
| `automation-audit-ops` | 143 / 4167 | auditoria de automações do próprio ECC | - |
| `autonomous-agent-harness` | 271 / 12864 | transforma o Claude Code em agente autônomo; mecânica alheia | - |
| `autonomous-loops` | 617 / 25314 | legado; substituída por continuous-agent-loop | - |
| `benchmark-methodology` | 186 / 9942 | benchmark competitivo de marketing | - |
| `bengali-nlp` | 462 / 16109 | nicho de idioma | - |
| `blender-motion-state-inspection` | 165 / 8124 | nicho 3D | - |
| `brand-discovery` | 140 / 7550 | entrevista de marca | - |
| `brand-voice` | 98 / 3648 | voz de marketing | - |
| `bun-runtime` | 94 / 5755 | condicional à stack Bun | - |
| `carrier-relationship-management` | 206 / 23645 | logística | - |
| `cisco-ios-patterns` | 164 / 5305 | redes | - |
| `clickhouse-io` | 445 / 10731 | condicional à stack ClickHouse | - |
| `codehealth-mcp` | 167 / 7463 | SaaS CodeScene | - |
| `competitive-platform-analysis` | 209 / 11978 | marketing | - |
| `competitive-report-structure` | 157 / 8551 | marketing | - |
| `compose-multiplatform-patterns` | 300 / 8229 | condicional à stack Compose | - |
| `config-gc` | 120 / 7942 | limpeza de ~/.claude | - |
| `config-health` | 264 / 14421 | monitor de configuração do Claude Code | - |
| `configure-ecc` | 206 / 7979 | instalador do ECC | - |
| `connections-optimizer` | 190 / 5477 | redes sociais | - |
| `content-engine` | 132 / 4370 | marketing | - |
| `continuous-learning` | 164 / 6128 | obsoleta | - |
| `counterparty-channel-discipline` | 170 / 9023 | agentes em canais externos | - |
| `cpp-coding-standards` | 724 / 22291 | condicional à stack C++ (serviria ao firmware se C++) | - |
| `cpp-testing` | 325 / 9175 | condicional à stack C++ (firmware) | - |
| `crosspost` | 123 / 4345 | marketing | - |
| `csharp-testing` | 322 / 8726 | condicional à stack .NET | - |
| `customer-billing-ops` | 141 / 4289 | operação de cobrança | - |
| `customs-trade-compliance` | 256 / 29039 | comércio exterior | - |
| `dart-flutter-patterns` | 564 / 16024 | condicional à stack Flutter | - |
| `dashboard-builder` | 109 / 2358 | painéis Grafana | - |
| `data-scraper-agent` | 791 / 26449 | raspagem agendada | - |
| `data-throughput-accelerator` | 74 / 2832 | ETL e backfill; nicho de dados | - |
| `deep-research` | 170 / 6057 | depende de SaaS (firecrawl, exa) | - |
| `deepseek-harness-setup` | 89 / 3717 | instalação em outro harness | - |
| `defi-amm-security` | 167 / 5390 | cripto | - |
| `dev-team` | 203 / 8318 | personas simuladas na mesma sessão; custo sem ganho medido | - |
| `devfleet` | 112 / 6209 | produto externo | - |
| `django-celery` | 505 / 16254 | condicional à stack Django | - |
| `django-patterns` | 735 / 21116 | condicional à stack Django | - |
| `django-security` | 641 / 17222 | condicional à stack Django | - |
| `django-tdd` | 730 / 21031 | condicional à stack Django | - |
| `django-verification` | 470 / 11733 | condicional à stack Django | - |
| `dmux-workflows` | 197 / 6803 | tmux para agentes | - |
| `dotnet-patterns` | 322 / 9316 | condicional à stack .NET | - |
| `ecc-contribution-review` | 67 / 3597 | processo do próprio ECC | - |
| `ecc-guide` | 190 / 5713 | autorreferência do ECC | - |
| `ecc-recipes` | 150 / 6451 | autorreferência do ECC | - |
| `ecc-tools-cost-audit` | 161 / 6477 | produto comercial do ECC | - |
| `email-ops` | 133 / 4401 | caixa de e-mail | - |
| `energy-procurement` | 221 / 29934 | energia | - |
| `esign-field-placement` | 199 / 10333 | automação de assinatura | - |
| `evm-token-decimals` | 131 / 3988 | cripto | - |
| `exa-search` | 117 / 4425 | SaaS | - |
| `fal-ai-media` | 294 / 7515 | SaaS de mídia | - |
| `fastapi-patterns` | 514 / 15646 | condicional à stack FastAPI | - |
| `finance-billing-ops` | 128 / 3831 | cobrança | - |
| `flox-environments` | 495 / 14185 | ambientes Nix | - |
| `flutter-dart-code-review` | 436 / 23194 | condicional à stack Flutter | - |
| `foundation-models-on-device` | 243 / 8255 | iOS | - |
| `frontend-slides` | 191 / 7099 | apresentações | - |
| `fsharp-testing` | 281 / 7941 | condicional à stack F# | - |
| `generating-python-installer` | 820 / 30327 | empacotamento Python | - |
| `github-ops` | 162 / 6202 | operações gh com rede; fora do núcleo | - |
| `godot-patterns` | 224 / 9366 | jogos | - |
| `godot-testing` | 225 / 8861 | jogos | - |
| `golang-patterns` | 681 / 14497 | condicional à stack Go | - |
| `golang-testing` | 721 / 16744 | condicional à stack Go | - |
| `google-workspace-ops` | 96 / 2736 | SaaS | - |
| `healthcare-cdss-patterns` | 246 / 9461 | saúde | - |
| `healthcare-emr-patterns` | 160 / 6746 | saúde | - |
| `healthcare-eval-harness` | 208 / 7849 | saúde | - |
| `healthcare-phi-compliance` | 146 / 5753 | saúde | - |
| `hermes-imports` | 89 / 3006 | outro harness | - |
| `hipaa-compliance` | 79 / 3631 | saúde | - |
| `homelab-network-readiness` | 170 / 7782 | homelab | - |
| `homelab-network-setup` | 130 / 4432 | homelab | - |
| `homelab-pihole-dns` | 275 / 9592 | homelab | - |
| `homelab-vlan-segmentation` | 312 / 10290 | homelab | - |
| `homelab-wireguard-vpn` | 306 / 10628 | homelab | - |
| `hookify-rules` | 149 / 4801 | hooks do Claude Code | - |
| `inventory-demand-planning` | 240 / 24381 | varejo | - |
| `investor-materials` | 97 / 2735 | captação | - |
| `investor-outreach` | 92 / 2655 | captação | - |
| `ios-icon-gen` | 158 / 5653 | ícones iOS com API externa | - |
| `ito-baskets` | 263 / 13385 | produto específico | - |
| `ito-compute` | 165 / 6619 | produto específico | - |
| `ito-inference` | 119 / 6147 | produto específico | - |
| `ito-training` | 123 / 6087 | produto específico | - |
| `java-coding-standards` | 384 / 11550 | condicional à stack Java | - |
| `jira-integration` | 312 / 9849 | SaaS | - |
| `jpa-patterns` | 152 / 4679 | condicional à stack Java | - |
| `kotlin-coroutines-flows` | 285 / 7869 | condicional à stack Kotlin | - |
| `kotlin-exposed-patterns` | 720 / 22119 | condicional à stack Kotlin | - |
| `kotlin-ktor-patterns` | 690 / 19536 | condicional à stack Kotlin | - |
| `kotlin-patterns` | 712 / 18951 | condicional à stack Kotlin | - |
| `kotlin-testing` | 825 / 20800 | condicional à stack Kotlin | - |
| `kubernetes-patterns` | 482 / 16627 | condicional; contraria monólito primeiro em projeto pequeno | - |
| `laravel-patterns` | 416 / 10664 | condicional à stack Laravel | - |
| `laravel-plugin-discovery` | 230 / 6393 | SaaS | - |
| `laravel-security` | 950 / 26827 | condicional à stack Laravel | - |
| `laravel-tdd` | 675 / 17863 | condicional à stack Laravel | - |
| `laravel-verification` | 180 / 4376 | condicional à stack Laravel | - |
| `latency-critical-systems` | 75 / 2500 | p50/p95/p99 em sistemas de tempo real; nicho | - |
| `lead-intelligence` | 333 / 13111 | vendas | - |
| `leanrea` | 159 / 7850 | engenharia reversa; só o princípio de separar evidência de inferência | - |
| `liquid-glass-design` | 279 / 9119 | iOS 26 | - |
| `llm-trading-agent-security` | 147 / 4632 | trading | - |
| `logistics-exception-management` | 216 / 16818 | logística | - |
| `mailtrap-email-integration` | 77 / 3820 | SaaS | - |
| `manim-video` | 90 / 2906 | vídeo | - |
| `market-research` | 91 / 3816 | pesquisa de mercado | - |
| `marketing-campaign` | 114 / 5293 | marketing | - |
| `master-agreement-generator` | 230 / 11550 | jurídico | - |
| `mcp-server-patterns` | 70 / 4192 | construir servidor MCP | - |
| `messages-ops` | 105 / 2896 | mensagens | - |
| `ml-adoption-playbook` | 57 / 3899 | ML; condicional | - |
| `mle-workflow` | 348 / 22450 | ML de produção; condicional | - |
| `motion-advanced` | 597 / 18800 | animação avançada | - |
| `motion-patterns` | 435 / 13418 | animações prontas | - |
| `mybatis-patterns` | 414 / 18106 | condicional à stack Java | - |
| `mysql-patterns` | 413 / 12169 | condicional à stack MySQL | - |
| `nanoclaw-repl` | 34 / 1144 | REPL do ECC | - |
| `nasiko-control-plane` | 49 / 2639 | produto específico | - |
| `nestjs-patterns` | 231 / 6533 | condicional à stack NestJS | - |
| `netmiko-ssh-automation` | 174 / 6046 | redes | - |
| `network-bgp-diagnostics` | 168 / 5641 | redes | - |
| `network-config-validation` | 211 / 7727 | redes | - |
| `network-interface-health` | 153 / 5754 | redes | - |
| `nextjs-turbopack` | 58 / 3141 | condicional à stack Next | - |
| `nodejs-keccak256` | 103 / 2992 | cripto | - |
| `nutrient-document-processing` | 168 / 6015 | SaaS | - |
| `nuxt4-patterns` | 101 / 4761 | condicional à stack Nuxt | - |
| `openclaw-persona-forge` | 289 / 12525 | persona de outro produto | - |
| `opensource-pipeline` | 328 / 11578 | publicar projeto privado | - |
| `osint-investigation` | 372 / 22735 | OSINT | - |
| `perl-patterns` | 505 / 11591 | condicional à stack Perl | - |
| `perl-security` | 496 / 13704 | condicional à stack Perl | - |
| `perl-testing` | 476 / 11282 | condicional à stack Perl | - |
| `plan-orchestrate` | 259 / 18649 | gera comandos do ECC a partir de um plano | - |
| `platform-factory` | 92 / 6380 | imagens OCI | - |
| `prediction-market-oracle-research` | 64 / 2306 | mercados de previsão | - |
| `prediction-market-risk-review` | 61 / 1882 | mercados de previsão | - |
| `prisma-patterns` | 401 / 15281 | condicional à stack Prisma | - |
| `production-scheduling` | 231 / 28542 | manufatura | - |
| `project-flow-ops` | 112 / 3145 | GitHub e Linear | - |
| `prompt-optimizer` | 387 / 16077 | autorreferência do catálogo do ECC | - |
| `python-patterns` | 751 / 16914 | condicional à stack Python | - |
| `python-testing` | 825 / 19552 | condicional à stack Python | - |
| `pytorch-patterns` | 397 / 11797 | ML | - |
| `quality-nonconformance` | 253 / 30261 | manufatura regulada | - |
| `quarkus-patterns` | 723 / 21520 | condicional à stack Quarkus | - |
| `quarkus-security` | 468 / 12401 | condicional à stack Quarkus | - |
| `quarkus-tdd` | 812 / 25526 | condicional à stack Quarkus | - |
| `quarkus-verification` | 481 / 10739 | condicional à stack Quarkus | - |
| `rails-patterns` | 475 / 16514 | condicional à stack Rails | - |
| `rails-security` | 437 / 13266 | condicional à stack Rails | - |
| `react-native-patterns` | 326 / 11752 | condicional à stack RN | - |
| `recsys-pipeline-architect` | 115 / 7788 | recomendação | - |
| `redis-patterns` | 404 / 11977 | condicional à stack Redis | - |
| `remotion-video-creation` | 43 / 3642 | vídeo | - |
| `repo-scan` | 170 / 7242 | baixa skill externa | - |
| `research-ops` | 113 / 3605 | pesquisa com rede | - |
| `returns-reverse-logistics` | 233 / 24668 | logística | - |
| `roundhouse-x402` | 214 / 12891 | cripto | - |
| `rust-patterns` | 500 / 13500 | condicional à stack Rust | - |
| `rust-testing` | 501 / 11798 | condicional à stack Rust | - |
| `scientific-db-openalex-database` | 183 / 6881 | ciência | - |
| `scientific-db-pubmed-database` | 176 / 4827 | ciência | - |
| `scientific-db-uspto-database` | 178 / 6331 | patentes | - |
| `scientific-pkg-gget` | 167 / 5089 | bioinformática | - |
| `scientific-thinking-literature-review` | 194 / 5227 | ciência | - |
| `scientific-thinking-scholar-evaluation` | 161 / 4906 | ciência | - |
| `security-bounty-hunter` | 100 / 3628 | segurança ofensiva | - |
| `security-scan` | 166 / 4592 | AgentShield via npx; viola execução zero | - |
| `short-video-distribution` | 136 / 8432 | vídeo | - |
| `skill-host-compat` | 102 / 3788 | lint de frontmatter para outros hosts; ideia de lint de cartão | - |
| `skill-scout` | 141 / 4486 | busca de skills em marketplaces | - |
| `social-graph-ranker` | 155 / 4156 | redes sociais | - |
| `social-publisher` | 144 / 5195 | SaaS social | - |
| `springboot-patterns` | 315 / 10047 | condicional à stack Spring | - |
| `springboot-security` | 273 / 8133 | condicional à stack Spring | - |
| `springboot-tdd` | 159 / 3786 | condicional à stack Spring | - |
| `springboot-verification` | 232 / 6079 | condicional à stack Spring | - |
| `strategic-compact` | 158 / 9805 | compactação manual; podar histórico quebrou o cache no Armes | - |
| `swift-actor-persistence` | 144 / 4906 | condicional à stack Swift | - |
| `swift-concurrency-6-2` | 216 / 8117 | condicional à stack Swift | - |
| `swift-protocol-di-testing` | 191 / 6112 | condicional à stack Swift | - |
| `swiftui-patterns` | 259 / 7039 | condicional à stack Swift | - |
| `taste-application` | 352 / 19794 | vídeo | - |
| `taste-distillation` | 200 / 9133 | vídeo | - |
| `tasteforge-video` | 256 / 14932 | vídeo | - |
| `taste` | 264 / 15406 | direção criativa de vídeo | - |
| `team-builder` | 169 / 7478 | seletor de personas | - |
| `terminal-opener` | 55 / 2539 | utilitário do ECC | - |
| `terraform-patterns` | 483 / 17777 | infra como código | - |
| `tinystruct-patterns` | 450 / 31395 | framework Java de nicho | - |
| `token-budget-advisor` | 122 / 5740 | escolha de profundidade a cada resposta; mostrar orçamento quebrou o cache no Armes | - |
| `token-card` | 121 / 5153 | cartão de uso para README | - |
| `ui-demo` | 466 / 15256 | gravação de vídeo | - |
| `ui-to-vue` | 135 / 4809 | conversor com npx | - |
| `uncloud` | 344 / 9282 | cluster | - |
| `unified-notifications-ops` | 188 / 5630 | notificações | - |
| `video-editing` | 337 / 11754 | vídeo | - |
| `videodb` | 378 / 14434 | SaaS | - |
| `visa-doc-translate` | 117 / 4153 | documentos | - |
| `vue-patterns` | 471 / 13182 | condicional à stack Vue | - |
| `web-perimeter-owasp-2025-audit` | 259 / 19970 | auditoria de perímetro com rede | - |
| `windows-desktop-e2e` | 888 / 30577 | condicional a app desktop Windows nativo | - |
| `workspace-surface-audit` | 126 / 5163 | auditoria de superfície do ECC | - |
| `x-api` | 244 / 7438 | SaaS | - |
| `yoruba-localization-testing` | 82 / 4845 | nicho de idioma | - |

---

## Apêndice B. Método e arquivos de trabalho

- Catálogo: laço de leitura sobre `skills/*/SKILL.md` extraindo `description`, linhas e bytes, em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/work/ecc-catalog.txt`; as seis descrições em bloco (`>-`) foram lidas à parte. Classificação manual em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/work/classif.txt`; conferi que as 328 pastas estão classificadas (diferença zero entre os dois conjuntos de nomes).
- Cobertura pelos outros relatórios: busca do nome exato (com fronteira de palavra) em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/analysis/ecc-*.md`, pelo script `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/tools/gen-table.mjs`.
- Simulação do importador: `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/tools/sim-import.mjs` replica só a lógica de casamento de aliases e o caminhamento de pastas de `scripts/import-ecc.mjs`, em modo leitura; não executa o importador nem nada do ECC.
- Varredura de Unicode oculto e frases de injeção: `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/tools/scan-hidden.mjs`, só leitura.
- Não li por inteiro: `ecc2/src/main.rs`, `ecc2/src/tui/dashboard.rs`, `ecc2/src/session/store.rs` (só os gatilhos), `scripts/lib/install-lifecycle.js`, `scripts/lib/powershell-destructive-command.js`, `docs/SELECTIVE-INSTALL-ARCHITECTURE.md` (só estrutura e propósito) e os guias por harness e traduções de `docs/`.
