# API dos projetos (núcleo ↔ app)

O núcleo (`src/server/server.ts`, `npm run serve`) escuta só em `127.0.0.1` (porta `ARMES_PORT`, padrão 4317). As rotas antigas (`/api/info`, `/api/message`, `/events`, `/api/sessions`...) continuam iguais e servem a UI antiga; as rotas abaixo servem o app novo (`design/catalogo/components/app`), com o mesmo modelo de dados do `AppData` (CONTRATO.md), mas persistido e com agentes de verdade.

Código: `src/projects/store.ts` (tabelas), `src/projects/manager.ts` (regras e execução), `src/projects/files.ts` (árvore e leitura segura), `src/projects/diagrams.ts` (diagramas da IA). Testes: `test/projetos.test.ts`, `test/projetos-recursos.test.ts`, `test/projetos-board.test.ts` (quadro, `/asset` e importador do Armes).

## Configurações (modelos, skills, ferramentas, técnicas)

Tela: `#/settings/<aba>` do app (`design/catalogo/components/app/settings-view.js`). Código: `src/ajustes/` (config.json e regras), `src/tecnicas/` (registro e medições; formato em `docs/TECNICAS.md`). Testes: `test/config-registro.test.ts`.

- **Onde fica**: `<dados>/config.json` e `<dados>/tecnicas/`, com `<dados>` = `ARMES_DATA_DIR` ou a pasta do `ARMES_DB` (no desktop, `%APPDATA%\Armes`). Gravação atômica (arquivo temporário + rename). Arquivo corrompido ou com valor inválido não derruba o núcleo: o valor ruim é ignorado e vira um texto em `avisos`.
- **Padrão = comportamento de antes**: sem `config.json` (ou com tudo no padrão), modelos, ferramentas e skills são os da definição das bancadas e do `armes.config.yaml`.
- **Quando vale**: na próxima execução (bancada ou mensagem de chat). O que está rodando termina como começou.
- Todas as rotas exigem o token (seção abaixo), respondem JSON e erram com `{ "error": "<mensagem em português>" }`: **400** corpo ou valor inválido (campo desconhecido, modelo fora do catálogo, teto ≤ 0 ou > 10000), **403** remover skill que não é do usuário, **404** ferramenta, skill ou técnica desconhecida, **405** método errado, **409** skill com id repetido.

| Rota | Corpo | Resposta |
|---|---|---|
| `GET /api/settings` | | visão completa (abaixo) |
| `PUT /api/settings/models` | `{ niveis?: { heavy?, medium?, light? }, papeis?: { planejador?, implementador?, verificador?, pesquisador?, revisor?, orquestrador? }, conversa?: { chefe?: { modelo, esforco? }, segundoRevisor?: { ligado?, modelo?, esforco? } }, limites?: { projetoUsd?, execucaoUsd?, mensalUsd? } }`; valores são ids do `catalogo` (ou US$ nos limites); `null` volta ao padrão; o que não vier fica como está. `mensalUsd` vai de 1 a 10000; `null` volta a 30, porque o limite do mês não se desliga | visão completa |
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
    "papeis": { "planejador": { "nivel": "heavy", "escolhido": null, "atual": "…" }, "orquestrador": { "nivel": null, … } },
    "conversa": {   // chat simples; `atual: null` + `falta` = a pessoa precisa escolher um modelo
      "chefe": { "padrao": { "modelo": "…", "esforco": "high" }, "escolhido": null, "atual": {…}, "falta": null },
      "segundoRevisor": { "ligado": true, "padrao": {…}, "escolhido": null, "atual": {…}, "falta": null }   // só o Máximo usa
    }
  },
  "limites": { "projetoUsd": null, "execucaoUsd": null, "execucaoPadrao": 0.5, "mensalUsd": 30 },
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
- **Limite do mês**: `mensalUsd` (padrão US$ 30) soma tudo o que chama um modelo. Ver "Limite do mês" abaixo.
- **Modelo do Chefe**: sem modelo definido ou fora do catálogo, `POST .../messages` responde **409** com `codigo: "sem-modelo"`.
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
- `source`: `"chat"` (chefe do projeto) ou o id do agente da bancada que apresentou.
- Mesmo `kind` e `title` de um diagrama da IA que já existe naquela bancada = **atualização**: mesmo `id`, o evento chega de novo com os dados novos (o front troca o conteúdo da aba/peça em vez de criar outra).
- Na mesma resposta chegam também: `bench` (a bancada com o diagrama em `diagrams`) e `message` com `diagram: { id, benchId, projectId }` (o cartão "Ver diagrama"; `diagrams: [...]` quando a resposta apresenta mais de um). O texto da mensagem já vem **sem** o bloco do diagrama, e os `delta` ao vivo também nunca mostram o bloco.
- O diagrama fica em `benches[].diagrams` no `GET /api/projects/:id` (mesmos campos de `diagram`).

### Quadro no front e imagens da pasta do projeto

O app (`core-link.js`, `AppData.core.boards`) carrega o quadro com `GET .../board` antes de montar o whiteboard e grava com `PUT` depois de uma pausa curta (0,7 s sem mudar, no máximo 4 s seguidos), na hora ao sair do quadro, ao esconder a janela e ao fechar (`keepalive` quando o corpo cabe). Se o `GET` falhar, o quadro abre vazio com aviso e **nada** é gravado por cima. Fotos que apontam para a pasta do projeto ficam gravadas como `armes-asset:<id do projeto>/<caminho>`; na tela viram `…/api/projects/<id>/asset?path=…&token=…` e voltam ao formato estável ao gravar (o token muda a cada abertura do app). A CSP do app libera o núcleo em `img-src`. Imagens trazidas pela pessoa (arrastadas, coladas ou escolhidas) nascem como `blob:`; antes do `PUT` o app envia cada uma, uma vez, por `POST …/asset` (vai para `referencias/`) e grava o endereço estável; formato que o núcleo recusa (SVG) entra como data URL. Cada pasta do quadro tem `items` e `objs` (os desenhos feitos dentro dela, no mesmo formato dos do quadro).

## Regras gerais

- Corpo JSON (`content-type: application/json`, com `; charset=...` opcional; o tipo precisa ser **exatamente** esse, `application/jsonXX` dá 415), objeto, até 64 KB (senão 413). Mensagem do chat: até 20 mil caracteres.
- Erros: `{ "error": "mensagem em português" }` com 400 (entrada), 403 (caminho recusado, chave fora do processo local, Host inválido), 404, 405 (método), 409 (estado: arquivado, bancada rodando, pergunta já respondida, restauração em andamento, pasta do projeto ausente, teto de gasto), 413, 415, 500 (`erro interno`, sem detalhes).
- Alguns erros trazem também `codigo`, para a tela tratar à parte: `limite-mensal`, `sem-modelo`, `nivel-bloqueado`.
- `/api/*` que não existe: **404 JSON** `{ "error": "rota não encontrada" }` (nunca o HTML do app).
- Nenhuma resposta traz caminho absoluto da máquina: o projeto aparece pelo `slug` (a pasta é `<ARMES_PROJECTS_DIR>/<slug>`). As rotas antigas `GET /api/sessions` e `POST /api/sessions/:id/resume` trazem só `projectName` (o nome da pasta), não o caminho.
- **Host** (contra DNS rebinding): sem token, só `127.0.0.1:<porta>` e `localhost:<porta>` são aceitos (outro Host: 403). Com ou sem token, "mesma origem" só vale com Host válido.
- Origem aceita: a própria página, o Vite em dev e `armes://app` (app de desktop). Sem `Origin` (processo local) também.
- Banco ilegível na subida (corrompido, não é SQLite): a conferência é só leitura (não faz checkpoint do WAL); os arquivos originais vão intactos para `armes.db.corrompido-<ts>` (com `-wal`/`-shm`) e a subida recupera o arquivo principal mais as transações do WAL até a última que deixa o banco íntegro. Sem nada aproveitável, nasce um banco novo. O aviso sai em `GET /api/health` (`avisos`). Código: `src/core/banco.ts`.
- Processo que vê o `%APPDATA%` pela virtualização de um app empacotado do Windows (MSIX, ex.: o app do Claude rodando `scripts/launch.mjs` ou `npm run seed:armes`): o núcleo e o importador **recusam** o banco, porque as gravações iriam para a cópia privada do pacote e o `-wal` real seria aplicado no arquivo errado ("malformed database schema ... orphan index"). Abra o Armes fora desse app.

## Projetos

| Rota | O que faz |
|---|---|
| `GET /api/projects` | lista (sem os arquivados; `?archived=1` inclui). Cada item traz `ocupado` (chat simples, chat do chefe ou bancada trabalhando agora), que o ponto de "trabalhando" da barra lateral usa |
| `POST /api/projects` | `{ name, kind: "web"\|"mobile"\|"hardware", summary?, permissionMode?, modo?: "conversa"\|"bancadas", nivel? }` → 201 com o projeto inteiro. `modo: "conversa"` cria o chat simples (sem bancadas; padrão `bancadas`, ou `ARMES_MODO_PADRAO`). `nivel`: ver "Níveis" |
| `GET /api/projects/:id` | projeto inteiro (formato abaixo) |
| `PATCH /api/projects/:id` | `{ name?, summary?, permissionMode?, archived?: false }` (renomear não muda a pasta) |
| `DELETE /api/projects/:id` | arquiva (para o que estiver rodando; nada é apagado) → `{ ok, archived: true, project }` |
| `GET /api/projects/:id/tree` | `{ tree, truncated, count }` |
| `GET /api/projects/:id/file?path=src/x.ts` | `{ path, size, content, truncated }` (texto, até 256 KB) |
| `GET /api/projects/:id/asset?path=ref/a.png` | bytes da imagem da pasta do projeto (`content-type` da extensão, `nosniff`). Só png, jpg/jpeg, gif, webp, avif, bmp (SVG fica de fora: 415); até 20 MB (413); mesmas recusas de caminho de `/file` (absoluto, `..`, link simbólico/junção, arquivo com link físico (`nlink > 1`), `.git`/`.armes`/`node_modules` sem diferenciar maiúsculas nem ponto/espaço final (`.ARMES/x`, `sub/.Git./config`): 403; ausente: 404). Como `<img>` não manda cabeçalho, o token vai em `?token=` |
| `GET /api/projects/:id/board` | quadro (whiteboard) do projeto: `{ board, updatedAt, rev }`; `board: null` (rev 0) enquanto nada foi gravado. Arquivado também lê |
| `PUT /api/projects/:id/board` | `{ board }` com o JSON que o BoardApp serializa (`{ v: 1, n, pan: {x,y}, z, items[], folders[], objs[], ... }`) → `{ ok, updatedAt, rev }`; `{ board: null }` limpa. Confere só a forma de cima (versão, listas, vista, `id`/`kind`/`spec`/`x`/`y` dos itens); o resto é do front. Corpo até 5 MB (413). 400 forma inválida ou JSON quebrado; 415 sem `application/json`; 404 projeto; 409 arquivado. A gravação troca a linha inteira numa instrução do SQLite (tabela `project_boards`): nunca fica meio escrita. Sem evento SSE |
| `POST /api/projects/:id/messages` | `{ text, bench? }` → 202 `{ ok, queued?, position? }`; a resposta chega pelo SSE. `bench` = bancada aberta na tela (`getContext().benchId`): entra no contexto do chefe do projeto e recebe os diagramas do chat (404 se não existe). No chat simples (`modo: "conversa"`) aceita também `modelo` (id do catálogo de `GET /api/settings`, 400 fora dele) e `esforco` (`minimal`, `low`, `medium` ou `high`): valem para o agente principal desta mensagem em diante. Aceita ainda `nivel`, `soNesta` e `ultracode` (ver "Níveis"). A resposta traz `resposta: true` quando o texto respondeu uma pergunta aberta |
| `POST /api/projects/:id/decision` | `{ messageId?, bench?, answer, q? }` (ver Decisões). No chat simples aceita também `texto` e `marcados` (ver "Cartões do chat simples") |
| `POST /api/projects/:id/benches/:bid/start` | `{ task? }` → 202 `{ ok, bench, agent, snapshot? }`. A execução nova zera o progresso (etapas). 409: bancada rodando, restauração em andamento, teto de gasto, **pasta do projeto ausente** (sem caminho na mensagem) e **Parar/arquivar durante o snapshot de antes** (o início é desfeito: a bancada volta ao estado anterior e nenhuma sessão começa) |
| `POST /api/projects/:id/benches/:bid/restore` | `{ snapshotId }` (um dos `benches[].snapshots[].id` desta bancada) → 200 `{ ok, restored, removed, backup?, bench }`. Volta a **pasta inteira** do projeto para o snapshot; antes tira o snapshot `antes de restaurar: …` (`backup`; restaurar ele desfaz). 400 sem `snapshotId`; 404 projeto, bancada ou snapshot (de outra bancada também é 404); 409 projeto arquivado, bancada rodando/esperando, outra bancada ou o chat ocupado, ou outra restauração em andamento; 500 se o git falhar. Durante a restauração, `POST .../messages` e `.../start` dão 409. Depois dela: `files` de cada bancada = os que ainda existem no disco; a bancada restaurada volta a `idle` (se estava `done`), com o progresso zerado e `restaurado: { id, label, at }`. Links e junções da pasta nunca são seguidos: são removidos (só o link) e nada é gravado ou apagado do outro lado (docs/PERMISSOES.md) |
| `POST /api/projects/:id/stop` | para chat e bancadas do projeto → `{ ok, discarded }` |
| `GET /api/projects/:id/delegacoes` | chat simples (projeto com `modo: "conversa"`): árvore das delegações, uma raiz por mensagem do usuário com os especialistas embaixo (pedido, entrega, estado, modelo, reserva, custo, turnos, ferramentas, disparos) → `{ modo, arvore, agentes, historicoChars, estado? }` (`agentes`: `{ [id]: { nome, papel } }`, para mostrar quem é cada um). `?limite=` (padrão 200) |
| `POST /api/projects/:id/agentes/:agente/parar` | chat simples: para um especialista só; o principal e os outros seguem → `{ ok }`; 404 se ele não está rodando |
| `GET /api/projects/:id/events` | SSE do projeto (abaixo) |

Projeto (`GET /api/projects/:id`), mesmos campos do `AppData` mais alguns:

```json
{
  "id": "p-1a2b3c4d", "slug": "loja-da-ana", "name": "Loja da Ana", "kind": "web",
  "status": "draft|running|waiting|done|archived", "summary": "...", "createdAt": 1765200000000, "updatedAt": 1765200000000,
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
    "lastRun": { "id": "a1b2c3d4", "status": "done" },
    "semAlteracoes": true, "restaurado": { "id": "…", "label": "antes: bancada api", "at": 1765200000000 }
  }],
  "steps": [{ "n": "Escopo", "s": "done" }, { "n": "API", "s": "now", "b": "api" }, { "n": "Integração", "s": "todo" }, { "n": "Entrega", "s": "todo" }],
  "decisions": [{ "q": "Aprovar o plano antes de executar no projeto?", "a": "Aprovar" }],
  "tree": [{ "name": "src", "type": "dir", "children": [{ "name": "PLANO-api.md", "type": "file" }] }],
  "messages": [{ "id": "…", "from": "ai", "t": "…", "ts": 1765200000000, "ask": { "q": "…", "opts": ["…"], "picked": null, "kind": "menu" } }]
}
```

- `benches`: as do tipo (web: Front-end, Banco de dados, API; mobile: Interface, API, Publicação; hardware: Esquemático, Firmware, Placa). Todas têm definição na biblioteca `bancadas/` (`definida: true`, etapas da definição). A **Interface** do mobile usa a definição `front-end` (id da instância `interface`, nome "Interface"; mapeamento em `BANCADAS_DO_TIPO`, `src/projects/manager.ts`). Sem definição (biblioteca alterada) → `definida: false`, sem etapas, e iniciar responde 409; ao subir, instâncias de projetos antigos acompanham a biblioteca (ganham ou perdem a definição; as etapas só mudam se a bancada está parada).
- `status`: `archived` para projeto arquivado (o Parar já foi chamado: nunca aparece `running`/`waiting`).
- `benches[].semAlteracoes`: a última execução terminou `done` sem gravar nada (nenhum `write_file`/`edit_file` e a pasta igual ao snapshot de antes); `lastRun.reason` = "concluída sem alterações", os agentes ficam "Concluído sem alterações" e o chat ganha um aviso. `benches[].restaurado`: a pasta voltou para esse snapshot depois da última execução.
- `benches[].versao` e `steps` acompanham a definição quando a bancada está parada ou concluída (ex.: "aplicar a todos" no editor); bancada concluída continua com as etapas marcadas.
- O menu inicial ("Por onde você quer começar?") fecha (`picked: "—"`) no primeiro uso do chat ou quando uma bancada começa; não fica como pendência eterna.
- `steps` é derivado das bancadas (regra de `app-data.js` `stepsOf`): Escopo, uma por bancada, Integração, Entrega.
- `cost`: gasto **real** das sessões do núcleo (`runs` + conversa) de cada bancada que já rodou e do Chat.
- `ctx`: estimativa por caracteres (~4 por token, janela de 200 mil tokens); arquivos e ferramentas contam só a execução atual.
- `messages[].ask.kind`: `menu` (próximos passos: escolher envia o pedido ao chat), `approval` (aprovação do plano: Aprovar/Rejeitar), `permission` (ferramenta pedindo permissão: Permitir/Negar), `question`. `bench` diz a bancada; `pending: true` = alguém está parado esperando. No chat simples, `messages[].quem` (`{ nome, papel }`) diz qual especialista fala ou pede (sem ele, é o chefe) e `ask.quem` repete o nome. O chat simples tem ainda os cartões `limite`, `plano`, `mcp` e `ultracode` (ver "Cartões do chat simples").
- `createdAt`/`updatedAt` em ms (o front formata "há 3 dias").

## Decisões

`POST /api/projects/:id/decision` com `answer` (uma das `opts`):

1. `messageId`: responde aquela pergunta (409 se já respondida).
2. Só `bench`: a pergunta aberta daquela bancada; sem pergunta aberta, `bench` + `q` + `answer` só registra a decisão.
3. Nada: a última pergunta aberta do projeto.

Descoberta em fases (cartões `question` e `phase` de uma bancada com `fases`, docs/BANCADAS.md): `answer` pode ser uma lista (pergunta com `multipla`), `texto` leva a resposta livre (até 2000 caracteres, quando `livre`) e `anexos` os caminhos de imagens já enviadas para `referencias/` (quando `anexos`). Basta uma das três. A resposta vira decisão da bancada e começa o passo seguinte; o cartão guarda `picked`, `texto` e `anexados`. Imagem anexada: `POST /api/projects/:id/asset { nome, dados }` (base64, png/jpg/gif/webp pelo tipo real dos bytes, até 8 MB) → `201 { caminho: "referencias/<nome>" }`.

No chat simples as regras são outras: ver "Cartões do chat simples".

Efeito: `approval` → aprova/rejeita no núcleo; `permission` → libera/nega a ferramenta; `menu` → envia o pedido escolhido ao chat. Aprovação e permissão viram decisão (`{q, a}`) da bancada (ou do projeto, se veio do chat) e o chat ganha um "Anotado".

```bash
curl -s -X POST localhost:4317/api/projects/p-1a2b3c4d/decision -H 'content-type: application/json' -d '{"bench":"api","answer":"Permitir"}'
```

## Execução

- **Chat do projeto = chefe do projeto**: uma `Session` do núcleo por projeto (`projeto:<id>:chat`), criada sob demanda, com `project` = pasta do projeto, modo de permissão do projeto e o workflow `workflows/plan-and-build.yaml` (Planner lê a pasta, você aprova, Implementer grava com ferramentas). O roteador é o **chefe do projeto** (`src/projects/chefe.ts`: nome "Chefe do projeto <nome>", prompt próprio + instruções do projeto) e recebe nome, tipo, bancadas (com ids), bancada em foco, decisões, o **resumo de estado** e a instrução dos diagramas. Por compatibilidade, o agente interno e o `role` dos eventos continuam `commander`. O papel `chefe` continua recusado dentro de uma bancada (`o orquestrador (chefe) é do projeto, não de uma bancada`).
- **Bancada**: `POST .../benches/:bid/start` cria (sob demanda) a sessão `projeto:<id>:bancada:<bid>` com um workflow de um nó: o agente principal da definição, `system` = `promptDoAgente` (prompt + índice das skills do agente), ferramentas do papel e `writePaths` = `gravarEm`. O pedido traz o arquivo de plano (`<primeiro gravarEm de pasta>/PLANO-<bid>.md`), o projeto, as etapas, as decisões e o `task` opcional. Antes e depois: snapshot da pasta (`src/workbench/git-snapshot.ts`, repositório sombra em `.armes/snapshots.git`); `.armes/` entra no `.gitignore` do projeto.
- Resiliência: valem as do núcleo (checkpoint do grafo e do laço, fila offline). Ao subir, bancadas que estavam "rodando"/"esperando" voltam a parado (agentes "Parado: o app foi fechado", pendência limpa), perguntas de permissão/aprovação abertas fecham com `picked: "—"`, e as sessões de projeto com execução aberta são recriadas: o núcleo retoma (com checkpoint: pede confirmação e a bancada fica `waiting` com a aprovação de retomada) ou encerra como `interrupted` (`lastRun.status`, aviso no chat). O custo não é cobrado de novo: as execuções guardam o gasto até a queda e nada é refeito sem confirmação (teste em `test/projetos-recursos.test.ts`).
- Modo demo (sem chave) roda tudo de ponta a ponta com respostas simuladas.

## Excluir projeto

`POST /api/projects/:id/excluir { confirmar }` apaga de vez: para o que estiver rodando, apaga a pasta do projeto (com os snapshots em `.armes/`) e tudo dele no banco (bancadas, mensagens, eventos, quadro, artefatos, sessões e execuções). `confirmar` precisa ser o nome exato do projeto (400 se não for). A pasta só é apagada se estiver dentro da pasta dos projetos. Primeiro ela é renomeada para `.excluindo-<slug>-<ts>` (tudo ou nada): se algo a segura (arquivo aberto em outro programa), nada é apagado e a resposta é 409 com o motivo. Depois sai o banco e por fim a pasta renomeada, tirando antes o somente leitura dos arquivos (os objetos do git dos snapshots; o `rmSync` do Node do Electron 24.22 falha com EPERM neles no Windows). O que não sair na hora é apagado na próxima abertura do app. `DELETE /api/projects/:id` continua só arquivando. No app: "Excluir projeto…" nas configurações do projeto e "Excluir…" na lista de arquivados (Configurações > Geral), ambos pedindo o nome.

## Chefe do projeto inicia bancadas

O chefe orquestra: trabalho concreto que uma bancada cobre vai para ela, sem o usuário clicar em Iniciar. Como os diagramas, é um bloco na resposta (`src/projects/orquestracao.ts`, instrução `BANCADA_HELP` no contexto do chefe):

```text
```bancada
{"bench":"front-end","pedido":"Comece a descoberta pelas referências de design."}
```
```

- O bloco some da mensagem (e do texto ao vivo); o ProjectManager chama `startBench` com o `pedido` como `task`, uma bancada de cada vez (até 3 por resposta). Bancada desconhecida ou bloco inválido: a mensagem ganha `_(bancada não iniciada: motivo)_`; falha ao iniciar (rodando, esperando um cartão, limite de execuções): aviso do sistema no chat.
- O contexto do chefe mostra o estado de cada bancada; a com descoberta em fases que ainda não começou aparece como "descoberta em fases ainda não começou", e o chefe a inicia primeiro quando o pedido é construir, planejar ou desenhar o app.
- `TAREFA:` (o workflow Planner → Implementer do chat) fica só para o que nenhuma bancada cobre.
- **Segue sozinho**: quando uma bancada que o próprio chefe iniciou (`peloChefe` na instância; o botão Iniciar é do usuário e limpa a marca) termina (`done`; na descoberta em fases, quando todas as fases são aprovadas), o chefe recebe no chat dele um aviso automático (`Aviso do Armes: a bancada X (id x) terminou...`, `avisoDeFim`) e decide o próximo passo: inicia a próxima bancada com o bloco ou diz ao usuário que o projeto chegou ao fim. No chat o aviso aparece como nota do sistema ("X terminou. O chefe do projeto vai decidir o próximo passo."), não como fala do usuário. Execução parada, com erro ou interrompida não avisa. Até `MAX_AVISOS_SEGUIDOS` (6) avisos seguidos sem o usuário mandar mensagem ou responder um cartão; depois, uma nota pede que ele diga o que fazer.
- Projeto com bancada de descoberta: o cartão inicial tem "Começar pela descoberta do <bancada>" como primeira opção (`recomendada`); escolher manda o pedido ao chefe, que inicia a bancada.
- Modo demo: "inicie a bancada X" e pedidos de construir com descoberta pendente viram o bloco (`demoBancadaReply` em `src/core/demo.ts`).

## Chefe do projeto e chat global

Cada projeto tem o seu **chefe** (o chat do projeto); o **chat global** fica fora dos projetos e só conversa com os chefes. O chat global nunca grava na pasta de um projeto.

| Rota | O que faz |
|---|---|
| `GET /api/projects/:id/resumo` | resumo de estado derivado pelo núcleo, **sem modelo**: `{ projeto, chefe, etapas, bancadas[{ id, nome, estado, progresso, definida, agentesTrabalhando, pendente?, ultimaExecucao? }], decisoes, pendencias, custo, ultimasExecucoes, ocupado, atualizadoEm, texto }`. O `texto` entra no contexto do chefe. |
| `PATCH /api/projects/:id` | aceita `chefe: { instrucoes }` (até 4000 caracteres): instruções fixas do chefe. `GET /api/projects/:id` devolve `chefe: { nome, instrucoes? }`. |
| `GET /api/global` | `{ id, busy, messages, projetos: [{ id, nome, status, arquivado, chefe, bancadas, rodando, pendencias, custo }], custo }` (o cartão de estado do painel) |
| `GET /api/global/messages` (ou `/chat`) | mensagens do chat global |
| `POST /api/global/messages` (ou `/chat`) | `{ text }` → 202; a resposta chega pelo SSE. 409 se já está respondendo. |
| `POST /api/global/decision` | `{ messageId?, answer }`: responde a pergunta aberta (repasse: `Confirmar`/`Cancelar`; proposta global: `Aprovar`/`Recusar`; MCP: `Confirmar instalação do MCP`/`Recusar`, **só com `messageId`**: sem ele, 409) |
| `POST /api/global/stop` | interrompe a resposta em curso |
| `GET /api/global/events` | SSE (`Last-Event-ID` ou `?after=`): `message` (gravado, com `seq`), `state` `{ busy }` e `usage` `{ custo }`; todos com `scope: "global"` |

Sessão própria (id fixo `projeto:$global:chat`, mensagens guardadas sob o pseudo-projeto `$global`), só conversa, sem ferramentas de arquivo. Ferramentas, todas de leitura:

- `listar_projetos`: o cartão de cada projeto.
- `consultar_chefe(projeto, pergunta)`: responde a partir do resumo de estado do chefe daquele projeto (no modo demo, sem modelo nenhum).
- `consultar_custos`: custo por projeto e do próprio chat global.
- `repassar_ao_chefe(projeto, texto)`: **não repassa direto**: abre uma pergunta Confirmar/Cancelar. Só com Confirmar o texto vai ao chat daquele projeto como `Do chat global: <texto>` (o chefe sabe que veio de fora).
- `propor_*` do chat global: só escopo `global` (sem bancada, sem `propor_agente`) e a proposta fica sempre pendente.

No modo real, o modelo do chat global pede ferramentas em texto (`FERRAMENTA: nome {json}`, até 4 rodadas). O custo real entra em `GET /api/usage` numa parte `global` (somada ao total). O projeto se acha por id, slug ou nome, exato ou por **palavra inteira** (o projeto "App" não casa dentro de "aplicativo"); mais de um candidato → pede para escolher; nenhum → "projeto não encontrado".

```bash
curl -s localhost:4317/api/projects/p-1a2b3c4d/resumo
curl -s -X POST localhost:4317/api/global/messages -H 'content-type: application/json' -d '{"text":"Como estão os projetos?"}'
```

### Escolher e tirar bancadas

`POST /api/projects` aceita `benches`: lista de ids da biblioteca (`GET /api/bancadas`) que viram as bancadas do projeto novo. Omitido = as do tipo; `[]` = nenhuma por enquanto. 404 se o id não existe, 422 se não serve ao tipo.

`DELETE /api/projects/:id/benches/:bid` → 200 `{ ok, removed, project }`. Tira a bancada do projeto (a definição na biblioteca e os arquivos gravados ficam). 409 se a bancada está rodando ou esperando resposta, 404 se não é do projeto.

### Adicionar bancada a um projeto

`POST /api/projects/:id/benches` `{ id }` (id de uma definição da biblioteca, `GET /api/bancadas`) → 201 `{ ok, bench, project }`. 400 sem id, 404 se não existe na biblioteca, 422 se a definição não serve para o tipo do projeto (`tipos`), 409 se o projeto já tem essa bancada. O app tem o botão "Adicionar bancada" no Resumo.

## Chat simples: níveis, trabalhos, limite e MCP

Vale para projetos com `modo: "conversa"`. Código: `src/conversa/` (laço, níveis, trabalho, plano), `src/projects/conversa-projeto.ts` e `src/server/conversa-api.ts`.

### Níveis

Cinco: `baixo`, `medio` (padrão), `alto`, `extra`, `maximo`. As regras de cada um ficam em `src/conversa/niveis.ts`.

| Nível | Especialistas (no total / ao mesmo tempo) | Turnos | Minutos | O que o app exige | Muitos itens |
|---|---|---|---|---|---|
| `baixo` | 0 | 30 | 10 | testes do projeto | não |
| `medio` | 2 / 2, só leitura | 60 | 20 | testes do projeto | não |
| `alto` | 5 / 3 | 60 | 40 | testes e um revisor | sim |
| `extra` | 10 / 4 | 80 | 60 | contrato, provas, uso real das telas e revisor | sim |
| `maximo` | 24 / 5 | 120 | 120 | plano aprovado, marcos, dois revisores e uso real | sim |

- `PATCH /api/projects/:id/nivel` `{ nivel }` → o projeto inteiro. Vale a partir da próxima mensagem. 400 nome desconhecido; 409 projeto arquivado.
- `POST .../messages` aceita `nivel` (com `soNesta: true` não muda o nível do projeto) e `ultracode: true` ("muitos itens iguais", só leitura, a partir do Alto; abaixo dele sai um aviso no chat). `soNesta` e `ultracode` precisam ser booleanos.
- `PATCH /api/projects/:id/verificacao` continua valendo. Os nomes antigos viram: `economica` → `baixo`, `equilibrada` → `medio`, `forte` → `alto`.
- `GET /api/projects/:id` de um projeto `conversa` traz a mais: `nivel`, `niveis[]` (regras mais `disponivel` e `motivo?`), `especialistas[]` (`{ id, nome, papel, grupo, aPartirDe, quandoUsar, disponivel, motivo? }`), `podeCapturar`, `usoMes` e `conversa` (`{ ocupada, tarefas, agentes, desligados, processos, trabalho? }`).

### Trabalhos

Cada pedido que mexe no projeto vira um trabalho salvo no banco. Ele sobrevive a fechar o app.

| Rota | O que faz |
|---|---|
| `GET /api/projects/:id/trabalhos/:tid` | o trabalho salvo, sem o contexto do laço: `{ id, nivel, estado, etapa, motivo?, limite?, cartao?, contadores, contrato?, plano?, andamento?, revisoes, ultracode?, recibo?, … }`. 404 se não existe |
| `POST /api/projects/:id/trabalhos/:tid/acao` | `{ acao, texto? }` → `{ ok }`. 400 ação desconhecida; 409 se ela não vale agora, se o projeto não é `conversa` ou se há restauração em andamento; 413 `texto` acima de 20000 caracteres |

- `estado`: `rodando`, `esperando_resposta`, `esperando_limite`, `esperando_plano`, `parado`, `concluido`, `nao_concluido`.
- `etapa`: `fazer`, `entender`, `planejar`, `criticar`, `aprovar`, `desenhar`, `construir`, `conferir`, `corrigir`, `entregar`.
- `acao`: `continuar`, `entregar`, `parar`, `simplificar`, `subir-nivel`, `revisar-diff`, `mudar-contrato` (com `texto`). `entregar`, `parar` e `simplificar` não chamam modelo. As outras exigem chave (409) e podem ser recusadas pelo limite.
- `GET .../delegacoes` e `POST .../agentes/:agente/parar` estão na tabela de "Projetos".

### Mensagens do chat simples

Além dos campos comuns, podem trazer: `nivel`, `soNesta`, `trabalho` (id), `recibo`, `contrato` e `acoes: [{ acao, rotulo, precisaDeSaldo? }]` (os botões; o clique vai para `.../acao`).

`recibo`: `{ trabalho, nivel, estado: "concluido"|"nao_concluido"|"parado", motivo?, agentes: [{ agente, nome, modelo, custoUsd, turnos }], custoUsd, tempoAtivoMs, arquivos, itens: [{ texto, situacao, detalhe? }], simulado? }`. `situacao`: `conferido por comando`, `conferido na tela`, `revisado`, `não conferido`, `não revisado`, `não concluído`, `já falhava antes`.

`contrato`: `{ versao, itens: [{ id, comportamento, prova, marco?, situacao?, detalhe? }], fora, equipe }` (Extra e Máximo).

### Cartões do chat simples

Respondidos por `POST .../decision` `{ messageId, answer, texto?, marcados? }`. `answer` precisa ser uma das `opts`. `marcados` é uma lista de ids.

| `ask.kind` | Campo em `ask` | `opts` | Observações |
|---|---|---|---|
| `question` | | as do cartão | com `livre`, aceita `texto` |
| `permission` | | `Permitir`, `Negar`; para os comandos que conferem: `Sempre neste projeto`, `Só desta vez`, `Não` | rede e instalação perguntam em todo modo |
| `limite` | `limite: { qual, uso, subirPara? }` | os rótulos dos botões (`Continuar`, `Entregar como está`, `Parar`…) | `qual`: `turnos`, `tempo`, `correcoes`, `delegacoes`, `mes` |
| `plano` | `plano` (resumo, contrato, até 3 marcos, partes, equipe, estimativa, crítica) | `Aprovar`, `Pedir mudança`, `Parar` | `marcados` = especialistas que entram; sem ele, os que o plano já marcava. A mudança vai em `texto`. 409 se o plano é de uma versão antiga; 400 para id fora do plano |
| `mcp` | `mcp: { servidor, nome, motivo, comando, origem, ferramentas: [{ nome, descricao, soLeitura, nova? }] }` | `Ligar`, `Não ligar` | `Ligar` exige `marcados` (as ferramentas liberadas). 409 se o que o servidor roda mudou |
| `ultracode` | `ultracode: { total, feitos, falharam, custoPiloto, projecaoUsd, proximos }` | `Continuar`, `Parar` | cada ok libera 25 agentes; a lista tem até 50 itens; `projecaoUsd` é o que falta |

### Limite do mês

Uma conta só para o app inteiro. O padrão é US$ 30, em Configurações. No modo demo o gasto é simulado e fica numa conta à parte.

- `GET /api/usage/mes` → `{ mes: "2026-12", limiteUsd, gastoUsd, reservadoUsd, restanteUsd, reiniciaEm, aviso80, atingido, simulado }`.
- Aos 80% e no fim do limite, um aviso entra no chat.
- Sem saldo, o que começaria um gasto novo responde **409** com `codigo: "limite-mensal"`. Trabalho no meio para e espera.
- Cada agente reserva um valor antes de começar, para dois em paralelo não passarem juntos pela mesma folga.

### Servidores MCP do catálogo

Catálogo: `agentes/mcp/catalogo.yaml` (e o do usuário). Nada liga sem o ok.

| Rota | O que faz |
|---|---|
| `GET /api/projects/:id/mcp` | `{ servidores: [...] }` com a situação de cada um |
| `POST /api/projects/:id/mcp/:servidor` | `{ acao: "pedir" }` abre o cartão no chat e devolve `{ ok, messageId }`; `{ acao: "desligar" }` encerra e esquece a aprovação → `{ ok, servidores }`. 404 servidor desconhecido; 409 no modo planejar ou se já está ligado |

Ferramenta de fora que só lê roda direto. A que altera pede permissão a cada uso, menos no modo autônomo. Antes do contrato (Extra) e antes do ok do plano (Máximo), a que altera é recusada.

Servidores cadastrados em Configurações, fora do catálogo, aparecem no chat simples como `mcp__cfg_<id>`. Não há lista conferida do que só lê, então toda chamada conta como alteração: pede permissão a cada uso (menos no modo autônomo), não roda no modo planejar, respeita contrato e plano, e não vai para quem só lê. Nas bancadas seguem como antes.

### Captura de tela

`capturar_tela` é ferramenta dos agentes, não rota; só existe no app de desktop. Além de `url`, `tamanho`, `pagina_inteira` e `passos`, aceita `tema` (`claro` ou `escuro`; sem ele, o da máquina; vale para app que segue o sistema). Os passos `voltar` e `recarregar` agem no navegador e não pedem alvo; sem página anterior, `voltar` falha com "não há página anterior".

## SSE do projeto

`GET /api/projects/:id/events` (aceita `Last-Event-ID` ou `?after=`). Eventos gravados levam `seq` (`id:` no fio) e `project`:

| `type` | Conteúdo |
|---|---|
| `project` | `info`: resumo do projeto (status, custo total, contexto, bancadas) quando o estado muda |
| `message` | `message`: mensagem nova ou atualizada (upsert por `id`) |
| `bench` | `bench`: bancada atualizada (estado, agentes, arquivos, pendência, snapshots) |
| `usage` | `cost`, `ctx`, `ctxParts` quando o custo muda |
| `tool` | `bench?`, `name`, `status`, `path?`, `cmd?`, `out?` (última linha da falha), `ms` (ferramenta terminou). No chat simples, de um especialista: `bench: "conversa"`, `agent`, `quem` (nome) |
| `narration` | chat simples: `text`, a frase dita antes das ferramentas; de um especialista, com `agent` e `quem` |
| `equipe` | chat simples: `ocupada`, `tarefas[{ t, done, now }]`, `agentes[]` e o `trabalho` em andamento |
| `trabalho` | chat simples: `id`, `nivel`, `etapa`, `estado`, `custoUsd`, `turnos`, `tempoAtivoMs`, `contrato?`, `andamento?: { marco, prontas }`, `ultracode?`, `simplificar?` |
| `uso-mes` | os campos de `GET /api/usage/mes` (no máximo um por segundo; também no SSE do global) |
| `mcp` | `servidores[]`: a situação mudou |
| `delta` | ao vivo, sem `seq`: `bench?`, `target` (`message`\|`agent`), `id`, `text` (`start: true` abre uma resposta); nunca traz o bloco do diagrama. No chat simples, a resposta do chefe chega assim, com `target: "message"` e o mesmo `id` da mensagem final; `cancel: true` manda tirar da tela o texto daquele `id` (era só uma frase antes de uma ferramenta, ou uma conferência recusou a resposta) |
| `diagram` | `projectId`, `benchId`, `diagram` (contrato no topo deste arquivo) |
| `artefato` | `projectId`, `benchId?`, `artefato` (resumo: `id`, `titulo`, `versao`, `origem`, `tamanho`, `avisos?`...); também no SSE do global (`projectId: "$global"`). Ver "Artefatos HTML" abaixo |

## Artefatos HTML

Páginas que os agentes apresentam (painel, tabela, gráfico), isoladas e sem rede no app. Desenho completo, segurança e limites: `docs/ARTEFATOS.md`. Código: `src/projects/artefatos.ts`, `src/server/artefatos-api.ts`. As mesmas rotas existem em `/api/projects/:id/artefatos…` e em `/api/global/artefatos…`:

| Rota | Resposta |
|---|---|
| `GET …/artefatos` | `{ artefatos: [...] }` (resumos, mais recente primeiro) |
| `POST /api/projects/:id/artefatos` | `{ caminho }` (`artefatos/<pasta>/<arquivo>.html` da pasta do projeto) → o artefato: `{ id, projectId, titulo, versao, origem, tamanho, avisos?... }`. Conteúdo igual ao da versão atual devolve o que já existe, sem versão nova nem evento. Id: o da pasta para `index.html`, `<pasta>-<arquivo>` para os outros. Título: o `<title>`, ou o nome do arquivo. Erros: 400 (caminho ou id inválido), 403 (fora de `artefatos/<pasta>/`, `..`, absoluto, link), 404, 409 (projeto arquivado ou 50 artefatos), 413 (mais de 2 MB, ou mais de 3 s para empacotar), 415 (não é .html). Só em projeto: em `/api/global`, 405. Recurso `artefato-arquivo` em `GET /api/versao` |
| `GET …/artefatos/:aid` | o resumo + `versoes: [{ versao, criadoEm, tamanho, restauradaDe? }]` |
| `GET …/artefatos/:aid/conteudo[?v=n]` | `text/html` com `content-security-policy` (CSP do artefato + `sandbox allow-scripts`), `nosniff`, `no-referrer`, `no-store`, `x-armes-artefato-versao` |
| `POST …/artefatos/:aid/restaurar` | `{ versao }` → `{ artefato }` (versão nova com aquele conteúdo; 409 se já é a atual, 404 se não existe) |
| `GET …/artefatos/:aid/exportar[?v=n]` | o HTML como anexo (`<id>-v<n>.html`) |

- `GET /api/projects/:id` traz `artefatos` (resumos). Mensagens com artefato trazem `artefato: { id, projectId, titulo, versao, benchId?, chars? }`.
- Como chegam: a pessoa clica no caminho do arquivo no chat (`POST …/artefatos`), ferramenta `apresentar_artefato(caminho, titulo)` nas bancadas que gravam (arquivo em `artefatos/<id>/index.html`), ou bloco ` ```artefato Título ` na resposta do chefe e do chat global. O bloco sai do texto e nunca aparece nos `delta`.
- No app de desktop, o WebRTC é tirado dos quadros dos artefatos, porque a CSP não o cobre: o preload apaga o construtor
  (`desktop/src/preload.cjs`) e o cabeçalho `Connection-Allowlist` barra a conexão (`desktop/src/artefatos.cjs`).
- Erros: 400 (caminho ou HTML inválido), 404, 405, 409 (limite de 50 por projeto, projeto arquivado, restaurar a atual), 413 (acima de 2 MB depois de embutir CSS/JS/imagens/bibliotecas).

## Biblioteca, uso, saúde e chave

| Rota | O que faz |
|---|---|
| `GET /api/bancadas` | `{ bancadas: [{ id, nome, nomeCurto, icone, descricao, versao, origem, sobrepoe?, tecnicas?, projetos, tipos, etapas, skills?, agentes: [{ id, papel, principal, tier, modelo?, ferramentas, gravarEm?, skills? }] }], issues }` |
| `GET /api/usage/mes` | o limite do mês (ver "Limite do mês") |
| `GET /api/usage` | `{ total, nucleo, global, projects: [{ id, name, archived, total, parts }] }` (`nucleo` = sessão principal, fora dos projetos; `global` = chat global, só custo real) |
| `GET /api/health` | `{ ok, protocol, mode: "demo"\|"live", hasKey, semChave, projects, avisos? }` (nunca a chave). `hasKey` = há uma chave que o modelo de fato usa: a enviada pelo app ou, **sem** token e fora do demo, a do ambiente. Com token (app de desktop), chaves de provedor herdadas do ambiente (`OPENROUTER_API_KEY`, `*_API_KEY`...) são ignoradas: a chave só vem pelo POST, e "remover a chave" desliga de fato o modo real. `avisos`: ex. banco corrompido guardado na subida |
| `POST /api/config/key` | `{ key: "sk-or-..." }` só de 127.0.0.1 e **sem** `Origin` (processo principal do app); guarda só em memória → `{ ok, mode, hasKey }` |
| `DELETE /api/config/key` | mesma regra; esquece a chave (a pessoa removeu do cofre) → `{ ok, mode, hasKey: false }` |

A chave também pode vir de `startServer({ openrouterKey })` ou `ARMES_OPENROUTER_KEY`. Ela vai para o `Llm` como ambiente próprio (`OPENROUTER_API_KEY`), não para o `process.env`, e nunca é registrada. Sessões de projeto livres passam a usar a chave na próxima mensagem; as ocupadas, quando terminarem. A sessão principal (UI antiga) também troca sem reiniciar (`Session.setLlm`): livre, na hora; ocupada, quando o trabalho atual terminar (uma execução nunca mistura dois provedores). Ponte com o app: docs/PONTE-DESKTOP.md.

## Configuração

| Variável / opção | Padrão |
|---|---|
| `ARMES_PROJECTS_DIR` / `projectsDir` | `.armes/projetos` |
| `ARMES_BANCADAS_DIR` / `bancadasDir` | `bancadas/` (embutidas, somente leitura) |
| bancadas do usuário | `<dados>/bancadas` (editor; sobrepõem as embutidas de mesmo id) |
| propostas dos agentes | `<dados>/propostas.json` |
| `ARMES_PROJECT_WORKFLOW` / `projectWorkflow` | `workflows/plan-and-build.yaml` |
| `ARMES_OPENROUTER_KEY` / `openrouterKey` | sem chave (modo demo, a não ser que `OPENROUTER_API_KEY` exista) |
| `ARMES_DB` / `dbPath` | `.armes/armes.db` (núcleo e projetos no mesmo arquivo) |
| `ARMES_CORE_TOKEN` / `coreToken` | sem token (nenhuma rota exige; ver "Token local") |

## Configurar a bancada (editor, comandos, propostas, teste)

Código: `src/projects/bancada-config.ts` (`ProjectManager.config`), rotas em `src/server/bancadas-api.ts`, front em `design/catalogo/components/app/bench-config.js` (aba **Configurar** de cada bancada e Configurações > **Bancadas**). Erros seguem o formato `{ error }`; 409 de projetos afetados traz `projetosAfetados` e `projetos`, 400 de bancada inválida traz `issues`.

| Rota | O que faz |
|---|---|
| `GET /api/bancadas/:id` | `{ id, origem: "embutida"\|"usuario", sobrepoe, versao, bancada (YAML estruturado), yaml (texto), projetosAfetados, projetos }` |
| `POST /api/bancadas` | `{ id, nome, de? }`: nova em branco (um agente principal) ou cópia de `de` (duplicar) → 201; id repetido → 409 |
| `PUT /api/bancadas/:id` | `{ bancada, aplicar?: "todos"\|"nova-versao" }`. Validada pelo carregador (o mesmo da biblioteca), gravada de forma atômica em `<dados>/bancadas/<id>/bancada.yaml` e recarregada (sessões ociosas se refazem). Usada por N projetos e sem `aplicar` → 409 com `projetosAfetados`. `nova-versao` sobe `versao`, arquiva a atual em `<dados>/bancadas/<id>/versoes/<n>/` e prende nela as instâncias que já rodaram (`versaoFixa`) |
| `GET /api/projects/:id/benches/:bid/config` | tudo da aba: `bench`, `definicao` (como o GET acima), `catalogo`, `papeis`, `ferramentas`, `skills` (com os agentes desta bancada), `tecnicas` (comando, mcp, verificador, perfil-agente, tool-perfil: `ativa`, `ligada`, `vale`, `dados`), `faltando`, `propostas`, `ultimoTeste` |
| `POST /api/projects/:id/benches/:bid/comandos/:cid` | roda um comando ligado e ativo (o clique é a aprovação; auditado como humano) → `{ ok, exit, saida, truncada, tempoEsgotado, ms }` |
| `POST /api/projects/:id/benches/:bid/testar` | `{ task? }`: "Testar esta bancada" → `{ ok, status, custo, ms, arquivos, resultado, snapshot, tarefa }`; um teste por bancada por vez (409); 409 também com o teto de gasto do projeto atingido (o valor sai com a precisão certa: `US$ 0.001`, não `US$ 0.00`) e com a pasta do projeto ausente |
| `GET /api/projects/:id/propostas` | `{ propostas }` (pendentes primeiro) |
| `PATCH /api/projects/:id/propostas/:prid` | `{ dados }`: edita uma pendente (mesma validação da proposta) |
| `POST /api/projects/:id/propostas/:prid/aprovar` | `{ dados?, confirmar? }`: MCP exige `confirmar: true` (400 sem ele). Pelo cartão do chat, o MCP tem a opção própria **“Confirmar instalação do MCP”** (no lugar de “Aprovar”) e o cartão mostra programa, argumentos, ambiente e ferramentas; `POST .../decision` (projeto ou global) **sem `messageId`** nunca instala MCP (409) |
| `POST /api/projects/:id/propostas/:prid/recusar` | `{ motivo? }` |

**Embutida × sua**: as bancadas do repositório (`bancadas/`) são somente leitura. Salvar uma (ou ligar uma técnica nela) grava a cópia do usuário com o mesmo id em `<dados>/bancadas`, que passa a valer no lugar dela (`sobrepoe: true`); apagar a pasta da cópia volta à do Armes. `skills.dir` relativo de uma cópia resolve na biblioteca embutida.

**Comandos** (`tipo: comando`, docs/TECNICAS.md): o Armes roda, não o modelo. O agente principal recebe a ferramenta `rodar_comando({ id })` (só os comandos ligados e ativos da bancada). Permissão: modo planejar nega; `permissao: livre` ou modo autônomo rodam; nos outros casos o pedido vira pergunta de permissão no chat ("Permitir tool: …"). Sem shell, `cwd` dentro do projeto, ambiente sem variáveis com cara de chave, tempo limite com término da árvore de processos, saída cortada (16 000 caracteres, começo e fim) e uma linha `rodar_comando` na auditoria por execução. No Windows, `.cmd`/`.bat` (ex.: `npm`) não rodam sem shell: use `node <script>` ou o executável.

**Propostas**: o chat do projeto e o agente principal de cada bancada têm `propor_skill`, `propor_agente`, `propor_comando` e `propor_mcp`. Cada uma grava uma proposta `pendente` em `<dados>/propostas.json` (fora do registro: pendente nunca vale), com autoria "proposto pelo agente", escopo `bancada`\|`projeto`\|`global` (padrão: o menor, onde a conversa acontece) e um cartão Aprovar/Editar/Recusar no chat (`ask.kind: "proposal"`, `ref` = id da proposta; "Editar" deixa o cartão aberto e devolve `{ editar, bench }`, o app abre a aba Configurar). Aprovar: skill passa pelo sanitizador; agente passa pelo validador da bancada (nunca principal, nunca `chefe`, `gravarEm` só dentro do que o principal já grava ou `.scratch/**`) e entra na definição; comando é gravado ativo; MCP é gravado **desligado** (ligar é outro passo: `PATCH /api/tecnicas/:id { ativa: true }` ou "Ligar no Armes" na aba). O cartão da skill mostra o conteúdo inteiro antes de aprovar.

**Escopo** (onde a aprovação vale):
- `projeto`: vale **só naquele projeto**. A skill/o comando/o MCP vai para o registro do projeto (`projects.extras`), nunca para a definição da bancada, que é compartilhada; outro projeto com a mesma definição não recebe. Na aba Configurar a técnica aparece com `soNesteProjeto: true`.
- `bancada`: edita a **definição** (vale para todo projeto que a usa). O cartão diz “definição X, usada por N projetos; aprovar grava a versão V+1” e a aprovação sobe a versão como o editor (`aplicar: "nova-versao"`: arquiva a atual e prende nela as bancadas em andamento). O agente proposto é sempre deste escopo.
- `global`: só quando pedido explicitamente (o chat global só propõe global): skill em todas as bancadas; comando/MCP gravado sem ligar em nenhuma.

**MCP**: só servidores stdio locais e sem segredos. `env` com nome ou valor com cara de chave, qualquer `segredos` e, em comando e MCP, argumento com segredo (`://usuario:senha@`, `Bearer ...`, `ghp_...`, `sk-...`, JWT `eyJ...`, `--token=...`/`--api-key x`) são recusados com mensagem clara: o cofre do app guarda só a chave do OpenRouter, então não há onde guardar chaves de MCP (lacuna conhecida). Aprovado e ligado, o agente principal recebe `mcp_<id>({ ferramenta, argumentos })`, que sobe o servidor na pasta do projeto, com ambiente mínimo, e só chama as ferramentas liberadas (`StdioMcpRunner`, `src/tecnicas/mcp.ts`, atrás da interface `McpRunner`). Modo planejar nega.

**Testar esta bancada**: copia a pasta do projeto (sem `node_modules`, `.git`, `.armes`, e sem seguir nem copiar links simbólicos e junções: um link para fora não vira 500 nem traz conteúdo de fora) para uma pasta temporária, tira snapshot dela, roda o agente principal lá com o ajuste atual (sessão `projeto:<id>:teste:<bid>`, pedidos de permissão negados na hora, sem `propor_*`) e apaga a cópia. O projeto não muda; o custo entra como "Teste: <bancada>" no custo do projeto.

**Técnicas por bancada**: `tecnicas: [ids]` na definição liga comando, MCP, verificador, perfil de agente e perfil de ferramentas àquela bancada. Perfil de agente e de ferramentas: o ligado na bancada; sem nenhum ligado, o primeiro ativo do registro (padrão global, hoje `perfil-v17`). O perfil muda turnos, corte de saída, verificação antes de parar, prefixo estável e ferramentas ricas do agente principal; o perfil de ferramentas restringe as ferramentas e troca as descrições. Verificador: só o ligado; `comando` vira o `check` do nó (rodado pelo núcleo ao fim, com `maxTentativas`) e `regra` entra no `system`. `fluxo` continua só registrado e medido (a bancada é um nó só; trocar o grafo por bancada fica para depois). `defaultReasoning` do perfil é ignorado.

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
11. **`modelo` fixo de um agente da bancada vale** quando está no catálogo de modelos (Configurações > Modelos); fora do catálogo, o modelo vem do nível (`tier`). Mudou com a aba Configurar (antes era sempre ignorado).
12. **Interface do mobile = definição Front-end** (uma definição para telas web e de celular; o prompt cobre os dois). Se um dia as telas de celular precisarem de outra skill ou outro `gravarEm`, basta criar `bancadas/interface/` e trocar o terceiro campo em `BANCADAS_DO_TIPO`; as instâncias acompanham ao subir.
13. **Diagrama repetido atualiza**: mesmo `kind` e `title` na mesma bancada mantém o `id` (o mock do front reabria o existente).
14. **Restaurar vale para a pasta inteira** (o snapshot é da pasta do projeto, não da bancada), por isso recusa com qualquer trabalho rodando no projeto.

## Diagramas (como a IA apresenta)

O agente apresenta um diagrama escrevendo, na resposta, um bloco cercado com a linguagem `diagrama` e um JSON `{ title, kind, data, bench? }` dentro (instrução `DIAGRAM_HELP` em `src/projects/diagrams.ts`, dada ao chefe do projeto no contexto e aos agentes das bancadas no `system`):

```text
```diagrama
{"title":"Arquitetura","kind":"architecture","data":{"nodes":[{"id":"web","type":"client","label":"Front-end"},{"id":"api","type":"api","label":"API"}],"edges":[{"from":"web","to":"api"}]}}
```
```

Bloco e não ferramenta: o chefe do projeto não tem ferramentas, o mesmo formato serve ao laço com ferramentas das bancadas e ao modo demo, e o perfil de ferramentas do núcleo não muda.

- **Chat**: o bloco sai da resposta do chefe do projeto; o diagrama vai para `bench` do bloco, senão a bancada em foco (`POST messages` com `bench`), senão a que está rodando, senão a primeira.
- **Bancada**: o bloco sai da saída final do agente; o diagrama fica na bancada dele e o chat ganha uma mensagem da bancada com o cartão.
- **Inválido** (tipo fora da lista, `nodes` vazio ou acima de 60, aresta para nó inexistente, id repetido, mais de 32 KB, JSON quebrado, bloco sem fechamento, bancada desconhecida, mais de 3 por resposta): não vira diagrama; a mensagem ganha `_(diagrama recusado: motivo)_` (bancada: aviso do sistema no chat).
- **Custo e contexto**: o custo é o real da chamada que escreveu o bloco (já na parte Chat ou na da bancada; nada estimado à parte). O JSON dos diagramas apresentados pelas últimas 40 mensagens entra em `ctxParts.conversa`.
- Até 20 diagramas por bancada (os mais antigos saem).
- **Fluxo de telas** (`kind: "flow"`): `data.device` = `phone`, `browser` (barra com a rota do `sub`) ou `desktop`; sem ele, o app usa o tipo do projeto (web → navegador). Nós com `shape` = `start`/`end` (pílula), `process`, `decision` (losango), `io` (entrada/saída) ou `screen` (padrão) e `desc` (tooltip ao passar o mouse, até 300 caracteres). Telas: `screen.blocks` (`k` também `input`, `nav`, `image`; cada bloco com `id` e `desc`), `screen.overlay` (`popup`, `snackbar`, `sheet`, `toast`: elemento por cima da tela apagada) e `screen.ghost` (tela prevista, tracejada). Ligações: `answer` `sim`/`nao` (selo ✓/✕), `gesture`, `fromHot` (bloco de origem, com contorno tracejado), `main` e `desc`. Valor fora da lista recusa o diagrama com a mensagem do campo.
- **Modo demo**: no chat de um projeto, pedido com "arquitetura"/"estrutura"/"camadas" (architecture), "fluxo"/"jornada" (flow) ou "plano"/"grafo" (graph), sem verbo de construir (implementar, criar, escrever...), recebe um diagrama montado com as bancadas do projeto, como o mock do front fazia. As três opções do menu inicial ("Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução") caem aqui. Para abrir o workflow no demo, peça algo concreto ("Implemente a página inicial").

## O que mudou com os níveis

- Entraram: `PATCH .../nivel`, `GET .../trabalhos/:tid`, `POST .../trabalhos/:tid/acao`, `GET /api/usage/mes`, `GET` e `POST .../mcp`, os eventos `trabalho`, `uso-mes` e `mcp`, os cartões `limite`, `plano`, `mcp` e `ultracode`, `conversa` e `limites.mensalUsd` nas Configurações, o `codigo` nos erros e os recursos `niveis` e `artefato-arquivo` em `GET /api/versao`.
- Mudaram: os limites do chat simples vêm do nível (antes eram 8 delegações e US$ 3 por pedido). Não há teto em dólar por tarefa; há o limite do mês e o teto por projeto, para quem o definiu. Comando de rede ou de instalação passou a pedir permissão no chat simples.
- Saiu: nenhuma rota. O fluxo de bancadas segue como estava.
- O que não foi conferido: [NAO-CONFERIDO.md](NAO-CONFERIDO.md).

## O que ainda não existe

- No fluxo de bancadas, especialistas extras da bancada (verificador, revisor) e delegação: só o agente principal roda (os outros agentes das definições já estão descritos para quando houver).
- Marcação de etapa por etapa durante a execução (todas ficam feitas ao concluir).
- A seleção do whiteboard (`board-selection`) ainda não vai ao núcleo: só a bancada em foco (`bench`) entra no contexto.
- O app chama esta API quando roda no Electron (ponte aplicada, ver docs/PONTE-DESKTOP.md). Não há mais dados de exemplo no front: sem o núcleo, a página mostra só o aviso de ligação ("Tentar de novo"); o Rascunho continua abrindo.
- O item "Arquivo" do whiteboard guarda só o nome e o tamanho: o conteúdo do arquivo não é copiado nem abre pelo quadro.
