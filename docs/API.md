# API dos projetos (núcleo ↔ app)

O núcleo (`src/server/server.ts`, `npm run serve`) escuta só em `127.0.0.1` (porta `ARMES_PORT`, padrão 4317). As rotas servem o app (`design/catalogo/components/app`), com o mesmo modelo de dados do `AppData` (CONTRATO.md). As rotas das bancadas, das técnicas e da interface antiga saíram em 26/12/2026 e respondem 404.

Código: `src/projects/store.ts` (tabelas), `src/projects/manager.ts` (regras), `src/projects/conversa-projeto.ts` (liga o projeto ao chat), `src/projects/files.ts` (árvore e leitura segura). Testes: `test/projetos.test.ts`, `test/projetos-board.test.ts` (quadro e `/asset`).

## Configurações (modelos, limites e skills)

Tela: um modal por cima da tela aberta, no endereço `#/settings/<página>` (menu e páginas simples em `design/catalogo/components/app/app.js`; Modelos e Skills em `settings-view.js`). Código: `src/ajustes/`. Testes: `test/ajustes.test.ts`.

- **Onde fica**: `<dados>/config.json` e `<dados>/agentes/skills/`, com `<dados>` = `ARMES_DATA_DIR` ou a pasta do `ARMES_DB` (no desktop, `%APPDATA%\Armes`). Gravação atômica (arquivo temporário + rename). Arquivo corrompido ou com valor inválido não derruba o núcleo: o valor ruim é ignorado e vira um texto em `avisos`.
- **Quando vale**: na próxima mensagem. O que está rodando termina como começou.
- Erros: **400** corpo ou valor inválido (campo desconhecido, modelo fora do catálogo, limite ≤ 0 ou > 10000), **403** remover skill que não é do usuário, **404** skill desconhecida, **405** método errado, **409** skill com id repetido.

| Rota | Corpo | Resposta |
|---|---|---|
| `GET /api/settings` | | visão completa (abaixo) |
| `PUT /api/settings/models` | `{ niveis?: { heavy?, medium?, light? }, conversa?: { chefe?: { modelo, esforco? }, segundoRevisor?: { ligado?, modelo?, esforco? } }, limites?: { projetoUsd?, mensalUsd? } }`; valores são ids do `catalogo` (ou US$ nos limites); `null` volta ao padrão; o que não vier fica como está. `mensalUsd` vai de 1 a 10000; `null` volta a 30, porque o limite do mês não se desliga | visão completa |
| `POST /api/settings/skills` | `{ nome, descricao, conteudo, id? }` (id gerado do nome se faltar) | **201** a skill |
| `DELETE /api/settings/skills/:id` | | `{ ok: true, removed }` (só `origem: "usuario"`) |

```jsonc
{
  "modelos": {
    "provedor": "openrouter", "asOf": "2026-12-03",
    "catalogo": [{ "id": "anthropic/claude-opus-5.5", "nome": "Claude Opus 5.5", "entrada": 4, "saida": 20, "nivelSugerido": "heavy" }],  // US$ por 1M tokens
    "niveis": { "heavy": { "padrao": "…", "escolhido": null, "atual": "…" }, "medium": {…}, "light": {…} },
    "conversa": {   // `atual: null` + `falta` = a pessoa precisa escolher um modelo
      "chefe": { "padrao": { "modelo": "…", "esforco": "high" }, "escolhido": null, "atual": {…}, "falta": null },
      "segundoRevisor": { "ligado": true, "padrao": {…}, "escolhido": null, "atual": {…}, "falta": null }   // só o Máximo usa
    }
  },
  "limites": { "projetoUsd": null, "mensalUsd": 30 },
  "skills": [{ "id": "…", "nome": "…", "descricao": "…", "origem": "usuario" | "armes" | "ecc" }],
  "avisos": []
}
```

- **Limite do mês**: `mensalUsd` (padrão US$ 30) soma tudo o que chama um modelo. Ver "Limite do mês" abaixo.
- **Modelo do Chefe**: vale para o chat dos projetos e para o chat global. Sem modelo definido ou fora do catálogo, `POST .../messages` responde **409** com `codigo: "sem-modelo"`.
- **Limite do projeto**: atingido, `POST /api/projects/:id/messages` responde **409**.
- **Skills**: guias que o chefe e os especialistas abrem quando a tarefa pede. As do usuário valem para todos os projetos.

## Contratos para o front e a ponte (exatos)

### Token local

- O núcleo lê `ARMES_CORE_TOKEN` (ou `startServer({ coreToken })`). **Sem token definido: nada muda** (nenhuma rota exige token).
- **Com token**: toda rota que começa com `/api/` exige o token, **exceto `GET /api/health`** (a ponte usa para saber se o núcleo subiu).
- Como mandar: cabeçalho `x-armes-token: <token>` **ou** parâmetro `?token=<token>` (para `EventSource`, que não manda cabeçalho: `new EventSource("/api/projects/<id>/events?token=" + token)`).
- Sem token ou token errado: **401** `{ "error": "token do núcleo ausente ou inválido (cabeçalho x-armes-token ou ?token=)" }` com `www-authenticate: X-Armes-Token`.
- Comparação em tempo constante (SHA-256 dos dois lados + `timingSafeEqual`). O preflight `OPTIONS` passa sem token e `access-control-allow-headers` inclui `x-armes-token`.
- `POST/DELETE /api/config/key` também exigem o token (além de 127.0.0.1 e sem `Origin`): a ponte, que gerou o token e o passou ao processo filho no ambiente, manda o cabeçalho.
- Fluxo previsto: a ponte gera um token aleatório por execução, sobe o núcleo com `ARMES_CORE_TOKEN=<token>` e o preload entrega o mesmo token à página, que o põe em todo `fetch` (cabeçalho) e no `EventSource` (`?token=`).

### Quadro no front e imagens da pasta do projeto

O app (`core-link.js`, `AppData.core.boards`) carrega o quadro com `GET .../board` antes de montar o whiteboard e grava com `PUT` depois de uma pausa curta (0,7 s sem mudar, no máximo 4 s seguidos), na hora ao sair do quadro, ao esconder a janela e ao fechar (`keepalive` quando o corpo cabe). Se o `GET` falhar, o quadro abre vazio com aviso e **nada** é gravado por cima. Fotos que apontam para a pasta do projeto ficam gravadas como `armes-asset:<id do projeto>/<caminho>`; na tela viram `…/api/projects/<id>/asset?path=…&token=…` e voltam ao formato estável ao gravar (o token muda a cada abertura do app). A CSP do app libera o núcleo em `img-src`. Imagens trazidas pela pessoa (arrastadas, coladas ou escolhidas) nascem como `blob:`; antes do `PUT` o app envia cada uma, uma vez, por `POST …/asset` (vai para `referencias/`) e grava o endereço estável; formato que o núcleo recusa (SVG) entra como data URL. Cada pasta do quadro tem `items` e `objs` (os desenhos feitos dentro dela, no mesmo formato dos do quadro).

## Regras gerais

- Corpo JSON (`content-type: application/json`, com `; charset=...` opcional; o tipo precisa ser **exatamente** esse, `application/jsonXX` dá 415), objeto, até 64 KB (senão 413). Mensagem do chat: até 20 mil caracteres.
- Erros: `{ "error": "mensagem em português" }` com 400 (entrada), 403 (caminho recusado, chave fora do processo local, Host inválido), 404, 405 (método), 409 (estado: arquivado, pergunta já respondida, pasta do projeto ausente, limite de gasto), 413, 415, 500 (`erro interno`, sem detalhes).
- Alguns erros trazem também `codigo`, para a tela tratar à parte: `limite-mensal`, `sem-modelo`, `nivel-bloqueado`.
- `/api/*` que não existe: **404 JSON** `{ "error": "rota não encontrada" }` (nunca o HTML do app).
- Nenhuma resposta traz caminho absoluto da máquina: o projeto aparece pelo `slug` (a pasta é `<ARMES_PROJECTS_DIR>/<slug>`).
- **Host** (contra DNS rebinding): sem token, só `127.0.0.1:<porta>` e `localhost:<porta>` são aceitos (outro Host: 403). Com ou sem token, "mesma origem" só vale com Host válido.
- Origem aceita: a própria página, o Vite em dev e `armes://app` (app de desktop). Sem `Origin` (processo local) também.
- Banco ilegível na subida (corrompido, não é SQLite): a conferência é só leitura (não faz checkpoint do WAL); os arquivos originais vão intactos para `armes.db.corrompido-<ts>` (com `-wal`/`-shm`) e a subida recupera o arquivo principal mais as transações do WAL até a última que deixa o banco íntegro. Sem nada aproveitável, nasce um banco novo. O aviso sai em `GET /api/health` (`avisos`). Código: `src/core/banco.ts`.
- Processo que vê o `%APPDATA%` pela virtualização de um app empacotado do Windows (MSIX, ex.: o app do Claude rodando `scripts/launch.mjs`): o núcleo **recusa** o banco, porque as gravações iriam para a cópia privada do pacote e o `-wal` real seria aplicado no arquivo errado ("malformed database schema ... orphan index"). Abra o Armes fora desse app.

## Projetos

| Rota | O que faz |
|---|---|
| `GET /api/projects` | lista (sem os arquivados; `?archived=1` inclui). Cada item traz `ocupado` (o chat está trabalhando agora), que o ponto de "trabalhando" da barra lateral usa |
| `POST /api/projects` | `{ name, kind?: "web"\|"mobile"\|"hardware", plataformas?, designSystemCompartilhado?, summary?, permissionMode?, nivel? }` → 201 com o projeto inteiro. `nivel`: ver "Níveis" |
| `POST /api/projects/open-folder` | `{ dir, name? }`: projeto numa pasta que já existe. Nasce só leitura, com o cartão de confiança no chat |
| `POST /api/projects/conversas` | conversa nova: `{ tipo: "conversa", pai }` (outra conversa do projeto), `{ tipo: "pasta", dir, confiar? }` (numa pasta do computador) ou `{ tipo: "chat" }` (sem pasta); mais `name` e `nivel?` → 201 com a conversa. Ver "Conversas" |
| `POST /api/projects/:id/confiar` | libera a gravação na pasta aberta |
| `GET /api/projects/:id/reconhecimento` | resumo da pasta, sem modelo |
| `PATCH /api/projects/:id/plataformas` | troca as plataformas do projeto |
| `GET /api/projects/:id/custos` | gasto do projeto por agente e modelo |
| `GET /api/projects/:id` | projeto inteiro (formato abaixo) |
| `PATCH /api/projects/:id` | `{ name?, summary?, permissionMode?, archived?: false, chefe?: { instrucoes } }` (renomear não muda a pasta) |
| `DELETE /api/projects/:id` | arquiva (para o que estiver rodando; nada é apagado) → `{ ok, archived: true, project }` |
| `GET /api/projects/:id/tree` | `{ tree, truncated, count }` |
| `GET /api/projects/:id/file?path=src/x.ts` | `{ path, size, content, truncated }` (texto, até 256 KB) |
| `GET /api/projects/:id/asset?path=ref/a.png` | bytes da imagem da pasta do projeto (`content-type` da extensão, `nosniff`). Só png, jpg/jpeg, gif, webp, avif, bmp (SVG fica de fora: 415); até 20 MB (413); mesmas recusas de caminho de `/file` (absoluto, `..`, link simbólico/junção, arquivo com link físico (`nlink > 1`), `.git`/`.armes`/`node_modules` sem diferenciar maiúsculas nem ponto/espaço final (`.ARMES/x`, `sub/.Git./config`): 403; ausente: 404). Como `<img>` não manda cabeçalho, o token vai em `?token=` |
| `GET /api/projects/:id/board` | quadro (whiteboard) do projeto: `{ board, updatedAt, rev }`; `board: null` (rev 0) enquanto nada foi gravado. Arquivado também lê |
| `PUT /api/projects/:id/board` | `{ board }` com o JSON que o BoardApp serializa (`{ v: 1, n, pan: {x,y}, z, items[], folders[], objs[], ... }`) → `{ ok, updatedAt, rev }`; `{ board: null }` limpa. Confere só a forma de cima (versão, listas, vista, `id`/`kind`/`spec`/`x`/`y` dos itens); o resto é do front. Corpo até 5 MB (413). 400 forma inválida ou JSON quebrado; 415 sem `application/json`; 404 projeto; 409 arquivado. A gravação troca a linha inteira numa instrução do SQLite (tabela `project_boards`): nunca fica meio escrita. Sem evento SSE |
| `POST /api/projects/:id/messages` | `{ text, anexos?, modelo?, esforco?, nivel?, soNesta?, ultracode? }` → 202 `{ ok, queued?, position? }`; a resposta chega pelo SSE. `modelo` (id do catálogo, 400 fora dele) e `esforco` (`minimal`, `low`, `medium` ou `high`) valem para o chefe desta mensagem em diante. `anexos`: caminhos em `referencias/`. `nivel`, `soNesta` e `ultracode`: ver "Níveis". A resposta traz `resposta: true` quando o texto respondeu uma pergunta aberta |
| `POST /api/projects/:id/asset` | `{ nome, dados }` (base64; png, jpg, gif ou webp pelo tipo real dos bytes, até 8 MB) → 201 `{ caminho: "referencias/<nome>" }` |
| `POST /api/projects/:id/decision` | `{ messageId?, answer, texto?, marcados? }` (ver "Cartões do chat") |
| `POST /api/projects/:id/stop` | para o chefe e os especialistas do projeto → `{ ok, discarded }` |
| `GET /api/projects/:id/delegacoes` | árvore das delegações, uma raiz por mensagem do usuário com os especialistas embaixo (pedido, entrega, estado, modelo, reserva, custo, turnos, ferramentas, disparos) → `{ arvore, agentes, historicoChars, estado? }` (`agentes`: `{ [id]: { nome, papel } }`, para mostrar quem é cada um). `?limite=` (padrão 200) |
| `POST /api/projects/:id/agentes/:agente/parar` | para um especialista só; o chefe e os outros seguem → `{ ok }`; 404 se ele não está rodando |
| `GET /api/projects/:id/events` | SSE do projeto (abaixo) |

Projeto (`GET /api/projects/:id`):

```json
{
  "id": "p-1a2b3c4d", "slug": "loja-da-ana", "name": "Loja da Ana", "kind": "web", "plataformas": ["web-desktop"],
  "status": "draft|running|waiting|archived", "summary": "...", "createdAt": 1765200000000, "updatedAt": 1765200000000,
  "archived": false, "permissionMode": "acceptEdits", "nivel": "medio",
  "conversa": { "ocupada": false, "tarefas": [], "agentes": [], "desligados": [], "processos": [] },
  "ctx": 4.2, "ctxParts": { "sistema": 0.4, "conversa": 0.1, "arquivos": 2.5, "ferramentas": 1.2 },
  "cost": { "total": 0.0123, "parts": [["Chat", 0.0123]] },
  "tree": [{ "name": "src", "type": "dir", "children": [{ "name": "app.ts", "type": "file" }] }],
  "messages": [{ "id": "…", "from": "ai", "t": "…", "ts": 1765200000000, "ask": { "q": "…", "opts": ["…"], "picked": null, "kind": "question" } }],
  "artefatos": []
}
```

- `status`: `waiting` = há um cartão esperando resposta. Se o chat está trabalhando agora, quem diz é `ocupado` (na lista) ou `conversa.ocupada`.
- `cost`: gasto **real** do chat (chefe e especialistas).
- `ctx`: estimativa por caracteres, não é a contagem do provedor.
- `messages[].quem` (`{ nome, papel }`) diz qual especialista fala ou pede (sem ele, é o chefe); `ask.quem` repete o nome.
- `createdAt`/`updatedAt` em ms (o front formata "há 3 dias").
- Projeto criado antes de 26/12/2026 abre no mesmo chat: a conversa antiga continua lá e o que era das bancadas é ignorado.
- Modo demo (sem chave) roda tudo de ponta a ponta com respostas simuladas.

## Excluir projeto

`POST /api/projects/:id/excluir { confirmar }` apaga de vez: para o que estiver rodando, apaga a pasta do projeto e tudo dele no banco (mensagens, eventos, quadro, artefatos, sessões e execuções). `confirmar` precisa ser o nome exato do projeto (400 se não for). A pasta só é apagada se estiver dentro da pasta dos projetos. Primeiro ela é renomeada para `.excluindo-<slug>-<ts>` (tudo ou nada): se algo a segura (arquivo aberto em outro programa), nada é apagado e a resposta é 409 com o motivo. Depois sai o banco e por fim a pasta renomeada, tirando antes o somente leitura dos arquivos (os objetos do git dos snapshots; o `rmSync` do Node do Electron 24.22 falha com EPERM neles no Windows). O que não sair na hora é apagado na próxima abertura do app. `DELETE /api/projects/:id` continua só arquivando. No app: "Excluir projeto…" nas configurações do projeto e "Excluir…" na lista de arquivados (Configurações > Geral), ambos pedindo o nome.

## Conversas

Uma conversa usa as mesmas rotas de um projeto (`/api/projects/:id/...`) com id `c-xxxxxxxx`. O resumo e a visão completa trazem `tipo` (`projeto`, `conversa`, `pasta` ou `chat`), `pai`, `projetoNome`, `pasta` e `pastaNome`; a visão completa traz também `caminho`, a pasta de trabalho (vazio num `chat`). O recurso aparece como `conversas` em `/api/versao`.

- **`conversa`**: mensagens, contexto e custo próprios. Pasta, confiança, permissões, plataformas, design system e quadro são os do projeto. O custo do projeto soma o das conversas dele. Arquivar ou excluir o projeto leva as conversas junto.
- **`pasta`**: uma conversa solta numa pasta que já existe. Sem `confiar: true`, nasce só leitura, como em `open-folder`.
- **`chat`**: sem pasta do usuário. O que ela criar fica numa pasta interna, `<projetos>/.chats/<id>`.

Excluir uma conversa (`POST /api/projects/:id/excluir { confirmar }`, com o nome exato dela) apaga o histórico e preserva a pasta do projeto ou do computador. O nome de uma conversa pode repetir; o de um projeto, não.

## Chefe do projeto e chat global

Cada projeto tem o seu **chefe** (o chat do projeto); o **chat global** fica fora dos projetos e só conversa com os chefes. O chat global nunca grava na pasta de um projeto.

| Rota | O que faz |
|---|---|
| `GET /api/projects/:id/resumo` | resumo de estado derivado pelo núcleo, **sem modelo**: `{ projeto, chefe, tarefas: { total, feitas }, especialistas, pendencias, custo, ocupado, atualizadoEm, texto }`. É o que o chat global consulta |
| `PATCH /api/projects/:id` | aceita `chefe: { instrucoes }` (até 4000 caracteres): instruções fixas do chefe. `GET /api/projects/:id` devolve `chefe: { nome, instrucoes? }`. |
| `GET /api/global` | `{ id, busy, messages, projetos: [{ id, nome, status, arquivado, chefe, pendencias, custo, ocupado, tarefas, especialistas, estado }], pendencias, custo }` (o cartão de estado do painel) |
| `GET /api/global/pendencias` | os cartões abertos de todos os projetos: `{ projetoId, projetoNome, titulo, detalhe, ref, ts }` |
| `GET /api/global/messages` (ou `/chat`) | mensagens do chat global |
| `POST /api/global/messages` (ou `/chat`) | `{ text }` → 202; a resposta chega pelo SSE. 409 se já está respondendo. |
| `POST /api/global/decision` | `{ messageId?, answer }`: responde o repasse (`Confirmar`/`Cancelar`) |
| `POST /api/global/stop` | interrompe a resposta em curso |
| `GET /api/global/events` | SSE (`Last-Event-ID` ou `?after=`): `message` (gravado, com `seq`), `state` `{ busy }` e `usage` `{ custo }`; todos com `scope: "global"` |

Sessão própria (id fixo `projeto:$global:chat`, mensagens guardadas sob o pseudo-projeto `$global`), só conversa, sem ferramentas de arquivo. Ferramentas, todas de leitura:

- `listar_projetos`: o cartão de cada projeto.
- `consultar_chefe(projeto, pergunta)`: responde a partir do resumo de estado do chefe daquele projeto (no modo demo, sem modelo nenhum).
- `consultar_custos`: custo por projeto e do próprio chat global.
- `repassar_ao_chefe(projeto, texto)`: **não repassa direto**: abre uma pergunta Confirmar/Cancelar. Só com Confirmar o texto vai ao chat daquele projeto como `Do chat global: <texto>` (o chefe sabe que veio de fora).

O chat global usa o modelo do Chefe (Configurações). No modo real, ele pede ferramentas em texto (`FERRAMENTA: nome {json}`, até 4 rodadas). O custo real entra em `GET /api/usage` numa parte `global` (somada ao total). O projeto se acha por id, slug ou nome, exato ou por **palavra inteira** (o projeto "App" não casa dentro de "aplicativo"); mais de um candidato → pede para escolher; nenhum → "projeto não encontrado".

```bash
curl -s localhost:4317/api/projects/p-1a2b3c4d/resumo
curl -s -X POST localhost:4317/api/global/messages -H 'content-type: application/json' -d '{"text":"Como estão os projetos?"}'
```

## Chat: níveis, trabalhos, limite e MCP

Código: `src/conversa/` (laço, níveis, trabalho, plano), `src/projects/conversa-projeto.ts` e `src/server/conversa-api.ts`.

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
- `GET /api/projects/:id` traz: `nivel`, `niveis[]` (regras mais `disponivel` e `motivo?`), `especialistas[]` (`{ id, nome, papel, grupo, aPartirDe, quandoUsar, disponivel, motivo? }`), `podeCapturar`, `usoMes` e `conversa` (`{ ocupada, tarefas, agentes, desligados, processos, trabalho? }`).

### Trabalhos

Cada pedido que mexe no projeto vira um trabalho salvo no banco. Ele sobrevive a fechar o app.

| Rota | O que faz |
|---|---|
| `GET /api/projects/:id/trabalhos/:tid` | o trabalho salvo, sem o contexto do laço: `{ id, nivel, estado, etapa, motivo?, limite?, cartao?, contadores, contrato?, plano?, andamento?, revisoes, ultracode?, recibo?, … }`. 404 se não existe |
| `POST /api/projects/:id/trabalhos/:tid/acao` | `{ acao, texto? }` → `{ ok }`. 400 ação desconhecida; 409 se ela não vale agora; 413 `texto` acima de 20000 caracteres |

- `estado`: `rodando`, `esperando_resposta`, `esperando_limite`, `esperando_plano`, `parado`, `concluido`, `nao_concluido`.
- `etapa`: `fazer`, `entender`, `planejar`, `criticar`, `aprovar`, `desenhar`, `construir`, `conferir`, `corrigir`, `entregar`.
- `acao`: `continuar`, `entregar`, `parar`, `simplificar`, `subir-nivel`, `revisar-diff`, `mudar-contrato` (com `texto`). `entregar`, `parar` e `simplificar` não chamam modelo. As outras exigem chave (409) e podem ser recusadas pelo limite.
- `GET .../delegacoes` e `POST .../agentes/:agente/parar` estão na tabela de "Projetos".

### Mensagens do chat

Além dos campos comuns, podem trazer: `nivel`, `soNesta`, `trabalho` (id), `recibo`, `contrato` e `acoes: [{ acao, rotulo, precisaDeSaldo? }]` (os botões; o clique vai para `.../acao`).

`recibo`: `{ trabalho, nivel, estado: "concluido"|"nao_concluido"|"parado", motivo?, agentes: [{ agente, nome, modelo, custoUsd, turnos }], custoUsd, tempoAtivoMs, arquivos, itens: [{ texto, situacao, detalhe? }], simulado? }`. `situacao`: `conferido por comando`, `conferido na tela`, `revisado`, `não conferido`, `não revisado`, `não concluído`, `já falhava antes`.

`contrato`: `{ versao, itens: [{ id, comportamento, prova, marco?, situacao?, detalhe? }], fora, equipe }` (Extra e Máximo).

### Cartões do chat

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

### Captura de tela

`capturar_tela` é ferramenta dos agentes, não rota; só existe no app de desktop. Além de `url`, `tamanho`, `pagina_inteira` e `passos`, aceita `tema` (`claro` ou `escuro`; sem ele, o da máquina; vale para app que segue o sistema). Os passos `voltar` e `recarregar` agem no navegador e não pedem alvo; sem página anterior, `voltar` falha com "não há página anterior".

## SSE do projeto

`GET /api/projects/:id/events` (aceita `Last-Event-ID` ou `?after=`). Eventos gravados levam `seq` (`id:` no fio) e `project`:

| `type` | Conteúdo |
|---|---|
| `project` | `info`: resumo do projeto (status, custo total, contexto) quando o estado muda |
| `message` | `message`: mensagem nova ou atualizada (upsert por `id`) |
| `usage` | `cost`, `ctx`, `ctxParts` quando o custo muda |
| `tool` | `name`, `status`, `path?`, `cmd?`, `out?` (última linha da falha), `ms` (ferramenta terminou). De um especialista, também `agent` e `quem` (nome) |
| `narration` | `text`, a frase dita antes das ferramentas; de um especialista, com `agent` e `quem` |
| `equipe` | `ocupada`, `tarefas[{ t, done, now }]`, `agentes[]` e o `trabalho` em andamento |
| `trabalho` | `id`, `nivel`, `etapa`, `estado`, `custoUsd`, `turnos`, `tempoAtivoMs`, `contrato?`, `andamento?: { marco, prontas }`, `ultracode?`, `simplificar?` |
| `uso-mes` | os campos de `GET /api/usage/mes` (no máximo um por segundo; também no SSE do global) |
| `mcp` | `servidores[]`: a situação mudou |
| `delta` | ao vivo, sem `seq`: `target` (`message`\|`agent`), `id`, `text` (`start: true` abre uma resposta). A resposta do chefe chega assim, com `target: "message"` e o mesmo `id` da mensagem final; `cancel: true` manda tirar da tela o texto daquele `id` (era só uma frase antes de uma ferramenta, ou uma conferência recusou a resposta) |
| `artefato` | `projectId`, `artefato` (resumo: `id`, `titulo`, `versao`, `origem`, `tamanho`, `avisos?`...); também no SSE do global (`projectId: "$global"`). Ver "Artefatos HTML" abaixo |

## Artefatos HTML

Páginas que os agentes apresentam (painel, tabela, gráfico), isoladas e sem rede no app. Desenho completo, segurança e limites: `docs/ARTEFATOS.md`. Código: `src/projects/artefatos.ts`, `src/server/artefatos-api.ts`. As mesmas rotas existem em `/api/projects/:id/artefatos…` e em `/api/global/artefatos…`:

| Rota | Resposta |
|---|---|
| `GET …/artefatos` | `{ artefatos: [...] }` (resumos, mais recente primeiro) |
| `POST /api/projects/:id/artefatos` | `{ caminho }` (uma página `.html` da pasta do projeto) → o artefato: `{ id, projectId, titulo, versao, origem, tamanho, fonte, avisos?... }`. Conteúdo igual ao da versão atual devolve o que já existe, sem versão nova nem evento. Id: o da pasta para `artefatos/<pasta>/index.html`; para as outras, o caminho sem `artefatos/` e sem extensão (`<pasta>-<arquivo>`). Título: o `<title>`, ou o nome do arquivo. Erros: 400 (caminho inválido), 403 (pasta protegida, `..`, absoluto, link), 404, 409 (projeto arquivado ou 50 artefatos), 413 (mais de 2 MB, ou mais de 3 s para empacotar), 415 (não é .html). Só em projeto: em `/api/global`, 405. Recurso `artefato-arquivo` em `GET /api/versao` |
| `GET …/artefatos/:aid` | o resumo + `versoes: [{ versao, criadoEm, tamanho, restauradaDe? }]` |
| `GET …/artefatos/:aid/conteudo[?v=n]` | `text/html` com `content-security-policy` (CSP do artefato + `sandbox allow-scripts`), `nosniff`, `no-referrer`, `no-store`, `x-armes-artefato-versao` |
| `POST …/artefatos/:aid/restaurar` | `{ versao }` → `{ artefato }` (versão nova com aquele conteúdo; 409 se já é a atual, 404 se não existe) |
| `GET …/artefatos/:aid/exportar[?v=n]` | o HTML como anexo (`<id>-v<n>.html`) |

- `GET /api/projects/:id` traz `artefatos` (resumos). Mensagens com artefato trazem `artefato: { id, projectId, titulo, versao, chars? }`.
- Como chegam: a pessoa clica no caminho do arquivo no chat (`POST …/artefatos`), ferramenta `apresentar_artefato(caminho, titulo)` (arquivo em `artefatos/<id>/index.html`), ou bloco ` ```artefato Título ` na resposta do chat global. O bloco sai do texto e nunca aparece nos `delta`.
- No app de desktop, o WebRTC é tirado dos quadros dos artefatos, porque a CSP não o cobre: o preload apaga o construtor
  (`desktop/src/preload.cjs`) e o cabeçalho `Connection-Allowlist` barra a conexão (`desktop/src/artefatos.cjs`).
- Erros: 400 (caminho ou HTML inválido), 404, 405, 409 (limite de 50 por projeto, projeto arquivado, restaurar a atual), 413 (acima de 2 MB depois de embutir CSS/JS/imagens/bibliotecas).

## Uso, saúde e chave

| Rota | O que faz |
|---|---|
| `GET /api/usage/mes` | o limite do mês (ver "Limite do mês") |
| `GET /api/usage` | `{ total, global, projects: [{ id, name, archived, total, parts }] }` (`global` = chat global, só custo real) |
| `GET /api/health` | `{ ok, protocol, mode: "demo"\|"live", hasKey, semChave, projects, avisos? }` (nunca a chave). `hasKey` = há uma chave que o modelo de fato usa: a enviada pelo app ou, **sem** token e fora do demo, a do ambiente. Com token (app de desktop), chaves de provedor herdadas do ambiente (`OPENROUTER_API_KEY`, `*_API_KEY`...) são ignoradas: a chave só vem pelo POST, e "remover a chave" desliga de fato o modo real. `avisos`: ex. banco corrompido guardado na subida |
| `POST /api/config/key` | `{ key: "sk-or-..." }` só de 127.0.0.1 e **sem** `Origin` (processo principal do app); guarda só em memória → `{ ok, mode, hasKey }` |
| `DELETE /api/config/key` | mesma regra; esquece a chave (a pessoa removeu do cofre) → `{ ok, mode, hasKey: false }` |

A chave também pode vir de `startServer({ openrouterKey })` ou `ARMES_OPENROUTER_KEY`. Ela vai para o `Llm` como ambiente próprio (`OPENROUTER_API_KEY`), não para o `process.env`, e nunca é registrada. A chave nova vale a partir da próxima mensagem. Ponte com o app: docs/PONTE-DESKTOP.md.

## Configuração

| Variável / opção | Padrão |
|---|---|
| `ARMES_PROJECTS_DIR` / `projectsDir` | `.armes/projetos` |
| `ARMES_OPENROUTER_KEY` / `openrouterKey` | sem chave (modo demo, a não ser que `OPENROUTER_API_KEY` exista) |
| `ARMES_DB` / `dbPath` | `.armes/armes.db` (núcleo e projetos no mesmo arquivo) |
| `ARMES_CORE_TOKEN` / `coreToken` | sem token (nenhuma rota exige; ver "Token local") |

## Decisões assumidas

1. **Modo de permissão de projeto novo: `acceptEdits`** (grava dentro da pasta sem perguntar; `rm`, `git`, `npm` etc. perguntam). Dá para trocar por projeto (`permissionMode`).
2. **Arquivar não apaga nada** (nem a pasta, nem o histórico); restaurar com `PATCH { archived: false }`.
3. **Renomear não renomeia a pasta** (o `slug` é fixo).
4. **Projeto novo ganha `README.md`** com nome e resumo.

## O que mudou com os níveis

- Entraram: `PATCH .../nivel`, `GET .../trabalhos/:tid`, `POST .../trabalhos/:tid/acao`, `GET /api/usage/mes`, `GET` e `POST .../mcp`, os eventos `trabalho`, `uso-mes` e `mcp`, os cartões `limite`, `plano`, `mcp` e `ultracode`, `conversa` e `limites.mensalUsd` nas Configurações, o `codigo` nos erros e os recursos `niveis` e `artefato-arquivo` em `GET /api/versao`.
- Mudaram: os limites do chat vêm do nível (antes eram 8 delegações e US$ 3 por pedido). Não há teto em dólar por tarefa; há o limite do mês e o teto por projeto, para quem o definiu. Comando de rede ou de instalação passou a pedir permissão.
- Saíram em 26/12/2026: `/api/bancadas*`, `/api/tecnicas*`, `/api/settings/tools/*`, `/api/projects/:id/benches/*`, `/api/projects/:id/propostas*`, os diagramas por bloco de texto, a restauração por snapshot e a interface antiga (`/`, `/events`, `/api/message`, `/api/sessions`).
- O que não foi conferido: [NAO-CONFERIDO.md](NAO-CONFERIDO.md).

## O que ainda não existe

- A seleção do whiteboard (`board-selection`) ainda não vai ao núcleo.
- O app chama esta API quando roda no Electron (ponte aplicada, ver docs/PONTE-DESKTOP.md). Não há mais dados de exemplo no front: sem o núcleo, a página mostra só o aviso de ligação ("Tentar de novo"); o Rascunho continua abrindo.
- O item "Arquivo" do whiteboard guarda só o nome e o tamanho: o conteúdo do arquivo não é copiado nem abre pelo quadro.
