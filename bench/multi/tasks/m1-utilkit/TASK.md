# Biblioteca de utilidades: cinco módulos independentes atrás de uma fachada

Implemente em `src/` (ESM, Node 22, **sem dependências**, só `node:*` se precisar) cinco módulos independentes. A fachada `src/index.js` já existe e reexporta os nomes abaixo; não mude os nomes nem os arquivos. Os módulos não dependem uns dos outros.

| arquivo | exporta |
|---|---|
| `src/csv.js` | `parseCSV`, `stringifyCSV`, `CsvError` |
| `src/datetime.js` | `formatDate`, `parseDuration`, `formatDuration`, `relativeTime` |
| `src/cron.js` | `parseCron`, `matches`, `nextRun`, `nextRuns` |
| `src/schema.js` | `validate` |
| `src/template.js` | `render`, `TemplateError` |

Rode `node --test test/` para conferir. Há testes ocultos extensos cobrindo cada regra abaixo.

---

## 1. `src/csv.js`

### `parseCSV(text, options = {})`
Opções: `delimiter` (padrão `,`), `quote` (padrão `"`), `header` (padrão `false`), `skipEmptyLines` (`false`), `trim` (`false`), `comment` (`null` ou um caractere), `strict` (`false`). `delimiter`, `quote` e `comment` devem ter exatamente um caractere, senão `TypeError`.

- Devolve um array de registros; cada registro é um array de strings.
- Um BOM (`﻿`) no início do texto é descartado. Texto vazio devolve `[]`.
- Terminadores de linha: `\r\n`, `\n` e `\r` sozinho. Um terminador no fim do texto **não** cria registro extra. Uma linha vazia no meio produz o registro `['']` (com `skipEmptyLines`, registros vindos de linhas vazias, ou, com `trim`, de linhas só com espaços/tabs, são removidos; `,` produz `['', '']` e `""` produz `['']`, e nenhum dos dois é vazio).
- Campo citado: começa com `quote` logo no início do campo. Dentro dele, `quote` duplicado vira um `quote` literal, e delimitadores e quebras de linha (preservadas como estão, `\r\n` inclusive) são literais. Depois da aspa de fechamento só pode vir delimitador, fim de linha ou fim do texto; qualquer outra coisa é erro. Uma aspa no meio de um campo **não citado** é literal (`ab"c` → `ab"c`).
- `trim: true`: remove espaços e tabs nas pontas de campos não citados; em campos citados ignora espaços/tabs antes da aspa de abertura e depois da de fechamento (o conteúdo citado fica intacto). Sem `trim`, espaços são preservados e `  "b" ` é um campo não citado.
- `comment`: um registro que **começa** com esse caractere (no início da linha, fora de aspas) é ignorado por inteiro.
- `strict: true`: todos os registros (depois de `skipEmptyLines`) devem ter o mesmo número de campos do primeiro; senão `CsvError` com `line` = linha onde o registro começa e `column` = 1.
- `header: true`: o primeiro registro dá os nomes; devolve um array de objetos (um por registro seguinte). Nome repetido ganha sufixo: o segundo `id` vira `id_2`, o terceiro `id_3`. Campo faltando vira `''`. Campos que sobram vão, em ordem, para a chave `_extra` (array); se não sobrar nada, a chave `_extra` não existe. Sem registros de dados (ou texto vazio) devolve `[]`.
- Erros de sintaxe lançam `CsvError` (subclasse de `Error`) com `line` e `column` (base 1; a coluna conta caracteres na linha física, e uma quebra dentro de aspas avança a linha): aspas não fechadas → posição da aspa de abertura; caractere inesperado depois da aspa de fechamento → posição desse caractere.

### `stringifyCSV(rows, options = {})`
Opções: `delimiter`, `quote`, `eol` (padrão `\n`), `columns`.
- `rows` é um array de arrays, ou um array de objetos. Com objetos, a primeira linha é o cabeçalho com `columns` (ou as chaves do primeiro objeto, na ordem) e cada objeto vira uma linha com essas colunas.
- `null`/`undefined` → campo vazio; números e outros valores → `String(v)`.
- Um campo é citado **somente** se contém o delimitador, a aspa, `\r` ou `\n`, ou começa ou termina com espaço ou tab. Aspas internas são duplicadas. A string vazia não é citada.
- Cada registro é seguido de `eol` (inclusive o último). `rows` vazio → `''`.

## 2. `src/datetime.js`
Todas as datas são interpretadas em **UTC**. Datas podem ser `Date` ou número (ms desde a época); data inválida → `RangeError`.

### `formatDate(date, pattern)`
Substitui tokens no padrão; o resto é copiado. Um trecho entre colchetes `[...]` é literal (os colchetes somem). Sempre casa o token mais longo possível.

| token | saída | token | saída |
|---|---|---|---|
| `YYYY` | ano com 4 dígitos (zeros à esquerda) | `YY` | 2 últimos dígitos do ano |
| `MMMM` | `janeiro` … `dezembro` | `MMM` | `jan fev mar abr mai jun jul ago set out nov dez` |
| `MM` / `M` | mês `01`–`12` / `1`–`12` | `DD` / `D` | dia do mês com/sem zero |
| `DDDD` / `DDD` | dia do ano com 3 dígitos / sem zeros | `Q` | trimestre `1`–`4` |
| `dddd` | `domingo`, `segunda-feira`, `terça-feira`, `quarta-feira`, `quinta-feira`, `sexta-feira`, `sábado` | `ddd` | `dom seg ter qua qui sex sáb` |
| `d` | dia da semana `0` (domingo) a `6` | `HH` / `H` | hora 00–23 com/sem zero |
| `hh` / `h` | hora 12h (`12`, `01`…`11`) com/sem zero | `A` / `a` | `AM`/`PM` / `am`/`pm` |
| `mm` / `m` | minuto com/sem zero | `ss` / `s` | segundo com/sem zero |
| `SSS` | milissegundos com 3 dígitos | `WW` / `W` | semana ISO 8601 com/sem zero |
| `GGGG` | ano ISO da semana (4 dígitos) | | |

Semana ISO: começa na segunda; a semana 1 é a que contém a primeira quinta-feira do ano (então 3/1/2021 é `2020-W53` e 30/12/2024 é `2025-W1`).

### `parseDuration(str)`
- Componentes `<número><unidade>`, com espaços opcionais entre componentes e entre número e unidade. Número: inteiro ou decimal (`1.5`, `.5`). Unidades: `w` (semana), `d`, `h`, `m`, `s`, `ms`.
- As unidades aparecem em ordem estritamente decrescente e no máximo uma vez (`1h30m` ok; `30m1h` e `1h1h` são erro). Uma unidade não pode ser seguida de outra letra (`1min` é erro).
- Uma string que é só um número (`"1500"`) significa milissegundos. Um `-` inicial nega tudo (`-1m 1s` → `-61000`).
- Devolve milissegundos arredondados para inteiro. Vazio, só espaços, unidade desconhecida, número sem unidade depois de componentes (`1h30`) → `SyntaxError`.

### `formatDuration(ms, { style = 'short', largest = Infinity } = {})`
- `ms` não numérico ou não finito → `TypeError`. Arredonda `|ms|` para inteiro e decompõe em dias, horas, minutos, segundos e ms (sem semanas).
- `largest`: mantém no máximo `largest` unidades a partir da maior não nula; o que sobra abaixo da última mantida é arredondado (metade para cima) nessa unidade, com transporte para as maiores (ex.: `23h 59m 59s 999ms` com `largest: 2` → `1d`).
- Componentes nulos são omitidos. Zero → `0ms` / `0 milissegundos`.
- `short`: `1d 2h 3m 4s 5ms` (separados por espaço). `long`: `1 dia`, `2 horas`, `1 minuto`, `3 segundos`, `1 milissegundo`… (singular só para 1); dois itens `A e B`; três ou mais `A, B e C`.
- Negativo (e não nulo depois de arredondar): prefixo `-`.

### `relativeTime(date, now = Date.now())`
`diff = (date − now)` em segundos, `a = |diff|`. Faixas: `a < 45` → `agora`; `a < 45 min` → minutos; `a < 22 h` → horas; `a < 26 dias` → dias; `a < 320 dias` → meses de 30 dias; senão anos de 365 dias. `n = max(1, round(a / tamanho_da_unidade))`. Saída `há N unidade(s)` no passado e `em N unidade(s)` no futuro, com singular para 1: `minuto(s)`, `hora(s)`, `dia(s)`, `mês`/`meses`, `ano(s)`.

## 3. `src/cron.js`
Expressões com 5 campos separados por espaços: minuto (0–59), hora (0–23), dia do mês (1–31), mês (1–12 ou `JAN`–`DEC`), dia da semana (0–7, 0 e 7 = domingo, ou `SUN`–`SAT`). Nomes sem diferença de maiúsculas. Avaliação sempre em UTC.

- Cada campo é uma lista separada por vírgulas de itens: `*`, `n`, `a-b`, `*/s`, `a-b/s`, `n/s` (= de `n` até o máximo do campo, passo `s`). Nomes valem em qualquer posição de número.
- Macros: `@yearly`/`@annually` (`0 0 1 1 *`), `@monthly` (`0 0 1 * *`), `@weekly` (`0 0 * * 0`), `@daily`/`@midnight` (`0 0 * * *`), `@hourly` (`0 * * * *`).
- Erros → `SyntaxError`: número de campos diferente de 5, valor fora da faixa, `a > b`, passo 0 ou não numérico, item vazio, nome desconhecido, mais de um `-` ou de um `/`, macro desconhecida.

### `parseCron(expr)`
Devolve `{ minutes, hours, days, months, weekdays, daysRestricted, weekdaysRestricted }`: cada lista com os valores permitidos, ordenados e sem repetição (o 7 do dia da semana vira 0). `daysRestricted`/`weekdaysRestricted` são `false` quando o texto do campo começa com `*` (inclusive `*/2`) e `true` caso contrário.

### Regra do dia
Se `daysRestricted` **e** `weekdaysRestricted`, um dia casa quando casa o dia do mês **ou** o dia da semana. Caso contrário, os dois precisam casar (um campo que começa com `*` aceita conforme sua lista; `*/2` no dia do mês continua exigindo dia ímpar).

### `matches(expr, date)`, `nextRun(expr, from = Date.now())`, `nextRuns(expr, from, count)`
- `matches`: o minuto de `date` (segundos ignorados) casa a expressão.
- `nextRun`: o primeiro início de minuto **estritamente depois** de `from` que casa; `Date`. Se nada casar nos próximos 8 anos (ex.: `0 0 30 2 *`), devolve `null`. Precisa ser rápido (pular meses/dias/horas inteiros).
- `nextRuns`: os próximos `count` instantes encadeados (array de `Date`); para quando `nextRun` dá `null`. `count` inteiro ≥ 0, senão `RangeError`.

## 4. `src/schema.js`: `validate(schema, data)`
Subconjunto de JSON Schema 2020-12. Devolve `{ valid, errors }`, `errors` = array de `{ path, keyword, message }`. `path` é o JSON Pointer da instância com erro (`''` na raiz, `/itens/0/nome`; `~` vira `~0` e `/` vira `~1`). A ordem dos erros não importa, mas o conjunto de pares `(path, keyword)` sim.

- Schemas booleanos: `true` aceita tudo; `false` rejeita tudo com `keyword: 'false'`.
- `type` (string ou array): `null`, `boolean`, `object`, `array`, `number`, `integer` (`Number.isInteger`), `string`. Todo inteiro também é `number`.
- **Cada palavra-chave só se aplica a instâncias do seu tipo e é independente das outras**: `minLength` ignora não strings, `minimum` ignora não números, `required` ignora não objetos etc. Uma falha de `type` não impede as outras palavras-chave de serem avaliadas.
- `enum`, `const`: igualdade profunda (objetos sem considerar ordem de chaves; arrays em ordem).
- Números: `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum` (valores numéricos, estilo 2020-12), `multipleOf` (tolerante a ponto flutuante: `0.3` é múltiplo de `0.1`).
- Strings: `minLength`, `maxLength` (contam *code points*: um emoji conta 1), `pattern` (expressão regular com flag `u`, **não** ancorada).
- Arrays: `minItems`, `maxItems`, `uniqueItems` (igualdade profunda; um erro só), `prefixItems` (schemas posicionais), `items` (aplica-se aos itens depois dos de `prefixItems`, ou a todos), `contains` (pelo menos um item casa; um erro com keyword `contains` no caminho do array).
- Objetos: `properties`, `patternProperties` (regex com flag `u`, não ancorada), `additionalProperties` (aplica-se às chaves que não estão em `properties` nem casam nenhum `patternProperties`; `false` gera um erro **no caminho da propriedade extra** com keyword `additionalProperties`; um schema é validado contra o valor), `required` (um erro por propriedade faltante, no caminho do objeto), `minProperties`, `maxProperties`, `dependentRequired` (`{ a: ['b'] }`: se `a` existe, `b` precisa existir; um erro por dependência faltante, no caminho do objeto).
- Composição: `allOf` (os erros dos subschemas são repassados como estão); `anyOf`, `oneOf` (exatamente um casa) e `not` geram **um único** erro com a própria keyword, no caminho da instância, sem repassar erros internos. `if`/`then`/`else`: se `if` casa, os erros de `then` são repassados; senão os de `else`; `if` sozinho nunca gera erro.
- `$ref`: `#` (o schema raiz) ou ponteiro local `#/caminho/até/schema` (com `~0`/`~1`), resolvido a partir do schema raiz passado a `validate`; vale para `$defs`, `definitions` ou qualquer caminho. As outras palavras-chave ao lado de `$ref` também valem. Referências recursivas devem funcionar. Ref que não resolve → lança `Error`.
- Palavras-chave desconhecidas são ignoradas.

## 5. `src/template.js`: `render(template, view = {}, partials = {})`
Subconjunto do Mustache. Tags com delimitadores `{{` e `}}`; o caractere de tipo vem **logo depois** do delimitador de abertura; espaços em volta do nome são ignorados (`{{ nome }}`).

- `{{nome}}`: valor com escape HTML de `& < > " '` → `&amp; &lt; &gt; &quot; &#39;`. `{{{nome}}}` e `{{& nome}}`: sem escape. `null`/`undefined` → vazio; qualquer outro valor (inclusive `0` e `false`) → `String(valor)`.
- Busca de nomes: `.` é o contexto atual (topo da pilha). Para `a.b.c`, procura `a` do topo para a base da pilha de contextos (o primeiro objeto que tem a propriedade, com `in`), e então segue `.b.c` só dentro desse valor (sem voltar a procurar na pilha); se algo no caminho não existir, o resultado é vazio. Se o valor final for função, é chamada com `this` = objeto que a contém, e o retorno é usado.
- Seção `{{#nome}}…{{/nome}}`: valor falso (`false`, `null`, `undefined`, `0`, `''`, `NaN`) ou array vazio → não renderiza; array → renderiza uma vez por item, com o item empilhado; `true` → renderiza uma vez sem empilhar; qualquer outro valor → renderiza uma vez com o valor empilhado.
- Invertida `{{^nome}}…{{/nome}}`: renderiza só se o valor é falso ou array vazio.
- Comentário `{{! … }}` (pode ter várias linhas): some.
- Parcial `{{> nome}}`: renderiza `partials[nome]` com a pilha de contexto atual; parcial inexistente → vazio. Parciais podem ser recursivas. O texto da parcial é sempre lido com os delimitadores padrão `{{ }}`.
- Troca de delimitadores `{{=<% %>=}}`: os dois novos delimitadores (sem espaços e sem `=`) valem do ponto em diante no mesmo template. Com delimitadores trocados, o triplo vira `<%{nome}%>`.
- **Linha isolada (standalone)**: uma linha cujo conteúdo é só espaços/tabs e **exatamente uma** tag de seção, seção invertida, fechamento, comentário, parcial ou troca de delimitadores é removida por inteiro (os espaços e a quebra `\n` ou `\r\n` dela somem; vale também para a última linha sem quebra). Para uma parcial isolada, a indentação da linha (espaços antes da tag) é prefixada a cada linha **não vazia** do texto da parcial antes de renderizá-la. Linhas com interpolação, com texto ou com duas ou mais tags nunca são isoladas.
- Erros → `TemplateError` (subclasse de `Error`): tag sem fechamento, tag sem nome (`{{}}`), seção não fechada, fechamento sem abertura ou com nome diferente da seção aberta, troca de delimitadores inválida.
