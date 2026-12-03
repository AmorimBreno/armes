# unified diff mini

`unifiedDiff(a, b, { context = 3, aName = "a", bName = "b" })` em `src/diff.mjs`.

- Entradas: strings. Linhas são separadas por `\n`; o `\n` final NÃO cria uma linha vazia extra. `""` tem zero linhas.
  Uma linha sem `\n` no fim do texto é diferente da mesma linha com `\n` (por isso o marcador abaixo).
- Se `a === b` (linha a linha, incluindo o `\n` final): devolve `""`.
- Saída: `--- ${aName}\n+++ ${bName}\n` e depois os hunks. Sem timestamps. Toda linha termina com `\n`.
- Linhas do hunk: ` ` (contexto), `-` (só em a), `+` (só em b). Se a última linha de um dos textos não termina em `\n`,
  logo depois da linha correspondente vem a linha `\ No newline at end of file`
  (no contexto, vale para a linha de contexto se ela for a última de a e b — nesse caso a e b a tratam igual).
- Mínimo: o número de linhas `-` mais `+` é o menor possível (comprimento de LCS máximo).
  Dentro de um bloco contíguo de mudanças, todas as `-` vêm antes de todas as `+`.
- Contexto: até `context` linhas inalteradas antes da primeira mudança e depois da última mudança de cada hunk (menos se bater no início/fim do arquivo).
  Dois grupos de mudanças ficam no mesmo hunk se houver no máximo `2 * context` linhas inalteradas entre eles; senão, hunks separados.
- Cabeçalho: `@@ -S,N +S,N @@`. Se N === 1 escreve só `S`. Se N === 0, S é o número da linha ANTERIOR (0 se for no começo do arquivo).
  Com `context: 0` valem as mesmas regras.
