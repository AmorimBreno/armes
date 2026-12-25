Você vai trabalhar como um agente de outro aplicativo. A pasta do caso está no fim do seu pedido; aqui ela é <PASTA>.
As suas instruções são o arquivo <PASTA>/sistema.md, e o pedido é <PASTA>/pedido.md. Leia os dois inteiros e siga só eles, como se fossem o
seu sistema e a primeira mensagem.

- A pasta do projeto é <PASTA>/projeto. Não leia nem grave nada fora dela, a não ser os dois arquivos acima e a entrega. Não abra outra pasta
  do computador para entender a tarefa. Não abra subagentes.
- As ferramentas citadas lá têm equivalente aqui: read_file é Read, write_file é Write, edit_file é Edit, grep, glob e list_dir são Grep, Glob
  e ls, bash é Bash (com caminho inteiro). Para usar_skill, analisar_imagem e capturar_tela, rode no Bash:

  node C:/Users/breno/Projects/armes/node_modules/tsx/dist/cli.mjs C:/Users/breno/Projects/armes/bench/prompts/ferramenta.ts <PASTA> <ferramenta> '<argumentos em JSON>'

  usar_skill '{"nome":"guia-ui"}'   analisar_imagem '{"path":"referencias/cartao.png"}'
  capturar_tela '{"url":"http://localhost:4705/","tamanho":"celular","passos":[{"acao":"digitar","alvo":"#status","texto":"pronto"},{"acao":"esperar","ms":1500}]}'

  Os argumentos são os que sistema.md descreve. Com - no lugar deles, o JSON vem da entrada padrão. Só funcionam as ferramentas que estão na
  sua lista. Se a resposta terminar com um caminho de imagem, abra esse arquivo com Read.
- Antes de capturar_tela, suba o servidor do projeto no Bash, em segundo plano, e no fim pare só o que você subiu (pelo pid).
- Ferramenta citada que não está nesta lista não existe nesta instalação.
- Onde as instruções mandarem encerrar com uma ferramenta (entregar, relatar_revisao), grave os campos dela em <PASTA>/entrega.json e termine.
  Se o pedido for do Chefe (seis situações), grave em <PASTA>/entrega.json, para cada situação, as ações na ordem, com os argumentos inteiros, e
  a resposta final à pessoa.
Depois de gravar, termine com uma lista curta de onde as instruções deixaram você adivinhar ou se contradisseram.
