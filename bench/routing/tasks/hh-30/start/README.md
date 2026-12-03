# csv-import

Módulos: `src/tokenizer.mjs` (parser streaming), `src/writer.mjs`, `src/dates.mjs`, `src/coerce.mjs`, `src/import.mjs`.

## Contrato

### Tokenizer (`CsvParser`)
- `new CsvParser({delimiter = ","})`, `push(chunk) -> string[][]` devolve os registros completados por aquele pedaço, `end() -> string[][]` devolve o que sobrou. O resultado deve ser idêntico para QUALQUER forma de repartir o texto em pedaços (inclusive pedaços de 1 caractere ou vazios).
- Fim de registro: `\n`, `\r\n` ou `\r` sozinho. Linhas totalmente vazias são ignoradas; uma linha `""` é um registro com um campo vazio. Newline final opcional.
- Aspas só abrem campo quando estão no início do campo; `""` dentro de campo entre aspas é uma aspa literal; aspas no meio de campo sem aspas são literais; texto depois do fechamento das aspas, até o delimitador, é anexado ao campo.
- Um BOM (U+FEFF) só é ignorado se for o primeiríssimo caractere do fluxo.
- Campo entre aspas sem fechar até o fim: `end()` lança `CsvError`.

### Writer (`stringify(records, {delimiter, eol})`)
- Um campo é escrito entre aspas (com `"` dobrado) se contiver o delimitador, `"`, `\n`, `\r`, ou começar/terminar com espaço ou tab. Um registro de um único campo vazio é escrito `""` (senão viraria linha em branco). `stringify` seguido de parse devolve exatamente os registros originais.

### Datas (`parseDate`, `formatDate`)
- Formatos: `YYYY-MM-DD`; `YYYY-MM-DDTHH:mm[:ss[.f{1,9}]]` com sufixo `Z` ou `±HH:MM` (sem sufixo = UTC); `DD/MM/YYYY` com ` HH:mm[:ss]` opcional (UTC). Ano sempre com 4 dígitos (0050 é o ano 50). Datas impossíveis (30/02, 31/04, 29/02 de ano não bissexto, hora 24, minuto/segundo 60+) lançam `DateError`. Frações além de milissegundos são truncadas (não arredondadas). Devolve ms desde a época (número).
- `formatDate(ms)` -> `YYYY-MM-DDTHH:mm:ss.sssZ`, ano com 4 dígitos; fora de 0000..9999 lança `RangeError`.

### Coerção (`coerce(value, type)`)
- tipos: `string`, `int`, `decimal`, `bool`, `date`. Texto vazio (ou só espaços) vira `null` em todos os tipos menos `string` (que mantém o texto como veio). `int` aceita `-?\d+` seguro; `decimal` aceita `-?\d+(\.\d+)?`; `bool`: true/false/1/0/yes/no/sim/não (sem diferenciar caixa); `date` usa `parseDate` e devolve o ISO de `formatDate`. Valor inválido lança `CoerceError`.

### Importação (`importCsv(chunks, schema)`)
- Primeiro registro é o cabeçalho. Devolve `{rows, errors}`; `rows` são objetos só com as colunas do schema; um registro com número de campos diferente do cabeçalho vai para `errors` (`{row, column: null, message}`) e é ignorado; erro de coerção também ignora a linha e registra `{row, column, message}`. `row` é o número da linha de dados, a partir de 1.
