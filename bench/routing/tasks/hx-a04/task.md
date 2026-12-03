Preciso de um diff linha a linha no formato unified, em `src/diff.mjs`:

`unifiedDiff(a, b, { context = 3, aName = "a", bName = "b" } = {})` -> string

Regras (detalhes no README.md): o diff tem que ser MÍNIMO (menor número possível de linhas `-`/`+`, ou seja, baseado em LCS/Myers, não um "apaga tudo e escreve de novo" nem um diff guloso), com 3 linhas de contexto por padrão, hunks vizinhos mesclados quando os contextos se tocam ou sobrepõem, cabeçalhos `@@ -a,b +c,d @@` com as regras do GNU diff (contagem 1 omitida, contagem 0 usa a linha anterior), e o marcador `\ No newline at end of file` quando algum dos textos não termina em `\n`. Textos iguais -> string vazia.

Já usei isso pra gerar patches que o `patch -p0` aplica; a saída precisa ser aplicável de verdade. Os testes da pasta test/ são só o básico.
