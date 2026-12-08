# Motor de grafo do Armes (T9)

O grafo é a camada do meio do Armes: o harness é o ambiente, o **grafo** decide a ordem e o paralelismo do trabalho, e os loops vivem dentro dos nós. Cada workflow é um arquivo `workflow.yaml` com nós de tipos fechados, estado tipado por chaves e um validador estático que recusa grafos perigosos antes de gastar qualquer token.

Código: `src/core/graph/` (`types.ts`, `normalize.ts`, `validate.ts`, `engine.ts`, `load.ts`). A `Session` (`src/core/session.ts`) é o "mundo" do motor: chama os modelos, pede decisões ao humano, grava eventos e checkpoints. O contrato público da `Session` (send, startTask, decide, stop, subscribe, recover, history, info) não mudou.

## 1. Esquema do YAML

```yaml
name: meu-fluxo                # obrigatório; também identifica o checkpoint
description: texto livre        # opcional
state:                          # chaves do estado e seus tipos
  plan: { type: text, label: Plano }   # text | number | boolean | json; label aparece no resumo
  nota: number                         # forma curta
start: plan                     # opcional; padrão = primeiro nó
nodes: [ ... ]                  # lista de nós (abaixo)
flows: { nome: { state, nodes } }      # subfluxos embutidos (opcional)
```

Se `next` for omitido, o próximo nó é o seguinte da lista; no último nó, o grafo termina. O formato antigo (`steps:` com `type: agent | approval`) continua aceito: o carregador converte para nós `task` e `approval`.

### 1.1 Nós

| Tipo | Campos | O que faz |
|---|---|---|
| `task` | `agent`, `tier` (light/medium/heavy), `system`, `prompt`, `writes` (padrão: id), `papel` (padrão `executor`), `cascade` opcional, `tools`/`maxTurns`/`mode` opcionais, `next` | Chama um agente no nível indicado. Com `cascade` usa a mesma `runCascade` do bench (`src/commander/cascade.ts`): tenta do nível mais barato ao mais forte, com o Verifier (papel `revisor`) julgando contra `cascade.spec`. Com `tools` (`true`, `read` ou lista; L1) roda o loop com ferramentas na pasta do projeto, com as permissões do modo; cada turno é uma chamada paga (ver `docs/NUCLEO.md`). `cascade` e `tools` juntos são recusados |
| `route` | `cases: [{ when, to }]`, `else` (**obrigatório**) | Escolhe o próximo nó por condição determinística sobre o estado; o primeiro caso verdadeiro vence |
| `parallel` | `branches: [{ name, start, budget? }]`, `join`, `onFailure` (`fail-fast` padrão, ou `continue`) | Roda os ramos ao mesmo tempo, cada um com contexto isolado e orçamento próprio (`budget: { usd, iterations }`) |
| `join` | `policy` (`all` ou `best`), `writes`, `agent`/`tier`/`system`/`prompt` opcionais (obrigatório para `best`), `next` | Fecha um `parallel`. `all`: junta todos os ramos que terminaram (com agente integrador ou concatenando); `best`: um agente juiz responde `{"best": N}` e só o ramo escolhido entra no estado |
| `loop` | `body`, `max` (**obrigatório**, inteiro >= 1), `until` (condição), `next` | A cada chegada ao nó: se `until` vale ou já houve `max` iterações, sai por `next`; senão entra no corpo. O último nó do corpo volta para o loop |
| `approval` | `message`, `show` (chave mostrada), `revise` (nó anterior), `maxRevisions` (padrão 5), `approvedMessage`, `next` | Pausa até a decisão humana: aprovar segue, ajustar volta para `revise` com o texto do humano em `{{feedback}}`, rejeitar encerra. O relógio de tempo ativo para durante a espera |
| `subflow` | `flow` (nome em `flows:` ou arquivo `.yaml` relativo), `inputs: { chaveFilho: chavePai }`, `outputs: { chavePai: chaveFilho }`, `next` | Roda outro grafo com estado próprio; só as saídas mapeadas voltam |
| `end` | | Termina o grafo (ou o subfluxo) |

`papel` (para as métricas de coordenação × execução da seção 4.6 do HANDOFF): `orquestrador` (Commander e quem planeja), `executor` (padrão), `revisor` (Verifier da cascata), `junção` (agente do `join`).

### 1.2 Modelos de texto

Em `system`, `prompt`, `cascade.spec` e `approval.message`: `{{task}}` (pedido do usuário), `{{feedback}}` (ajustes da última aprovação, vazio se não houver), `{{state.chave}}` ou `{{state.chave.campo}}` (json), `{{steps.<nó>.output}}` (o que o nó escreveu) e, só no `join`, `{{branches}}` (saídas dos ramos numeradas: `### 1. ramo x`). Marcador desconhecido é erro do validador.

A saída de um `task` é convertida para o tipo da chave: `number` (primeiro número do texto), `boolean` (sim/true/ok/aprovado × não/false/reprovado), `json` (bloco ```json``` ou primeiro objeto). Conversão impossível grava `null`.

### 1.3 Condições (`route.when`, `loop.until`)

Forma de objeto: `{ key: "rev.accept", eq: true }`, com `eq, ne, gt, gte, lt, lte, contains, matches, exists, empty`, combináveis com `all: [...]`, `any: [...]`, `not: {...}`. Forma de texto, convertida ao carregar: `rev.accept == true`, `nota >= 0.8`, `texto contains erro`, `chave exists`, `chave empty`, `not ...`, ligadas por `and` (mais forte) e `or`, sem parênteses. Nada de `eval`.

Embutidos (só leitura): `$loop.<loop>` (iterações feitas), `$revisoes.<aprovação>` (ajustes pedidos), `$falhas.<join>` (lista dos ramos que falharam, com `onFailure: continue`).

## 2. Regras do validador

`validateGraph(def)` devolve `{ ok, issues: [{ code, node, message }] }`; `compileGraph`/`loadWorkflow` lançam `GraphError` com todos os achados. O servidor não sobe com workflow inválido.

| Código | Recusa |
|---|---|
| `ciclo-sem-limite` | ciclo que não passa por um `loop` (com `max`) nem pelo `revise` de uma aprovação |
| `loop-sem-limite` | `loop` sem `max` inteiro >= 1 |
| `loop-sem-retorno` | corpo do loop que nunca volta para o loop |
| `join-incompleto` | ramo que nunca chega ao seu `join` |
| `join-sem-parallel` | `join` que não fecha nenhum `parallel`, usado por dois, ou alcançado por fora dos ramos |
| `rota-sem-else` | `route` sem `else` |
| `chave-dupla` | a mesma chave escrita por dois ramos do mesmo `parallel` |
| `leitura-isolada` | nó de um ramo lendo chave escrita por um ramo irmão (os ramos só se veem depois do join) |
| `chave-nao-declarada` | escrita ou leitura de chave fora de `state` (inclui `show` e entradas/saídas de subfluxo) |
| `ref-inexistente` | `next`, `start`, `to`, `else`, `body`, `join`, `revise`, `flow`, `{{steps.x.output}}`, marcador ou embutido que não existe |
| `inalcancavel` | nó que não é alcançado a partir de `start` |
| `revise-adiante` | `approval.revise` apontando para o próprio nó ou para depois dele |
| `escopo` | salto entre escopos: de um ramo para outro, para dentro de um corpo de loop, ou `revise` para outro escopo |
| `fim-em-escopo` | ramo ou corpo de loop que termina o grafo (`end` ou fim da lista) em vez de ir ao join/loop |
| `aprovacao-em-ramo` | `approval` (ou subfluxo com aprovação) dentro de ramo paralelo |
| `best-sem-agente` | `join` com `policy: best` sem agente juiz |
| `subflow-recursivo` | subfluxos que se chamam em ciclo |
| `id-duplicado`, `esquema` | id repetido, tipo inexistente, campo obrigatório ausente, tipo de estado inválido, `parallel` com menos de 2 ramos |

Por construção, o grafo validado é "estruturado": cada ramo e cada corpo de loop é uma região de entrada e saída únicas. Isso garante que toda execução termina (todo ciclo tem limite ou passa por um humano) e que a junção não tem conflito de escrita.

## 3. Execução, checkpoint e retomada

- **Checkpoint em SQLite** (tabela `checkpoints`, uma linha por execução com o último estado) a cada nó concluído, ao abrir um `parallel`, ao terminar cada ramo e ao parar numa aprovação. O checkpoint guarda a árvore de posições (raiz, ramos em andamento, subfluxos), o estado de cada escopo, contadores de loop/ajustes e o número de tentativas por nó.
- **Retomada** (`Session.recover()` ao subir o app):
  - execução parada numa aprovação: os botões voltam ativos e nada é refeito (como antes);
  - execução cortada no meio de um nó: o Commander pergunta, pelo mesmo cartão de aprovação (`stepId: "$retomar"`), se deve retomar. Aprovar continua do nó que estava rodando (ramos já concluídos não rodam de novo); rejeitar encerra como interrompida, sem gastar nada;
  - execução sem checkpoint (versões antigas): parada em aprovação é reconstruída a partir da tabela `steps`; o resto é encerrado como interrompido.
- **Eventos**: além dos anteriores, `{ type: "node", runId, nodeId, nodeType, status: started|done|failed|waiting, ramo?, detail? }` (a UI atual ignora; a tela de grafo da fase C vai usar). Cada evento `agent` traz `papel`, `ramo` (`<parallel>/<ramo>`) e `usage` (tokens de entrada/saída e US$); a tabela `steps` ganhou as colunas `papel` e `ramo`. Com isso, T10 soma tokens de coordenação (orquestrador + junção) contra executores por SQL ou pelo log de eventos.
- **Regras de parada**: o `StopGuard` global vale para todos os ramos (o teto de iterações conta as chamadas ainda em voo, então ramos paralelos não passam do teto); o orçamento do ramo vale só para ele. Estourar o orçamento do ramo é falha do ramo (aplica `onFailure`); estourar uma regra global para a execução inteira, mesmo com `continue`.
- **Falhas**: `fail-fast` cancela os ramos irmãos (as chamadas em voo são abortadas e contabilizadas) e encerra com "ramo X falhou: ..."; `continue` segue com os ramos bons e grava os que falharam em `$falhas.<join>`; se todos falharem, a execução falha.

## 4. Exemplo: `workflows/demo-parallel.yaml`

Plano (heavy, papel orquestrador) → aprovação → `parallel` com os ramos `codigo` (Implementer) e `testes` (Tester), cada um com orçamento `{ usd: 0.05, iterations: 2 }` e vendo só o plano → `join` com o agente Integrador (papel junção) → fim. No modo demo:

```bash
# cópia da config apontando para o demo (não muda o workflow padrão)
mkdir -p .armes && sed 's#^workflow: .*#workflow: workflows/demo-parallel.yaml#' armes.config.yaml > .armes/demo.config.yaml
ARMES_CONFIG=.armes/demo.config.yaml ARMES_MODE=demo npm run cli -- "criar uma CLI de tarefas" --yes
# saída (real, modo demo): Planner → aprovação → Tester e Implementer em paralelo → Integrador → resumo; 5 chamadas, US$ 0,0081 simulados
```

Os dois workflows de 2 fases (`plan-and-implement.yaml`, `plan-implement-cascade.yaml`) estão no formato novo e mantêm os mesmos eventos e o mesmo comportamento.

Trecho mínimo com loop e rota:

```yaml
state:
  codigo: text
  revisao: json
nodes:
  - { id: tentativas, type: loop, body: implementa, max: 3, until: "revisao.accept == true", next: fim }
  - { id: implementa, type: task, agent: Implementer, tier: light, system: "...", prompt: "{{task}}", writes: codigo }
  - { id: revisa, type: task, agent: Revisor, papel: revisor, tier: medium, system: "Responda JSON {accept, reason}", prompt: "{{state.codigo}}", writes: revisao, next: tentativas }
  - { id: fim, type: end }
```

## 5. Limites conhecidos

- Aprovação só fora de ramos paralelos (o humano decide uma coisa por vez; `decide()` não tem id de passo).
- Falha de `parallel` não pode ser desviada para outro nó: `fail-fast` encerra a execução; para tratar, use `continue` e uma `route` sobre `$falhas.<join>`.
- O nó que estava em voo na queda roda de novo ao retomar (pelo menos uma vez; por isso a retomada pede confirmação). Uma queda entre o fim da chamada e a gravação do checkpoint também refaz o nó.
- O teto em US$ (global e por ramo) é conferido antes de cada chamada: ramos paralelos podem passar do teto em até uma chamada cada.
- Modo demo: o provedor falso do pi-ai guarda uma resposta por vez, então a `Session` faz cada chamada começar só depois que a anterior começou a responder; os ramos continuam rodando juntos, mas os inícios são escalonados. Com modelos reais não há fila. (A correção de raiz é em `src/core/llm.ts`, de T12.)
- Condições em texto não têm parênteses; `and`/`or` dentro de texto entre aspas quebram a leitura (use a forma de objeto).
- Só o último checkpoint de cada execução fica guardado; o histórico completo está no log de eventos.
- Subfluxos em arquivo são embutidos ao carregar; todos os subfluxos compartilham um espaço de nomes.

## 6. Testes

`test/graph-validate.test.ts` (24: uma regra por caso, positivos e negativos, mais os três workflows do repositório e o formato antigo), `test/graph-engine.test.ts` (14: rota, loop, paralelo, join all/best, fail-fast/continue, orçamento por ramo, aprovação, subfluxo, retomadas, parada) e `test/graph-session.test.ts` (5: demo paralelo de ponta a ponta no modo demo, papel/ramo/custo por agente, retomada na aprovação e após queda, recusa da retomada, fail-fast). Os testes antigos de `session.test.ts` e `cascade-step.test.ts` passam sem alteração.

## check (conferência automática por nó)

Um nó `agent` com `tools` aceita `check: { command: "npm test", maxAttempts: 3 }`. Quando o agente tenta encerrar, o Armes roda o comando na pasta do projeto (política autônoma, fora do controle do agente). Se falhar (saída com falha ou `exit` diferente de 0), a saída volta ao agente como mensagem e o loop continua; depois de `maxAttempts` conferências o agente encerra mesmo assim. Cada conferência aparece no texto do agente como `[conferência n/N] comando → passou|falhou`. Testes em `test/nucleo-tools.test.ts`.
