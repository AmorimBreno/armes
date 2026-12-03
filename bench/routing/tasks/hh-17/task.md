Estamos com problema em produção no `kvfile` (biblioteca interna de arquivos chave/valor, pasta `kvfile/`). Relatos que chegaram do suporte:

1. Clientes da filial de Curitiba exportam o arquivo pela ferramenta antiga e o `Store.load()` aqui estoura `CorruptFile: size mismatch`. Se a gente abre o arquivo e salva de novo pelo próprio kvfile, funciona, então eles dizem que "o problema é o arquivo deles". Eu não acho.
2. Alguns registros somem depois de `save()` + `load()`, e outros voltam com o valor diferente do que foi gravado (já vi caminho de Windows ficar com caractere de quebra de linha no meio). Não consegui um padrão claro; parece ter a ver com o conteúdo.
3. Uma chave vazia com valor vazio simplesmente não volta.

Os testes que existem em `tests/` passam todos, então o problema escapa deles. Preciso que você ache as causas e corrija na biblioteca. O formato do arquivo está descrito no README e NÃO pode mudar (já existem milhões de arquivos por aí). Acrescente testes de regressão que reproduzam o que você corrigiu.
