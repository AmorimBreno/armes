# Tarefa: quebra de linhas

Em `src/wrap.js` exporte `wrap(texto, largura)` -> string.
- `largura` deve ser inteiro >= 1, senão `RangeError`. `texto` não string: `TypeError`.
- O texto é dividido em parágrafos por uma ou mais linhas em branco (`\n` seguido de espaços opcionais e outro `\n`, uma ou mais vezes). Cada parágrafo é quebrado separadamente e os parágrafos saem unidos por exatamente `"\n\n"`. Parágrafos vazios (só espaços) são descartados.
- Dentro de um parágrafo, qualquer sequência de espaços/tabs/quebras de linha vira um único espaço; as pontas são aparadas.
- Quebra gulosa: cada linha recebe o máximo de palavras que cabem em `largura` caracteres (palavras separadas por 1 espaço). Linhas não têm espaço no fim.
- Palavra maior que `largura` é cortada em pedaços de exatamente `largura` caracteres; o último pedaço (mais curto) continua sendo a linha corrente e as palavras seguintes podem entrar nela se couberem.
- Texto vazio ou só espaços: `""`.
