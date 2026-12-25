---
name: guia-banco-consultas
description: Consulta lenta, leitura do plano, índice certo, dois usuários mexendo na mesma linha, fila em tabela, RLS e conexões. Carregue antes de criar índice, acelerar consulta ou resolver disputa.
---
# Consultas, disputa e acesso

Cobre o que acontece com o banco em uso: velocidade, dois pedidos ao mesmo tempo, quem vê qual linha. Não cobre mudança
de esquema com dados dentro, que é do `guia-banco`. Os exemplos são de Postgres; o que muda no SQLite está no fim.

## Qual caminho

| Sintoma | Primeiro olhe | Conserto comum |
|---|---|---|
| uma tela lenta | quantas consultas ela faz | buscar tudo de uma vez, e não um item por vez |
| uma consulta lenta | o plano, com dados parecidos com os reais | índice que combina filtro e ordem; filtro reescrito |
| tudo fica lento de repente | quem está esperando quem (abaixo) | transação esquecida aberta, migração na fila |
| lento só na página 500 | `OFFSET` grande | cursor |
| saldo, estoque ou vaga errados | leitura seguida de gravação | uma gravação só, com a condição dentro |
| duas pessoas editam e uma perde | a gravação ignora o que mudou no meio | coluna de versão |
| "too many connections" | quantas instâncias × conexões de cada uma | concentrador de conexões e teto por instância |

## Consulta lenta

**1. Reproduza com volume.** Com dez linhas o banco lê tudo, e está certo. Grave de propósito algo perto do real, com a
distribuição real: se 2% dos pedidos estão abertos, 2% no teste. Depois rode `ANALYZE`.
```sql
INSERT INTO pedidos (conta_id, estado, criado_em)
SELECT (random() * 999)::int, CASE WHEN random() < 0.02 THEN 'aberto' ELSE 'fechado' END, now() - g * interval '1 minute'
FROM generate_series(1, 300000) g;
```
**2. Leia o plano.** `EXPLAIN (ANALYZE, BUFFERS) <consulta>`. O `ANALYZE` executa de verdade: gravação vai entre `BEGIN`
e `ROLLBACK`, em banco seu.

| No plano | Quer dizer | Faça |
|---|---|---|
| `Rows Removed by Filter` muito maior que `rows` | leu muito para aproveitar pouco | pôr esse filtro no índice |
| `Seq Scan` em tabela grande, devolvendo poucas linhas | falta índice, ou o filtro não deixa usar | ver a tabela de filtros |
| `Seq Scan` devolvendo boa parte da tabela | está certo | pedir menos linhas |
| `Sort` com `external merge Disk` | ordenou no disco | índice já na ordem pedida |
| `rows` estimado e real com diferença de 10 vezes ou mais | estatística velha ou colunas ligadas | `ANALYZE`; depois `CREATE STATISTICS` |
| `loops=5000` num laço | repetiu o passo 5.000 vezes; o tempo mostrado é o de uma | índice do lado de dentro, ou outra junção |
| `Buffers` alto e tempo baixo | estava na memória; em produção pode não estar | compare os blocos, não só o tempo |

**3. Escolha o índice pela consulta.** Primeiro as colunas comparadas com `=`, depois a da ordem ou da faixa. Condição
fixa (`estado = 'aberto'`) vai no `WHERE` do índice. Medido com 300 mil linhas, para "os 20 abertos mais recentes da
conta 5":

| Índice | Blocos lidos | Tempo |
|---|---|---|
| nenhum | 5.607 | 41 ms |
| `(conta_id)` | 298 | 0,7 ms |
| `(conta_id, criado_em DESC) WHERE estado = 'aberto'` | 8 | 0,1 ms |

O segundo já basta para quase todo app. O terceiro vale quando a consulta é das mais usadas. `(a, b)` também atende quem
filtra só por `a`: não crie outro para isso.

**4. Conserte o filtro que esconde a coluna**

| Escrito assim | Não usa o índice porque | Escreva |
|---|---|---|
| `date(criado_em) = '2026-12-20'` | a coluna está dentro de uma função | `criado_em >= '2026-12-20' AND criado_em < '2026-12-21'`, no fuso da pessoa |
| `lower(email) = $1` | idem | índice em `(lower(email))` |
| `nome ILIKE '%ana%'` | começa por curinga | extensão `pg_trgm` e índice `USING gin (nome gin_trgm_ops)` |
| `id::text = $1` | o tipo da coluna foi trocado | converta o parâmetro |
| `NOT IN (SELECT ...)` | com um nulo na lista, não devolve nada | `NOT EXISTS (...)` |
| `ORDER BY criado_em LIMIT 20 OFFSET 200000` | lê 200.020 linhas para devolver 20 | cursor: `WHERE (criado_em, id) < ($1, $2)`, com índice nas duas |

Naquele mesmo teste, o primeiro caso caiu de 51 ms para 1 ms só com a troca do filtro.

**5. Prove igual.** Mesma consulta, mesmos dados, três vezes, antes e depois. Confira também uma gravação: cada índice a
atrasa. Índice que não ajudou sai na mesma entrega.

**Uma consulta por item (N+1).** Ligue o log do ORM e conte. Com 20 itens e 21 consultas, busque os filhos de uma vez,
com `WHERE pedido_id = ANY($1)`, ou pela relação do ORM. Um índice não resolve isso.

**Achar as piores em banco que já existe:** a extensão `pg_stat_statements`, por `total_exec_time`. Consulta de 5 ms
chamada um milhão de vezes pesa mais que uma de 2 s por dia. Muitos provedores já a mostram no painel.

## Duas pessoas ao mesmo tempo
O padrão do Postgres (`READ COMMITTED`) deixa outra pessoa gravar entre a sua leitura e a sua gravação. Pôr as duas numa
transação não muda isso. Escolha:

| Caso | Receita |
|---|---|
| somar, descontar, ocupar vaga | condição dentro da gravação |
| editar um formulário aberto há minutos | coluna de versão |
| regra que olha várias linhas antes de gravar | `SELECT ... FOR UPDATE` na linha do pai |
| "só pode haver um" | restrição única, e tratar o erro `23505` |
| conta que cruza muitas linhas | `SERIALIZABLE`, repetindo a transação inteira em `40001` |

```sql
-- saldo: nenhuma linha devolvida é saldo insuficiente
UPDATE contas SET saldo_centavos = saldo_centavos - $1
WHERE id = $2 AND saldo_centavos >= $1 RETURNING saldo_centavos;

-- versão: nenhuma linha devolvida é "alguém mudou antes de você"
UPDATE notas SET texto = $1, versao = versao + 1 WHERE id = $2 AND versao = $3 RETURNING versao;
```
- Prenda as linhas sempre na mesma ordem (por `id`). Em ordem trocada, dois pedidos se travam, e um cai com `40P01`.
- Nada de rede, e-mail ou espera de usuário com a transação aberta.

**Fila em tabela** (se o projeto não usa uma biblioteca de fila)
```sql
CREATE INDEX tarefas_prontas ON tarefas (proxima_em) WHERE feita_em IS NULL;

UPDATE tarefas SET tentativas = tentativas + 1, proxima_em = now() + interval '5 minutes'
WHERE id = (SELECT id FROM tarefas WHERE feita_em IS NULL AND proxima_em <= now() AND tentativas < 5
            ORDER BY proxima_em LIMIT 1 FOR UPDATE SKIP LOCKED)
RETURNING id, tipo, dados;
```
Quem pegou tem 5 minutos. Terminou: grava `feita_em`. Caiu: a tarefa volta sozinha, então ela pode rodar duas vezes. Com
`tentativas = 5` ela para, e alguém precisa ver isso.

**Quem está esperando quem**
```sql
SELECT pid, state, now() - xact_start AS aberta_ha, pg_blocking_pids(pid) AS presa_por, left(query, 80) AS consulta
FROM pg_stat_activity WHERE datname = current_database() ORDER BY xact_start NULLS LAST;
```
`idle in transaction` há minutos é código que abriu transação e não fechou. Encerrar conexão alheia
(`pg_terminate_backend`) em banco real só com o ok da pessoa.

## Quem vê qual linha (RLS)
Use quando a tela fala direto com o banco (Supabase), ou como segunda barreira. Com a API no meio, o filtro na consulta
continua. No Postgres puro:
```sql
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos FORCE ROW LEVEL SECURITY; -- vale também para o dono da tabela
CREATE POLICY por_conta ON pedidos TO app
  USING (conta_id = (SELECT nullif(current_setting('app.conta_id', true), '')::bigint))
  WITH CHECK (conta_id = (SELECT nullif(current_setting('app.conta_id', true), '')::bigint));
-- em cada pedido, dentro da transação: SELECT set_config('app.conta_id', $1, true)
```
- O `nullif` é preciso: depois da primeira transação, a variável volta vazia, não nula, e a conversão falha.
- O `true` do `set_config` prende o valor à transação. Sem ele, a conexão reaproveitada leva a conta de uma pessoa para
  outra.
- `(SELECT ...)` em volta faz o banco calcular uma vez, não uma por linha. A coluna comparada tem índice.
- O app entra com um papel que não é dono, superusuário nem `BYPASSRLS`. Teste com esse papel: `SET LOCAL ROLE app`.
- No Supabase, a comparação é `(select auth.uid()) = dono_id` e o papel é `authenticated`. Uma política por operação, em
  toda tabela do esquema exposto: tabela nova sem RLS fica aberta a qualquer pessoa com a chave pública.
- Visão passa por cima, salvo com `security_invoker = true`.

## Conexões
- Total = instâncias × teto de cada uma. Tem de caber em `max_connections`, com folga para migração e painel.
- Função sob demanda: use o endereço com concentrador que o provedor dá, e 1 conexão por instância.
- Concentrador em modo transação: `SET` sem `LOCAL`, `LISTEN` e trava de sessão não funcionam. A migração usa o endereço
  direto.
- Crie o cliente do banco uma vez por processo. No desenvolvimento do Next, guarde-o em `globalThis`, senão cada mudança
  de arquivo abre outro.

## No SQLite
- Plano: `EXPLAIN QUERY PLAN`. `SCAN` é varredura; `SEARCH ... USING INDEX` é o que você quer.
- Transação que lê e depois grava começa com `BEGIN IMMEDIATE`. Com `BEGIN` simples, se outra conexão gravou no meio, a
  sua cai com `database is locked` na hora, sem esperar o `busy_timeout`.
- Gravar mil linhas uma a uma é lento porque cada uma vira uma transação. Junte todas numa.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| cache para esconder consulta lenta | conserte a consulta; cache traz o problema de quando apagar | o plano |
| `SELECT *` na lista | só as colunas da tela, sobretudo sem os textos longos | `width` no plano |
| contar tudo para mostrar "página 1 de 9.812" | "há mais", ou contagem aproximada | tempo do `count(*)` |
| `DISTINCT` para tirar repetidos de uma junção | a junção está errada: use `EXISTS` | conte as linhas sem ele |
| testar disputa com `pglite` | ele tem uma conexão só | duas conexões num Postgres de verdade |

## Como conferir
- **Velocidade:** os dois planos, com blocos e tempo, o número de linhas do teste e três rodadas.
- **Disputa:** duas conexões e `Promise.all`, dez vezes, com saldo para uma só. Uma passa, uma é recusada, o saldo bate.
- **RLS:** com o papel do app, sem conta (nenhuma linha), com A (só as de A), gravando linha de B (erro).
- **Fila:** dois trabalhadores e cem tarefas: cem feitas, nenhuma por dois.

Conferido em 25/12/2026.
