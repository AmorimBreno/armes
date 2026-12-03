# Armes

Harness de agentes multimodelo. O **Commander** é o orquestrador: lê um workflow em YAML, escolhe o modelo de cada agente pelo nível de dificuldade (`heavy`, `medium`, `light`), pede aprovação humana entre as fases, respeita regras de parada e registra modelo, tokens e custo de cada passo.

Este protótipo traz: núcleo TypeScript, workflow de 2 fases (planejar → aprovar → implementar), CLI e uma **tela Electron** com o chat do Commander, a lista de agentes em execução e o resultado e custo de cada um.

![Tela do Armes](docs/screenshots/4-concluido.png)

## Como abrir (Windows, um clique)

Requisito: [Node.js](https://nodejs.org) 22.13 ou mais novo.

1. Dê dois cliques em **`Criar-atalho.cmd`** (só uma vez). Ele cria o atalho **Armes**, com ícone, na Área de Trabalho e no Menu Iniciar.
2. Daí em diante, abra o Armes pelo atalho. Não precisa de terminal nem de `npm run dev`.

Na primeira abertura (e depois de baixar uma versão nova do código) aparece uma janela por alguns minutos instalando e compilando; nas outras vezes o app abre direto. O que acontece por baixo:

- `Armes.vbs` é o que o atalho chama: abre o app **sem janela de terminal**. Se faltar instalar ou compilar algo, mostra o progresso numa janela e depois abre o app.
- `Armes.cmd` faz o mesmo com uma janela de terminal rápida; use se o `.vbs` for bloqueado.
- `scripts/launch.mjs` tem a lógica: instala (`npm install`) se faltar o Electron ou se o `package-lock.json` mudou, compila se o código é mais novo que o build, e abre o Electron. Também funciona em Mac/Linux: `node scripts/launch.mjs`.
- Erros do app ficam em `.armes/electron.log`.

O atalho aponta para esta pasta. Se você mover a pasta do Armes, rode `Criar-atalho.cmd` de novo.

### Pelo terminal (qualquer sistema)

```bash
npm install
npm run app          # compila e abre a tela Electron
```

Sem chave, o app abre em **modo demonstração**: as respostas são simuladas (o provedor `faux` do pi-ai), mas todo o resto é real: Commander, workflow, aprovação, regras de parada, custo e log SQLite.

### Windows: Smart App Control e a versão do Electron

O Electron está **fixado em 45.3.1** (sem `^`) de propósito. Na 45.6.0, o Smart App Control do Windows 11 bloqueou o módulo que extrai o Electron durante o `npm install`, e o app não abria; a 45.3.1 funciona. Não suba a versão sem testar no Windows com o Smart App Control ligado. Se algum dia o `npm install` falhar com "bloqueado" ou "blocked", confira se o `package.json` ainda tem `"electron": "45.3.1"`.

### Com modelos reais (OpenRouter)

Defina a chave **fora do repositório**, de um destes jeitos:

- Variável de ambiente do Windows (vale para o atalho): `setx OPENROUTER_API_KEY "sua-chave"`, depois feche e abra o Armes.
- Um arquivo `.env` na pasta do Armes com a linha `OPENROUTER_API_KEY=sua-chave` (o `.env` está no `.gitignore`; variáveis do sistema têm prioridade).
- No terminal: `export OPENROUTER_API_KEY=...` e `npm run app`.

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
- **Regras de parada** (`src/core/guard.ts`): máximo de chamadas, dólares e **segundos de tempo ativo**, mais detector de saídas idênticas seguidas. Valores em `armes.config.yaml`. O relógio **pausa** enquanto o plano espera a sua aprovação: ler e decidir não gasta os 300 s, só o trabalho dos agentes.
- **Log** (`src/core/store.ts`): SQLite em WAL (`node:sqlite`). Tabelas `runs`, `steps` (modelo, tokens, custo, saída, inclusive os passos do Commander) e `events`. A tela se reconecta e reconstrói tudo pelo log. Bancos de versões antigas ganham as colunas novas sozinhos.
- **Conversa antes do fluxo**: toda mensagem passa primeiro por uma chamada curta ao Commander (nível médio). Se for conversa ou pergunta, ele responde e **nada mais roda**; só quando a mensagem pede trabalho concreto ele abre plano → aprovação → implementação. O custo da conversa aparece no cartão do Commander, separado do custo das execuções.
- **Reabrir o app**: ao subir, o núcleo reconcilia execuções que ficaram abertas. Se o plano estava esperando aprovação, ele **volta com os botões ativos** (sem refazer nem pagar de novo o plano). Se algum agente estava no meio de uma chamada, a execução vira **interrompida**, com aviso no chat.
- **Parar no meio**: a chamada cortada conta no custo. Usa os tokens que o provedor informou; se não informou (comum em chamadas canceladas), estima (~4 caracteres por token, preços da config) e marca com `~`.
- **Tela** (`ui/`): chat com markdown, faixa do workflow, painel de agentes com resultado e custo em tempo real.

O banco fica em `.armes/armes.db` (CLI e `serve`) ou na pasta de dados do Electron. A chave só é lida do ambiente.

## Decisões técnicas (as mais simples, para revisar depois)

- **pi-ai, não o coding-agent do Pi.** O protótipo usa só `@earendil-works/pi-ai@1.7.0` (fixado) para streaming, custo e o provedor de simulação. O SDK do coding-agent e os modelos virtuais do Pi ficam para quando houver ferramentas de código. Hoje o "modelo virtual" é o próprio Commander, que mapeia nível → modelo em código e config.
- **Núcleo dentro do processo principal do Electron**, falando com a tela por HTTP em `127.0.0.1` (porta aleatória). Assim o mesmo núcleo serve o app, o navegador e a CLI. O servidor só aceita requisições da própria origem (ou do Vite em dev) e exige `application/json` nos POST.
- **Uma execução por vez**, passos em sequência. Só uma janela do app abre por vez (abrir o atalho de novo traz a janela existente). Sem paralelismo, sem sandbox, sem ferramentas de arquivo.
- **Chat próprio em React** em vez de assistant-ui, e sem biblioteca de painéis redimensionáveis. Markdown sem realce de sintaxe.
- **`node:sqlite`** (experimental no Node 22, imprime um aviso) em vez de módulo nativo, para não precisar recompilar no Electron.
- Custo: usa o valor do provedor quando existe; senão estima com `demoPricing` da config e marca como estimado.
- O limite de tempo é checado entre as chamadas; uma única chamada que travar não é cortada por ele (o botão Parar corta).
- Os atalhos do Windows (`Armes.vbs`, `Criar-atalho.cmd`) foram escritos e revisados mas **não puderam ser executados num Windows nesta rodada** (o ambiente de desenvolvimento é Linux). A lógica de preparar e abrir (`scripts/launch.mjs`) foi testada no Linux, inclusive abrindo o Electron real.

## Próximos passos sugeridos

Subagentes com ferramentas (SDK do coding-agent), permissões e sandbox, paralelismo no grafo, mais níveis e provedores (Ollama, APIs diretas), e as bancadas de trabalho (web, mobile, hardware).
