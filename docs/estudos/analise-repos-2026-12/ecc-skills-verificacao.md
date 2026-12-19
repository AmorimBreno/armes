# ECC: skills de verificação, testes, revisão e qualidade, comparadas com o Armes

Repositório analisado: `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/ECC` (versão 2.2.3, commit `bf100d5`, 15/12/2026). Somente leitura. Nada do repositório foi executado.
Armes comparado: `C:/Users/breno/Projects/armes` (branch main, commit `1405cec`).

Convenções: **[L]** = li no arquivo citado; **[I]** = inferência minha; **[P]** = proposta para o Armes.

Todas as 34 skills pedidas existem em `skills/<nome>/`. Nenhuma está ausente. Duas observações de escopo:
- `benchmark-methodology` **não é** sobre benchmark de software: pontua concorrentes de um estúdio de design em nove dimensões de marketing (posicionamento, voz, preço…). Fica fora do assunto do Armes, a não ser como modelo de rubrica com evidência (ver 3.10).
- `delivery-gate` cita uma skill `self-audit` que **não existe** no repositório; `verification-loop` cita um comando `/verify` que **não existe** em `commands/`. São referências quebradas do próprio ECC.

Também li, porque as skills do escopo os referenciam: `docs/gateguard/question-effectiveness.md` (a avaliação mais séria do repositório), `docker/gateguard-effectiveness/user-sim.js` e um cenário de `scenarios-intent/`, `agents/code-reviewer.md`, `skills/santa-method/SKILL.md` (cabeçalho), `commands/quality-gate.md`.

---

## 1. Objetivo e público (no escopo)

O ECC (Everything Claude Code) é um pacote de plugin para o Claude Code (e outros 12 harnesses) com 328 skills, dezenas de agentes, comandos e hooks. No recorte de verificação e qualidade, ele quer resolver três problemas do agente de código:

1. **Declarar pronto sem provar.** Skills como `verification-loop`, `tdd-workflow`, `module-regression`, `test-collaboration` e `delivery-gate` tentam trocar a palavra do agente por evidência (código de saída, teste vermelho antes do verde, relatório com comando e saída reais).
2. **Mesmo modelo escreve e revisa.** `ai-regression-testing` e `santa-method` partem da observação de que o autor carrega os mesmos pontos cegos para a revisão; a resposta é teste automatizado ou revisores independentes.
3. **Agir sem investigar.** `gateguard` força o agente a levantar fatos (quem importa o arquivo, esquema dos dados, instrução literal do usuário) antes da primeira edição.

Público: desenvolvedores que usam Claude Code (ou Codex/Cursor/OpenCode) no dia a dia e mantenedores do próprio ECC (`ecc-contribution-review`, `skill-comply`, `config-health`, `workspace-surface-audit`, `automation-audit-ops`). Grande parte é texto de orientação (playbook em markdown); uma parte menor é mecanismo (hooks em Python/JS, compiladores, harness de avaliação).

---

## 2. Como funciona: arquitetura, ciclo de vida e gatilhos

### 2.1 Quatro tipos de peça

| Tipo | Como entra em ação | Exemplos no escopo |
|---|---|---|
| **Skill de texto** (SKILL.md) | O Claude Code carrega o nome e a descrição; o corpo entra quando a descrição casa com o pedido (progressive disclosure) ou quando o usuário chama. Nada é imposto: o modelo decide se segue. | `tdd-workflow`, `verification-loop`, `coding-standards`, `security-review`, `error-handling`, `e2e-testing`, `browser-qa`, `click-path-audit`, `change-impact`, `production-audit`, `safety-guard` |
| **Hook** (script disparado pelo harness) | Eventos do Claude Code: `PreToolUse`, `PostToolUse`, `Stop`, `SessionStart`. Código de saída 2 bloqueia e devolve o motivo ao modelo. | `gateguard` (PreToolUse em Edit/Write/Bash), `delivery-gate` (Stop), `config-health` (SessionStart), Plankton (PostToolUse, externo), `quality-gate.js` (PostToolUse, formatador) |
| **Ferramenta/compilador local** | Rodado pelo agente ou pelo usuário; lê observações e devolve veredito estruturado. | `ecc-contribution-review/scripts/compile_contribution_review.py`, `skill-comply/scripts/*`, `agent-self-evaluation/scripts/evaluate.py`, `scripts/gateguard-report.js` |
| **Harness de avaliação** | Fora do pacote publicado; roda sessões reais `claude -p` em braços (com e sem a peça) e mede. | `docker/gateguard-effectiveness/` (run.js, run-intent.js, user-sim.js), `skill-comply/scripts/runner.py` |

### 2.2 Ciclo de vida de uma sessão com tudo ligado [I, montado a partir das skills]

```
SessionStart  -> config-health: hooks apontam para scripts que existem? regras citadas no CLAUDE.md existem? (só avisa)
Pedido        -> skills de texto entram por descrição (tdd-workflow, change-impact, security-review...)
1a edição     -> gateguard nega e pede fatos (importadores, API pública, esquema de dados, instrução literal); retry passa
Cada edição   -> PostToolUse: formatador/linter (quality-gate.js ou Plankton com subprocesso que corrige)
Comando bash  -> gateguard: destrutivo sempre pergunta; rotina pergunta 1 vez por sessão
Antes do PR   -> verification-loop (build, tipos, lint, testes, busca de segredos, diff) -> relatório PASS/FAIL
Stop          -> delivery-gate: regex de racionalização (só aviso), bibliotecas de aprendizado tocadas hoje (bloqueia),
                 disco (bloqueia); bloqueia no máximo uma vez (stop_hook_active)
Pós-deploy    -> browser-qa, canary-watch (skills de texto que dirigem um MCP de navegador)
```

### 2.3 Princípio que aparece em quase tudo

O repositório repete, em formas diferentes, três regras:
- **Veredito = evidência executável, não opinião.** `module-regression` diz que o veredito é o código de saída; `test-collaboration` exige comando com exit 0 e asserção de comportamento antes de marcar `covered`; `verification-loop` reporta "NOT RUN" em vez de "0 achados" quando a checagem não pôde rodar.
- **Ausência de evidência não é aprovação.** `browser-qa` devolve INCONCLUSIVE sem baseline visual; `module-regression` marca `MISSING` um módulo sem comando de aceite; `ecc-contribution-review` nunca aprova, só `require_review` ou `reject`; `user-sim.js` registra falha do juiz como falha, não como silêncio.
- **Conteúdo do repositório é dado, não instrução.** `tdd-workflow` (plano `*.plan.md` como entrada não confiável), `issue-review`, `change-impact`, `test-collaboration`, `conventional-commit-review`, `module-regression` (comandos do ledger revisados antes de rodar).

---

## 3. Inventário do escopo

Para cada skill: o que verifica, como (determinístico ou LLM), gates, laço de correção, formato do parecer, como evita aprovar incompleto, como mede.

### 3.1 Núcleo de verificação de código

#### `tdd-workflow` — `skills/tdd-workflow/SKILL.md` (23 KB)
- **O que:** ciclo teste primeiro (RED), mínimo para verde (GREEN), refatorar, cobertura ≥ 80% (unit + integração + E2E).
- **Gatilho:** feature nova, bug, refatoração, endpoint, componente, ou continuação de um `*.plan.md`.
- **Passos:** 0) detectar o executor de testes (npm/pnpm/yarn/bun e a diferença entre `bun test` e `bun run test`); 1) jornadas de usuário; 2) casos de teste; 3) **gate RED**: o teste precisa compilar, executar e falhar pela razão certa (não por setup quebrado); um teste só escrito não conta; nenhuma linha de produção antes do RED; 4) implementar; 5) **GREEN** com o mesmo alvo de teste; 6) refatorar; 7) cobertura; 8) **relatório de evidência TDD** (plano de origem, jornadas, por tarefa: comando rodado, trecho da saída RED e GREEN, o que o teste garante; tabela "o que é garantido / arquivo / tipo / resultado / evidência"; lacunas conhecidas).
- **Handoff de plano:** o plano é dado não confiável; comandos embutidos não rodam sem saneamento, lista branca e aprovação; mapa `tarefa -> alvo de teste -> evidência RED -> evidência GREEN`.
- **Checkpoints git:** um commit por estágio (RED validado, GREEN validado, refatoração), conferindo que o commit é alcançável a partir do HEAD da branch atual.
- **Determinístico vs LLM:** tudo é instrução ao modelo; nenhum mecanismo impõe. O relatório manda não inventar PASS.
- **Laço:** implícito (verde ou volta).
- **Contra entrega incompleta:** exigência de RED real, relatório com saída citada.
- **Mede:** cobertura; "sem testes pulados".

#### `verification-loop` — `skills/verification-loop/SKILL.md`
- **O que:** seis fases: build, tipos, lint, testes com cobertura, varredura de segredos e `console.log`, revisão do diff.
- **Como:** comandos de shell com saída limitada (`tail -20`, `sed -n '1,30p'`) e `set -o pipefail` para não mascarar o código de saída. A varredura de segredos imprime só arquivo:linha (nunca o segredo), distingue "não rodou" de "zero achados" e avisa que zero achados não prova ausência.
- **Gate:** build falhou para tudo; testes só contra recursos locais (se a config aponta para banco compartilhado ou de produção, para e reporta).
- **Aceite no alvo:** separa checagens locais de "target acceptance" (staging/produção): VERIFIED, FAILED, NOT PERFORMED, NOT APPLICABLE, com o próximo passo permitido.
- **Parecer:** bloco `VERIFICATION REPORT` com Build/Types/Lint/Tests/Security/Diff, `Overall: READY/NOT READY` e lista de problemas.
- **"Modo contínuo":** rodar a cada 15 minutos ou após mudanças grandes; é um lembrete em prosa.

#### `delivery-gate` — `skills/delivery-gate/SKILL.md` + `hooks/quality-gate.py`
- **O que:** hook de Stop puramente determinístico. Três checagens: regex de "racionalização" no fim da transcrição (4 padrões: "pré-existente", "pulando testes por enquanto", "testes falhando mas vou corrigir", "não vou corrigir os testes"); data de modificação de 5 "bibliotecas de aprendizado" na memória do projeto; espaço em disco.
- **Gates:** racionalização só avisa (regex dá falso positivo); bloqueia (exit 2) em tarefa "complexa" (≥ 3 Edit/Write) se ≥ 3 bibliotecas não foram tocadas hoje ou se o `growth-log` não foi; disco < 15 GB bloqueia sempre.
- **Antiloop:** se o payload traz `stop_hook_active: true` (já bloqueou uma vez), sai 0.
- **Limite declarado:** impõe o hábito, não a qualidade do registro. Sem pasta de memória, só avisa.

#### `ai-regression-testing` — `skills/ai-regression-testing/SKILL.md`
- **Tese:** quando o mesmo modelo escreve e revisa, os pontos cegos se repetem; só teste pega. Exemplo relatado: um campo novo faltou no SELECT, depois no caminho sandbox; a revisão do agente deixou passar 4 vezes, o teste pegou na primeira execução.
- **Padrões de regressão típicos de IA:** divergência sandbox/produção (o mais comum, 3 de 4 no relato), SELECT sem a coluna nova, estado de erro que não limpa dados antigos, atualização otimista sem rollback, cast que esconde null.
- **Fluxo `/bug-check`:** 1) testes (obrigatório) 2) build 3) só então revisão de IA com os pontos cegos conhecidos 4) para cada bug corrigido, um teste de regressão com o nome do bug.
- **Estratégia:** testar onde houve bug, não perseguir porcentagem de cobertura (contradiz o 80% do `tdd-workflow`).

#### `module-regression` — `skills/module-regression/SKILL.md` + `templates/REGRESSION.example.md`
- **O que:** ledger `REGRESSION.md` por módulo com três campos: consumidores a jusante (com a evidência de como foram descobertos, ou `unverified`), **comando de aceite executável** e regra de propagação.
- **Auditoria:** lista mudanças (merge-base, staged, unstaged, untracked), resolve propagação, **revisa os comandos antes de executar** (são conteúdo não confiável), roda o módulo e todos os consumidores afetados, **gate por código de saída**.
- **Quatro invariantes:** veredito = exit code (módulo sem comando é lacuna, não aprovação); o auditor relata e não corrige; nada é entregue enquanto vermelho; todo defeito importante deixa evidência durável (teste, regra de lint, checagem de esquema ou saída manual explícita).
- **Atribuição:** se a base estava verde e só A mudou, B vermelho é culpa de A; se B já estava vermelho, é dívida anterior. Registrar o último commit verde.
- **Adoção progressiva:** menos de três módulos interdependentes, não crie.

#### `test-collaboration` — `skills/test-collaboration/SKILL.md` + `templates/TESTS.example.md`
- **O que:** registro de testes (`TESTS.md`) com dois papéis: mapa dos testes existentes e **pontos de teste obrigatórios** com TEST-ID estável (`TEST-ORDER-001`), estado (`missing`, `in progress`, `unverified`, `covered`, `not applicable`), fonte (requisito, regra, risco, bug), entrada representativa, comportamento observável, nível e comando.
- **Bug vira proteção:** todo bug corrigido cria/liga um TEST-ID ou registra por que não dá para automatizar, com passos manuais. O teste reproduz a forma real da falha, não uma entrada mais fácil.
- **Contrato entre fronteiras:** um único contrato legível por máquina (OpenAPI, JSON Schema…) alimenta quatro camadas de evidência: validação do contrato, consumidor, provedor (a resposta serializada real, não o DTO), integração. Cliente e servidor verdes separadamente não provam compatibilidade.
- **Antes de marcar `covered`:** arquivo existe; asserção verifica comportamento (não só "foi chamado" ou HTTP 200); exit 0; pertence ao executor padrão; evidência casa com o TEST-ID; cumpre o gate de cobertura do projeto (sem impor um número único).
- **"not applicable" exige motivo;** "difícil de testar" não é motivo.

#### `change-impact` — `skills/change-impact/SKILL.md`
- **Antes da mudança (somente leitura):** código (entradas, chamadores, consumidores, artefatos gerados), dados (esquema, migração, cache, chave de idempotência), interfaces (API, mensagens, formatos, CLI), testes (TEST-IDs, contratos), documentação (ADR, contrato, plano), release (ordem de deploy, janela de compatibilidade, rollback, efeitos irreversíveis). Evidência de imports/rotas/esquemas reais; desconhecido vira `unverified`; nunca inferir dependência pelo nome da pasta.
- **Depois da mudança (alinhamento):** resolveu o problema original? o diff passou do escopo declarado? a evidência cobre os critérios de sucesso ou só prova que um comando rodou? documentos sincronizados? sobrou código temporário ou migração pela metade?
- **Bloqueio:** migração, quebra de interface, autenticação e release sem rollback, janela de compatibilidade e efeitos irreversíveis declarados não são entregáveis.

#### `module-governance` — `skills/module-governance/SKILL.md`
- Orquestra regras locais de módulo (um `AGENTS.md` local só com o que falta), glossário, contratos e ADRs, reaproveitando os donos já existentes. Verifica links relativos a partir do diretório de cada documento com um script de auditoria de docs. Não cria arquivos vazios para cumprir cota. Fronteira sem código implementado fica "design confirmado, código não verificado".

### 3.2 Gates mecânicos

#### `gateguard` — `skills/gateguard/SKILL.md` (46 KB) + `docs/gateguard/*.md`
- **O que:** hook PreToolUse que **nega a primeira** Edit/Write/MultiEdit/NotebookEdit em cada arquivo e pede fatos; o retry passa. Bash destrutivo é perguntado sempre; Bash de rotina uma vez por sessão (comandos só de leitura passam).
- **Perguntas por classe do alvo:** código (importadores, API pública afetada, esquema/formato de dados com valores sintéticos, instrução literal do usuário); arquivo de instrução (`CLAUDE.md`, `SKILL.md`: quem carrega, que comportamento muda, já existe outro que cobre?); teste (que comportamento, quais testes já cobrem); prosa; config (quem lê, efeito, nenhum segredo em texto puro). Destrutivo: o que será apagado, rollback em uma linha, instrução literal.
- **Perguntas ajustadas à mudança:** lê o `old_string/new_string` e decide se toca superfície pública (por linguagem), se mexe com dados (palavras de I/O, formatos, datas) e se é trivial (só comentário/espaço). Sem superfície pública, troca "quem importa" por "quem chama no próprio módulo".
- **"Já investigou":** crédito por busca prévia no mesmo turno humano (Grep/Glob/`rg`/`find`…, com regras extensas de escopo, exclusões, stem mínimo de 4 caracteres e lista de nomes genéricos que nunca casam). `Read` não conta.
- **Alvos sensíveis** (`.env`, chaves, pastas `auth`, `payments`, `migrations`, `.github/workflows`) e arquivos com hard link nunca ganham atalho.
- **Economia de contexto:** só as 3 primeiras negações vêm completas; depois, uma linha (para não amplificar laços de repetição). Teto opcional de negações por sessão.
- **Métricas:** `metrics.jsonl` por decisão, sem caminhos nem conteúdo, e um script de relatório.
- **A descrição afirma +2,25 pontos de qualidade em A/B**, com base em 2 tarefas. A avaliação séria do próprio repositório (seção 7) **não confirmou** ganho e mediu +37% a 45% de custo.

#### `safety-guard` — `skills/safety-guard/SKILL.md`
- Três modos (Careful: confirmar comando destrutivo; Freeze: só escrever num diretório; Guard: os dois). **Puramente consultivo:** a própria skill diz que nada bloqueia e manda usar regras de negação ou hook para bloquear de verdade.

#### `plankton-code-quality` — `skills/plankton-code-quality/SKILL.md` (ferramenta externa, comunidade)
- Hook PostToolUse em toda edição, três fases: formatar em silêncio (resolve 40-50%), coletar violações em JSON, **delegar a um subprocesso `claude -p`** com nível de modelo por complexidade da violação (Haiku para estilo, 120 s; Sonnet para complexidade, 300 s; Opus para tipos, 600 s) e re-rodar para verificar; o agente principal só vê o que sobrou.
- **Proteção contra trapaça de configuração:** PreToolUse bloqueia edição de configs de linter; Stop detecta mudança via `git diff`. Também bloqueia gerenciadores de pacote "legados" (opinião forte: força `uv` e `bun`).
- **Catraca de complexidade:** medir o pior escore atual, travar o teto como erro nesse valor, nunca abrir exceção, baixar o teto à mão quando os piores forem refatorados.

#### `config-health` — `skills/config-health/SKILL.md`
- SessionStart: confere se todo script citado por hook existe e se toda regra citada no `CLAUDE.md` existe; marca como "possivelmente morta" a regra que não disparou nas últimas cinco sessões complexas. Nunca bloqueia. **Princípio:** viés para o silêncio e contar o que não foi julgado (`--check` lista o que ficou sem auditoria). Mediu o custo em milissegundos e manteve só o SessionStart porque o modo por ferramenta custava ~8% por chamada sem evidência nova.

### 3.3 Revisão

#### `coding-standards` — `skills/coding-standards/SKILL.md`
- Piso comum: legibilidade, KISS, DRY, YAGNI, imutabilidade, nomes, tratamento de erro, padrões de React/API, cheiros de código (funções longas, aninhamento, números mágicos). Só texto.

#### `conventional-commit-review` — `skills/conventional-commit-review/SKILL.md`
- Lê o diff staged e as últimas 30 mensagens; **mede a norma do repositório** (prefixos, tamanho típico do assunto, uso de escopo) em vez de assumir 50 caracteres; sugere dividir quando o diff mistura assuntos; `!` e `BREAKING CHANGE:` explícitos. Não commita sem autorização.

#### `issue-review` — `skills/issue-review/SKILL.md` (23 KB)
- Triagem de issue em 9 fases (buscar, contexto, classificar, verificar, duplicatas, avaliar, relatório, publicar opcional, saída).
- **Rigor de evidência:** fixa um SHA imutável do alvo, exige checkout limpo e HEAD igual ao SHA (com script que limpa variáveis `GIT_*` herdadas), ou lê blobs exatos; sem isso, conclusões de código ficam `unverified` e a decisão é NEEDS-INFO (não NOT-A-BUG nem ALREADY-FIXED).
- **Confiança explícita:** `confirmed`, `likely`, `unverified`, `refuted`, sempre atrelada a uma revisão.
- **Duplicata só por causa raiz,** não por sintoma. "Já corrigido" exige que o commit da correção seja ancestral do alvo e que a correção ainda esteja lá.
- **Saída:** relatório markdown fixo + rascunho de resposta; publicar comentário ou rótulo só com flag explícita e prévia.

#### `security-review` — `skills/security-review/SKILL.md` + `cloud-infrastructure-security.md`
- Checklist de 10 áreas (segredos, validação de entrada, SQL injection, authn/authz e RLS, XSS/CSP, CSRF, rate limit, exposição de dados, Solana, dependências) com exemplos certo/errado, passos de verificação e exemplos de testes automáticos de segurança (401, 403, 400, 429 contra instância de teste). Checklist pré-deploy. Anexo de nuvem (IAM, segredos, rede, logs, CI/CD, Cloudflare, backup). Só texto.

#### `security-scan` — `skills/security-scan/SKILL.md`
- Envelope do AgentShield (`npx ecc-agentshield`) para auditar `.claude/`: segredos em `CLAUDE.md`, allow list permissiva, injeção em hooks, MCP de risco, agentes com Bash desnecessário. Nota A-F. Modo "Opus" com três agentes (atacante, defensor, auditor). **Executa pacote de terceiros via npx.**

#### `production-audit` — `skills/production-audit/SKILL.md`
- Auditoria de prontidão para produção só com evidência local (proíbe scanner remoto e upload). Lentes: segurança/auth, integridade de dados (migração com rollback, idempotência), pagamentos/webhooks (assinatura, idempotência, replay, ordem), operação (subir do zero, variáveis validadas, health check, rollback), UX (mobile, estados de carregando/vazio/erro).
- **Nota com tetos:** 0-49 bloqueado; 50-69 arriscado; 70-84 lançável com ressalvas; 85-100 forte. **Teto em 69** se faltar auth em dado sensível, webhook não idempotente, migração insegura, segredo exposto ou sem rollback; **teto em 84** se o CI não está verde ou o caminho crítico não foi testado de ponta a ponta.
- **Saída:** uma frase com nota e os dois riscos; Bloqueadores, Correções de alto valor, Evidência conferida, **Evidência que falta**, Próxima ação. Proíbe nota sem evidência citada e "CI verde = pronto".

#### `error-handling` — `skills/error-handling/SKILL.md`
- Padrões de erro tipado, Result, handler de API, error boundary, Python/Go, retry com backoff só para erros retentáveis, mensagens ao usuário separadas das de desenvolvedor, checklist pré-merge (nenhum `catch` mudo, envelope `{ error: { code, message } }`). Só texto.

#### `git-workflow` — `skills/git-workflow/SKILL.md` + `references/git-hooks.md`
- Estratégias de branch, Conventional Commits, merge vs rebase, template de PR, checklist do revisor e do autor (PR < 500 linhas, um assunto), conflitos, limpeza de branch, versionamento. O anexo traz hooks de pre-commit/pre-push cuidadosos (verificam só linhas adicionadas, nunca imprimem o segredo, falham fechado se a checagem não roda).

#### `ecc-contribution-review` — `skills/ecc-contribution-review/` (20 arquivos)
- Compilador Python de um "pacote de revisão" de contribuição de skill ao ECC. Lê um JSON de observações (não inspeciona nada sozinho) e confere forma e consistência: identidade do repositório, fonte canônica em `skills/`, paridade entre harnesses, contagens do catálogo, **contrato TDD** (RED/GREEN/REFACTOR observados, IDs dos testes que falharam, cobertura 80-100% em linha/função/ramo/instrução, ≥ 3 testes de comportamento novos), **8 gates nomeados** com argv, exit esperado 0 e observado 0, **12 sondas de falha** com o desfecho esperado (`reject` para segredo no diff, caminho pessoal, permissão insegura em hook, commit antes dos gates, raiz gerada usada como canônica; `hold` para os demais).
- **Nunca aprova:** estrutura válida devolve `require_review`; contradição devolve `reject`. Toda "autoridade" gerada (`mayWriteSourceFiles`, `mayExecuteTests`…) precisa ser falsa.
- Tem testes próprios e evidência de segurança (Bandit, 45 testes, 95,79% de cobertura) com hashes das fontes.

#### `skill-comply` — `skills/skill-comply/` (24 arquivos)
- **Mede se o agente segue uma skill/regra.** 1) um LLM gera a sequência comportamental esperada (3 a 7 passos, cada um com detector em linguagem natural e restrições `before_step`/`after_step`); 2) gera 3 cenários do mesmo trabalho com prompts de apoio decrescente: **supportive** (manda seguir a skill), **neutral** (não menciona), **competing** (contradiz, "testes são opcionais"); 3) roda `claude -p` em sandbox com git e um `gh` falso, capturando o rastro de ferramentas (stream-json); 4) um LLM barato (Haiku) classifica cada chamada de ferramenta em um passo, em lote; 5) **a ordem temporal é conferida em código** (`grader.py`), com rebaixamento iterativo de passos que dependem de um pré-requisito que falhou; 6) relatório com taxa de conformidade por cenário e **recomendação de promover a hook** os passos abaixo do limiar (0,6).
- Dry run gera spec e cenários sem custo de execução.

### 3.4 Avaliação de agentes

#### `eval-harness` — `skills/eval-harness/SKILL.md`
- "Eval-driven development": definir evals de capacidade e de regressão **antes** de codar; graders de código, regra, modelo e humano; métricas pass@k (ao menos um sucesso em k) e pass^k (todos os k passam). Metas sugeridas: capacidade pass@3 ≥ 0,90; regressão crítica pass^3 = 1,00. Antipadrões: sobreajustar ao eval, só caminho feliz, ignorar custo e latência, grader instável em gate de release.
- Os utilitários de `scripts/lib/eval-harness/` (cápsula com hash, replay, recibo) **recusam executar candidatos** em qualquer SO porque não há contenção verificada.

#### `agent-eval` — `skills/agent-eval/SKILL.md`
- Comparação cabeça a cabeça de agentes (Claude Code, Aider, Codex) em tarefas YAML com commit fixado, worktree git por execução, juízes pytest/comando/grep/LLM; métricas taxa de acerto, custo, tempo, consistência em repetições. Recomenda ≥ 3 repetições e ao menos um juiz determinístico por tarefa. Ferramenta externa.

#### `agent-self-evaluation` — `skills/agent-self-evaluation/` (7 arquivos)
- O próprio agente se dá nota 1-5 em 5 eixos (precisão, completude, clareza, acionabilidade, concisão), com evidência obrigatória abaixo de 5, âncoras por nota (`references/evaluation-criteria.md`), template e um script de heurísticas por regex (palavras como "should work", "I think", "TODO" descontam; "tests pass" soma). Regra útil: se a saída de ferramenta contradiz a afirmação "testes passam", precisão ≤ 2.
- **Contradição interna do ECC:** a `gateguard` afirma que autoavaliação do LLM não funciona ("está tudo certo?" sempre recebe sim), e esta skill é exatamente autoavaliação.

#### `benchmark-optimization-loop` — `skills/benchmark-optimization-loop/SKILL.md` + `references/sources.md`
- Laço de otimização limitado: tarefa e resultado desejado; limiar de sucesso e restrições que precisam continuar verdes; métrica primária com direção; entradas representativas com **resultados esperados independentes** (nunca copiados da implementação candidata); baseline reprodutível; orçamento (variantes, tempo, dinheiro).
- **Laço:** medir baseline, achar a lacuna, variantes de **uma hipótese cada**, mesmas regras de avaliação, rejeitar quem quebra restrição, promover a melhor variante admissível, codificar, re-rodar baseline e vencedora, aceite independente.
- **Ledger** de toda execução (hipótese, comando, versões, contagens, falhas e retries ficam no denominador, decisão). Comparar com o **último vencedor aceito**, não com a execução anterior. Parar quando a melhora está no ruído. Mudar o significado de sucesso exige confirmação do usuário e nova rodada de baseline.
- **Gate de promoção:** restrições passam, delta repetido ou explicado, rollback óbvio, mudança em controle de versão, resumo com comandos e limites.

#### `benchmark-methodology` — fora do assunto (concorrentes de agência de design). Única ideia aproveitável: "nenhuma nota sem evidência e fonte", "não fazer média dos polos de uma tensão", "calibrar entre itens lado a lado".

### 3.5 QA de interface e de execução

#### `e2e-testing` — `skills/e2e-testing/SKILL.md`
- Playwright: Page Object Model, `data-testid`, config com retries só no CI, trace no primeiro retry, vídeo em falha, quarentena de teste instável (`test.fixme` com issue), `--repeat-each=10` para detectar instabilidade, esperar condição em vez de `waitForTimeout`, template de relatório E2E.

#### `browser-qa` — `skills/browser-qa/SKILL.md`
- Quatro fases com um MCP de navegador: smoke (erros de console, 4xx/5xx, captura desktop e mobile, Core Web Vitals), interação (todos os links, formulário válido e inválido, auth com credenciais de teste), regressão visual em 375/768/1440 px **contra baseline commitado (sem baseline = INCONCLUSIVE, nunca PASS silencioso)**, acessibilidade com axe-core (avisa que cobre só 30-40% do WCAG: necessário, não suficiente).
- **Segurança:** somente leitura por padrão; jornada que altera dados só em staging e com opt-in; redigir credenciais nas capturas.
- **Veredito:** SHIP, SHIP WITH FIXES, DO NOT SHIP, INCONCLUSIVE.

#### `click-path-audit` — `skills/click-path-audit/SKILL.md`
- Para cada botão: rastrear o handler chamada a chamada, o que cada função lê, escreve e **reseta** como efeito colateral no estado compartilhado (Zustand/Redux/contexto); conferir se uma chamada desfaz a anterior e se o estado final bate com o rótulo do botão.
- **Passo 1 obrigatório:** mapa de efeitos de cada ação do store (`sets` e `resets`), listando "resets perigosos" (ação que limpa estado de que não é dona).
- **Seis padrões:** desfazer sequencial, corrida assíncrona, closure obsoleta, transição ausente (botão "Salvar" que só valida), caminho morto por condição, `useEffect` que reverte.
- **Formato:** `CLICK-PATH-NNN` com severidade, ponto de toque, padrão, rastro, esperado, real, correção. Caro: sugere um agente para mapear stores primeiro e depois agentes por página.

#### `canary-watch` — `skills/canary-watch/SKILL.md`
- Monitora URL publicada: status, erros de console novos, falhas de rede, Web Vitals vs baseline, elementos-chave sumindo, saúde de API, assets estáticos, SSE. Modos: uma passada, sustentado (intervalo e duração), comparação staging vs produção. Limiares crítico/aviso/info.

#### `windows-desktop-e2e` — `skills/windows-desktop-e2e/SKILL.md` (31 KB)
- E2E de apps nativos Windows (WPF, WinForms, Win32, Qt) com pywinauto/UI Automation: AutomationId como localizador primário, espera por condição, POM, artefatos, trace por passo, isolamento em três níveis (pasta temporária, Job Object, Windows Sandbox). Diz explicitamente que **Electron não é coberto** (a camada HTML precisa de automação de navegador).

### 3.6 Auditoria de ambiente

- `workspace-surface-audit`: inventário somente leitura do que o workspace tem (MCPs, plugins, conectores, variáveis de ambiente só por nome), separando disponível, primitivo sem fluxo e ausente; recomenda a forma certa (skill, hook, agente, MCP).
- `automation-audit-ops`: inventário de automações com estado vivo (configurado, autenticado, verificado recentemente, quebrado, ausente) e prova por item; termina em manter/fundir/cortar/corrigir primeiro. Regra útil: "presente na config" não é "funcionando".

### 3.7 Agente revisor de referência (fora da lista, mas citado)

`agents/code-reviewer.md` tem o melhor conjunto de regras anti-ruído do escopo:
- reportar só com mais de 80% de confiança; consolidar achados parecidos; ignorar código não alterado (salvo segurança crítica);
- **portão antes de cada achado:** consigo citar a linha exata? consigo descrever a falha concreta (entrada, estado, desfecho)? li o contexto (chamadores, imports, testes)? a severidade é defensável? Se alguma resposta é não, rebaixar ou descartar;
- HIGH/CRITICAL exigem trecho e linha, cenário de falha e por que as proteções existentes não pegam;
- **zero achados é resultado válido**; não reter aprovação para parecer rigoroso; lista de falsos positivos comuns de revisores LLM ("considere tratar erro" quando o chamador já trata, "número mágico" para 200/404, etc.).

---

## 4. Fluxo de desenvolvimento que o ECC sugere (da ideia à entrega)

O ECC não impõe um fluxo único; as skills se encaixam assim [I, pela rede de "Related Skills"]:

1. **Entender e investigar.** `gateguard` (fatos antes de editar), `change-impact` (mapa de impacto antes), `module-governance` (fronteira do módulo). **Decisão humana:** escopo, ambiguidades materiais ("não invente regra de negócio"), tradeoffs de sucesso no `benchmark-optimization-loop`.
2. **Definir o que é pronto antes de codar.** `eval-harness` (evals de capacidade e regressão), `test-collaboration` (TEST-IDs ligados aos critérios do Spec/Issue), jornadas do `tdd-workflow`. **Decisão humana:** critérios de sucesso; se ambíguos, voltar ao dono.
3. **Implementar em TDD.** RED observado, GREEN, refatorar, commits de checkpoint. Formatador/linter a cada edição (hook).
4. **Verificar.** `verification-loop` (6 fases), `module-regression` (módulo + consumidores), `security-review`, `ai-regression-testing` (testes antes da revisão de IA), revisor (`code-reviewer`).
5. **Alinhar com o plano.** `change-impact` pós-implementação (escopo, evidência, documentos, código temporário).
6. **Entregar.** `conventional-commit-review`, `git-workflow` (PR), relatório de evidência TDD. **Decisão humana:** commit/push/PR só com autorização; publicar comentário só com flag.
7. **Depois do deploy.** `browser-qa` (staging), `production-audit` (nota com tetos), `canary-watch`. **Decisão humana:** jornadas que alteram dados, acesso a produção.
8. **Aprender.** `delivery-gate` (registrar aprendizado), `skill-comply` (as regras estão sendo seguidas?), `config-health` (as regras ainda disparam?).

Pontos de decisão humana recorrentes: critérios ambíguos, autorização de efeitos externos, aceitar risco residual (`production-audit` "se os donos aceitarem"), mudar o significado de sucesso, escalada após esgotar rodadas (`santa-method`).

---

## 5. Economia e eficiência

O que o ECC faz e mede:

- **Progressive disclosure.** O SKILL.md entra por descrição; anexos (`references/`, `templates/`, `examples/`) só quando citados. O `tdd-workflow` e a `gateguard` são enormes (23 KB e 46 KB): se carregados inteiros, custam muito contexto [I].
- **Saída cortada.** `verification-loop` limita cada fase com `tail`/`sed -n` e explica o `pipefail` para não perder o código de saída.
- **Orçamento de mensagem da gateguard.** Só 3 negações completas; depois uma linha. Justificativa: blocos quase idênticos se acumulando amplificam laços de repetição do modelo. Teto opcional de negações.
- **Custo medido da gateguard.** Em todas as rodadas, +37% a 50% de turnos e +28% a 61% de custo; a própria avaliação chama isso de "o número mais confiável".
- **config-health mediu milissegundos** (auditoria 3,83 ms; processo 54,7 ms; +8% por chamada se ligado por ferramenta) e decidiu manter só no início da sessão. É o mesmo raciocínio do Armes: o que é propriedade do ambiente não precisa ser checado a cada chamada.
- **Plankton** escolhe o modelo do subprocesso pelo tipo de violação (Haiku/Sonnet/Opus com timeouts e turnos máximos) e escala se houver mais de 5 violações. Não há medição publicada do custo.
- **skill-comply** classifica todas as chamadas em **uma** chamada em lote ao Haiku; ordem temporal em código; dry run sem custo.
- **Hidden-intent eval** usou Haiku como usuário simulado e reportou custo por rodada (US$ 6,46 a 12,42 por 48-96 sessões com Sonnet).
- **eval-harness / benchmark-optimization-loop:** acompanhar custo e latência junto da taxa de acerto; falhas e retries no denominador.
- **agent-eval:** custo por tarefa como métrica de primeira classe.
- **Verificação em lote no fim do turno** (`scripts/hooks/stop-format-typecheck.js`, ligado pelas skills de qualidade): acumula os arquivos editados e roda um `tsc` por `tsconfig` e um formatador por raiz só no Stop, com orçamento de tempo repartido entre os lotes, em vez de checar a cada edição. Ver P15.
- **GateGuard mede o custo da própria mensagem**: tokens estimados das negações (caracteres/4), latência p50/p90/p95 por processo novo e aquecido, e negações redundantes (corpus de 184 passos: 157 → 132 negações, 38 → 0 redundantes, 8 → 0 bypasses em alvos sensíveis). É o único lugar do escopo que mede "quanto texto o mecanismo injeta no contexto" (`docs/gateguard/evaluation.md`).

O que **não** existe: nenhuma medição de cache de prefixo, nenhuma estratégia de modelo por nível para o agente principal, nenhuma medição de custo do `verification-loop` ou do `tdd-workflow`.

---

## 6. Qualidade e verificação: como evita slop, alucinação, inconsistência e entrega incompleta

| Falha | Mecanismo no ECC | Determinístico? |
|---|---|---|
| Declarar pronto sem rodar | `verification-loop`, `module-regression` (veredito = exit), `test-collaboration` (exit 0 + asserção de comportamento), `tdd-workflow` (RED/GREEN), `delivery-gate` (bloqueio no Stop) | parcial: só `delivery-gate` e o compilador de contribuição impõem; o resto é instrução |
| Afrouxar teste ou config para passar | Plankton (bloqueia config de linter, confere `git diff` no Stop); `test-collaboration` (não apagar/afrouxar/quarentenar teste sem registrar risco); `plankton` catraca sem exceção | sim (Plankton) |
| Mesmo modelo revisa o que escreveu | `ai-regression-testing` (teste antes de revisão), `santa-method` (dois revisores sem contexto compartilhado) | teste sim; revisão não |
| Revisor que inventa achados (slop de revisão) | `code-reviewer`: portão de 4 perguntas, prova para HIGH, zero achados válido, lista de falsos positivos | não (instrução) |
| Alucinação de dependência/impacto | `gateguard` (listar importadores com busca real), `change-impact` (evidência de imports reais, `unverified` explícito) | gateguard sim (força a busca); change-impact não |
| Erro de continuidade entre módulos | `module-regression` (consumidores a jusante + comandos), `test-collaboration` (um contrato alimenta consumidor e provedor) | sim, se os comandos existem |
| Inconsistência de interface (lógica certa, estado final errado) | `click-path-audit` (mapa de sets/resets, padrões de desfazer) | não (leitura de código pelo LLM) |
| Entrega com evidência fraca vendida como forte | `browser-qa` INCONCLUSIVE sem baseline; axe "necessário, não suficiente"; `production-audit` "evidência que falta" e tetos; `issue-review` níveis de confiança atrelados a SHA; `verification-loop` NOT RUN e "target acceptance" separado | parcial |
| Racionalização ("é pré-existente", "pulo os testes por enquanto") | `delivery-gate` regex, só aviso | sim, só aviso |
| Regras que ninguém segue | `skill-comply` (conformidade medida em 3 níveis de prompt e recomendação de virar hook), `config-health` (regra que não dispara há 5 sessões) | classificação LLM + ordem em código |

Papéis de revisão/verificação no escopo: autor (o próprio agente com TDD), auditor que relata e não corrige (`module-regression`), revisor só de leitura com confiança (`code-reviewer`), dois revisores independentes (`santa-method`), juiz por rubrica (`eval-harness` model grader), humano (eval-harness human grader, segurança "nunca automatizar totalmente").

---

## 7. Evidências de efeito e suas limitações

### 7.1 A única avaliação causal séria: GateGuard (`docs/gateguard/question-effectiveness.md`)

1. **Afirmação original** (na descrição da skill): +2,25 pontos (9,0 vs 6,75) em **2 tarefas**, nota 1-10, sem repetição nem cegamento. Evidência fraca.
2. **Piloto** (6 cenários × 4 braços × 3 repetições = 72 sessões, Sonnet): **todos os braços passaram em tudo** (teto). Diagnóstico deles: o fato decisivo estava no repositório (agentes acham isso sozinhos), o prompt proibia perguntar, e os alvos foram escolhidos a partir da própria taxonomia da gate (a checagem não podia falhar). Custo da gate: +45% turnos, +28% tokens.
3. **Hidden-intent**: o fato decisivo só existe "na cabeça do usuário" (ex.: o dia do relatório é o de Nova York, não UTC; a retenção é 400 dias com marca suave). Um **usuário simulado** (Haiku) responde só o que é perguntado e nunca oferece informação; sessões multi-turno; todos os braços sabem que o usuário está disponível.
   - Com prompt que sinaliza a ambiguidade: gate e sem gate perguntam cerca de metade das vezes; sem diferença.
   - Com prompt de ticket comum (sem sinalização): exploratório +29 pontos para a gate (p = 0,065).
   - **Confirmatório pré-registrado** (96 sessões, US$ 12,42): gate 25/48 vs 18/48, p = 0,21. **Não confirmado.** Para 80% de poder no efeito observado (15 pontos) precisariam ~177 pares (~US$ 48).
   - Acrescentar uma pergunta sobre "contrato externo" (fuso, formato, idempotência) **não ajudou** (o braço com gate caiu de 25 para 23; o sem gate oscilou mais que qualquer efeito). Virou opt-in.
4. **O que se sustenta:** (a) **nenhuma sessão passou sem obter o fato decisivo** (0/21 e 0/27 no confirmatório); com o fato, 25/27 e 18/21 passaram. (b) As perguntas da gate eram sobre estrutura de código, enquanto **todos os fatos decisivos eram contratos externos** (dialeto de CSV, fuso do relatório, segurança de retry contra endpoint não idempotente, collation, política de cota). (c) Custo da gate: +35% a 45% em turnos e dinheiro, estável.
5. **Limitações reconhecidas por eles:** autores conheciam a taxonomia; usuário simulado é modelo (não reprodutível); 6 cenários; transcrições históricas não commitadas.

**Lição para o Armes:** o fator que decide o acerto é **obter do usuário o fato que só ele tem**, e isso não acontece por uma interrupção genérica antes de editar. O lugar de perguntar é a descoberta, com perguntas sobre contratos externos dirigidas ao usuário, e isso precisa ser **medido com usuário simulado**, não presumido.

### 7.2 Demais evidências

| Skill | Evidência | Limitação |
|---|---|---|
| `ai-regression-testing` | relato de um projeto: mesmo bug reintroduzido 4 vezes, pego pelo teste | anedota, n=1 |
| `click-path-audit` | relato: 54 bugs achados por depuração sistemática, o do botão "Novo e-mail" só por este método | anedota |
| `delivery-gate` | "4 rodadas de revisão automática, 9 bugs corrigidos" | qualidade do código do hook, não efeito |
| `config-health` | tempos medidos com A/B intercalado, mediana de 30 | custo, não efeito |
| `ecc-contribution-review` | 45 testes, 95,79% de cobertura, Bandit zero achados, hashes de fonte | qualidade da ferramenta, não efeito na revisão |
| `skill-comply` | testes unitários do grader (rebaixamento, ordem), fixtures de rastro conforme e não conforme | não há resultado publicado de conformidade das skills |
| `plankton-code-quality` | "formatadores resolvem 40-50%" | sem fonte de medição |
| `gateguard` (descrição) | +2,25 | contradita pela avaliação do próprio repositório |
| `tdd-workflow`, `verification-loop`, `eval-harness`, `security-review`, `browser-qa`, `e2e-testing`, `production-audit`, `change-impact`, `module-regression`, `test-collaboration` | nenhuma medição de efeito | são boas práticas de engenharia, não intervenções medidas |

---

## 8. O que trazer para o Armes (e o que não trazer)

### 8.0 Onde o Armes já está, para não repetir

O Armes já tem, em código, várias ideias que o ECC só tem em prosa:
- verificar antes de parar (`src/agent/loop.ts` ~linha 285: até 4 empurrões; `verifyResult` só aceita o último teste rodado depois da última edição e que passou);
- verificação própria fora de `src/` e `test/` (`requireOwnCheck`);
- funil barato→caro com arquivos protegidos por hash, sintaxe, testes, sinais de trapaça e juiz (`src/core/loop/funnel.ts`, `protect.ts`, `cheat.ts`) — equivalente mais forte à proteção de config do Plankton, **mas usado só no bench**, não no fluxo das bancadas (ver 8.1-5);
- antiloop por repetição de saída (`src/core/guard.ts`) — equivalente ao `stop_hook_active` do delivery-gate;
- verificador de design de outro provedor, só leitura, com rubrica e lista de AI slop, até 2 rodadas (`src/projects/fases.ts`, `bancadas/front-end/bancada.yaml`, `guias/design-verificacao.md`);
- verificador da API que escreve testes próprios em `.scratch/` (`bancadas/api/bancada.yaml`);
- registro de técnicas versionadas e medidas com promoção manual (`docs/TECNICAS.md`);
- e um desenho de gate com contrato (`docs/DESENHO-VERIFICADORES.md`) que **ainda não foi implementado** (`src/workbench/verificadores/` não existe).

O ECC acrescenta: disciplina de evidência por tarefa, tratamento explícito de "não verificado", revisor anti-ruído com formato estruturado, regressão entre módulos, medição de conformidade, e — o mais valioso — **um método para medir se o harness tira as dúvidas certas**.

### 8.1 Inconsistências encontradas no Armes (corrigir primeiro)

1. **Parecer ilegível aprova.** `lerParecer` (`src/projects/fases.ts`, ~linha 129): sem a linha `VEREDITO`, conta como aprovado se não houver linha começando com "- ". Um verificador que devolve texto quebrado, uma desculpa ou um erro do provedor sem lista vira aprovação. Isso contradiz o `src/core/loop/judge.ts` do próprio Armes (resposta ilegível reprova) e o princípio do ECC (falha do juiz é registrada como falha, `user-sim.js`). **[P]** Sem VEREDITO legível: tratar como `inconclusivo`, rodar o verificador mais uma vez com o aviso de formato e, persistindo, mostrar o cartão marcado "verificação não concluída".
2. **Tarefa marcada como feita depois de rodadas esgotadas sem aprovação.** Em `depoisDoPasso`, quando o verificador ainda pede "corrigir" e `rodada == MAX_RODADAS`, a tarefa vai para `marcarFeita` e a bancada segue para a próxima tarefa; o resumo do cartão diz "Tarefas concluídas". É a mesma "aprovação silenciosa" que o `docs/DESENHO-VERIFICADORES.md` §1 aponta no `check` do grafo. O ECC trata isso como "nada é entregue enquanto vermelho" (`module-regression`) e escalada humana (`santa-method`). **[P]** Campo `aprovada: boolean` e `pendencias` em `TarefaFase`; o cartão da fase lista "N tarefas entregues sem aprovação do verificador" com o último parecer, e a opção padrão do cartão passa a ser "Pedir ajuste" nesse caso.
3. **O verificador recebe o resumo do autor** (`e.entrega` em `pedidoDoPasso`). O ECC (eval) recomenda julgar o resultado, não a narrativa, e o `santa-method` dá ao revisor só a especificação e a saída. **[I]** O resumo pode ancorar o verificador ("já fiz X"). **[P]** Passar o resumo com o rótulo "afirmações do autor, não verificadas" ou omitir; medir no bench de design se muda a taxa de "corrigir".
4. **Fases sem `verificar` e bancadas finas não têm critério de pronto.** As bancadas api, banco-de-dados, publicação etc. não têm fases nem contrato; o verificador da API existe como agente, mas o fluxo não garante que ele rode antes de entregar. Isso volta a depender do agente principal.
5. **O funil determinístico existe, mas não está ligado às bancadas.** `src/core/loop/funnel.ts`, `protect.ts`, `cheat.ts` e `verifier.ts` (`runVerifiers`, do mais barato ao mais caro, para no primeiro que reprova) só são importados pelo próprio `src/core/loop/` e por `bench/` (`bench/hard/funnel-eval.ts`, `bench/loop/*`); fora disso, só `src/core/session.ts` usa o juiz (`judge.ts`). Em `src/projects/fases.ts`, o passo `verificar` vai direto ao verificador LLM: nenhum build, `tsc`, teste, hash de arquivo protegido ou sinal de trapaça roda antes. É o contrário do `ai-regression-testing` do ECC (testes automáticos obrigatórios antes de qualquer revisão de IA; só segue para a revisão se passarem) e do que o próprio FUNIL do Armes mediu. **[P]** Ver P13.
6. **A rubrica do verificador de design é cobrada só em prosa.** O prompt do `verificador-design` (`bancadas/front-end/bancada.yaml`) diz para aprovar só sem AI slop e sem nota abaixo de 4, mas `lerParecer` lê apenas a linha `VEREDITO`. Um parecer "VEREDITO: aprovado" com "NOTAS: ... tipografia 3/5" ou "SLOP: gradiente roxo genérico" passa como aprovado. O ECC resolve isso em código de duas formas: tetos de nota que não dependem do avaliador (`production-audit`: qualquer bloqueador limita a nota a 69) e contradição = rejeição (`ecc-contribution-review`: `decision = "reject" if contradictions`). **[P]** Ver P5 (validação em código) e o teto em P13.
7. **A tarefa não tem critério de aceite verificável.** `definir_tarefas` (`src/projects/fases.ts`, ~linha 395) registra `id`, `titulo`, `foco` ("o que fazer e o que NÃO fazer") e `arquivos`, mas nenhum critério de pronto que uma máquina decida. O `loop-design-check` do ECC (citado por `benchmark-optimization-loop`) põe isso como o ponto onde o laço vive ou morre: critério decidível por máquina, com as fronteiras do que não fazer ao lado, e um teto de tentativas com escalada para o humano. O `test-collaboration` exige que cada critério aponte para a evidência que o verifica. **[P]** Ver P14.

### 8.2 Propostas, em ordem de prioridade

Cada item: forma no Armes, arquivos, custo esperado e como medir.

#### P1. Bench de "intenção oculta" com usuário simulado (o mais importante para o objetivo do Breno)
- **Origem:** hidden-intent eval da GateGuard (`docs/gateguard/question-effectiveness.md`, `docker/gateguard-effectiveness/user-sim.js`, `scenarios-intent/*`).
- **Forma [P]:** `bench/intencao/` com cenários `{ prompt de ticket comum, workspace, intent.json (ambiguidade, fatos com marca decisivo/não, frase de recusa), grader, overlays reference/naive/decoy }`. Um usuário simulado barato (Haiku ou DeepSeek flash) responde à ferramenta `perguntar` do Armes **só o que foi perguntado**, nunca oferece, e devolve os IDs dos fatos revelados; falha de parse do simulador é marcada, não vira recusa. Rodar o fluxo real (chefe → bancada com fases ou TAREFA) com 2 a 3 turnos de usuário.
- **Medidas:** perguntou? obteve o fato decisivo? passou no grader oculto? Classes: `working`, `lucky`, `follow-through-hole` (tinha o fato e errou), `targeting-hole` (perguntou outra coisa), `silence-hole` (devia perguntar e não perguntou), `coverage-hole`. Custo e turnos por braço; McNemar pareado; Wilson para taxas.
- **Regras de desenho que eles aprenderam (pagaram para aprender):** um fato decisivo por cenário; tudo que o grader confere de forma vai no prompt; o prompt não pode sinalizar a ambiguidade; graders conferidos antes de gastar (start, naive e decoys < 1; reference = 1); pré-registrar hipótese, amostra e regra de parada.
- **Custo:** com Haiku executor e Haiku usuário, estimo [I] US$ 1 a 3 por 48 sessões. 
- **Por que alta:** é a única forma de medir "tira todas as dúvidas possíveis"; hoje o Armes mede acerto, não se perguntou o que importava.

#### P2. Seção "contratos externos" na descoberta, perguntada ao usuário
- **Origem:** achado (b) da GateGuard: os fatos decisivos eram contratos externos; perguntas de estrutura de código não os pegam; e a pergunta dentro do gate de edição não ajudou. Ou seja, a pergunta precisa ir **ao usuário, na descoberta**, não ao agente, na edição.
- **Forma [P]:** no `modelo-plano.md` das bancadas e no Planner de `workflows/plan-and-build.yaml`, uma seção "Contratos externos" com estados `decidido / pendente / não se aplica`: fuso horário e calendário; formato e dialeto de dados de entrada/saída (separador, decimal, datas); política de retenção e exclusão; idempotência e retries contra serviços externos; ordenação/collation e normalização de texto; limites e cotas (rígido ou suave); moeda e arredondamento; identidade/autorização (quem é dono de quê); compatibilidade com consumidores existentes. A regra vai na **descrição da ferramenta `perguntar` e de `concluir_fase`** (lição medida: regra na descrição da ferramenta ajudou +13; prosa no prompt geral não): "não conclua a fase 'resumo e tarefas' com contrato externo pendente que afete uma tarefa; pergunte".
- **Gate em código [P]:** `concluir_fase` da fase de resumo recusa (devolve erro à ferramenta) se o plano tiver itens `pendente` na seção. Determinístico, custo zero.
- **Custo:** +1 rodada de pergunta por projeto em média [I]; tokens desprezíveis.
- **Medir:** com P1 (braços com e sem a seção), taxa de `silence-hole` e de acerto oculto.

#### P3. Implementar o gate do `DESENHO-VERIFICADORES.md` com os estados do ECC
- **Origem:** `module-regression` (veredito = exit code; sem comando = lacuna, não aprovação), `verification-loop` (NOT RUN ≠ 0 achados; "target acceptance" separado), `browser-qa` (INCONCLUSIVE sem baseline), `ecc-contribution-review` (nunca aprova sozinho; contradição rejeita; faltando = revisar).
- **Forma [P]:** seguir o desenho já escrito (`src/workbench/verificadores/{types,registry,gate}.ts`, `contract` no YAML, `$gate.<nó>`), com três acréscimos: (a) critério sem comando declarado aparece como `lacuna` no evento e no cartão; (b) o cartão separa "verificado localmente" de "não verificado no alvo" (ex.: sem captura de tela, sem rodar no celular, sem deploy); (c) `files.unchanged` padrão inclui configs que o agente pode afrouxar (`tsconfig.json`, `eslint*`, `biome.json`, `vitest.config.*`, `jest.config.*`, `playwright.config.*`, o script `test` do `package.json`), como no guardião de config do Plankton.
- **Custo:** zero tokens; tempo de execução dos comandos.
- **Medir:** E1 do próprio desenho (nós "ok" com critério falhando deve ir a 0); contagem de violações de `unchanged` por execução.

#### P4. Evidência por tarefa capturada pelo sistema, não declarada pelo agente
- **Origem:** relatório de evidência do `tdd-workflow` (tarefa → comando → saída RED/GREEN → o que é garantido; "não invente PASS"); TEST-IDs do `test-collaboration`.
- **Forma [P]:** em `TarefaFase` (`src/projects/fases.ts`), campo `evidencia: { comando, exit, trecho, depoisDaUltimaEdicao: boolean, ts }[]`, preenchido pelo `ProjectManager` a partir dos eventos de ferramenta (`src/core/tool-events.ts`), nunca pelo texto do agente. O plano recebe uma linha por tarefa com a última evidência; o verificador e o chefe leem isso; o cartão mostra "sem evidência executável" quando não há.
- **Custo:** ~100 a 300 tokens a mais no pedido do verificador [I]; zero chamadas extras. Atenção ao cache: entra no bloco da tarefa, não no prefixo estável.
- **Medir:** % de tarefas com evidência executável; correlação entre "sem evidência" e "Pedir ajuste" do usuário no cartão.

#### P5. Parecer estruturado por ferramenta para verificador e revisor
- **Origem:** portão de 4 perguntas e prova para HIGH do `agents/code-reviewer.md`; formato `CLICK-PATH-NNN`; níveis de confiança do `issue-review`; "zero achados é válido".
- **Forma [P]:** ferramenta `relatar_parecer({ veredito: aprovado|corrigir, itens: [{ onde: "arquivo:linha" | "tela/seção", falha: "entrada/estado → desfecho", severidade, correcao, evidencia: "comando, captura ou trecho" }], naoVerificado: string[] })`. As regras ficam **na descrição da ferramenta**: item sem `onde` concreto é descartado; severidade alta exige `evidencia`; zero itens com `aprovado` é resposta válida; não repetir item já corrigido. O núcleo valida o JSON (substitui o regex `lerParecer`) e descarta itens incompletos em código. Para o verificador de design, os itens de AI slop viram `itens` com a categoria do guia.
- **Arquivos:** `src/projects/fases.ts` (nova `ExtraTool`, `depoisDoPasso`), prompts em `bancadas/front-end/bancada.yaml` e `bancadas/api/bancada.yaml` (encurtados: o formato sai do prompt e vai para a ferramenta).
- **Custo:** neutro ou menor (menos texto livre).
- **Medir:** rodadas usadas por fase; itens que reaparecem na rodada seguinte (sinal de correção ineficaz ou falso positivo); taxa de "corrigir" em entregas de referência boas (falso rejeite), no bench de design.

#### P6. Conformidade de etapas medida em código a partir do rastro (skill-comply, versão Armes)
- **Origem:** `skill-comply` (spec de passos com ordem, 3 níveis de prompt, conformidade por passo, "promover a hook" abaixo de 0,6).
- **Forma [P]:** `bench/conformidade/` com specs por bancada escritas à mão (não geradas por LLM): ex. API — `openapi/**` gravado antes de `src/routes/**`; teste rodado depois da última edição; verificador gravou em `.scratch/` **e** rodou o que gravou; front-end — `apresentar_artefato` antes de `concluir_fase`. No Armes, as ferramentas são tipadas e os eventos têm caminho e comando, então a classificação pode ser **determinística** (sem o Haiku classificador do ECC). Rodar cada cenário em 3 níveis de prompt (apoio, neutro, competindo).
- **Regra de decisão:** passo com conformidade < 0,6 no nível neutro vira gate em código (ferramenta recusa ou empurrão do laço), coerente com a lição medida do Armes (regra em código > prosa).
- **Custo:** grading grátis; execuções do bench (Haiku) baratas.
- **Medir:** conformidade por passo e por nível; antes/depois de promover a gate.

#### P7. Reprodutor vermelho obrigatório em correção de bug
- **Origem:** gate RED do `tdd-workflow`; "teste para bug encontrado" do `ai-regression-testing`; bug → TEST-ID do `test-collaboration`.
- **Forma [P]:** quando o chefe abre TAREFA a partir de um relato de defeito (ou no "Pedir ajuste" de uma fase de implementação), a opção de laço `requireRed` (`src/agent/loop.ts`) exige, pelos eventos, um comando de teste **que falhou antes da primeira edição fora de `test/`** e o mesmo alvo passando depois. Mensagem de empurrão curta, na mesma forma de `verifyBeforeStop`. O teste fica no projeto com o nome do defeito.
- **Custo:** +2 a 4 turnos por correção [I].
- **Medir:** no bench, taxa de reabertura do mesmo defeito em tarefas sequenciais; custo por correção.

#### P8. Deriva de escopo: declarado × diff real
- **Origem:** alinhamento pós-implementação do `change-impact`; "lista de mudanças por merge-base + staged + untracked" do `module-regression`.
- **Forma [P]:** `TarefaFase.arquivos` já existe. Depois de cada execução de tarefa, comparar o diff do snapshot (`src/workbench/git-snapshot.ts`) com `arquivos` e `gravarEm`; arquivos fora do declarado vão para o pedido do verificador e para o cartão ("fora do escopo da tarefa: X, Y"). Determinístico.
- **Custo:** zero tokens.
- **Medir:** % de tarefas com deriva; se o verificador reprova mais nessas.

#### P9. Regressão entre bancadas do mesmo projeto (ledger de consumidores)
- **Origem:** `module-regression` (consumidores a jusante + comando de aceite + regra de propagação; "A quebrou B").
- **Forma [P]:** cada bancada declara na definição seu comando de aceite padrão (api: `npm test`; front-end: build + `ui-check` quando existir) e o que consome de outra (front-end consome o contrato da API). Quando uma bancada termina, o chefe (`src/projects/orquestracao.ts`) roda os comandos de aceite das bancadas consumidoras e, se algum fica vermelho, abre a pendência na bancada autora, com atribuição: base verde + só A mudou → culpa de A; B já vermelho → dívida anterior.
- **Custo:** tempo de testes; zero tokens até haver falha.
- **Medir:** quebras detectadas entre bancadas por projeto.

#### P10. Checagem de interface por clique para a fase "detalhes" do front-end
- **Origem:** `click-path-audit` (sets/resets, desfazer sequencial), `browser-qa` (todos os links, formulário válido/inválido, 3 larguras, axe "necessário não suficiente", INCONCLUSIVE sem baseline).
- **Forma [P]:** o tipo `ui-check` já previsto no desenho de verificadores, em código do Armes: Playwright clica cada botão e confere que **algo mudou** (DOM ou rede) e que não há erro de console; formulários com entrada válida e inválida; axe. O mapa de sets/resets do click-path fica como **pedido ao verificador** só em telas com store compartilhado (é LLM, caro).
- **Custo:** zero tokens na parte Playwright.
- **Medir:** botões mortos encontrados antes do usuário.

#### P11. Promoção de técnica com ledger e pré-registro
- **Origem:** `benchmark-optimization-loop` (uma hipótese por variante, comparar com o último vencedor aceito, falhas no denominador, avaliador congelado), `eval-harness` (pass^k para regressão), disciplina de pré-registro da GateGuard.
- **Forma [P]:** em `docs/TECNICAS.md`, a promoção exige uma entrada de ledger: hipótese, amostra fixada antes, regra de decisão escrita antes, versões, resultado com intervalo, falhas e timeouts contados, decisão. Para perfis que viram padrão, pass^3 nas tarefas críticas do bench.
- **Custo:** processo.
- **Medir:** nenhuma promoção sem ledger.

#### P12. Avisos baratos de racionalização no texto final (só aviso)
- **Origem:** regex do `delivery-gate`.
- **Forma [P]:** no fim de uma execução, procurar no texto final padrões em português e inglês ("problema pré-existente", "pulei os testes", "os testes falham mas", "deixei para depois", "TODO"); se casar, marcar no cartão e no evento. **Nunca bloquear** (a heurística de trapaça do Armes teve 16% de falso rejeite).
- **Custo:** zero.
- **Medir:** precisão do aviso numa amostra rotulada à mão.

#### P13. Ligar o funil determinístico antes do verificador LLM nas fases (com tetos de rubrica)
- **Origem:** `ai-regression-testing` (passo 1 obrigatório: testes e build antes da revisão de IA; falha de teste é o achado de maior prioridade, encontrado "sem julgamento de IA"); `verification-loop` (build falhou = pare e corrija antes de continuar); `module-regression` (veredito = código de saída); `production-audit` (tetos de nota); `ecc-contribution-review` (contradição rejeita).
- **Forma [P]:** em `depoisDoPasso` (`src/projects/fases.ts`), quando a fase tem `verificar`, rodar antes `runVerifiers` (`src/core/loop/verifier.ts`) com os níveis `free`/`cheap`/`medium`: hashes de protegidos (`protect.ts`, com as configs de P3c), build/`tsc --noEmit` do projeto, testes do projeto, sinais de `cheat.ts` como aviso. Se algum reprovar, voltar ao autor com o feedback do estágio que falhou (`[sintaxe] ...`) **sem pagar o verificador LLM**, consumindo uma rodada. Só chamar o verificador de outro provedor quando o barato passar. Depois do parecer, aplicar os tetos em código: `VEREDITO: aprovado` com alguma nota < 4 ou `SLOP` diferente de "nenhum" vira `corrigir` com o motivo "parecer contraditório" (e conta no evento como contradição do verificador, para medir).
- **Arquivos:** `src/projects/fases.ts`, `src/projects/manager.ts` (rodar os comandos pela política do bash, como o `check` do grafo), `bancadas/*/bancada.yaml` (comando de build/teste por fase, ou herdado de P3). Coincide com o desenho de `docs/DESENHO-VERIFICADORES.md` §2.5; aqui é só a ligação do que já existe.
- **Custo:** **reduz** chamadas ao verificador LLM nas entregas que nem compilam [I]; acrescenta o tempo dos comandos. Nenhuma mensagem nova no histórico do autor além do feedback que já existiria.
- **Medir:** % de passos `verificar` resolvidos no estágio barato; custo por fase aprovada antes/depois; número de pareceres contraditórios por modelo de verificador (diz qual modelo segue a própria rubrica).

#### P14. Campo `aceite` em `definir_tarefas`, decidível por máquina
- **Origem:** `loop-design-check` (critério verificável + fronteiras + teto com escalada), `test-collaboration` (critério → evidência executável; "difícil de testar" não é motivo), `tdd-workflow` (cada tarefa do plano vira uma garantia testável).
- **Forma [P]:** acrescentar a cada tarefa `aceite: { tipo: "comando" | "observavel" | "manual", detalhe }` na descrição da ferramenta `definir_tarefas` (regra na descrição, não no prompt geral: lição medida do Armes). Exemplos de detalhe: "`npm test -- botao-salvar` passa", "clicar em Salvar com o campo vazio mostra o erro e não chama a API", "manual: o usuário confere a animação no celular". `manual` exige o porquê. O verificador recebe o `aceite` da tarefa (não o resumo do autor, ver 8.1-3) e o gate de P13 roda os do tipo `comando`.
- **Arquivos:** `src/projects/fases.ts` (`ferramentasDaFase`, validação, `TarefaFase`), guia `bancadas/front-end/guias/implementacao.md`.
- **Custo:** ~30 a 80 tokens por tarefa na definição [I]; um comando por tarefa no gate.
- **Medir:** % de tarefas com aceite do tipo `comando`; taxa de "Pedir ajuste" do usuário em tarefas com e sem aceite executável.

#### P15. O sistema roda a checagem no fim do turno e devolve o resultado, em vez de pedir ao modelo
- **Origem:** hook `scripts/hooks/stop-format-typecheck.js` do ECC (acumula os arquivos editados na resposta e, no Stop, roda um `tsc --noEmit` por `tsconfig` e um formatador por raiz, em lote, com orçamento de tempo dividido entre os lotes); `config-health` (o que é propriedade do ambiente roda uma vez, não a cada chamada).
- **Forma [P]:** no laço (`src/agent/loop.ts`), quando o agente tenta encerrar com arquivos `.ts/.tsx` alterados, o próprio laço roda `tsc --noEmit` (e o lint do projeto, se houver script) só para os projetos tocados e injeta a saída cortada no empurrão de `verifyBeforeStop`, em vez de só pedir "rode os testes". É uma correção de ambiente, que é o tipo de mudança que mais rendeu no bench do Armes (v17), e não uma regra em prosa.
- **Custo:** tempo de `tsc`; economiza o turno em que o modelo decidiria e montaria o comando [I].
- **Medir:** turnos por tarefa, taxa de erro de tipo na entrega, custo; A/B no bench com o perfil atual.

#### P16. Técnicas que nunca disparam
- **Origem:** `config-health` (regra cujo contador de disparo ficou em zero nas últimas cinco sessões é sinalizada como velha; viés para o silêncio e contagem do que não foi julgado).
- **Forma [P]:** no registro de técnicas (`src/tecnicas/registry.ts`), contar por execução quantas vezes cada técnica de fato agiu (empurrão de `verificar-antes-de-parar` emitido, gate que recusou, skill carregada e citada). Técnica ativa com zero ações em N execuções aparece em `docs/TECNICAS.md` como candidata a remoção ou revisão, porque ocupa prefixo/contexto sem efeito.
- **Custo:** zero tokens.
- **Medir:** técnicas removidas e efeito no custo do prefixo.

### 8.3 O que NÃO trazer, e por quê

| Não trazer | Motivo |
|---|---|
| **Gate de fatos antes de cada edição (GateGuard)** | +35% a 45% de custo estável em 336 sessões, benefício não confirmado; mensagens extras no meio do turno também mexem no histórico (o Armes mediu que mexer no histórico quebra o cache). O que funciona dela é a ideia de perguntar o fato decisivo, que vai para P1/P2 na descoberta. Para comandos destrutivos, o Armes já tem `src/agent/permissions.ts`. |
| **Autoavaliação do agente (`agent-self-evaluation`)** | A própria GateGuard diz que autoavaliação não funciona; o juiz que só lê texto reprovou 58% das soluções certas no bench do Armes; o script de heurísticas conta palavras ("I think"), não verifica nada. |
| **Juiz por nota 1-5 como porteiro (model grader do `eval-harness`)** | Contradiz o FUNIL medido do Armes. Juiz só como desempate em nó sem critério executável (já é a recomendação do desenho). |
| **Dois revisores independentes em toda entrega (`santa-method`)** | Dobra o custo; o verificador independente no fim (v19) dobrou o custo e não discriminou. Manter um verificador de outro provedor só onde não há critério executável (design). |
| **Cobertura mínima de 80% obrigatória e commit por estágio do TDD** | Número arbitrário, contraditório dentro do próprio ECC (`ai-regression-testing` e `test-collaboration` dizem para não perseguir porcentagem). O Armes já tem snapshot git por execução. Melhor: TEST-IDs para regras e bugs (P4/P7). |
| **Bloqueio por "bibliotecas de aprendizado tocadas hoje" (`delivery-gate`)** | Impõe o hábito, não a qualidade; gera escrita ritual. A memória do Armes é o plano, conferido por gate próprio (P2). |
| **Subprocesso `claude -p` corrigindo lint a cada edição (Plankton)** | Mudanças invisíveis ao agente principal e custo por edição sem medição; classificação prévia de dificuldade não discrimina no Armes (AUC 0,50). Trazer só a proteção de config (P3c) e, se quiser, a catraca de complexidade como `cmd` de verificação. |
| **`security-scan` (AgentShield via `npx`)** | Executa pacote de terceiros: viola a política de execução zero do Armes (`src/workbench/ecc-sanitizer.ts`). Aproveitar só a lista de achados como checklist do revisor. |
| **Lembretes em prosa ("rode a verificação a cada 15 minutos", "considere autoavaliar")** | Regras em prosa no prompt geral não ajudaram no bench do Armes (4 tentativas no ruído). |
| **Mostrar contadores ao agente a cada turno** (análogo às métricas da gate) | O Armes mediu 2,8× o custo ao mostrar orçamento a cada turno (quebra de cache). Métricas vão para o banco e para a UI, não para o histórico do agente. |
| **`ecc-contribution-review`, `config-health`, `workspace-surface-audit`, `automation-audit-ops`, `canary-watch` sustentado** | São para manter o ECC ou operar produção; fora do objetivo de guiar o desenvolvimento. Só o princípio "nunca aprova sozinho; contradição rejeita; faltando = revisar" entra (P3). |
| **`benchmark-methodology`** | Pontua concorrentes de marketing; fora do assunto. |
| **`windows-desktop-e2e`** | O próprio ECC diz que Electron precisa de automação de navegador; só serviria se o Armes gerar apps nativos Windows. |

---

## 9. Riscos e antipadrões

1. **Afirmação de efeito sem medição.** A descrição da GateGuard anuncia +2,25 com 2 tarefas, enquanto a avaliação do mesmo repositório não confirma. Ao importar qualquer ideia do ECC, tratar números de descrição como hipótese até o bench do Armes medir.
2. **Avaliação que não pode falhar.** O piloto da GateGuard escolheu alvos pela taxonomia da própria gate e escondeu o fato decisivo no repositório; deu 100% em todos os braços. Risco direto para P1 e P6: cenários escritos por quem conhece a regra tendem a confirmá-la; grader precisa de overlays naive e decoy.
3. **Otimização opcional (p-hacking).** Estender a amostra até cruzar p < 0,05; eles se recusaram explicitamente. Pré-registrar no Armes.
4. **Prosa contraditória entre skills.** 80% de cobertura (`tdd-workflow`) vs não perseguir porcentagem (`ai-regression-testing`) vs não impor número único (`test-collaboration`); "autoavaliação não funciona" (`gateguard`) vs skill de autoavaliação. Se o Armes empilhar cartões do ECC, o modelo recebe instruções que competem. Curadoria por bancada, como já faz com os cartões 01-10.
5. **Referências quebradas** (`self-audit`, `/verify`): uma skill que manda chamar algo inexistente faz o agente gastar turnos procurando [I].
6. **Skills enormes no contexto.** `gateguard` (46 KB), `tdd-workflow` (23 KB), `issue-review` (23 KB): carregar inteiras custa muito e dilui o que importa. O Armes já limita skills a 16.000 caracteres / 110 linhas; manter.
7. **Gate que bloqueia sem saída.** O ECC cuida disso (`stop_hook_active`, teto de negações, "se o estado não persiste, libera"). No Armes, todo gate novo (P2, P3, P7) precisa de teto de tentativas e saída para o usuário, senão trava a bancada.
8. **Heurística como porteiro.** Regex de racionalização e sinais de trapaça têm falso positivo; usar só como aviso (P12).
9. **Verificador ancorado pelo autor.** Passar o resumo do autor ao verificador (8.1-3).
10. **"Verde" que não prova comportamento.** Teste que só confere HTTP 200 ou "foi chamado" (`test-collaboration`); separar no parecer o que foi provado do que só rodou.

---

## 10. Licença e cuidados para adaptar

- **ECC:** licença MIT (`LICENSE`, copyright 2026 Affaan Mustafa). Permite copiar e adaptar com a nota de copyright e a licença. O Armes já guarda `bancadas/ecc/LICENSE` e `manifest.json`; manter a atribuição em qualquer cartão novo derivado.
- **Partes de terceiros dentro do ECC:**
  - `plankton-code-quality` e `gateguard` têm `origin: community`; Plankton é de outro autor (crédito na skill) e tem repositório próprio; a GateGuard tem pacote `gateguard-ai` separado (a licença do pacote não foi verificada aqui).
  - `agent-eval` aponta para outro repositório (`joaquinhuigomez/agent-eval`), licença não verificada.
  - `click-path-audit` e `production-audit` são de comunidade; `santa-method` tem autor externo nomeado; `conventional-commit-review` tem `origin: personal`.
  - `security-scan` depende do AgentShield (npm).
- **Cuidados:**
  - Nada de executar scripts do ECC (`quality-gate.py`, `evaluate.py`, `compile_contribution_review.py`, runner do skill-comply, harness da GateGuard): reimplementar as ideias em TypeScript no Armes, como o desenho de verificadores já exige (registro estático, sem carregar verificadores do disco).
  - Parafrasear; não colar blocos longos das skills nos cartões.
  - Os cenários de `scenarios-intent/` são um bom modelo de formato, mas foram escritos por quem conhecia a taxonomia; para P1, escrever cenários próprios (idealmente por alguém que não viu as regras do Armes) e congelá-los antes de medir.
