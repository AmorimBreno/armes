# Como escrever uma tarefa do benchmark de roteamento

Cada tarefa é uma pasta `bench/routing/tasks/<id>/` com:

- `meta.json`: `{"id","class","intended":"easy|medium|hard","kind":"exec|answer|judged","lang":"pt|en","stack":"js|py|html|none"}`
- `task.md`: o pedido EXATAMENTE como um usuário o escreveria (é o que o roteador e o agente leem). Não cite dificuldade, classe, nem a solução. Varie o estilo: alguns pedidos curtos e secos, outros longos com stack trace, caminhos de arquivo, critérios de aceitação. ~70% em português do Brasil, ~30% em inglês.
- `start/`: arquivos que o agente recebe (código, testes visíveis, README). Sem dependências externas: só Node 22 (ESM `.mjs`, `node:test`) ou Python 3.13 (stdlib, `unittest`). HTML/CSS puro para design.
- `verify.mjs`: verificador OCULTO (o agente nunca o vê). Roda com cwd = pasta de trabalho do agente. Só `node:` builtins. Sai com código 0 se passou; imprime motivo curto em caso de falha. Deve ser determinístico, rodar em < 20 s e ser mais rigoroso que os testes visíveis (casos de borda).
- `reference/`: arquivos que, copiados POR CIMA de `start/`, fazem o `verify.mjs` passar (solução de referência).

Tipos (`kind`):
- `exec`: o agente edita arquivos; o verificador roda testes/checagens.
- `answer`: o agente deve escrever a resposta final no arquivo `answer.md` na pasta de trabalho; `verify.mjs` checa `answer.md` com regex de fatos obrigatórios (aceite sinônimos; ex.: nome do arquivo, função, causa). Para `reference/` coloque um `answer.md` correto.
- `judged`: planejamento/brainstorming. Sem verify. Em vez disso `rubric.md` com 4 a 6 critérios objetivos (cada um verificável lendo a resposta) e `start/` com contexto se precisar. O agente escreve `answer.md`.

Regras de qualidade:
1. `start/` + `verify.mjs` deve FALHAR; `start/` + `reference/` deve PASSAR (validado por `node bench/routing/validate.mjs <id>`; rode antes de entregar).
2. Tarefa pequena: um agente competente resolve em poucos minutos; sem rede; sem instalar nada.
3. Dificuldade `intended` é só intenção; o rótulo real vem do experimento. Faça a dificuldade ser GENUÍNA (difícil = exige raciocínio em vários passos, causa raiz não óbvia, casos de borda sutis, ou mudanças coordenadas em vários arquivos), não só longa.
4. Não deixe pistas do tipo "TODO: bug aqui" ou comentários que entreguem a resposta.
5. Para `tests_gen`: o `verify.mjs` roda o arquivo de testes que o agente escreveu contra a implementação correta (deve passar) e contra 4 ou mais mutantes (cada um deve ser reprovado por pelo menos um teste); mutantes ficam dentro do próprio verify.mjs ou em uma pasta `mutants/` ao lado dele.
