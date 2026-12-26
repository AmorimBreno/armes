# Desenho: contratos, `gate` e verificadores (item 5 do HANDOFF-ANTIGRAVITY)

> **Histórico (26/12/2026).** O fluxo de bancadas, o Commander e o grafo de workflows saíram do app (etapa E7). O que este documento diz deles não vale mais; o chat atual está em [API.md](API.md) e [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md).

Data: 2026-12-08. Estado: **proposta, sem código**. O desenho original do Antigravity está no artifact "Estrutura de bancadas" (`HANDOFF-ANTIGRAVITY.md` §6), que não abriu daqui (a leitura do artifact devolveu "not found" e o link público devolveu HTTP 403). O que segue foi reconstruído a partir do repositório e de fontes lidas.

Marcas: **[L]** li no repositório (arquivo citado), **[W]** veio da web (URL lida), **[P]** é proposta minha.

---

## 1. O problema e o que já foi medido

**Tese:** o agente não pode aprovar o próprio trabalho. Quem decide se o trabalho acabou é um critério executável fora do controle do agente. O juiz de modelo só entra para desempatar.

Evidência no repositório:

| Fato medido | Fonte |
|---|---|
| **Encerra cedo.** Nas primeiras versões o agente parava em 1 a 3 turnos sem rodar os testes. Em 7 falhas do polyglot ele declarava pronto sem ter gravado nenhum arquivo. | [L] `bench/vs-claude-code/RODADAS.md` linhas 20 e 33 |
| **Entrega quando o teste visível passa.** Nas 12 falhas do Armes nas tarefas difíceis, o agente encerrou por conta própria ("concluiu"), e 11 delas passavam no teste visível. O Pi escreve ~8 scripts de verificação próprios por tarefa, o Armes ~2. | [L] `RODADAS.md` linhas 71 e 77 |
| **A regra de parada em código pega o erro grosseiro, não o sutil.** `verifyBeforeStop` levou o polyglot de 87% para 100% (n=60), com efeito pequeno nas difíceis. | [L] `README.md` linha 67 |
| **Juiz de modelo como porteiro custa caro em falsos rejeites.** Juiz v1: 100% de falsos rejeites. Juiz v2 (pós-hoc): 48% de falsos rejeites e 4 de 8 falsos aceites. O melhor funil combinado: 2,1% de falsos aceites e **58%** de falsos rejeites. Testes gerados pelo agente pegaram **0 de 8** defeitos. A heurística de trapaça bloqueia 16% das soluções corretas. | [L] `bench/hard/FUNIL.md` |
| **Um verificador forte executável funciona, mas custa.** O fuzzer gerado por Sonnet teve 2,1% de falsos aceites e 9,1% de falsos rejeites (meta de T8 atingida). Gerar o fuzzer custa US$ 0,25 por tarefa, 7× o executor Haiku. A cascata com fuzz chega a 99% por US$ 0,685, mais cara que Opus direto (US$ 0,589). | [L] `bench/hard/FUZZ.md` |
| **Hoje o app aprova em silêncio.** Esgotadas as tentativas do `check`, "o agente encerra mesmo assim". Isso está fixado em teste: `test/nucleo-tools.test.ts:433`. O nó termina `ok` com a conferência falhando, e o grafo segue adiante. | [L] `docs/GRAFO.md` linha 130; `src/core/session.ts` `runCheck` |
| **No app, o porteiro padrão da cascata é o juiz.** `CascadeDef.verify` vale `"judge"` por padrão, e `cascadeTask` sobe de nível quando o juiz reprova. É o contrário do que T8 pede e do que o FUNIL mediu. | [L] `src/core/types.ts:318-324`, `src/core/session.ts` `cascadeTask` |
| Custo de referência: v17 a ≈ US$ 0,066 por execução; h2/h6/h9 com 21/30 (v17) contra 7/30 (v12). | [L] `HANDOFF-ANTIGRAVITY.md` §3.7 e §5 |

Fontes externas que apontam na mesma direção:
- [W] Anthropic, *Building effective agents* (https://www.anthropic.com/engineering/building-effective-agents). Os agentes precisam obter "ground truth" do ambiente a cada passo (resultado de ferramenta, execução de código), com condições de parada como um teto de iterações. O padrão avaliador-otimizador serve quando há "clear evaluation criteria".
- [W] Anthropic, *Demystifying evals for AI agents* (https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents). Recomenda graders determinísticos onde der, de modelo onde for preciso e humanos para calibrar. Graders de código são rápidos, baratos e reproduzíveis, mas frágeis diante de variações válidas. Graders de modelo não são determinísticos, custam mais e precisam de calibração. O texto aconselha julgar o resultado, não o caminho, e admite combinação binária ("todos precisam passar").
- [W] Aider, lint/test (https://aider.chat/docs/usage/lint-test.html). O contrato é mínimo: o comando imprime os erros e sai com código diferente de 0. Com `--auto-test`, roda após cada edição.
- [W] Claude Code, hooks (https://code.claude.com/docs/en/hooks). Um hook `Stop`/`SubagentStop` pode impedir o encerramento (exit 2 ou `decision: "block"` com `reason`), e a razão volta ao modelo. É o mesmo formato do hook `review` do nosso laço.
- [W] Zheng et al., *Judging LLM-as-a-judge* (https://arxiv.org/abs/2306.05685). Juízes têm viés de posição, de verbosidade e de autoavaliação. Isso reforça que o juiz não deve ser porteiro.
- [L] `docs/ESTUDOS-ANALISE.md` (resumo dos PDFs de `docs/estudos`). Regras em código se somam e regras em prosa competem. O Hermes tem verify-on-stop.

---

## 2. Desenho mínimo

### 2.1 O que já existe e será reaproveitado [L]

- `src/core/loop/verifier.ts`: interface `Verifier { name, cost: free|cheap|medium|expensive, verify() }` e `runVerifiers` (do mais barato ao mais caro, para no primeiro que reprova).
- `src/core/loop/protect.ts`: `snapshotHashes`/`violations`, para arquivos que não podem mudar.
- `src/core/loop/judge.ts`: `JUDGE_SYSTEM_V2`, `judgePrompt`, `parseJudge`. Resposta ilegível reprova.
- `src/agent/loop.ts`: hook `review()` chamado quando o agente vai encerrar (um texto devolve o turno). Também `verifyBeforeStop`/`verifyResult` e `testPassed(out)`.
- `src/core/session.ts`: `runCheck` (roda o comando com `AUTONOMOUS_POLICY`, fora do controle do agente) e `cascadeTask` (usa `runCascade`).
- `src/commander/cascade.ts`: `runCascade(task, tiers, run, verify, stop)` com `repeatWindow` e `maxUsd`.

O desenho é uma camada fina por cima disso. Não é um subsistema novo.

### 2.2 Tipos [P]

Ficam em `src/workbench/verificadores/types.ts`, o nome que o Antigravity previa. Estendem os tipos de `src/core/loop/verifier.ts` sem quebrá-los.

```ts
import type { Tier } from "../../core/types.js";
import type { Verifier as BaseVerifier, VerifierResult as BaseResult } from "../../core/loop/verifier.js";

/** Um critério de aceite declarado no workflow. Quatro tipos, nada mais. */
export type Criterion =
  | { kind: "test"; run: string; timeoutMs?: number }   // passa = testPassed(saída): exit 0 e nenhuma falha impressa
  | { kind: "cmd"; run: string; timeoutMs?: number; exit?: number } // passa = código de saída == exit (padrão 0)
  | { kind: "files"; exist?: string[]; absent?: string[]; unchanged?: string[] } // unchanged: hash no início do nó
  | { kind: "judge"; rubric?: string; tier?: Tier };    // só desempate (2.4)

/** Contrato de um nó: o que precisa ser verdade para o nó terminar "ok". */
export interface Contract {
  criteria: Criterion[];
  /** conferências que voltam ao agente com a falha (padrão 3, como `check`) */
  maxAttempts?: number;
  /** esgotadas as tentativas: fail (o nó falha), warn (segue com aviso, como o `check` atual), escalate (fase 2) */
  onFail?: "fail" | "warn" | "escalate";
  /** teto em US$ do que o gate gasta (só o juiz custa tokens) */
  maxUsd?: number;
}

/** inconclusive = o verificador não conseguiu decidir (tempo esgotado, comando inexistente, exit 126/127). Não conta como falha do agente. */
export interface VerifierResult extends BaseResult { inconclusive?: boolean; ms?: number }

export interface VerifyCtx { project: string; signal: AbortSignal; spec: string; output: string; snapshot: Record<string, string | null> }

export interface Verifier extends Omit<BaseVerifier, "verify"> {
  /** hard = executável, decide sozinho; soft = juiz */
  hard: boolean;
  verify(ctx: VerifyCtx): Promise<VerifierResult>;
}

export type Verdict = "pass" | "fail" | "inconclusive";
export interface GateResult { verdict: Verdict; feedback: string; costUsd: number; results: (VerifierResult & { name: string })[]; attempt: number }

export type VerifierFactory = (c: Criterion) => Verifier;
export interface Registry {
  register(kind: string, f: VerifierFactory): void;
  build(contract: Contract): Verifier[];
}
```

`registry.ts` contém um `Map` estático com os quatro tipos embutidos. Uma bancada só acrescenta tipos **por código TypeScript do próprio Armes** (exemplo futuro: `ui-check`), nunca carregando verificadores de disco ou do ECC. É a mesma regra de `src/workbench/ecc-sanitizer.ts`: nada de terceiros é executado.

### 2.3 Como um passo declara o contrato (YAML) [P]

```yaml
- id: implementar
  type: task
  agent: Implementer
  tier: light
  tools: true
  writePaths: [src/]
  contract:
    criteria:
      - test: npm test                    # forma curta de { kind: test, run: ... }
      - cmd: npx tsc --noEmit
      - files:
          exist: [src/routes/tasks.ts]
          absent: [src/routes/tasks.old.ts]
          unchanged: [test/]              # o agente não pode afrouxar os testes (skill 05)
      - judge: "A implementação segue o plano aprovado? {{state.plan}}"
    maxAttempts: 3
    onFail: fail
  next: conferir

- id: conferir
  type: route
  cases:
    - { when: "$gate.implementar == fail", to: revisar }   # embutido novo, como $loop.<id>
  else: fim
```

`check: { command, maxAttempts }` continua aceito. O `normalize.ts` o converte em `contract: { criteria: [{ kind: test, run: command }], maxAttempts, onFail: warn }`, que é exatamente o comportamento de hoje. Assim o teste `nucleo-tools.test.ts:433` continua válido.

### 2.4 O gate [P]

`runGate(verifiers, ctx, budget)` vai em `src/workbench/verificadores/gate.ts`, com cerca de 60 linhas:

1. Roda os **hard** em ordem de custo (`files` → `cmd` → `test`) com `runVerifiers`, que para no primeiro que reprova.
2. Algum hard reprovou: **fail**. O feedback é a saída do critério, cortada nos últimos ~6.000 caracteres, como no `runCheck`.
3. Todos os hard passaram: **pass**. **O juiz não roda.** Isso corta pela raiz os 48% a 100% de falsos rejeites do FUNIL.
4. Não há hard nenhum (nó de texto, como um plano) ou algum hard deu `inconclusive`: entra o **juiz como desempate**, se houver orçamento.
   - Se o juiz reprova, o agente ganha **uma** volta com o motivo.
   - Se ele aprova, ou não há juiz, ou o orçamento acabou, o resultado é `inconclusive` e a entrega segue com aviso ao usuário.
   - Esse é o sentido de T8: "juiz de outra família só como desempate, não como porteiro".

O que é `inconclusive`: tempo esgotado, `[interrompido]`, exit 126/127 (comando não existe ou não pode executar). Segue a regra do HANDOFF §2.5: erro de infraestrutura não conta como falha do modelo. Também segue a regra do FUZZ.md: falha só por tempo vira aviso.

### 2.5 Onde o gate se encaixa

| Ponto | Hoje [L] | Com o gate [P] |
|---|---|---|
| `runAgentLoop` (`src/agent/loop.ts`) | hook `review()` → `runCheck` | **sem mudança no laço.** `review: () => gate.review()` devolve o feedback ou `null`. `verifyBeforeStop` continua como primeira barreira, barata e sem processo. O gate é a segunda, executada pelo Armes. |
| `toolTask` (`session.ts`) | termina `ok` depois de `maxAttempts` mesmo com a falha | lê `gate.last`: `pass` → `ok`; `fail` + `onFail: fail` → `{ kind: "failed", reason }`; `warn` → `ok` com mensagem do Commander; `inconclusive` → `ok` com aviso. Grava `$gate.<nó>` no estado. |
| Motor (`src/core/graph/engine.ts`) | `Cond` com `$loop`, `$revisoes`, `$falhas` | acrescenta `$gate.<nó>` (`pass\|fail\|inconclusive`). **Nenhum tipo de nó novo.** A volta para corrigir já se expressa com `route` + `loop` (o validador garante que o ciclo é limitado). |
| Validador (`validate.ts`) | regras de `check` (linhas 393-396) | `contract` exige `tools` quando há `test/cmd/files`; `maxAttempts` de 1 a 10; `judge` sozinho só em nó sem `tools`; `cascade` com `judge` vira aviso, não erro. |
| `cascadeTask` | `verify: "judge"` padrão; o juiz sobe de nível | `verify` passa a ser `runGate`. Num nó de texto sem hard, o juiz roda como desempate e o padrão passa a ser **não subir de nível só pelo juiz** (pergunta 1). |
| `runCascade` | `verify(output, ctx)` | sem mudança: o gate já devolve `{ ok, feedback, costUsd }`. |
| StopGuard e orçamento | `guardCheck`, `req.budget.check()` | o juiz é pago por `this.paid(...)` como hoje. Antes de cada verificador, o gate consulta `budget.check()`; sem orçamento, o resultado é `inconclusive`. |
| Eventos para a UI | `[conferência n/N] cmd → passou\|falhou` no texto | evento `gate { runId, node, attempt, verdict, criteria:[{name, ok, ms}] }`. Deve ser proposto no contrato de `DIVISAO-CONTAS.md` §4; este documento não edita esse arquivo. |

### 2.6 Política de tentativas e custo [P]

- `maxAttempts` padrão 3 (como `check`). Cada conferência que falha devolve o turno com a saída.
- **Repetição:** se duas conferências seguidas têm a mesma assinatura de falha (últimos 300 caracteres, números normalizados, como o `failedSig` do laço), o gate para antes do teto, com `fail`. A mesma regra vale no `repeatWindow` da cascata.
- Os critérios hard custam US$ 0 em tokens. O custo é tempo: `timeoutMs` padrão de 120 s, igual ao bash da v17.
- O juiz roda no máximo 1 vez por tentativa, só no caso 4 de 2.4, com `maxUsd` do contrato (sugestão: US$ 0,01). Isso fica abaixo de 30% do executor, a meta de T8: o FUNIL mediu o juiz a ~1% do custo dos executores.
- A escalada de nível (`onFail: escalate`) fica para a fase 2. Hoje `cascade` e `tools` juntos são recusados ([L] `docs/GRAFO.md` §1.1), e a simulação do FUZZ.md mostra que escalar só compensa com um verificador forte.

### 2.7 O que NÃO entra (YAGNI) e por quê

| Fora | Motivo |
|---|---|
| Gerar fuzzer automaticamente em todo nó | US$ 0,25 por tarefa, 7× o executor; deixou a cascata mais cara que Opus ([L] FUZZ.md). O fuzzer existente pode ser usado como um `test:` comum (`node fuzz/x.mjs`). A política condicional fica para depois de medida. |
| Testes gerados pelo agente como critério | pegaram 0 de 8 defeitos ([L] FUNIL.md) |
| Heurística de trapaça (`cheat.ts`) no gate | 16% de falsos rejeites ([L] FUNIL.md). `files.unchanged` cobre o caso que importa (mexer nos testes) sem falso rejeite. |
| Notas ponderadas e limiar | a combinação binária, com todos os hard passando, basta ([W] evals). Notas pedem calibração que não temos (n=8 incorretas). |
| Julgar a transcrição ou o caminho | [W] evals aconselha julgar o resultado. O caminho já é coberto por `verifyBeforeStop`/`requireOwnCheck`. |
| Juiz com várias amostras, juízes múltiplos ou troca de posição | só faz sentido em comparação pareada de design (HANDOFF §4.5-2), que é medição, não porteiro |
| Verificadores carregados de disco ou de plugin | risco de execução de terceiros. O registro é estático em TS. |
| Playwright, axe, diff de captura de tela | são da bancada de front-end (seção 3), entram como tipo registrado quando ela existir |
| Contrato gerado pelo planejador | só depois de haver um nó de aprovação humana do contrato (pergunta 5) |

---

## 3. Bancadas: o que existe e o que cada uma teria

**O que é uma bancada:** só configuração do harness, ou seja, skills + MCPs + workflow + verificador ([L] `docs/IMPLEMENTACAO.md` §7; [L] `HANDOFF.md` T25-T27; a mesma resposta aparece nas decisões do seed `design/catalogo/components/app/seed/armes-estrutura.js`, commit `34949dc` de `origin/app/electron-desktop`).

**Etapas de um projeto** no protótipo da UI: Escopo → Arquitetura → Flow do aplicativo → Construção → Revisão e entrega ([L] `origin/design/catalogo-app:design/catalogo/components/harness/phase-plan.html`).

**Tipos de projeto e bancadas** nos dados de exemplo ([L] `.../harness/harness.js`):
- tipos: `web`, `mobile`, `hardware`;
- web: `front`, `db`, `api`;
- mobile: `ui`, `api`, `pub`;
- hardware: `schem`, `firmware`, `board`.

**Proposta de pasta** [P]: `bancadas/<id>/{skills/, workflow.yaml, bancada.json}`. O `bancada.json` lista as skills, os tipos de verificador extras e o contrato padrão por etapa. O ECC já está em `bancadas/ecc/` ([L] com `skills/01..10`, `LICENSE`, `manifest.json`), e o carregador é `src/workbench/loader.ts` ([L]).

| Bancada | Skills | Verificadores (contrato típico da etapa Construção) | Workflow |
|---|---|---|---|
| **Arquitetura** (T26) | [L] `09-madr-evolutionary-arch.md`, `10-performance-resource-bounds.md` | [P] `files.exist: [docs/adr/NNNN-*.md]`; `cmd`: script que confere as seções MADR (Contexto/Decisão/Consequências); juiz só como desempate. **O porteiro real é o nó `approval`** (o humano aprova o desenho), porque a saída é texto. | [P] escopo → opções (2 a 3) → `join best` com juiz → ADR → aprovação |
| **Back-end / API + DB** | [L] `01` API REST/OpenAPI, `02` BOLA, `03` Postgres/Drizzle, `04` OWASP, `05` TDD por contrato (`fastify.inject`), `06` erros/observabilidade, `07` migrações seguras, `08` revisão anti-slop | [P] `test: npm test` (integração in-process, skill 05); `cmd: npx tsc --noEmit`; `files.unchanged: [test/]`; `cmd`: lint do OpenAPI (ferramenta a escolher); `cmd`: `drizzle-kit check` ou verificação de migração sem `DROP` fora do padrão expand/contract (skill 07, a confirmar); testes de autorização por objeto como parte de `npm test` (skill 02) | [P] plano → aprovação → implementar (contrato acima) → `route $gate` → revisão |
| **Front-end / Design** (T25) | [L] nenhuma no repo desta branch. Referências: `docs/ui/ANTI-SLOP.md` é citado no seed da outra branch, e as "marcas de slop" estão em `HANDOFF.md` §4.5 | [P] `cmd: npm run build`; tipo registrado `ui-check` (Playwright: zero erro de console, rastreio de botões mortos, telas redundantes, axe; [L] HANDOFF §4.5-1 diz que isso é porteiro); juiz com capturas **só como medida de preferência**, nunca como porteiro ([L] HANDOFF §4.5: "camadas 1 e 4 como porteiro") | [L] T25: ideia → vibe → referências → design system → fluxo → telas mockadas → stack → desenvolvimento, com aprovação entre fases |
| **Mobile** (T27) | nenhuma | [P] `cmd` de build (Gradle `assembleDebug` ou Expo), lint, `ui-check` em emulador. Só pesquisa e esqueleto. | [P] mesmas etapas, com `pub` (publicação) no fim |
| **Hardware** (T27) | nenhuma | [P] `cmd` de compilação do firmware (ex.: PlatformIO); ERC/DRC do esquemático e da placa por linha de comando do KiCad (a confirmar a versão e os comandos). Só pesquisa e esqueleto. | [P] esquemático → firmware → placa |

A bancada de arquitetura vem primeiro porque é a única cuja saída não é executável: ela testa o caminho do juiz como desempate e o `approval` como porteiro. O back-end vem logo depois, porque tem as 8 skills prontas e todo o contrato é hard.

---

## 4. Plano de implementação (passos pequenos, cada um com teste)

| # | Passo | Arquivos | Testes | Custo de API |
|---|---|---|---|---|
| 1 | `types.ts` + `registry.ts` com `test`, `cmd`, `files` (sem juiz) | 2 novos em `src/workbench/verificadores/` | `test/verificadores.test.ts`, ~10 casos: exit 0/≠0, `testPassed` com "1 failed", exit 127 → inconclusive, tempo esgotado → inconclusive, `exist`/`absent`, `unchanged` com arquivo editado, caminho com `..` recusado (`resolveInside`) | 0 |
| 2 | `gate.ts`: ordem por custo, pass/fail/inconclusive, juiz só no caso 4 (função `complete` injetada), repetição, orçamento | 1 novo | ~8 casos com verificadores falsos; **o juiz não é chamado quando os hard passam** (contagem de chamadas) | 0 |
| 3 | Esquema: `contract` no `TaskNode`/`StepDef`, `check` → `contract` em `normalize.ts`, regras no `validate.ts`, `$gate.<nó>` no `engine.ts` | `graph/types.ts`, `normalize.ts`, `validate.ts`, `engine.ts`, `core/types.ts` | ~6 casos de validador + 1 de rota por `$gate`; os testes atuais de `check` continuam passando sem mudança | 0 |
| 4 | `toolTask` usa o gate; `onFail` fail/warn; evento `gate` | `session.ts` | ~4 em `nucleo-tools.test.ts` com driver falso: fail encerra o nó como `failed`, warn mantém o comportamento atual, `files.unchanged` pega teste alterado | 0 |
| 5 | `cascadeTask` usa o gate; juiz como desempate em nó de texto | `session.ts` | ~2 | 0 |
| 6 | **Medição grátis:** replay do gate sobre as 96 soluções gravadas do PR #6 (no estilo `funnel-eval.ts`): falsos aceites/rejeites de "visíveis + unchanged", com e sem juiz como desempate | `bench/hard/gate-eval.ts` | relatório em `bench/hard/RESULTADOS.md` | ~US$ 0,3 (só o juiz) |
| 7 | Medição real (depende do porte da v17 para o app, item 1 do HANDOFF-ANTIGRAVITY) | — | — | ver abaixo |
| 8 | Fase 2: `onFail: escalate` (tool loop + `runCascade`), só se o passo 7 mostrar ganho | `session.ts` | ~3 | — |

No total: ~3 arquivos novos (~300 linhas), ~6 alterados, ~30 testes. Os passos 1 a 5 não gastam API.

**O que dá para medir e qual experimento mostraria ganho** (honestidade: o gate com os mesmos testes visíveis que o agente já roda **não deve** mudar a taxa nos testes ocultos, porque o agente já encerra quando o visível passa, [L] RODADAS.md:71):

- **E1 (grátis, passo 6):** proporção de nós que terminam "ok" com o critério falhando. Hoje é por construção > 0 (`nucleo-tools.test.ts:433`); com `onFail: fail` deve ser 0. Mede honestidade do estado, não acerto.
- **E2 (barato):** h2/h6/h9 × 3 réplicas com Haiku no app com v17 portada. Dois braços:
  - (A) sem contrato;
  - (B) contrato `test` visível + `files.unchanged: [test/]`.
  - Mede-se acertos ocultos, US$ por execução (referência ≈ 0,066) e quantas vezes o gate devolveu o turno.
  - Custo ≈ 2 × 9 × US$ 0,07 ≈ **US$ 1,3**.
  - Expectativa: (B) ≈ (A) em acerto. O ganho esperado está na detecção de testes alterados e nas falhas grosseiras.
- **E3 (o que pode mostrar ganho real):** (C) = (B) + `test: node fuzz/sonnet/<tarefa>.mjs` (fuzzers que já existem em `bench/hard/fuzz/`) como critério, com `onFail: escalate` light→medium (passo 8).
  - Na simulação do FUZZ.md, a cascata foi de 89% a 99%. Aqui seria execução de ponta a ponta, não simulação.
  - Custo estimado US$ 2 a 4, por causa das escaladas para Sonnet. **Precisa do ok do Breno** (saldo ~US$ 22, [L] HANDOFF-ANTIGRAVITY §5).
  - Usar IC por bootstrap e n=9 por braço; declarar que 1 tarefa ≈ 11 pp.

---

## 5. Perguntas que só o Breno decide

1. **O juiz pode reprovar sozinho na cascata de texto?** Hoje o padrão do app é `verify: judge`, que sobe de nível quando o juiz reprova. **Recomendação:** não. O juiz só desempata e dá uma volta com feedback. Subir de nível só acontece por critério hard. O FUNIL mediu 48% de falsos rejeites com o juiz v2.
2. **O padrão de `onFail` para quem declara `contract`:** `fail` (o nó falha e o grafo pode rotear) ou `warn` (como o `check` hoje)? **Recomendação:** `fail` para `contract` e `warn` mantido para o `check` antigo, sem quebrar nada.
3. **Liberar escalada de nível em nós com ferramentas** (`cascade` + `tools`, hoje recusado)? **Recomendação:** sim, mas só light→medium, 1 escalada, e só depois do E2. Custa API (E3, US$ 2 a 4).
4. **Qual juiz de desempate** (HANDOFF §8.2)? **Recomendação:** o DeepSeek flash com o prompt v2, já medido no FUNIL, a ~US$ 0,003 por chamada, desligado por padrão e ligado só em nós sem critério hard. Sonnet julgando Haiku fica como alternativa, com a ressalva de ser da mesma família.
5. **Quem escreve o contrato:** só o YAML do workflow (humano) ou também o planejador, com aprovação? **Recomendação:** na v1, só o YAML e o contrato padrão da bancada. O agente nunca altera o contrato. Contrato gerado pelo planejador só depois, passando por um nó `approval`.
