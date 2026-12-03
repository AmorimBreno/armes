# Tarefa: parser de CSV

Em `src/csv.js` exporte `parseCsv(texto)` -> array de linhas, cada linha um array de strings (ESM).
- Separador `,`; fim de linha `\n` ou `\r\n`.
- Campos entre aspas duplas podem conter vírgulas, quebras de linha e aspas escapadas como `""`.
- Linha final sem quebra de linha é aceita; uma quebra de linha final NÃO cria linha vazia extra.
- Linhas totalmente vazias no meio do texto viram `[""]`. Texto vazio devolve `[]`.
- Aspas abertas e nunca fechadas: `SyntaxError`. Aspas no meio de campo sem aspas (ex.: `a"b`) são mantidas literalmente.
- Espaços não são removidos.
