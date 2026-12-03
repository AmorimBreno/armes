# Tarefa MUITO DIFÍCIL: rxkit (motor de expressões regulares)

Implemente em **Node 22, ES modules, sem dependências** o módulo `rx.mjs`: um motor de expressões regulares com **backtracking**, escrito por você. **É proibido usar `RegExp` do JavaScript dentro de `rx.mjs`** (nem `new RegExp`, nem `RegExp(...)`, nem `String.prototype.match/replace/split` com regex para casar o padrão do usuário; pode usar regex literais para tarefas internas triviais, mas o casamento deve ser seu). Já existem `package.json` e `test/visible.test.mjs` (rode `node --test test/visible.test.mjs`). Os testes ocultos comparam o seu motor, caso a caso, com o `RegExp` nativo do Node.

## API
- `compile(pattern, flags = "")` → objeto com:
  - `exec(str)` → `null` ou `{ index, match, groups }`, igual a `RegExp.prototype.exec` sem `g`/`y`: o **primeiro** casamento (o mais à esquerda; em cada posição, a primeira alternativa que casar, na ordem do backtracking do JavaScript). `groups` é o array dos grupos de captura 1..n (`undefined` para grupo que não participou). `index` é o início do casamento e `match` o texto casado.
  - `test(str)` → boolean.
- Padrão inválido → `SyntaxError` (em `compile`, não em `exec`).

## Sintaxe suportada (mesma semântica do JavaScript, modo não-Unicode)
- Literais e escapes: `\n \r \t \\ \/ \. \* \+ \? \( \) \[ \] \{ \} \| \^ \$`, e qualquer `\` + caractere de pontuação vale o próprio caractere.
- `.` casa qualquer caractere exceto `\n`, `\r`, ` `, ` ` (com a flag `s`, casa tudo).
- Classes: `[abc]`, intervalos `[a-z0-9]`, negação `[^...]`, e dentro delas `\d \w \s \D \W \S` e escapes de literal; `-` no início ou no fim é literal; `]` fecha a classe; `[z-a]` é `SyntaxError`.
- Atalhos: `\d`=`[0-9]`, `\w`=`[A-Za-z0-9_]`, `\s`=espaço em branco do JavaScript (espaço, `\t \n \v \f \r`, ` `, ` `, ` `, `﻿`), `\D \W \S` complementos.
- Âncoras e bordas: `^ $` (com a flag `m`, também casam em fronteiras de linha: `\n \r    `), `\b` (fronteira de palavra segundo `\w`), `\B`.
- Grupos: `( ... )` captura (numerados pela ordem do parêntese de abertura), `(?: ... )` sem captura; alternância `|` (alternativa vazia é permitida).
- Quantificadores: `* + ? {n} {n,} {n,m}`, gulosos por padrão e preguiçosos com `?` depois (`*? +? ?? {n,m}?`). Aplicam-se ao átomo anterior (caractere, classe, grupo, escape). `{` que não forma um quantificador válido é um literal. Quantificador sem átomo (`*a`, `a**`, `(+)`) → `SyntaxError`; `{n,m}` com `n > m` → `SyntaxError`.
  - Semântica do JavaScript: ao repetir um grupo, as capturas de dentro dele são **zeradas** a cada iteração; uma iteração que casa vazio, depois do mínimo já atingido, é rejeitada.
- Referências `\1`..`\9`: casam o texto já capturado pelo grupo; grupo ainda não participante casa vazio. Referência a um número maior que o total de grupos do padrão → `SyntaxError`.
- Lookahead: `(?=...)` e `(?!...)`. Capturas feitas dentro de um lookahead positivo permanecem; as de um negativo, não.
- Flags: `i` (sem diferenciar maiúsculas/minúsculas, só ASCII é testado), `m`, `s`. Flag desconhecida ou repetida → `SyntaxError`.
- Parênteses sem par, `(?` seguido de algo diferente de `:`, `=`, `!` → `SyntaxError`. Um `]` ou `}` solto é um literal.

Não é preciso suportar: grupos nomeados, lookbehind, `\u`, `\x`, Unicode (`u`), `g`/`y`, `\p`.
