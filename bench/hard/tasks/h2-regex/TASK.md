# Motor de expressões regulares

Implemente em `src/regex.js` a função `compile(pattern, flags = '')`, um motor de regex **escrito do zero** (proibido usar `RegExp` ou `String.prototype.match/replace/search/split` com regex, em qualquer lugar do código). ESM, Node 22.

Ela retorna um objeto com o método `exec(str, start = 0)`, que procura a primeira correspondência a partir do índice `start` (testando `start`, `start+1`, ...), e devolve `null` ou `{ index, end, captures }`, onde `index` é o início, `end` o fim (exclusivo) e `captures` é um array: `captures[0]` é o texto todo e `captures[n]` o grupo n (`undefined` se não participou).

**A semântica deve ser idêntica à de `RegExp` do JavaScript (modo não-Unicode)**: casamento por backtracking, primeira alternativa que funciona (não a mais longa), quantificadores gulosos e preguiçosos, etc. Os testes comparam com `new RegExp(pattern, flags + 'g')` com `lastIndex = start`.

Sintaxe a suportar:
- literais, `.` (não casa `\n \r    `, a menos que a flag `s`), escapes `\n \t \r \f \v \0 \xHH \uHHHH` e escape de qualquer caractere de sintaxe (`\. \* \( \[ \\ \/ \- ...`)
- classes `[abc]`, `[^abc]`, intervalos `[a-z0-9]`, escapes dentro da classe (`\d \w \s \D \W \S`, `\b` = backspace, `\n` etc.), `-` literal no início/fim
- `\d \D \w \W \s \S` (`\s` inclui espaço, `\t \n \v \f \r`, ` `, ` `, ` - `, `        　 ﻿`)
- âncoras `^ $` (com a flag `m` casam também em quebras de linha `\n \r    `), `\b \B`
- grupos de captura `( )`, não-captura `(?: )`, alternância `|`
- quantificadores `* + ? {n} {n,} {n,m}` e as versões preguiçosas (`*? +? ?? {n,m}?`)
- retrorreferências `\1`..`\9` e `\10`+ quando existe tal grupo (para um grupo que ainda não participou, casam vazio)
- lookahead positivo `(?= )` e negativo `(?! )`
- flags: `i` (ignora maiúsculas/minúsculas), `m`, `s`; as demais são erro

Pontos sutis em que o JS tem regras específicas (os testes cobrem): capturas dentro de um grupo quantificado são zeradas a cada iteração; uma iteração vazia depois de cumprido o mínimo é rejeitada; capturas feitas dentro de lookahead positivo permanecem, dentro de negativo não.

Padrão inválido (parêntese não fechado, `[` sem fechar, quantificador sem alvo como `*a`, `a{2,1}`, `\` no final, flag desconhecida, retrorreferência a grupo inexistente) deve lançar `SyntaxError`.

Rode `node --test test/` para verificar o que já funciona.
