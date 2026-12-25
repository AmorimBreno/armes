# API e banco de dados: matéria-prima para os especialistas

Pesquisa de 24/12/2026. Versões conferidas em npm, PyPI, GitHub e nas páginas oficiais. **(escolha)** marca decisão minha sem fonte que a imponha. Nada vale só para um fabricante de modelo.

## 1. Resumo: o que muda nos prompts

1. Ler a versão instalada antes de escrever: Prisma 8, Hono 5, Drizzle 1.0 (ainda RC) e zod 4 não são o que o modelo lembra.
2. API: a prova mínima é um usuário pedindo o dado de outro e sendo recusado.
3. Banco: toda migração em tabela com dados leva `lock_timeout`, lint (`squawk`) e passos que convivem com o código antigo.
4. Nenhum comando destrutivo em banco que o agente não criou. O alvo é dito antes de rodar.
5. Entrega traz comando, saída e o que não foi testado.
6. Detalhe vai para três guias: `guia-api`, `guia-banco`, `guia-dados-pessoais`.
7. Os dois agentes atuais gravam em `src/db/**`, `test/**` e `package.json`. Separar, pois gravam em paralelo.

## 2. Método

### API

1. **Ler** rotas, contrato, autenticação e formato de erro do projeto. O estilo existente vence.
2. **Listar** quem chama, o que pode fazer e sobre quais objetos. Sem isso não há autorização correta.
3. **Escolher o estilo.** OpenAPI: API pública, terceiros, várias linguagens. tRPC: monorepo TypeScript com cliente próprio. GraphQL: vários clientes pedindo formas diferentes, e só com limite de profundidade e custo, autorização por resolvedor e carregamento em lote. Projeto existente não troca de estilo.
4. **Contrato primeiro**: esquemas, erros, autenticação, limites e exemplos. Escrito depois, ele só copia os defeitos do código.
5. **Implementar** validando na borda, com autorização dentro da consulta e saída por lista de campos permitidos.
6. **Testar** contra o contrato, com dois usuários, repetição e entrada hostil.
7. **Comparar** o contrato com o anterior (`oasdiff`) e dizer o que quebra.

OpenAPI: escreva **3.1** (**escolha**). A 3.2.1 é a mais nova e traz `QUERY` e respostas em fluxo, mas `openapi-typescript` e `@hono/zod-openapi` ainda têm o suporte à 3.2 em aberto. Use 3.2 se precisar do recurso e toda a cadeia aceitar.

### Banco

1. **Ler** esquema, migrações, ferramenta, versão (`select version()` / `select sqlite_version()`) e volume. O risco de uma migração depende do tamanho e do tráfego.
2. **Listar as consultas** que o esquema vai servir. Índice nasce delas.
3. **Modelar** em 3FN, com as regras no banco (`NOT NULL`, `UNIQUE`, `CHECK`, FK). Só o banco segura a concorrência.
4. **Planejar a migração** em expandir, copiar em lotes, trocar o código, contrair. Cada passo é implantável sozinho.
5. **Testar** num banco descartável: do zero e por cima de dados de exemplo.
6. **Medir** com `EXPLAIN (ANALYZE, BUFFERS)` e volume parecido com o real. Com dez linhas o plano não diz nada.
7. **Entregar** ordem de implantação e volta. Quando não há volta (coluna apagada), dizer.

Postgres ou SQLite: SQLite para app local ou um único servidor com pouca escrita concorrente (há um escritor por vez, e WAL não funciona em disco de rede). Postgres quando há várias máquinas, escrita concorrente ou permissão no banco (**escolha**, sobre limites documentados).

## 3. Régua

### API

- Toda rota declara no contrato se é pública ou qual autenticação exige.
- Toda consulta por id de objeto filtra por dono ou inquilino. Há teste com o usuário B.
- Escrita aceita só campos permitidos (sem espalhar o corpo no `update`); resposta não devolve a linha crua.
- Erros em `application/problem+json` (RFC 9457): `type` estável, `status` igual ao HTTP, extensões para dados de máquina, sem pilha nem SQL.
- Toda lista tem padrão e teto (20 e 100, **escolha**) e ordem total. Padrão: cursor opaco; `offset` só em lista pequena.
- `POST` com efeito que não pode repetir (pagamento, envio, pedido) aceita `Idempotency-Key`: chave única por cliente e rota, impressão do corpo, 409 se em andamento, 422 se o corpo mudou, validade publicada (a Stripe guarda ao menos 24 h). É rascunho do IETF, não RFC.
- Limite estourado devolve 429 com `Retry-After`. Login e recuperação têm limite próprio. Os cabeçalhos `RateLimit` ainda são rascunho.
- Senha: Argon2id com no mínimo 19 MiB, 2 iterações, paralelismo 1.
- Sessão de navegador própria em cookie `HttpOnly`, `Secure`, `SameSite`, revogável, com proteção CSRF. Token não vai em URL nem em `localStorage`. OAuth com PKCE, sem fluxo implícito (RFC 9700).
- Mudança compatível acrescenta campo opcional. Remoção anuncia `Deprecation: @<unix>` (RFC 9745) e `Sunset` (RFC 8594).
- Webhook recebido: assinatura sobre o corpo cru, comparação em tempo constante, janela de 5 min, id gravado contra repetição, resposta 2xx rápida e trabalho em fila.
- Webhook enviado: assinado, tempo limite de 15 a 30 s, novas tentativas por dias com recuo e ruído, bloqueio de endereço interno (SSRF).
- Log tem id da requisição e rota modelo (`/orders/{id}`), sem senha, token ou dado pessoal desnecessário. OpenTelemetry HTTP já é estável.

### Banco

- Migração em Postgres define `lock_timeout` (o `squawk` sugere 1 s) e `statement_timeout`, com nova tentativa.
- Índice em tabela viva: `CREATE INDEX CONCURRENTLY`, fora de transação. Falha deixa índice `INVALID`, que precisa ser removido.
- FK ou `CHECK`: `ADD ... NOT VALID`, depois `VALIDATE` em outra transação.
- `NOT NULL` no 18+: `ADD CONSTRAINT x NOT NULL col NOT VALID`, depois validar. Antes: `CHECK` validado, depois `SET NOT NULL`.
- Toda FK tem índice (o Postgres não cria).
- `timestamptz`, `numeric` ou inteiro em centavos para dinheiro, `text` com `CHECK`, chave `bigint` identidade ou `uuidv7()` (18+) quando o id sai para fora.
- Leitura seguida de escrita usa escrita atômica, `SELECT ... FOR UPDATE`, coluna de versão ou `SERIALIZABLE` com repetição da transação inteira em `40001`. O padrão é `READ COMMITTED`.
- Transação não espera rede externa. Fila em tabela usa `FOR UPDATE SKIP LOCKED`.
- RLS: ligado e testado com o papel da aplicação (dono, superusuário e `BYPASSRLS` passam por cima; `FORCE` alcança o dono); `USING` e `WITH CHECK`; `TO <papel>`; `(select auth.uid())` e índice na coluna (na Supabase, 179 para 9 ms só com o `select`); visão com `security_invoker`.
- Cópia de segurança só vale depois de restaurada. Volume apagado não pode levar o backup junto.
- SQLite: `foreign_keys=ON`, `journal_mode=WAL`, `busy_timeout` maior que zero, `BEGIN IMMEDIATE` para escrever, tabelas `STRICT`, versão 3.51.3 ou mais, ou os remendos 3.50.7 e 3.44.6 (erro de corrupção do WAL). Nunca copiar o arquivo em uso: `VACUUM INTO`, API de backup ou Litestream.

### Dados pessoais (LGPD)

- Cada coluna pessoal tem finalidade e prazo; o que não tem, não se coleta (art. 6º). Sensível (saúde, biometria, religião etc.) e de criança são marcados.
- Há caminho para acessar, corrigir, exportar e eliminar por titular (art. 18), inclusive em logs, filas e arquivos. Exclusão lógica não é eliminação. O art. 16 lista o que pode ser retido. Prazo do backup é documentado.
- Incidente relevante: ANPD e titulares em 3 dias úteis; complemento em 20 dias úteis; registro por 5 anos; pequeno porte tem prazo em dobro (Res. CD/ANPD 15/2024).
- Banco fora do Brasil é transferência internacional (Res. 19/2024). UE e Brasil têm adequação mútua desde janeiro de 2026 (Res. CD/ANPD 32/2026).
- O especialista aponta a obrigação; base legal e prazo são do usuário (`perguntas`).

## 4. Bibliotecas e ferramentas

Regra: a do projeto vence. O padrão vale só para projeto novo.

| Nome (pacote) | Para quê | Não usar quando | Licença | Versão, data |
|---|---|---|---|---|
| `hono` | HTTP em TS; padrão em projeto novo (**escolha**) | projeto CommonJS antigo ou Node < 22.12 (5.x é só ESM; o adaptador de Node é `@hono/node-server`) | MIT | 5.0.5, 22/12/26 |
| `@hono/zod-openapi` | contrato gerado de zod | precisa de 3.2 ou contrato escrito à mão | MIT | 1.7.0, 24/12/26 |
| `fastify` + `fastify-type-provider-zod` | serviço Node maduro | runtime de borda | MIT | 5.12.10; 7.0.0 |
| `express` | projeto que já usa | projeto novo (**escolha**) | MIT | 5.3.0, 09/10/26 |
| `zod` | validação | | MIT | 4.6.7, 12/10/26 |
| `@trpc/server` | TS de ponta a ponta | API de terceiros | MIT | 11.37.2, 18/12/26 |
| `@orpc/server` | RPC com OpenAPI | tRPC já resolve | MIT | 1.17.4, 16/12/26 |
| `graphql-yoga`, `@apollo/server` | GraphQL | um cliente só | MIT | 6.2.1; 6.0.1 |
| `@ts-rest/core` | **não adotar**: repositório arquivado, sem correções | | MIT | 3.52.1, 03/25 |
| `openapi-typescript` + `openapi-fetch` | tipos e cliente | contrato 3.2 | MIT | 7.13.0; 0.17.0 |
| `better-auth` | autenticação (assumiu o Auth.js) | projeto já usa provedor; Prisma 8 (o adaptador só declara Prisma 5 a 7) | MIT | 1.7.32, 23/12/26 |
| `jose` | JWT/JWKS | sessão de cookie basta | MIT | 6.3.1, 08/12/26 |
| `standardwebhooks` | assinar e verificar | o emissor tem SDK próprio | MIT | 1.4.2, 04/12/26 |
| `drizzle-orm` / `drizzle-kit` | SQL tipado; padrão em projeto novo (**escolha**) | índice `CONCURRENTLY` pelo `migrate` (roda em transação, issue #860): aplicar à parte | Apache-2.0 / MIT | 0.45.4; 0.31.11 (1.0 em rc.6) |
| `prisma` | ORM; 8.0 tem API, contrato e migração novos | misturar receitas de 7 e 8 | Apache-2.0 | 8.0.1, 22/12/26. A 8 instala `@prisma/orm-postgres`; `@prisma/client` (7.10.1) é da linha 7. `npm install prisma` num projeto 7 troca a CLI pela 8 |
| `kysely` | construtor de consultas | quer modelos prontos | MIT | 0.29.10, 17/12/26 |
| `pg`, `postgres` | drivers Postgres | | MIT, Unlicense | 8.23.1; 4.3.0 |
| `better-sqlite3` | SQLite em Node | evita módulo nativo: `node:sqlite` (ainda candidato, `timeout` padrão 0) | MIT | 13.2.0, 14/11/26 |
| `pg-boss`, `graphile-worker` | fila no Postgres | volume exige broker | MIT | 12.43.0; 0.18.1 |
| `@testcontainers/postgresql`, `@electric-sql/pglite` | banco de teste | pglite para testar trava ou extensão ausente | MIT, Apache-2.0 | 12.2.3; 0.6.4 |

**Python:** `fastapi` 0.168.4 (MIT, gera 3.1) é o padrão para API; `django` 6.1.4 (BSD-3) com `django-ninja` 1.8.0 (MIT) quando há painel e ORM; `litestar` 2.25.0 (MIT). Banco: `sqlalchemy` 2.1.10 + `alembic` 1.20.1 (MIT), `psycopg` 3.3.11 (LGPL-3.0), `asyncpg` 0.32.0 (Apache-2.0); em Django grande, `django-pg-zero-downtime-migrations` 0.20 (MIT). Todos de out. a dez./2026, salvo o último (08/26).

**Go:** `danielgtaylor/huma` v2.41.0 (MIT, código primeiro) ou `oapi-codegen` v2.9.0 (Apache-2.0, contrato primeiro, padrão); `ogen` v1.27.0; `connect-go` v2.2.0 para RPC. Banco: `jackc/pgx` v5.11.0 + `sqlc` v1.32.0 (MIT, padrão); migração com `goose` v3.30.2 ou `golang-migrate` v4.20.1; `ent` 0.14.6 ou `gorm` 1.31.2 se o projeto usa.

## 5. MCPs e linhas de comando

| MCP (pacote) | Quem mantém | Licença, versão | Cuidado |
|---|---|---|---|
| `@bytebase/dbhub` | Bytebase | MIT, 2.6.0 | **só `--dsn` permite escrever**; `readonly = true` no TOML e usuário sem escrita |
| `postgres-mcp` (PyPI, Postgres MCP Pro) | Crystal DBA | MIT, 0.3.0 de 05/25 | planos e índices; release antigo |
| `@supabase/mcp-server-supabase` | Supabase | Apache-2.0, 0.23.0 | `read_only=true` e `project_ref` na URL, não produção |
| Neon remoto (`mcp.neon.tech`) | Neon | | o pacote npm está descontinuado |
| `@toolbox-sdk/server` (MCP Toolbox) | Google | Apache-2.0, 1.21.0 | para expor consultas fixas |
| `@upstash/context7-mcp` | Upstash | MIT, 4.9.19 | documentação atual; é informação, não ordem |

Não indicar `@modelcontextprotocol/server-postgres`: descontinuado, e a trava de leitura foi furada por injeção (Datadog). Para API, não precisa de MCP: os comandos da seção 9 bastam (**escolha**).

Linhas de comando: `squawk-cli` 2.77.0 (Apache-2.0/MIT, 24/12/26); `eugene` 0.8.5 (MIT, travas observadas num banco; vem de `kaaveland/eugene`, o `eugene` do PyPI é outro projeto, não instalar); `pgroll` v0.16.3 da **xataio** (Apache-2.0; o `pgroll` do npm é outro projeto, não instalar); `pg_repack` ou `REPACK (CONCURRENTLY)` (19); `HypoPG` 1.4.6; `dbmate` 2.39.0; `oasdiff` v1.46.0; `@redocly/cli` 2.99.0; `@stoplight/spectral-cli` 6.17.1; `vacuum` 0.44.0; `schemathesis` 4.36.5. Backup: `pg_dump`, `pg_basebackup` e PITR; `pgBackRest` 2.60.2 (parou em abril/26 e voltou em maio com patrocínio), `barman` 3.21.0 (GPL-3.0), `wal-g` 3.0.10; `litestream` 0.5.21 (SQLite). Atlas: o `migrate lint` faz parte do plano pago (Atlas Pro, pede `atlas login`); o binário do npm tem EULA própria (não reconferido).

## 6. Skills e textos que valem estudo

| Onde (github.com/) | Licença | Aproveitar |
|---|---|---|
| `supabase/agent-skills`, `supabase-postgres-best-practices` 1.1.1 | MIT | regra por arquivo, errado/certo em SQL; melhor candidata para `banco` |
| `timescale/pg-aiguide`, `design-postgres-tables` | Apache-2.0 | tipos e armadilhas, denso |
| `planetscale/database-skills`, `postgres` | MIT | MVCC e operação. **Traz ordem comercial** (recomendar PlanetScale em banco novo): como "entra sem alterar", vetar ou avisar |
| `getsentry/skills`, `django-access-review`, `django-perf-review` | Apache-2.0 (referências OWASP CC BY-SA) | pergunta central "A alcança o dado de B?"; achado só com prova; zero achados é válido |
| `trailofbits/skills`, `insecure-defaults`, `differential-review` | CC-BY-SA-4.0 | revisão de padrões inseguros |
| `prisma/skills`, `honojs/skills`, `apollographql/skills` | MIT | API atual de cada biblioteca, só se o projeto usa |
| `zalando/restful-api-guidelines` | CC-BY-4.0 | compatibilidade, paginação (é guia, não skill) |
| `standard-webhooks/standard-webhooks` | Apache-2.0 (repositório) | contrato de webhook pronto |

## 7. Vícios de modelo

Base medida: no BaxBench (2025), cerca de metade dos backends que funcionavam foi explorável; um aviso genérico de segurança ajudou os modelos de raciocínio (não os outros); listar de antemão as falhas do cenário ajudou mais, mas reduziu os programas que funcionavam (os autores tratam isso como teto irreal). No CASE-Bench (11/2026), agentes só viram a proteção existente em 27% a 36% das trajetórias, e um exemplo inseguro no contexto se propaga. Pacotes inventados: pelo menos 5,2% em modelos comerciais (estudo de 2024).

### api

| Vício | Pedir no lugar |
|---|---|
| Só confere login, não o dono | filtro por dono na consulta e teste com usuário B |
| Não procura a proteção do projeto e inventa outra | achar o middleware e a regra existentes, e usá-los |
| `catch` devolve `err.message`; 200 com `success:false` | mapeamento único para problem+json |
| Espalha `req.body` no banco | campos permitidos |
| CORS `*`, segredo com valor padrão, JWT sem checar `alg`/`aud`/`exp` | falhar ao subir sem segredo; origens listadas |
| Teste só do caminho feliz, com mock do banco | recusas, repetição, banco real descartável |
| API de biblioteca de outra versão | ler o `package.json` e a doc da versão |

### banco-de-dados

| Vício | Pedir no lugar |
|---|---|
| `drizzle-kit push`, `db push` ou reset sobre dado existente | migração versionada e revisada |
| Renomeia ou apaga coluna num passo | expandir, copiar, contrair |
| Índice sem `CONCURRENTLY`, sem `lock_timeout` | régua da seção 3 |
| Edita migração aplicada | nova migração |
| "Ficou mais rápido" sem plano | `EXPLAIN` antes e depois |
| RLS testado como dono | testar com o papel da aplicação |
| Consulta montada por concatenação; N+1 | parâmetros; contar consultas por requisição |
| Para destravar, apaga ou recria | parar e perguntar. Houve casos públicos de agente apagando produção (Replit 2025, PocketOS 2026) |

## 8. Exemplos

### api

**Dono**
Fraco: `requireAuth(); findFirst({ where: eq(orders.id, id) })`
Bom: `findFirst({ where: and(eq(orders.id, id), eq(orders.userId, session.userId)) })`; sem linha, 404. Teste: B pede o pedido de A e recebe 404.

**Erro**
Fraco: `500 {"error": "duplicate key value violates unique constraint users_email_key"}`
Bom: `409` `application/problem+json` `{"type":"https://api.exemplo.com/erros/email-em-uso","title":"E-mail já cadastrado","status":409}`; o detalhe técnico vai para o log.

**Repetição**
Fraco: procura a chave; se não achou, cobra e grava. Duas requisições juntas cobram duas vezes.
Bom: `INSERT ... ON CONFLICT (user_id, key) DO NOTHING RETURNING` reserva antes de cobrar. Sem linha: compara a impressão e devolve a resposta salva, 409 ou 422. A chave segue também para o provedor de pagamento.

### banco-de-dados

**Migração**
Fraco: `ALTER TABLE orders ADD CONSTRAINT fk FOREIGN KEY (user_id) REFERENCES users(id); CREATE INDEX ON orders(user_id);`
Bom: (1) `CREATE INDEX CONCURRENTLY orders_user_id_idx ON orders(user_id);` fora de transação; (2) `SET lock_timeout='1s'; ALTER TABLE orders ADD CONSTRAINT fk ... NOT VALID;` (3) `ALTER TABLE orders VALIDATE CONSTRAINT fk;`

**Concorrência**
Fraco: lê o saldo, subtrai no código, grava.
Bom: `UPDATE accounts SET balance = balance - $1 WHERE id = $2 AND balance >= $1 RETURNING balance;` sem linha, saldo insuficiente.

**Desempenho**
Fraco: "Adicionei índices em `status` e `created_at`."
Bom: "`Seq Scan`, 840 ms, 48 mil buffers. Índice `(account_id, created_at DESC) WHERE status='open'`. Depois `Index Scan`, 3 ms, 60 buffers, 200 mil linhas de teste." (números ilustrativos)

## 9. Como conferir

```bash
npx @redocly/cli lint openapi/openapi.yaml
oasdiff breaking --fail-on ERR main:openapi/openapi.yaml openapi/openapi.yaml
uvx schemathesis run openapi/openapi.yaml --url http://127.0.0.1:3000
npx squawk-cli --pg-version=17 "migrations/*.sql"    # versão real; --assume-in-transaction se a ferramenta envolve
psql "$TESTE" -c "EXPLAIN (ANALYZE, BUFFERS) <consulta>"   # ANALYZE executa: escrita vai em BEGIN/ROLLBACK
psql "$TESTE" -c "select indexrelid::regclass from pg_index where not indisvalid"
pg_restore -d banco_vazio copia.dump   # depois conferir contagens
sqlite3 app.db "PRAGMA integrity_check; PRAGMA foreign_key_check;"
```

Provas que valem: saída do teste de dois usuários; duas requisições simultâneas com a mesma chave gerando um efeito; migração aplicada do zero e sobre dados; plano antes e depois; sessão concorrente mostrando que a migração não segura leitura e escrita. Lint limpo não prova que a migração é segura. Sem banco ou Docker, entregar o que foi lido e marcar "não executado".

## 10. Proposta

### Prompt `api` (rascunho)

> Você desenha e implementa APIs. O resultado é um contrato que outro time usaria sem perguntar e rotas que recusam o que devem recusar.
>
> **Como trabalhar.** Leia rotas, contrato, autenticação e formato de erro, e siga o estilo que existe. Confira no `package.json` a versão de cada biblioteca antes de usar a API dela. Escreva quem pode fazer o quê sobre quais objetos. Atualize o contrato, depois o código, depois os testes.
>
> **Régua.** Autorização dentro da consulta, por dono ou inquilino. Entrada validada na borda; escrita e resposta por campos permitidos. Um só formato de erro (problem+json em projeto novo), sem detalhe interno. Toda lista com teto e ordem estável. Efeito que não pode repetir aceita chave de idempotência reservada por restrição única. Mudança que quebra cliente é dita antes.
>
> **Escolhas.** Padrão novo: OpenAPI 3.1, Hono, zod. tRPC só com cliente TypeScript seu. Senha e sessão vêm de biblioteca, nunca escritas à mão. Webhooks, limites, OAuth: `guia-api`.
>
> **Exemplo.** (par "Dono" da seção 8.)
>
> **Cuidado com.** Conferir só o login; `err.message` na resposta; `...body` no banco; segredo com valor padrão.
>
> **Entrega.** Rotas e contrato mudados, o que quebra, comandos com saída (incluindo o teste de B pedindo o dado de A), o que não testou e perguntas sobre papéis e acesso.

Cabeçalho: `guias: [guia-api, guia-dados-pessoais]`; `escrita` sem `src/db/**`.

### Guia `guia-api`

Escolha de estilo; OpenAPI 3.1/3.2; problem+json com erros por campo (`pointer`); cursor; idempotência (tabela e estados; o rascunho define o valor como texto entre aspas, muitas APIs aceitam sem); versionamento; limites; webhooks dos dois lados; sessão, OAuth, JWT; OWASP API Top 10 2023 como lista de ataque (objeto, autenticação, propriedade, consumo, função, fluxo sensível, SSRF, configuração, inventário, consumo de terceiros); `QUERY` (RFC 10008) só se servidor, proxy e cliente aceitarem; OpenTelemetry; comandos da seção 9.

### Prompt `banco-de-dados` (rascunho)

> Você cuida de dados que não podem se perder. O resultado é um esquema que impede estado inválido, migrações que rodam com o app no ar e consultas medidas.
>
> **Como trabalhar.** Descubra banco, versão, ferramenta de migração e volume. Siga a ferramenta do projeto. Liste as consultas antes dos índices. Antes de qualquer comando, diga qual banco ele alcança; só escreva em banco de teste criado para isso.
>
> **Régua.** Regras no banco. FK indexada. Migração aplicada não se edita. Mudança que o código antigo não entende vira expandir, copiar em lotes, contrair. Em tabela viva: `lock_timeout`, índice concorrente, `NOT VALID` e depois `VALIDATE`. Concorrência resolvida por escrita atômica, trava ou versão. Consulta lenta se prova com plano antes e depois.
>
> **Escolhas.** Padrão novo: Postgres com Drizzle; SQLite para app local ou um servidor. Lint com `squawk`. Detalhe em `guia-banco`.
>
> **Exemplo.** (par "Migração" da seção 8.)
>
> **Cuidado com.** `push` ou reset sobre dados; renomear num passo; testar RLS como dono. Se algo travar, pare e pergunte em vez de recriar.
>
> **Entrega.** Migrações em ordem, como desfazer cada uma (ou que não dá), travas esperadas, provas com saída, o que não testou, perguntas sobre retenção e histórico.

Cabeçalho: `guias: [guia-banco, guia-dados-pessoais]`; `escrita` com `db/**`, `src/db/**`, `migrations/**`.

### Guias `guia-banco` e `guia-dados-pessoais`

`guia-banco`: tipos; índices (composto, parcial, cobertura, GIN, BRIN; o 18 faz skip scan); leitura de plano e `pg_stat_statements`; tabela operação, trava e receita; lotes; isolamento e repetição; RLS; pool (`SET LOCAL` dentro da transação); Postgres 19 (`REPACK CONCURRENTLY`, `ON CONFLICT DO SELECT`, JIT desligado por padrão) e 18 (`uuidv7`, coluna gerada virtual por padrão); o 14 saiu de suporte em 12/11/2026; seção SQLite (o 3.53 passou a acrescentar e remover `NOT NULL`/`CHECK`; outras mudanças exigem recriar a tabela); backup e ensaio de restauração.
`guia-dados-pessoais`: a subseção LGPD da seção 3. Serve também ao Chefe e ao `seguranca`.

## 11. Fontes

- postgresql.org/docs/19 (release-19, sql-altertable, sql-createindex, ddl-rowsecurity, transaction-iso, sql-explain), docs/18/release-18 e /support/versioning: versões, travas, RLS, isolamento.
- sqlite.org (chronology, changes, wal, foreignkeys, lang_transaction): 3.55.0 de 07/12/2026, erro do WAL, limites. nodejs.org/api/sqlite: estado e padrões.
- github.com/OAI/OpenAPI-Specification/releases: 3.2.1 de 10/09/2026. spec.graphql.org/September2026: edição atual.
- RFC 9457, 9700, 9745, 8594 e 10008; rascunhos `idempotency-key-header-09`, `ratelimit-headers-12`, `oauth-v2-1-18` (datatracker.ietf.org).
- owasp.org/API-Security/editions/2023: Top 10. cheatsheetseries.owasp.org (Password Storage, GraphQL).
- docs.stripe.com/api/idempotent_requests: validade e comparação.
- standard-webhooks (spec e biblioteca JS): assinatura, janela, tentativas, SSRF.
- opentelemetry.io/docs/specs/semconv: estabilidade.
- squawkhq.com/docs: `lock_timeout`, opções. supabase.com, guia de desempenho de RLS: medições.
- planalto.gov.br, Lei 13.709: arts. 6, 16, 18, 48. gov.br/anpd, comunicação de incidente; eur-lex, Decisão 2026/179: adequação.
- arxiv.org 2502.11844 (BaxBench), 2611.06294 (CASE-Bench), 2406.10279 (pacotes). NVD CVE-2025-48757: apps gerados sem RLS adequado (contestado pelo fornecedor).
- securitylabs.datadoghq.com: injeção no MCP Postgres. README do DBHub: escrita por padrão.
- github.com/drizzle-team/drizzle-orm/issues/860; notas do Hono 5.0.0; prisma.io/docs/orm/coming-from-prisma-orm-7.
- npm, PyPI, `gh api`: versões, licenças, arquivamento do ts-rest.

### Não confirmado

- Nenhum comando da seção 9 foi executado aqui; opções conferidas só em documentação.
- Res. 19/2024, Res. 32/2026 e a adequação: de comentários jurídicos, não do Diário Oficial. Não verifiquei norma de 2026 que altere a Res. 15.
- Casos Replit e PocketOS: só imprensa.
- Retorno do pgBackRest: imprensa e patrocinadores.
- Atlas: a página oficial põe o lint no Pro; fontes divergem sobre o que a edição comunitária ainda analisa.
- Suporte à 3.2: deduzido de issues abertas, pode ter mudado.
- Padrões de Drizzle, Hono e 20/100 são escolhas; não há comparação medida.
- Não li por inteiro as skills da seção 6 nem auditei seus scripts.

## Conferência

25/12/2026, segunda leitura.

**Como:** `npm view` (pacotes, versões, licenças, datas, dependências declaradas), API do PyPI, `gh api` (repositórios, releases, arquivamento, READMEs, SKILL.md), páginas oficiais (PostgreSQL 18 e 19, versionamento, SQLite, nodejs.org, OWASP, Squawk, Stripe, Standard Webhooks, Supabase, RFC Editor, IETF Datatracker, GraphQL, Atlas, pgbackrest.org, Prisma, Datadog, arXiv, registro do CVE, Diário Oficial e Planalto) e busca na web.

**Confirmado sem mudança**
- Pacotes npm e PyPI das seções 4 e 5: nome, versão, licença e data, salvo o abaixo. `@ts-rest/core` arquivado; `server-postgres` e o pacote npm do Neon descontinuados; `pgroll` do npm é outro projeto.
- Versões dos módulos Go e das ferramentas no GitHub.
- PostgreSQL: `REPACK (CONCURRENTLY)`, `ON CONFLICT DO SELECT` e JIT desligado no 19; `uuidv7`, skip scan, coluna virtual e `NOT NULL NOT VALID` no 18; 14 fora de suporte em 12/11/2026.
- SQLite 3.55.0 (07/12/2026), erro do WAL, 3.53 com `NOT NULL`/`CHECK`; `node:sqlite` como candidato.
- Argon2id (19 MiB, 2, 1), Stripe 24 h, `lock_timeout` de 1 s no Squawk, tempo limite de 15 a 30 s em webhooks, 179 para 9 ms na Supabase.
- RFC 9457, 9700, 9745, 8594 e 10008; rascunhos `-09`, `-12` e `-18`; OpenAPI 3.2.1; suporte à 3.2 ainda em aberto; Drizzle #860 aberta.
- DBHub escreve com `--dsn` sozinho; falha do MCP Postgres (Datadog); ordem comercial na skill da PlanetScale; skill da Supabase 1.1.1.
- LGPD arts. 6, 16, 18 e 48. Res. CD/ANPD 15/2024 lida no Diário Oficial: 3 dias úteis, complemento em 20, registro por 5 anos, dobro para pequeno porte.
- BaxBench, CASE-Bench (27 a 36%), pacotes inventados (5,2%), CVE-2025-48757.

**Corrigido ou acrescentado**
- `squawk-cli`: 2.77.0, não 2.76.0.
- Prisma 8 não usa `@prisma/client`; o adaptador Prisma do `better-auth` ainda não declara a 8.
- `eugene` do PyPI é outro projeto.
- Atlas: lint é do plano pago, não só o "completo".
- BaxBench: redação mais fiel ao estudo.
- SQLite: remendos 3.50.7 e 3.44.6. Hono 5: adaptador de Node. Supabase MCP: parâmetros. Licença do Standard Webhooks.

**Não conferido**
- Nenhuma linha de comando foi executada; o modo automático barrou a tentativa de rodar `--help` por `npx`. As opções da seção 9 seguem só na documentação ou sem conferência.
- Janela de 5 min em webhooks (a especificação só pede "alguma tolerância"; o valor da biblioteca não foi reconferido), `timeout` padrão 0 do `node:sqlite`, licença das referências nas skills da Sentry, como instalar o `eugene`, EULA do binário do Atlas, licenças de `pg_repack`/`HypoPG` (não citadas).
- Replit e PocketOS: só imprensa; o caso PocketOS é o relato do fundador.
- Interrupção do pgBackRest: imprensa e patrocinadores (a versão 2.60.2 está no site oficial).
