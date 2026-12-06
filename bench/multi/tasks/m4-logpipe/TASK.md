# Pipeline de logs de acesso: ingestão → transformação → relatório

Implemente em `src/` (ESM, Node 22, **sem dependências**) um analisador de logs de servidor web em três camadas com interfaces fixadas abaixo, mais a função `runPipeline` que as encadeia. Os testes ocultos testam cada camada isoladamente (com registros montados à mão) e o pipeline inteiro.

| arquivo | exporta |
|---|---|
| `src/ingest.js` | `ingest`, `parseCLF`, `parseJSONLine`, `parseLogfmt`, `detectFormat`, `splitTarget`, `parseDurationMs`, `IngestError` |
| `src/transform.js` | `getField`, `matches`, `where`, `normalizePath`, `bucket`, `aggregate`, `sortRows`, `sessionize`, `classifyUA`, `detectSpikes` |
| `src/report.js` | `formatValue`, `render` |
| `src/index.js` | reexporta tudo (já pronto) e implementa `runPipeline` |

Rode `node --test test/`.

## 1. O registro normalizado (contrato entre as camadas)

Os parsers de linha devolvem **exatamente** estas 11 chaves; `ingest` acrescenta `line` (número da linha no texto, base 1):

| chave | tipo | padrão |
|---|---|---|
| `ts` | número (ms desde a época, UTC) | (obrigatório) |
| `ip`, `user`, `method`, `path`, `referer`, `ua` | string ou `null` | `null` |
| `query` | objeto string → string | `{}` |
| `status` | inteiro 100–599 ou `null` | `null` |
| `bytes` | inteiro ≥ 0 | `0` |
| `durationMs` | número ≥ 0 ou `null` | `null` |

`method` sempre em maiúsculas. Toda falha de parsing lança `IngestError` (subclasse de `Error`) com uma destas mensagens exatas: `formato desconhecido`, `linha CLF inválida`, `data inválida`, `requisição inválida`, `método inválido`, `status inválido`, `JSON inválido`, `JSON não é objeto`, `sem timestamp`, `timestamp inválido`, `bytes inválido`, `duração inválida`, `aspas não fechadas`, `logfmt inválido`.

## 2. Ingestão (`src/ingest.js`)

### `splitTarget(target)` → `{ path, query }`
Se começar com esquema e autoridade (`https://host:porta`), descarta-os. Descarta `#fragmento`. Divide no primeiro `?`. `path` é decodificado com `decodeURIComponent`; se falhar, cada `%XX` é decodificado isoladamente quando isso for válido e fica literal quando não for (`/x%ZZ%41%C3` → `/x%ZZA%C3`). Caminho vazio → `/`. Query: pares separados por `&` (vazios ignorados), divididos no primeiro `=` (sem `=` o valor é `''`), `+` vira espaço antes de decodificar (mesma decodificação tolerante), chave vazia é ignorada, chave repetida: vale a **última**.

### `parseDurationMs(v)`
Número finito ≥ 0 → ele mesmo (ms). String (aparada) `^(\d+(\.\d+)?)(us|µs|ms|s|m)?$` → ms (sem unidade = ms; `us`/`µs` = 0,001 ms), arredondado para 3 casas decimais (`Math.round(x * 1000) / 1000`). Qualquer outra coisa → `duração inválida`.

### `parseCLF(line)`: formato comum/combinado do Apache
`ip ident user [data] "requisição" status bytes`, opcionalmente seguido de ` "referer" "user-agent"` e, depois disso, opcionalmente de ` segundos` (tempo de resposta decimal). Separadores são **um** espaço. Campos entre aspas aceitam `\"` e `\\` (escapes removidos: `\x` → `x`). Linha fora desse formato → `linha CLF inválida` (status precisa ter 3 dígitos; bytes é dígitos ou `-`).
- `ip` e `user`: `-` → `null`. `ident` é ignorado.
- data `dd/Mon/aaaa:HH:MM:SS ±hhmm` com meses em inglês (`Jan`…`Dec`, exatamente assim); dia inexistente no mês, hora > 23, minuto/segundo > 59 ou mês desconhecido → `data inválida`. `ts` é convertido para UTC usando o fuso.
- requisição: `-` → `method` e `path` `null`. Senão, dividida por espaço simples em 2 ou 3 partes não vazias (`MÉTODO alvo [protocolo]`), senão `requisição inválida`; método só com letras (senão `método inválido`), guardado em maiúsculas; o alvo passa por `splitTarget`.
- status fora de 100–599 → `status inválido`. bytes `-` → 0.
- referer e user-agent: `-` ou vazio → `null`.
- tempo de resposta em segundos → `durationMs = Math.round(segundos * 1e6) / 1e3`.

### Campos por nome (JSON e logfmt)
Os dois formatos produzem um conjunto de campos nome → valor, normalizado assim (para cada destino vale o **primeiro** apelido presente e não nulo):
- `ts` ← `time` | `ts` | `timestamp` (ausente → `sem timestamp`). Número, ou string só de dígitos com fração opcional: valores `< 1e11` são segundos (× 1000), os demais já são ms; resultado arredondado para inteiro. String ISO `AAAA-MM-DDTHH:MM[:SS[.fff]]` **com** `Z` ou `±HH:MM` → `Date.parse`. Qualquer outra coisa (inclusive ISO sem fuso) → `timestamp inválido`.
- `ip` ← `ip` | `remote_addr` | `client`; `user` ← `user`; `referer` ← `referer` | `referrer`; `ua` ← `ua` | `user_agent` (convertidos com `String`).
- `method` ← `method`: string só de letras (senão `método inválido`), em maiúsculas.
- `path`/`query` ← `url` | `path` | `uri`, via `splitTarget`.
- `status` ← `status` | `code`: número inteiro ou string de dígitos, 100–599; senão `status inválido`.
- `bytes` ← `bytes` | `size`: inteiro ≥ 0 ou string de dígitos; senão `bytes inválido`.
- `durationMs`: se houver `duration_ms` (número ≥ 0 ou string decimal) usa-o em ms; senão `duration` (segundos, mesma conversão do CLF); senão `latency` | `dur` via `parseDurationMs`. Valor ruim → `duração inválida`.
- Outros campos são ignorados.

### `parseJSONLine(line)`
`JSON.parse` (falha → `JSON inválido`); precisa ser objeto que não é array (`JSON não é objeto`); depois a normalização acima.

### `parseLogfmt(line)`
Pares `chave=valor` separados por espaços/tabs. Chave: caracteres até `=`, espaço ou tab; vazia ou contendo `"` → `logfmt inválido`. Chave sem `=` vale `'true'`. Valor sem aspas vai até o próximo espaço/tab e não pode conter `"` (senão `logfmt inválido`). Valor entre aspas aceita `\"`, `\\` e `\n`; sem aspa de fechamento → `aspas não fechadas`; depois da aspa de fechamento só pode vir espaço/tab ou fim (`logfmt inválido`). Todos os valores são strings; depois a normalização acima.

### `detectFormat(line)` e `ingest(text, { format = 'auto' })`
- `detectFormat` (sobre a linha aparada): começa com `{` → `'json'`; casa a forma do CLF → `'clf'`; começa com `chave=` (chave sem espaço, `=` nem `"`) → `'logfmt'`; senão `null`.
- `ingest`: `format` é `'auto'`, `'clf'`, `'json'` ou `'logfmt'` (outro → `RangeError`). Divide o texto em linhas (`\n` ou `\r\n`), apara cada linha, ignora as vazias e as que começam com `#`. Cada linha é parseada pelo formato forçado ou detectado (não detectado → `formato desconhecido`). Devolve `{ records, errors }`: os registros em ordem, cada um com `line`, e os erros `{ line, reason }` com a mensagem do `IngestError`. Erros que não são `IngestError` propagam.

## 3. Transformação (`src/transform.js`)

- `getField(obj, caminho)`: caminho com pontos (`query.page`); só propriedades próprias; qualquer passo ausente ou sobre não-objeto → `undefined`.
- **Ordem de valores** (usada por `aggregate`, `sortRows`, `sessionize`): tipos diferentes ordenam por `boolean < number < string`; números numericamente; strings por unidades UTF-16; `false < true`.
- `matches(rec, cond)` / `where(records, cond)`: `cond` é um objeto (senão `TypeError`); todas as chaves precisam valer (E). `where` devolve um **novo** array; `cond` `undefined` → cópia de tudo.
  - chave `$and` / `$or` (array de condições, senão `TypeError`), `$not` (uma condição); outra chave com `$` → `TypeError`.
  - chave de campo (com pontos) e valor primitivo/`null`: igualdade estrita, com campo ausente equivalendo a `null`. Valor array ou objeto que não seja de operadores → `TypeError`.
  - objeto de operadores (todas as chaves com `$`, ao menos uma; misturado → `TypeError`): `$eq`, `$ne` (igualdade como acima), `$gt`, `$gte`, `$lt`, `$lte` (verdadeiros só se campo e argumento forem os dois números ou as duas strings), `$in`/`$nin` (argumento array, senão `TypeError`), `$prefix` (campo string que começa com o argumento), `$regex` (campo string que casa `new RegExp(arg)`), `$exists` (campo não nulo/ausente igual a `Boolean(arg)`). Operador desconhecido → `TypeError`.
- `normalizePath(path)`: `null`/`undefined` → `null`. Divide por `/` descartando segmentos vazios; segmento só de dígitos → `:id`; UUID (8-4-4-4-12 hex, sem diferenciar maiúsculas) → `:uuid`; hex com 16+ caracteres contendo ao menos um dígito → `:hash`. Resultado `'/' + segmentos.join('/')`.
- `bucket(ts, size)`: `size` é `'minute'`, `'hour'`, `'day'`, `'week'` (segunda-feira 00:00 UTC da semana), `'month'` (dia 1, 00:00 UTC) ou inteiro positivo em ms (`Math.floor(ts / size) * size`); outro → `RangeError` (mesmo se `ts` for inválido). `ts` não numérico → `null`.
- `aggregate(records, { groupBy = [], metrics = {} })`:
  - cada item de `groupBy` é `'campo'` (valor do campo, ausente → `null`) ou `'campo:tamanho'` (balde do valor numérico; `tamanho` como em `bucket`, dígitos viram número; não numérico → `null`; tamanho inválido → `RangeError`). A chave na linha de saída é o nome do campo (antes do `:`).
  - métricas `{ nomeDeSaída: spec }`: `'count'`; `'sum:campo'` (soma dos valores numéricos finitos; nenhum → 0); `'avg:campo'`, `'min:campo'`, `'max:campo'` (nenhum valor numérico → `null`); `'pN:campo'` com `N` decimal em (0, 100] (fora → `RangeError`): percentil por posição mais próxima (ordena os numéricos, posição `max(1, ceil(N/100 × n))`, base 1; nenhum → `null`); `'distinct:campo'` (quantidade de valores distintos não nulos); `{ rate: condição }` (fração dos registros do grupo que casam a condição; grupo vazio → `null`). Outra spec → `TypeError`.
  - uma linha por grupo existente, com as chaves de grupo seguidas das métricas, ordenadas por `sortRows(linhas, nomesDosGrupos)`. Sem `groupBy` devolve **sempre uma** linha (mesmo sem registros); com `groupBy` e sem registros, `[]`.
- `sortRows(rows, spec = [])`: novo array; cada item é `'campo'`, `'+campo'` (crescente) ou `'-campo'` (decrescente), com pontos permitidos; valores `null`/ausentes ficam **sempre no fim**, nos dois sentidos; empate total mantém a ordem original (estável).
- `sessionize(records, { key = 'ip', gapMs = 1800000 })`: ignora registros com chave nula/ausente ou `ts` não numérico. Para cada chave, ordena por `ts` (empate: ordem de entrada); começa sessão nova quando `ts − fim da sessão atual > gapMs` (estritamente). Sessão: `{ key, start, end, count, paths, durationMs }` com `paths` = caminhos não nulos distintos na ordem da primeira ocorrência e `durationMs = end − start`. Resultado ordenado por `start` e, no empate, pela chave.
- `classifyUA(ua)`: vazio/nulo → `null`; casa `/bot|crawler|spider|curl|wget|python-requests|httpclient/i` → `'bot'`; senão `/Mobile|Android|iPhone|iPad/` → `'mobile'`; senão `/Windows|Macintosh|X11|Linux/` → `'desktop'`; senão `'outro'`.
- `detectSpikes(rows, campo, { window = 3, factor = 2 })`: `window` inteiro ≥ 1 e `factor > 0` (senão `RangeError`). Percorre em ordem e devolve cópias rasas com `baseline` e `spike`: `baseline` = média dos últimos `window` valores **numéricos** vistos antes da linha (`null` se ainda não houver `window` deles); `spike` = o valor da linha é número e `> baseline × factor` (sem baseline → `false`). Valores não numéricos não entram no histórico. Não altera as linhas de entrada.

## 4. Relatório (`src/report.js`)

### `formatValue(v, format = 'raw')`
Formatos: `raw`, `int`, `dec`, `pct`, `ms`, `bytes`, `date`, `day` (outro → `RangeError`). `null`/`undefined` → `'-'` em todos. Valor não numérico (ou não finito) num formato numérico, e qualquer valor em `raw`: objetos/arrays → `JSON.stringify`, resto `String`.
- `int`: `toFixed(0)` com milhar `,` (`1,234,568`); `dec`: `toFixed(2)` com milhar; negativo que arredonda para zero sai sem `-` (`0.00`).
- `pct`: `(v × 100).toFixed(1) + '%'`.
- `ms`: `< 1000` → `'<round(v)> ms'`; `< 60000` → `'<(v/1000).toFixed(2)> s'`; senão segundos totais `round(v/1000)` como `'<min>m <ss>s'` (segundos com 2 dígitos).
- `bytes`: `< 1024` → `'<round(v)> B'`; senão divide por 1024 até ficar `< 1024` ou chegar em TiB: `'<x.toFixed(1)> KiB|MiB|GiB|TiB'`.
- `date`: `'AAAA-MM-DD HH:MM'` (UTC); `day`: `'AAAA-MM-DD'`.

### `render(rows, { format = 'text', columns, title })`
- `format`: `text`, `markdown`, `csv`, `json` (outro → `RangeError`).
- `columns`: array de strings (= `{ key }`) ou `{ key, label = key, format = 'raw', align }`; padrão: chaves da primeira linha (nenhuma linha → nenhuma coluna). `align` é `left`/`right` (outro → `RangeError`); padrão `right` se o formato for `int`, `dec`, `pct`, `ms` ou `bytes`, ou se for `raw` e a coluna tiver ao menos um valor não nulo e todos os não nulos forem números; senão `left`.
- **text**: com `title`, primeiro a linha do título e uma linha de `=` do mesmo comprimento. Sem colunas: só `(sem dados)`. Senão: largura de cada coluna = maior comprimento (`.length`) entre o rótulo e as células formatadas; linha de rótulos e linhas de dados alinhadas conforme a coluna; abaixo dos rótulos, uma linha de `-` com a largura de cada coluna; colunas separadas por **dois espaços**; espaços no fim de cada linha removidos; sem linhas de dados, `(sem dados)` depois do separador. Toda linha termina em `\n`.
- **markdown**: com `title`, `## título` e uma linha vazia. Sem colunas, nada mais. Cabeçalho `| a | b |`, separador `| :--- | ---: |` (`:---` à esquerda, `---:` à direita), linhas com células formatadas; `|` dentro de rótulos/células vira `\|`. Cada linha termina em `\n`.
- **csv**: ignora `title` e formatos; cabeçalho com os rótulos e valores crus (`null`/`undefined` → vazio, objetos → JSON, resto `String`); campo com `,` `"` `\r` ou `\n` vai entre aspas com `"` duplicadas; cada linha termina em `\n`; sem colunas → `''`.
- **json**: ignora `title` e formatos; `JSON.stringify(arr, null, 2) + '\n'`, onde `arr` tem um objeto por linha com as `key` das colunas e os valores crus (`undefined` → `null`).

## 5. `runPipeline(text, config = {})` (em `src/index.js`)
Executa, nesta ordem, só as etapas configuradas:
1. `ingest(text, { format: config.format ?? 'auto' })`;
2. `where(registros, config.where)`;
3. `config.routes` → acrescenta `route: normalizePath(path)` a cada registro (cópias);
4. `config.uaClass` → acrescenta `client: classifyUA(ua)`;
5. `config.sessions` (`true` ou opções) → as linhas passam a ser as sessões de `sessionize`;
6. `config.groupBy` ou `config.metrics` → `aggregate`;
7. `config.having` → `where` sobre as linhas;
8. `config.spikes` (`{ field, window, factor }`) → `detectSpikes`;
9. `config.sort` → `sortRows`; `config.limit` → primeiras N linhas;
10. `render(linhas, config.output ?? {})`.

Devolve `{ rows, errors, output }` (`errors` vem da ingestão).
