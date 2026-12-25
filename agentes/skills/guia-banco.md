---
name: guia-banco
description: Modelar tabela, mudar esquema com dados dentro, travas do Postgres, SQLite, volta, cópia de segurança e o comando de cada ferramenta de migração. Carregue antes de criar ou mudar tabela ou migração.
---
# Banco de dados

Cobre modelagem, migração e volta. Não cobre consulta lenta, disputa entre dois usuários, fila e RLS, que são do
`guia-banco-consultas`, nem a escolha de onde hospedar, que é do `guia-infra`.

## Qual caminho
Ache a mudança. "Trava" é o que o Postgres segura enquanto o comando roda.

| Mudança | Com a tabela em uso | Trava, se feita direto | Volta |
|---|---|---|---|
| criar tabela | direto | nada | apagar a tabela, se vazia |
| coluna que aceita nulo | direto, com `lock_timeout` | instante | apagar a coluna perde o que entrou nela |
| coluna com valor padrão fixo | direto; o Postgres não reescreve a tabela | instante | idem |
| coluna com padrão calculado por linha (`gen_random_uuid()`) | crie sem padrão, defina o padrão, copie em lotes | leitura e escrita, reescrevendo tudo | idem |
| índice | `CREATE INDEX CONCURRENTLY`, sozinho e fora de transação | escrita, até terminar | `DROP INDEX CONCURRENTLY` |
| chave estrangeira | `NOT VALID`; depois `VALIDATE`, em outra migração | escrita nas duas tabelas, lendo tudo | remover a restrição |
| `CHECK` | igual à chave estrangeira | leitura e escrita, lendo tudo | remover a restrição |
| único | índice único `CONCURRENTLY`, depois `ADD CONSTRAINT ... UNIQUE USING INDEX` | leitura e escrita | remover a restrição |
| tornar obrigatório | receita abaixo | leitura e escrita, lendo tudo | `DROP NOT NULL` |
| aumentar `varchar(n)`, ou trocar por `text` | direto | instante | diminuir pode falhar |
| trocar tipo (`int` para `bigint`, texto para data) | coluna nova, copiar, trocar | leitura e escrita, reescrevendo tudo | a coluna velha, enquanto existir |
| renomear coluna ou tabela | coluna nova, copiar, trocar | instante, mas o código antigo quebra na hora | renomear de novo |
| apagar coluna ou tabela | última entrega, sozinha, com cópia antes | instante | não há: só da cópia |
| valor novo num `enum` | `ALTER TYPE ... ADD VALUE`; não use o valor na mesma transação | instante | não dá para tirar |

"Instante" ainda pode parar o app: o comando entra na fila atrás de uma consulta longa, e todo mundo entra atrás dele.
Por isso `lock_timeout` vai em todos.

## Modelar
- **Tipo.** Dinheiro: inteiro em centavos (`bigint`) ou `numeric`. Instante: `timestamptz`. Dia: `date`. Texto: `text`,
  com `CHECK (length(nome) <= 120)` quando há limite. Hora de compromisso futuro: guarde também o fuso da pessoa, porque
  o horário de verão muda.
- **Chave.** `bigint GENERATED ALWAYS AS IDENTITY` por padrão. Id que aparece no endereço: `uuid`, com `uuidv7()` no
  Postgres 18 ou mais novo, que chega em ordem e não espalha o índice.
- **Lista de valores.** `text` com `CHECK (estado IN (...))` muda com facilidade; `enum` não perde valor nunca.
- **Obrigatório por padrão.** Nulo só quando "não sei" é diferente de "vazio" no produto. Dois jeitos de dizer vazio
  viram defeito em toda consulta.
- **Único com exceção.** E-mail sem diferença de maiúscula: `CREATE UNIQUE INDEX ... ON clientes (lower(email))`. Só
  entre os ativos: `... WHERE excluido_em IS NULL`.
- **Ao apagar o pai.** `CASCADE` só para o que não existe sem ele (itens do pedido). `RESTRICT` para o que tem valor
  próprio (pedido do cliente). `SET NULL` para autoria.
- **Histórico não muda.** O pedido guarda o preço e o endereço do dia, copiados. Referência ao produto não basta.
- **Muitos para muitos.** Tabela no meio, com chave primária composta e um índice no sentido contrário.
- **Várias empresas no mesmo app.** `conta_id` em toda tabela com dado delas, obrigatório, e primeiro nos índices.
- **Reserva que não pode se cruzar.** A regra mora no banco:
```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE reservas ADD CONSTRAINT reservas_sem_choque
  EXCLUDE USING gist (sala_id WITH =, tstzrange(inicio, fim) WITH &&) WHERE (cancelada_em IS NULL);
```
Das 10 às 11 e das 11 às 12 convivem; das 10h30 às 11h30 é recusada.

Três colunas `extra_1`, lista separada por vírgula dentro de um texto: pare e modele de novo antes que haja dados.

## Receitas

**Começo de toda migração em tabela com dados** (Postgres)
```sql
SET lock_timeout = '2s';        -- desiste em vez de parar o app; rode de novo em seguida
SET statement_timeout = '5min'; -- 0 no índice concorrente e no VALIDATE de tabela grande
```
Em transação, use `SET LOCAL`. Falhou por `lock_timeout`? Nada mudou: tente outra vez, com pausa, até umas dez.

**Tornar obrigatório**
```sql
-- antes: SELECT count(*) FROM clientes WHERE nome IS NULL;  decida o que fazer com essas linhas
ALTER TABLE clientes ADD CONSTRAINT clientes_nome_nn NOT NULL nome NOT VALID;  -- Postgres 18 ou mais novo
ALTER TABLE clientes VALIDATE CONSTRAINT clientes_nome_nn;                     -- outra migração
```
No 17 e nos anteriores: `CHECK (nome IS NOT NULL) NOT VALID`, `VALIDATE`, `ALTER COLUMN nome SET NOT NULL`, que
aproveita a conferência já feita, e por fim remover o `CHECK`.

**Renomear, trocar tipo ou dividir coluna**: três entregas.
1. Crie a coluna nova, que aceita nulo. O código passa a gravar nas duas e continua lendo a velha.
2. Copie em lotes. Confira a contagem. O código passa a ler a nova e continua gravando nas duas.
3. Dias depois: o código para de tocar a velha, e só então ela é apagada, em arquivo próprio. Até lá, o arquivo fica
   fora da pasta de migrações (`db/depois/`): o próximo `migrate` aplica tudo o que estiver nela.

Entre 1 e 3, voltar o código para a versão anterior funciona. É isso que as três entregas compram.

**Copiar em lotes**, por um script em `db/scripts/`, fora da migração
```ts
let ultimo = 0;
for (;;) {
  const { rows } = await db.query(
    `WITH lote AS (SELECT id FROM clientes WHERE id > $1 ORDER BY id LIMIT 1000)
     UPDATE clientes c SET nome_completo = c.nome FROM lote
     WHERE c.id = lote.id RETURNING c.id`, [ultimo]);
  if (rows.length === 0) break;
  ultimo = rows.reduce((m, r) => Math.max(m, Number(r.id)), ultimo);
  await new Promise((r) => setTimeout(r, 50)); // dá vez ao app
}
```
Cada lote é a sua transação. Imprima `ultimo`, para recomeçar dali se parar. Um `UPDATE` da tabela inteira segura todas
as linhas até o fim e dobra o tamanho dela.

**Apagar, quando o pedido manda**
1. Procure quem ainda usa: código, visão, função, relatório, outro sistema.
2. Pare de usar uma entrega antes.
3. Guarde o que vai sumir: `CREATE TABLE arquivo_clientes_nome AS SELECT id, nome FROM clientes`, na mesma transação do
   `DROP`. É a volta barata, por alguns dias. Dado pessoal não fica ali esquecido: escreva a data de apagar.

**Volta.** Escreva `down` quando a ferramenta tem; quando não tem, um arquivo com os comandos em `db/volta/`, fora da
pasta de migrações, porque o próximo `migrate` o aplicaria. Teste ida, volta e ida. Se a volta perde o que entrou
depois da ida, ela não é volta: diga o que se perde. Em produção, quase sempre se conserta para a frente, com outra
migração.

## Ferramentas de migração
Descubra a versão antes. Todas recebem o endereço por variável: aponte para o seu banco.

| Ferramenta | Criar o arquivo | Aplicar | Cuidado |
|---|---|---|---|
| Drizzle | `npx drizzle-kit generate --name x`; em branco: `--custom` | `npx drizzle-kit migrate` | trocar nome de coluna faz uma pergunta e falha sem terminal: crie a nova e apague a velha em entregas diferentes. `migrate` roda todas as pendentes numa transação só: `CONCURRENTLY` falha, e `VALIDATE` em outro arquivo não solta a trava. Aplique esses à parte. `push` não deixa arquivo |
| Prisma 6 e 7 | `npx prisma migrate dev --create-only --name x`, e edite o SQL | `npx prisma migrate deploy` | `migrate dev` pode propor zerar o banco, e pede terminal; sem ele, use `prisma migrate diff ... --script` (veja `--help`) |
| Prisma 8 | `npx prisma migration plan` | `npx prisma db migrate` | outro contrato e outros pacotes. `db update` muda o banco direto: só no descartável |
| Supabase | `npx supabase migration new x` | `npx supabase db reset`, só no local, e zera o que houver lá | `db push` vai ao projeto remoto: é da pessoa |
| Alembic (Python) | `alembic revision --autogenerate -m x` | `alembic upgrade head` | o gerador não vê troca de nome |
| Django | `python manage.py makemigrations` | `python manage.py migrate` | leia com `sqlmigrate`; índice concorrente pede `atomic = False` |
| nenhuma | arquivos `.sql` numerados | a menor que servir: `dbmate`, ou o ORM que entrar | não invente um executor |

Índice que falhou no meio fica marcado como quebrado, e `IF NOT EXISTS` o pula. Ache e recrie:
`SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;`

## SQLite
- Ao abrir cada conexão: `PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;`. O padrão
  varia entre bibliotecas, então declare.
- Tabela nova com `STRICT`; sem isso, texto entra em coluna de número. Instante vai em texto ISO ou em inteiro.
- Um escritor por vez. Transação que grava começa com `BEGIN IMMEDIATE`. O arquivo não fica em pasta de rede nem em
  serviço que apaga o disco a cada publicação.
- Mudança que o `ALTER TABLE` não faz (tipo, restrição): com `foreign_keys = OFF`, crie `clientes_novo`, copie, apague a
  velha, renomeie a nova, recrie índices e gatilhos; ligue de volta e rode `PRAGMA foreign_key_check`, que tem de voltar
  vazio. Com `foreign_keys` ligado, apagar a tabela velha apaga os filhos que têm `CASCADE`. Dentro de transação o
  `PRAGMA` não faz efeito nem dá erro. Se o executor abre uma para cada migração, não refaça a tabela ali: use
  gatilho ou índice.
- Copiar o arquivo com o app aberto dá cópia estragada. Use `VACUUM INTO 'copia.db'` ou a função de cópia da biblioteca.
- Versão abaixo da 3.51.3 tem um defeito raro que corrompe o WAL, com remendo só na 3.50.7 e na 3.44.6. O Node 24.14
  traz a 3.51.2: veja com `SELECT sqlite_version()`.
- App instalado no computador da pessoa: a migração roda na máquina dela, sem você por perto. Copie o arquivo antes,
  migre numa transação e, se falhar, abra com o de antes.

## Cópia de segurança
Antes de mudança sem volta, peça uma cópia feita na hora: `pg_dump -Fc "$URL" -f antes.dump`, ou o botão do provedor.
Ela só conta depois de restaurada num banco vazio, com `pg_restore`, e com as contagens conferidas. Não guarde dump na
pasta do projeto: ele leva dado de cliente para o Git.

## Dado pessoal
- Cada coluna com dado de gente tem para que serve e até quando fica. Sem finalidade, não crie. Saúde, religião,
  biometria e dado de criança: avise na entrega.
- Deixe um caminho para achar, exportar e apagar tudo de uma pessoa: uma consulta por tabela, partindo do id dela.
  Marcar como excluído não apaga. O que a lei manda guardar (nota fiscal) fica, sem o resto.
- Registro, fila, arquivo e cópia de segurança também contam. A cópia tem prazo.
- Vazamento com risco: aviso à ANPD e às pessoas em 3 dias úteis, com o dobro para empresa pequena, e registro guardado
  por 5 anos. Guarde quem acessou o quê, para poder responder.
- Por que pode guardar e por quanto tempo é decisão da pessoa: leve em `perguntas`, com uma sugestão.

## Bibliotecas

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| esquema e consulta em TS | `drizzle-orm` com `drizzle-kit` | o projeto tem outro | Apache-2.0; MIT |
| modelos prontos em TS | `prisma` | para misturar receita da 7 com a 8 | Apache-2.0 |
| montar consulta com tipos | `kysely` | quer modelos e relações | MIT |
| SQLite no Node | `better-sqlite3`, ou `node:sqlite` para não compilar nada | muitas máquinas gravam | MIT |
| Postgres de teste no Node | `@electric-sql/pglite` | provar trava ou disputa | Apache-2.0 |
| Postgres de teste em contêiner | `@testcontainers/postgresql` | não há Docker | MIT |
| conferir migração de Postgres | `squawk-cli` | outro banco | Apache-2.0 ou MIT |
| Python | `sqlalchemy` com `alembic` | é Django | MIT |

No npm, `pgroll` é outro projeto; no PyPI, `eugene` também. Não os instale por esse caminho. A conferência do Atlas é
paga.

## Como conferir
1. Do zero: aplique todas num banco vazio.
2. Sobre dados: aplique até a anterior, grave linhas boas e ruins (nulo, repetido, órfão, texto comprido, acento),
   conte, aplique a nova, conte de novo.
3. Código antigo: rode os testes que já existiam, antes de mudar o código.
4. Volta: ida, volta, ida.
5. Recusa: um teste que grava o dado errado e espera erro.
6. `npx squawk-cli --pg-version=<a do projeto> <arquivo>` aponta trava; sai com 1 se há aviso. Sem aviso não quer dizer
   seguro: ele não sabe o tamanho da tabela nem quem usa a coluna.
7. Chave estrangeira sem índice, no Postgres (tem de voltar vazia):
```sql
SELECT c.conrelid::regclass AS tabela, c.conname FROM pg_constraint c
WHERE c.contype = 'f' AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indpred IS NULL
  AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey);
```

Conferido em 25/12/2026.
