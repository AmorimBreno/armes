# API dos projetos (núcleo ↔ app)

O núcleo (`src/server/server.ts`, `npm run serve`) escuta só em `127.0.0.1` (porta `ARMES_PORT`, padrão 4317). As rotas antigas (`/api/info`, `/api/message`, `/events`, `/api/sessions`...) continuam iguais e servem a UI antiga; as rotas abaixo servem o app novo (`design/catalogo/components/app`), com o mesmo modelo de dados do `AppData` (CONTRATO.md), mas persistido e com agentes de verdade.

Código: `src/projects/store.ts` (tabelas), `src/projects/manager.ts` (regras e execução), `src/projects/files.ts` (árvore e leitura segura), `src/projects/diagrams.ts` (diagramas da IA). Testes: `test/projetos.test.ts`, `test/projetos-recursos.test.ts`.

## Configurações (modelos, skills, ferramentas, técnicas)

Tela: `#/settings/<aba>` do app (`design/catalogo/components/app/settings-view.js`). Código: `src/ajustes/` (config.json e regras), `src/tecnicas/` (registro e medições; formato em `docs/TECNICAS.md`). Testes: `test/config-registro.test.ts`.

- **Onde fica**: `<dados>/config.json` e `<dados>/tecnicas/`, com `<dados>` = `ARMES_DATA_DIR` ou a pasta do `ARMES_DB` (no desktop, `%APPDATA%\Armes`). Gravação atômica (arquivo temporário + rename). Arquivo corrompido ou com valor inválido não derruba o núcleo: o valor ruim é ignorado e vira um texto em `avisos`.
- **Padrão = comportamento de antes**: sem `config.json` (ou com tudo no padrão), modelos, ferramentas e skills são os da definição das bancadas e do `armes.config.yaml`.
- **Quando vale**: na próxima execução (bancada ou mensagem de chat). O que está rodando termina como começou.
- Todas as rotas exigem o token (seção abaixo), respondem JSON e erram com `{ "error": "<mensagem em português>" }`: **400** corpo ou valor inválido (campo desconhecido, modelo fora do catálogo, teto ≤ 0 ou > 10000), **403** remover skill que não é do usuário, **404** ferramenta, skill ou técnica desconhecida, **405** método errado, **409** skill com id repetido.

| Rota | Corpo | Resposta |
|---|---|---|
| `GET /api/settings` | | visão completa (abaixo) |
| `PUT /api/settings/models` | `{ niveis?: { heavy?, medium?, light? }, papeis?: { planejador?, implementador?, verificador?, pesquisador?, revisor?, orquestrador? }, limites?: { projetoUsd?, execucaoUsd? } }`; valores são ids do `catalogo` (ou US$ nos limites); `null` volta ao padrão; o que não vier fica como está | visão completa |
| `PATCH /api/settings/tools/:name` | `{ ativa?: boolean, papeis?: { <papel>: false \| true \| null } }` | a ferramenta (item de `tools`) |
| `POST /api/settings/skills` | `{ nome, descricao, conteudo, id?, bancadas?: string[], agentes?: ["bancada/agente"] }` (id gerado do nome se faltar) | **201** a skill (item de `skills`) |
| `PATCH /api/settings/skills/:id` | `{ ativa?, bancadas?: string[] \| null, agentes?: string[] \| null }` | a skill |
| `DELETE /api/settings/skills/:id` | | `{ ok: true, removed }` (só `origem: "usuario"`) |
| `GET /api/tecnicas` | | `{ tipos, tecnicas, issues }` |
| `POST /api/tecnicas/reload` | | `{ tipos, tecnicas, issues }` relidas do disco |
| `PATCH /api/tecnicas/:id` | `{ ativa: boolean }` | `{ tipos, tecnicas, issues }` |
| `GET /api/tecnicas/:id/metricas` | | `{ id, tipo, versao, ativa, amostras, custoTotal, custoMedio, taxaSucesso, turnosMedios, porVersao: [{ versao, ... }], porModelo: [{ modelo, ... }], ultimas }` |

Visão completa (`GET /api/settings`):

```jsonc
{
  "modelos": {
    "provedor": "openrouter", "asOf": "2026-12-03",
    "catalogo": [{ "id": "anthropic/claude-opus-5.5", "nome": "Claude Opus 5.5", "entrada": 4, "saida": 20, "nivelSugerido": "heavy" }],  // US$ por 1M tokens
    "niveis": { "heavy": { "padrao": "…", "escolhido": null, "atual": "…" }, "medium": {…}, "light": {…} },
    "papeis": { "planejador": { "nivel": "heavy", "escolhido": null, "atual": "…" }, "orquestrador": { "nivel": null, … } }
  },
  "limites": { "projetoUsd": null, "execucaoUsd": null, "execucaoPadrao": 0.5 },
  "tools": [{ "name": "bash", "descricao": "…", "permissao": { "default": "allow", "acceptEdits": "allow", "plan": "deny", "autonomous": "allow" },
              "papeis": { "planejador": true, … }, "padrao": ["implementador", "verificador"], "usadaPor": ["api/implementador"], "ativa": true }],
  "skills": [{ "id": "…", "nome": "…", "descricao": "…", "origem": "ecc" | "usuario", "versao": "…", "ativa": true, "bancadas": ["api"], "agentes": ["api/implementador"] }],
  "papeis": ["planejador", "implementador", "verificador", "pesquisador", "revisor", "orquestrador"],
  "bancadas": [{ "id": "api", "nome": "API", "agentes": [{ "id": "implementador", "papel": "implementador", "principal": true }] }],
  "tecnicas": { "tipos": [...], "tecnicas": [{ "id", "tipo", "versao", "nome", "descricao", "origem", "escopo", "ativa", "metricas": { "amostras", "custoMedio", "taxaSucesso", … } }], "issues": [{ "tecnica", "origem", "message" }] },
  "avisos": []
}
```

Regras que o front precisa saber:

- **Modelos**: papel com modelo próprio ganha do nível. Nas bancadas vale o papel do agente principal; no chat, `planejador` → Planner, `implementador` → Implementer, `orquestrador` → roteador/comandante.
- **Tetos**: `projetoUsd` atingido faz `POST /api/projects/:id/messages` e `POST /api/projects/:id/benches/:bid/start` responderem **409** "o projeto chegou ao teto de gasto…"; `execucaoUsd` substitui o `stop.maxUsd` (sem ele, `execucaoPadrao`).
- **Ferramentas**: o config só **tira** ferramentas da definição da bancada (`padrao`); ligar de novo não acrescenta nada além dela. `papeis[p]` reflete `ativa && não desligada no papel`.
- **Skills**: as do usuário nascem desligadas de todas as bancadas, a menos que venham com `bancadas`; ligadas, entram com o texto inteiro no prompt. `bancadas` explícita substitui o padrão; `agentes` limita uma bancada só quando ela aparece na lista.

## Contratos para o front e a ponte (exatos)

### Token local

- O núcleo lê `ARMES_CORE_TOKEN` (ou `startServer({ coreToken })`). **Sem token definido: nada muda** (nenhuma rota exige token).
- **Com token**: toda rota que começa com `/api/` **e** o `/events` antigo exigem o token, **exceto `GET /api/health`** (a ponte usa para saber se o núcleo subiu).
- Como mandar: cabeçalho `x-armes-token: <token>` **ou** parâmetro `?token=<token>` (para `EventSource`, que não manda cabeçalho: `new EventSource("/api/projects/<id>/events?token=" + token)`).
- Sem token ou token errado: **401** `{ "error": "token do núcleo ausente ou inválido (cabeçalho x-armes-token ou ?token=)" }` com `www-authenticate: X-Armes-Token`.
- Comparação em tempo constante (SHA-256 dos dois lados + `timingSafeEqual`). O preflight `OPTIONS` passa sem token e `access-control-allow-headers` inclui `x-armes-token`.
- `POST/DELETE /api/config/key` também exigem o token (além de 127.0.0.1 e sem `Origin`): a ponte, que gerou o token e o passou ao processo filho no ambiente, manda o cabeçalho.
- Fluxo previsto: a ponte gera um token aleatório por execução, sobe o núcleo com `ARMES_CORE_TOKEN=<token>` e o preload entrega o mesmo token à página, que o põe em todo `fetch` (cabeçalho) e no `EventSource` (`?token=`).

### Evento `diagram` (SSE do projeto)

Quando a IA apresenta um diagrama, o SSE do projeto (`GET /api/projects/:id/events`) manda, gravado (tem `seq`/`id:`):

```json
{
  "type": "diagram",
  "projectId": "p-1a2b3c4d",
  "benchId": "front-end",
  "diagram": {
    "id": "d-9f8e7d6c",
    "title": "Arquitetura de Loja da Ana",
    "kind": "architecture",
    "data": { "nodes": [{ "id": "api", "type": "api", "label": "API" }], "edges": [{ "from": "web", "to": "api" }] },
    "ai": true,
    "source": "chat",
    "at": 1765200000000
  },
  "project": "p-1a2b3c4d", "seq": 42, "ts": 1765200000000
}
```

- `kind`: `"architecture" | "flow" | "graph"`; `data` no formato JSON do kit (`design/catalogo/components/diagrams/diagram-kit.js`): `nodes` (1 a 60, `id` texto único), `edges` opcional (até 120, `from`/`to` existentes), `groups` opcional; até 32 KB.
- `source`: `"chat"` (Commander do projeto) ou o id do agente da bancada que apresentou.
- Mesmo `kind` e `title` de um diagrama da IA que já existe naquela bancada = **atualização**: mesmo `id`, o evento chega de novo com os dados novos (o front troca o conteúdo da aba/peça em vez de criar outra).
- Na mesma resposta chegam também: `bench` (a bancada com o diagrama em `diagrams`) e `message` com `diagram: { id, benchId, projectId }` (o cartão "Ver diagrama"; `diagrams: [...]` quando a resposta apresenta mais de um). O texto da mensagem já vem **sem** o bloco do diagrama, e os `delta` ao vivo também nunca mostram o bloco.
- O diagrama fica em `benches[].diagrams` no `GET /api/projects/:id` (mesmos campos de `diagram`).

## Regras gerais

- Corpo JSON (`content-type: application/json`, senão 415), objeto, até 64 KB (senão 413). Mensagem do chat: até 20 mil caracteres.
- Erros: `{ "error": "mensagem em português" }` com 400 (entrada), 403 (caminho recusado, chave fora do processo local), 404, 405 (método), 409 (estado: arquivado, bancada rodando, pergunta já respondida), 413, 415, 500 (`erro interno`, sem detalhes).
- Nenhuma resposta traz caminho absoluto da máquina: o projeto aparece pelo `slug` (a pasta é `<ARMES_PROJECTS_DIR>/<slug>`).
- Origem aceita: a própria página, o Vite em dev e `armes://app` (app de desktop). Sem `Origin` (processo local) também.

## Projetos

| Rota | O que faz |
|---|---|
| `GET /api/projects` | lista (sem os arquivados; `?archived=1` inclui) |
| `POST /api/projects` | `{ name, kind: "web"\|"mobile"\|"hardware", summary?, permissionMode? }` → 201 com o projeto inteiro |
| `GET /api/projects/:id` | projeto inteiro (formato abaixo) |
| `PATCH /api/projects/:id` | `{ name?, summary?, permissionMode?, archived?: false }` (renomear não muda a pasta) |
| `DELETE /api/projects/:id` | arquiva (para o que estiver rodando; nada é apagado) → `{ ok, archived: true, project }` |
| `GET /api/projects/:id/tree` | `{ tree, truncated, count }` |
| `GET /api/projects/:id/file?path=src/x.ts` | `{ path, size, content, truncated }` (texto, até 256 KB) |
| `POST /api/projects/:id/messages` | `{ text, bench? }` → 202 `{ ok, queued?, position? }`; a resposta chega pelo SSE. `bench` = bancada aberta na tela (`getContext().benchId`): entra no contexto do Commander e recebe os diagramas do chat (404 se não existe) |
| `POST /api/projects/:id/decision` | `{ messageId?, bench?, answer, q? }` (ver Decisões) |
| `POST /api/projects/:id/benches/:bid/start` | `{ task? }` → 202 `{ ok, bench, agent, snapshot? }` |
| `POST /api/projects/:id/benches/:bid/restore` | `{ snapshotId }` (um dos `benches[].snapshots[].id` desta bancada) → 200 `{ ok, restored, removed, backup?, bench }`. Volta a **pasta inteira** do projeto para o snapshot; antes tira o snapshot `antes de restaurar: …` (`backup`; restaurar ele desfaz). 400 sem `snapshotId`; 404 projeto, bancada ou snapshot (de outra bancada também é 404); 409 projeto arquivado, bancada rodando/esperando, outra bancada ou o chat ocupado, ou outra restauração em andamento; 500 se o git falhar |
| `POST /api/projects/:id/stop` | para chat e bancadas do projeto → `{ ok, discarded }` |
| `GET /api/projects/:id/events` | SSE do projeto (abaixo) |

Projeto (`GET /api/projects/:id`), mesmos campos do `AppData` mais alguns:

```json
{
  "id": "p-1a2b3c4d", "slug": "loja-da-ana", "name": "Loja da Ana", "kind": "web",
  "status": "draft|running|waiting|done", "summary": "...", "createdAt": 1765200000000, "updatedAt": 1765200000000,
  "archived": false, "permissionMode": "acceptEdits",
  "ctx": 4.2, "ctxParts": { "sistema": 0.4, "conversa": 0.1, "arquivos": 2.5, "ferramentas": 1.2 },
  "cost": { "total": 0.0123, "parts": [["API", 0.0101], ["Chat", 0.0022]] },
  "benches": [{
    "id": "api", "name": "API", "short": "API", "icon": "api", "definida": true, "versao": 1,
    "state": "idle|running|waiting|done", "progress": { "done": 0, "total": 5 },
    "steps": [{ "t": "Levantar os recursos e o contrato", "done": false }],
    "agents": [{ "id": "a1b2c3d4-executar-1", "color": "blue", "state": "working", "task": "Trabalhando (turno 2)" }],
    "decisions": [{ "q": "Como o cliente paga?", "a": "Pix" }], "files": ["src/PLANO-api.md"], "diagrams": [],
    "pending": { "q": "Permitir write_file em db/x.sql?", "opts": ["Permitir", "Negar"], "kind": "permission", "ref": "…", "work": "…" },
    "snapshots": [{ "id": "…", "label": "antes: bancada api", "at": 1765200000000 }],
    "lastRun": { "id": "a1b2c3d4", "status": "done" }
  }],
  "steps": [{ "n": "Escopo", "s": "done" }, { "n": "API", "s": "now", "b": "api" }, { "n": "Integração", "s": "todo" }, { "n": "Entrega", "s": "todo" }],
  "decisions": [{ "q": "Aprovar o plano antes de executar no projeto?", "a": "Aprovar" }],
  "tree": [{ "name": "src", "type": "dir", "children": [{ "name": "PLANO-api.md", "type": "file" }] }],
  "messages": [{ "id": "…", "from": "ai", "t": "…", "ts": 1765200000000, "ask": { "q": "…", "opts": ["…"], "picked": null, "kind": "menu" } }]
}
```

- `benches`: as do tipo (web: Front-end, Banco de dados, API; mobile: Interface, API, Publicação; hardware: Esquemático, Firmware, Placa). Todas têm definição na biblioteca `bancadas/` (`definida: true`, etapas da definição). A **Interface** do mobile usa a definição `front-end` (id da instância `interface`, nome "Interface"; mapeamento em `BANCADAS_DO_TIPO`, `src/projects/manager.ts`). Sem definição (biblioteca alterada) → `definida: false`, sem etapas, e iniciar responde 409; ao subir, instâncias de projetos antigos acompanham a biblioteca (ganham ou perdem a definição; as etapas só mudam se a bancada está parada).
- `steps` é derivado das bancadas (regra de `app-data.js` `stepsOf`): Escopo, uma por bancada, Integração, Entrega.
- `cost`: gasto **real** das sessões do núcleo (`runs` + conversa) de cada bancada que já rodou e do Chat.
- `ctx`: estimativa por caracteres (~4 por token, janela de 200 mil tokens); arquivos e ferramentas contam só a execução atual.
- `messages[].ask.kind`: `menu` (próximos passos: escolher envia o pedido ao chat), `approval` (aprovação do plano: Aprovar/Rejeitar), `permission` (ferramenta pedindo permissão: Permitir/Negar), `question`. `bench` diz a bancada; `pending: true` = alguém está parado esperando.
- `createdAt`/`updatedAt` em ms (o front formata "há 3 dias").

## Decisões

`POST /api/projects/:id/decision` com `answer` (uma das `opts`):

1. `messageId`: responde aquela pergunta (409 se já respondida).
2. Só `bench`: a pergunta aberta daquela bancada; sem pergunta aberta, `bench` + `q` + `answer` só registra a decisão.
3. Nada: a última pergunta aberta do projeto.

Efeito: `approval` → aprova/rejeita no núcleo; `permission` → libera/nega a ferramenta; `menu` → envia o pedido escolhido ao chat. Aprovação e permissão viram decisão (`{q, a}`) da bancada (ou do projeto, se veio do chat) e o chat ganha um "Anotado".

```bash
curl -s -X POST localhost:4317/api/projects/p-1a2b3c4d/decision -H 'content-type: application/json' -d '{"bench":"api","answer":"Permitir"}'
```

## Execução

- **Chat do projeto (único)**: uma `Session` do núcleo por projeto (`projeto:<id>:chat`), criada sob demanda, com `project` = pasta do projeto, modo de permissão do projeto e o workflow `workflows/plan-and-build.yaml` (Planner lê a pasta, você aprova, Implementer grava com ferramentas). O roteador é o Commander e recebe nome, tipo, bancadas (com ids), bancada em foco, decisões, resumo e a instrução dos diagramas. Não existe "chefe do projeto" (CONTRATO.md: um só chat): nada no roteador depende de `chefe`; o papel `chefe` só aparece na validação das bancadas, que o recusa (`o orquestrador (chefe) é do projeto, não de uma bancada`).
- **Bancada**: `POST .../benches/:bid/start` cria (sob demanda) a sessão `projeto:<id>:bancada:<bid>` com um workflow de um nó: o agente principal da definição, `system` = `promptDoAgente` (prompt + índice das skills do agente), ferramentas do papel e `writePaths` = `gravarEm`. O pedido traz o arquivo de plano (`<primeiro gravarEm de pasta>/PLANO-<bid>.md`), o projeto, as etapas, as decisões e o `task` opcional. Antes e depois: snapshot da pasta (`src/workbench/git-snapshot.ts`, repositório sombra em `.armes/snapshots.git`); `.armes/` entra no `.gitignore` do projeto.
- Resiliência: valem as do núcleo (checkpoint do grafo e do laço, fila offline). Ao subir, bancadas que estavam "rodando"/"esperando" voltam a parado (agentes "Parado: o app foi fechado", pendência limpa), perguntas de permissão/aprovação abertas fecham com `picked: "—"`, e as sessões de projeto com execução aberta são recriadas: o núcleo retoma (com checkpoint: pede confirmação e a bancada fica `waiting` com a aprovação de retomada) ou encerra como `interrupted` (`lastRun.status`, aviso no chat). O custo não é cobrado de novo: as execuções guardam o gasto até a queda e nada é refeito sem confirmação (teste em `test/projetos-recursos.test.ts`).
- Modo demo (sem chave) roda tudo de ponta a ponta com respostas simuladas.

## SSE do projeto

`GET /api/projects/:id/events` (aceita `Last-Event-ID` ou `?after=`). Eventos gravados levam `seq` (`id:` no fio) e `project`:

| `type` | Conteúdo |
|---|---|
| `project` | `info`: resumo do projeto (status, custo total, contexto, bancadas) quando o estado muda |
| `message` | `message`: mensagem nova ou atualizada (upsert por `id`) |
| `bench` | `bench`: bancada atualizada (estado, agentes, arquivos, pendência, snapshots) |
| `usage` | `cost`, `ctx`, `ctxParts` quando o custo muda |
| `tool` | `bench?`, `name`, `status`, `path?`, `ms` (ferramenta terminou) |
| `delta` | ao vivo, sem `seq`: `bench?`, `target` (`message`\|`agent`), `id`, `text` (`start: true` abre uma resposta); nunca traz o bloco do diagrama |
| `diagram` | `projectId`, `benchId`, `diagram` (contrato no topo deste arquivo) |

## Biblioteca, uso, saúde e chave

| Rota | O que faz |
|---|---|
| `GET /api/bancadas` | `{ bancadas: [{ id, nome, nomeCurto, icone, descricao, versao, tipos, etapas, skills?, agentes: [{ id, papel, principal, tier, modelo?, ferramentas, gravarEm?, skills? }] }], issues }` |
| `GET /api/usage` | `{ total, nucleo, projects: [{ id, name, archived, total, parts }] }` (`nucleo` = sessão principal, fora dos projetos) |
| `GET /api/health` | `{ ok, protocol, mode: "demo"\|"live", hasKey, projects }` (nunca a chave) |
| `POST /api/config/key` | `{ key: "sk-or-..." }` só de 127.0.0.1 e **sem** `Origin` (processo principal do app); guarda só em memória → `{ ok, mode, hasKey }` |
| `DELETE /api/config/key` | mesma regra; esquece a chave (a pessoa removeu do cofre) → `{ ok, mode, hasKey: false }` |

A chave também pode vir de `startServer({ openrouterKey })` ou `ARMES_OPENROUTER_KEY`. Ela vai para o `Llm` como ambiente próprio (`OPENROUTER_API_KEY`), não para o `process.env`, e nunca é registrada. Sessões de projeto livres passam a usar a chave na próxima mensagem; as ocupadas, quando terminarem. A sessão principal (UI antiga) também troca sem reiniciar (`Session.setLlm`): livre, na hora; ocupada, quando o trabalho atual terminar (uma execução nunca mistura dois provedores). Ponte com o app: docs/PONTE-DESKTOP.md.

## Configuração

| Variável / opção | Padrão |
|---|---|
| `ARMES_PROJECTS_DIR` / `projectsDir` | `.armes/projetos` |
| `ARMES_BANCADAS_DIR` / `bancadasDir` | `bancadas/` |
| `ARMES_PROJECT_WORKFLOW` / `projectWorkflow` | `workflows/plan-and-build.yaml` |
| `ARMES_OPENROUTER_KEY` / `openrouterKey` | sem chave (modo demo, a não ser que `OPENROUTER_API_KEY` exista) |
| `ARMES_DB` / `dbPath` | `.armes/armes.db` (núcleo e projetos no mesmo arquivo) |
| `ARMES_CORE_TOKEN` / `coreToken` | sem token (nenhuma rota exige; ver "Token local") |

## Decisões assumidas

Escolhas feitas sem decisão explícita do usuário (o padrão mais simples); mude se quiser outra:

1. **Modo de permissão de projeto novo: `acceptEdits`** (grava dentro da pasta sem perguntar; `rm`, `git`, `npm` etc. perguntam). `gravarEm` da bancada continua limitando onde grava. Dá para trocar por projeto (`permissionMode`).
2. **Chat do projeto usa `plan-and-build`** (com ferramentas), não o workflow da config (`plan-and-implement`, sem ferramentas).
3. **Uma sessão do núcleo por projeto e outra por bancada**, todas no mesmo SQLite, com prefixo `projeto:`; a sessão principal da UI antiga não as lista nem as retoma, e o `/events` global não as mostra.
4. **Arquivar não apaga nada** (nem a pasta, nem o histórico); restaurar com `PATCH { archived: false }`.
5. **Renomear não renomeia a pasta** (o `slug` é fixo; caminhos de arquivos e snapshots continuam valendo).
6. **Projeto ocioso depois da primeira atividade fica `running`** ("em andamento"); `done` só quando todas as bancadas do tipo estão concluídas (bancada sem definição nunca conclui; hoje os três tipos têm todas definidas).
7. **Arquivo de plano da bancada**: `<primeiro gravarEm de pasta>/PLANO-<bid>.md` (ex.: `src/PLANO-api.md`), para a saída da bancada nunca cair fora de `gravarEm`.
8. **Progresso das etapas**: sem marcação por etapa ainda; ao concluir a execução todas as etapas ficam feitas.
9. **Contexto (`ctx`) é estimado** por caracteres; não é a contagem do provedor.
10. **Projeto novo ganha `README.md`** com nome e resumo e a primeira mensagem do orquestrador (texto fixo, sem chamar modelo, como no front).
11. **`modelo` fixo de um agente da bancada é ignorado** na execução: o modelo vem do nível (`tier`) na configuração.
12. **Interface do mobile = definição Front-end** (uma definição para telas web e de celular; o prompt cobre os dois). Se um dia as telas de celular precisarem de outra skill ou outro `gravarEm`, basta criar `bancadas/interface/` e trocar o terceiro campo em `BANCADAS_DO_TIPO`; as instâncias acompanham ao subir.
13. **Diagrama repetido atualiza**: mesmo `kind` e `title` na mesma bancada mantém o `id` (o mock do front reabria o existente).
14. **Restaurar vale para a pasta inteira** (o snapshot é da pasta do projeto, não da bancada), por isso recusa com qualquer trabalho rodando no projeto.

## Diagramas (como a IA apresenta)

O agente apresenta um diagrama escrevendo, na resposta, um bloco cercado com a linguagem `diagrama` e um JSON `{ title, kind, data, bench? }` dentro (instrução `DIAGRAM_HELP` em `src/projects/diagrams.ts`, dada ao Commander do projeto no contexto e aos agentes das bancadas no `system`):

```text
```diagrama
{"title":"Arquitetura","kind":"architecture","data":{"nodes":[{"id":"web","type":"client","label":"Front-end"},{"id":"api","type":"api","label":"API"}],"edges":[{"from":"web","to":"api"}]}}
```
```

Bloco e não ferramenta: o Commander do chat não tem ferramentas, o mesmo formato serve ao laço com ferramentas das bancadas e ao modo demo, e o perfil de ferramentas do núcleo não muda.

- **Chat**: o bloco sai da resposta do Commander; o diagrama vai para `bench` do bloco, senão a bancada em foco (`POST messages` com `bench`), senão a que está rodando, senão a primeira.
- **Bancada**: o bloco sai da saída final do agente; o diagrama fica na bancada dele e o chat ganha uma mensagem da bancada com o cartão.
- **Inválido** (tipo fora da lista, `nodes` vazio ou acima de 60, aresta para nó inexistente, id repetido, mais de 32 KB, JSON quebrado, bloco sem fechamento, bancada desconhecida, mais de 3 por resposta): não vira diagrama; a mensagem ganha `_(diagrama recusado: motivo)_` (bancada: aviso do sistema no chat).
- **Custo e contexto**: o custo é o real da chamada que escreveu o bloco (já na parte Chat ou na da bancada; nada estimado à parte). O JSON dos diagramas apresentados pelas últimas 40 mensagens entra em `ctxParts.conversa`.
- Até 20 diagramas por bancada (os mais antigos saem).
- **Modo demo**: no chat de um projeto, pedido com "arquitetura"/"estrutura"/"camadas" (architecture), "fluxo"/"jornada" (flow) ou "plano"/"grafo" (graph), sem verbo de construir (implementar, criar, escrever...), recebe um diagrama montado com as bancadas do projeto, como o mock do front fazia. As três opções do menu inicial ("Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução") caem aqui. Para abrir o workflow no demo, peça algo concreto ("Implemente a página inicial").

## O que ainda não existe

- Especialistas extras da bancada (verificador, revisor) e delegação: só o agente principal roda (os outros agentes das definições já estão descritos para quando houver).
- Marcação de etapa por etapa durante a execução (todas ficam feitas ao concluir).
- A seleção do whiteboard (`board-selection`) ainda não vai ao núcleo: só a bancada em foco (`bench`) entra no contexto.
- O app chama esta API quando roda no Electron (ponte aplicada, ver docs/PONTE-DESKTOP.md); sem o núcleo, a página cai no mock.
