# Armes

Harness de agentes multimodelo. O **Commander** é o orquestrador: lê um workflow em YAML, escolhe o modelo de cada agente pelo nível de dificuldade (`heavy`, `medium`, `light`), pede aprovação humana entre as fases, respeita regras de parada e registra modelo, tokens e custo de cada passo.

Este protótipo traz: núcleo TypeScript, workflow de 2 fases (planejar → aprovar → implementar), CLI e uma **tela Electron** com o chat do Commander, a lista de agentes em execução e o resultado e custo de cada um.

![Tela do Armes](docs/screenshots/4-concluido.png)

## Como rodar

Requisitos: Node 22.13 ou mais novo.

```bash
npm install
npm run app          # compila e abre a tela Electron
```

Sem chave, o app abre em **modo demonstração**: as respostas são simuladas (o provedor `faux` do pi-ai), mas todo o resto é real: Commander, workflow, aprovação, regras de parada, custo e log SQLite.

### Com modelos reais (OpenRouter)

```bash
export OPENROUTER_API_KEY=...   # nunca vai para o repositório
npm run app
```

Com a chave definida o modo muda sozinho para real (`ARMES_MODE=demo` força a simulação). Os modelos de cada nível ficam em [`armes.config.yaml`](armes.config.yaml); troque por qualquer id do OpenRouter.

### Outras formas

```bash
npm run cli -- "criar uma CLI de tarefas"   # terminal, pergunta antes de implementar (--yes aprova sozinho)
npm run serve                               # só o núcleo + UI em http://127.0.0.1:4317 (abre no navegador)
npm run ui:dev                              # Vite com hot reload (precisa do `serve` rodando)
npm test                                    # testes do núcleo (modo demo, sem rede)
```

## Como funciona

```
Tela Electron (React) ──HTTP + SSE──▶ núcleo TS ──▶ Commander ──▶ workflow.yaml
   comandos por POST                     │            │             ├─ Planner  (heavy)
   eventos por /events (SSE)             │            │             ├─ aprovação humana
                                         ▼            ▼             └─ Implementer (light)
                                   log SQLite     pi-ai → OpenRouter
```

- **Commander** (`src/core/session.ts`): conduz o grafo, escolhe o modelo por nível, narra no chat e faz o resumo final (nível `medium`).
- **Workflow** (`workflows/plan-and-implement.yaml`): passos `agent` e `approval`, templates `{{task}}` e `{{steps.<id>.output}}`. Pedir ajustes na aprovação volta ao passo `plan` (um loop de revisão de verdade).
- **Regras de parada** (`src/core/guard.ts`): máximo de chamadas, dólares e segundos, mais detector de saídas idênticas seguidas. Valores em `armes.config.yaml`.
- **Log** (`src/core/store.ts`): SQLite em WAL (`node:sqlite`). Tabelas `runs`, `steps` (modelo, tokens, custo, saída) e `events`. A tela se reconecta e reconstrói tudo pelo log.
- **Tela** (`ui/`): chat com markdown, faixa do workflow, painel de agentes com resultado e custo em tempo real.

O banco fica em `.armes/armes.db` (CLI e `serve`) ou na pasta de dados do Electron. A chave só é lida do ambiente.

## Decisões técnicas (as mais simples, para revisar depois)

- **pi-ai, não o coding-agent do Pi.** O protótipo usa só `@earendil-works/pi-ai@1.7.0` (fixado) para streaming, custo e o provedor de simulação. O SDK do coding-agent e os modelos virtuais do Pi ficam para quando houver ferramentas de código. Hoje o "modelo virtual" é o próprio Commander, que mapeia nível → modelo em código e config.
- **Núcleo dentro do processo principal do Electron**, falando com a tela por HTTP em `127.0.0.1` (porta aleatória). Assim o mesmo núcleo serve o app, o navegador e a CLI. O servidor só aceita requisições da própria origem (ou do Vite em dev) e exige `application/json` nos POST.
- **Uma execução por vez**, passos em sequência. Sem paralelismo, sem sandbox, sem ferramentas de arquivo.
- **Chat próprio em React** em vez de assistant-ui, e sem biblioteca de painéis redimensionáveis. Markdown sem realce de sintaxe.
- **`node:sqlite`** (experimental no Node 22, imprime um aviso) em vez de módulo nativo, para não precisar recompilar no Electron.
- Custo: usa o valor do provedor quando existe; senão estima com `demoPricing` da config.
- Não testado com chave real nesta rodada (sem acesso à chave): o caminho live usa o provedor OpenRouter do pi-ai, mas só o modo demo foi executado.

## Próximos passos sugeridos

Subagentes com ferramentas (SDK do coding-agent), permissões e sandbox, paralelismo no grafo, mais níveis e provedores (Ollama, APIs diretas), e as bancadas de trabalho (web, mobile, hardware).
