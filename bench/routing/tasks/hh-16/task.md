Estou montando um editor colaborativo e preciso de um merge de três vias por linhas (tipo `git merge-file`, mas sem depender do git) em `src/merge3.mjs`. A função `merge3(base, ours, theirs)` recebe três arrays de strings (linhas) e já existe como esqueleto, mas a versão atual compara índice a índice e quebra assim que alguém insere ou remove uma linha.

O contrato exato (formato do retorno, o que conta como conflito, o que NÃO conta) está no README da pasta, na seção "Contrato". Leia com cuidado: tem pelo menos dois casos em que a regra é diferente do que a gente costuma assumir.

Aceite quando:
- `node --test` passa, incluindo testes novos seus cobrindo bordas (arrays vazios, edições nas pontas, inserções no mesmo ponto, edições idênticas dos dois lados, edições encadeadas que formam um único conflito);
- funciona em tempo razoável para arquivos de alguns milhares de linhas;
- sem dependências.
