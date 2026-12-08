# API dos projetos (núcleo ↔ app)

O núcleo (`src/server/server.ts`, `npm run serve`) escuta só em `127.0.0.1` (porta `ARMES_PORT`, padrão 4317). As rotas antigas (`/api/info`, `/api/message`, `/events`, `/api/sessions`...) continuam iguais e servem a UI antiga; as rotas abaixo servem o app novo (`design/catalogo/components/app`), com o mesmo modelo de dados do `AppData` (CONTRATO.md), mas persistido e com agentes de verdade.

Código: `src/projects/store.ts` (tabelas), `src/projects/manager.ts` (regras e execução), `src/projects/files.ts` (árvore e leitura segura). Testes: `test/projetos.test.ts`.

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
| `POST /api/projects/:id/messages` | `{ text }` → 202 `{ ok, queued?, position? }`; a resposta chega pelo SSE |
| `POST /api/projects/:id/decision` | `{ messageId?, bench?, answer, q? }` (ver Decisões) |
| `POST /api/projects/:id/benches/:bid/start` | `{ task? }` → 202 `{ ok, bench, agent, snapshot? }` |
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

- `benches`: as do tipo (web: Front-end, Banco de dados, API; mobile: Interface, API, Publicação; hardware: Esquemático, Firmware, Placa). Com definição na biblioteca `bancadas/` → `definida: true` e etapas da definição; sem → `definida: false`, sem etapas, e iniciar responde 409.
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

- **Chat do projeto**: uma `Session` do núcleo por projeto (`projeto:<id>:chat`), criada sob demanda, com `project` = pasta do projeto, modo de permissão do projeto e o workflow `workflows/plan-and-build.yaml` (Planner lê a pasta, você aprova, Implementer grava com ferramentas). O roteador do Commander recebe nome, tipo, resumo, bancadas e decisões do projeto.
- **Bancada**: `POST .../benches/:bid/start` cria (sob demanda) a sessão `projeto:<id>:bancada:<bid>` com um workflow de um nó: o agente principal da definição, `system` = `promptDoAgente` (prompt + índice das skills do agente), ferramentas do papel e `writePaths` = `gravarEm`. O pedido traz o arquivo de plano (`<primeiro gravarEm de pasta>/PLANO-<bid>.md`), o projeto, as etapas, as decisões e o `task` opcional. Antes e depois: snapshot da pasta (`src/workbench/git-snapshot.ts`, repositório sombra em `.armes/snapshots.git`); `.armes/` entra no `.gitignore` do projeto.
- Resiliência: valem as do núcleo (checkpoint do grafo e do laço, fila offline). Ao subir, sessões de projeto com execução aberta são recriadas e o núcleo retoma (pede confirmação) ou encerra; bancadas que estavam "rodando" voltam a parado.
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
| `delta` | ao vivo, sem `seq`: `bench?`, `target` (`message`\|`agent`), `id`, `text` (`start: true` abre uma resposta) |

## Biblioteca, uso, saúde e chave

| Rota | O que faz |
|---|---|
| `GET /api/bancadas` | `{ bancadas: [{ id, nome, nomeCurto, icone, descricao, versao, tipos, etapas, skills?, agentes: [{ id, papel, principal, tier, modelo?, ferramentas, gravarEm?, skills? }] }], issues }` |
| `GET /api/usage` | `{ total, nucleo, projects: [{ id, name, archived, total, parts }] }` (`nucleo` = sessão principal, fora dos projetos) |
| `GET /api/health` | `{ ok, protocol, mode: "demo"\|"live", hasKey, projects }` (nunca a chave) |
| `POST /api/config/key` | `{ key: "sk-or-..." }` só de 127.0.0.1 e **sem** `Origin` (processo principal do app); guarda só em memória → `{ ok, mode, hasKey }` |
| `DELETE /api/config/key` | mesma regra; esquece a chave (a pessoa removeu do cofre) → `{ ok, mode, hasKey: false }` |

A chave também pode vir de `startServer({ openrouterKey })` ou `ARMES_OPENROUTER_KEY`. Ela vai para o `Llm` como ambiente próprio (`OPENROUTER_API_KEY`), não para o `process.env`, e nunca é registrada. Sessões de projeto livres passam a usar a chave na próxima mensagem; as ocupadas, quando terminarem. A sessão principal (UI antiga) só pega a chave ao reiniciar. Ponte com o app: docs/PONTE-DESKTOP.md.

## Configuração

| Variável / opção | Padrão |
|---|---|
| `ARMES_PROJECTS_DIR` / `projectsDir` | `.armes/projetos` |
| `ARMES_BANCADAS_DIR` / `bancadasDir` | `bancadas/` |
| `ARMES_PROJECT_WORKFLOW` / `projectWorkflow` | `workflows/plan-and-build.yaml` |
| `ARMES_OPENROUTER_KEY` / `openrouterKey` | sem chave (modo demo, a não ser que `OPENROUTER_API_KEY` exista) |
| `ARMES_DB` / `dbPath` | `.armes/armes.db` (núcleo e projetos no mesmo arquivo) |

## Decisões assumidas

Escolhas feitas sem decisão explícita do usuário (o padrão mais simples); mude se quiser outra:

1. **Modo de permissão de projeto novo: `acceptEdits`** (grava dentro da pasta sem perguntar; `rm`, `git`, `npm` etc. perguntam). `gravarEm` da bancada continua limitando onde grava. Dá para trocar por projeto (`permissionMode`).
2. **Chat do projeto usa `plan-and-build`** (com ferramentas), não o workflow da config (`plan-and-implement`, sem ferramentas).
3. **Uma sessão do núcleo por projeto e outra por bancada**, todas no mesmo SQLite, com prefixo `projeto:`; a sessão principal da UI antiga não as lista nem as retoma, e o `/events` global não as mostra.
4. **Arquivar não apaga nada** (nem a pasta, nem o histórico); restaurar com `PATCH { archived: false }`.
5. **Renomear não renomeia a pasta** (o `slug` é fixo; caminhos de arquivos e snapshots continuam valendo).
6. **Projeto ocioso depois da primeira atividade fica `running`** ("em andamento"); `done` só quando todas as bancadas do tipo estão concluídas (bancadas sem definição nunca concluem, então web/mobile/hardware só chegam a `done` quando existirem todas).
7. **Arquivo de plano da bancada**: `<primeiro gravarEm de pasta>/PLANO-<bid>.md` (ex.: `src/PLANO-api.md`), para a saída da bancada nunca cair fora de `gravarEm`.
8. **Progresso das etapas**: sem marcação por etapa ainda; ao concluir a execução todas as etapas ficam feitas.
9. **Contexto (`ctx`) é estimado** por caracteres; não é a contagem do provedor.
10. **Projeto novo ganha `README.md`** com nome e resumo e a primeira mensagem do orquestrador (texto fixo, sem chamar modelo, como no front).
11. **`modelo` fixo de um agente da bancada é ignorado** na execução: o modelo vem do nível (`tier`) na configuração.

## O que ainda não existe

- Diagramas gerados pela IA (`benches[].diagrams` fica vazio; o front ainda mocka).
- Especialistas extras da bancada (verificador, revisor) e delegação: só o agente principal roda.
- Desfazer pela API (`restoreSnapshot` existe no núcleo, sem rota).
- Bancadas Front-end, Interface, Publicação, Esquemático, Firmware e Placa na biblioteca.
- O app ainda não chama esta API (é 100% mock); a ponte está proposta em docs/PONTE-DESKTOP.md.
