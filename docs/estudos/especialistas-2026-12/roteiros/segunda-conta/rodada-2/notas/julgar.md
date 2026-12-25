# Como julgar a prova prática e consertar o texto

Projeto Armes (C:/Users/breno/Projects/armes). Agentes receberam o sistema e o pedido que o app mandaria a cada especialista e trabalharam em
projetos pequenos. Você julga e conserta o texto. Leia bench/prompts/README.md, docs/estudos/especialistas-2026-12/roteiros/regras-texto.md,
docs/estudos/especialistas-2026-12/GUIA-DE-REDACAO.md e adivinhou.md, nesta pasta (o que cada candidato disse que teve de adivinhar).
Pasta de cada caso: C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/prova/<id>/ (projeto/, entrega.json, chamadas.jsonl). Gabarito:
bench/prompts/gabarito/<id>.md. Partida: bench/prompts/projetos/<id>/.

Para cada caso:
1. Rode você mesmo o que a entrega afirma. Dê nota pelo gabarito, com a prova de cada ponto.
2. Separe erro do modelo de erro do texto: o texto mandava, e onde? Estava claro, na hora certa, perto do começo? O guia que evitaria o erro foi
   aberto? Uma regra que ele seguiu piorou o resultado? Texto que se contradiz é erro do texto, mesmo que o candidato tenha acertado.
3. Conserte em agentes/ (corpo, guia ou quando_usar) só o que a prova mostrou. Linha nova entra no lugar de outra: o corpo não cresce. Não
   escreva regra que só serve a este caso. Defeito real que o gabarito não traz: confira e acrescente ao gabarito.
4. Marque "repetir" quando a mudança for grande ou a nota for menor que 7.

O que vale para todos (moldura em src/conversa/prompt.ts, descrição de ferramenta, texto que src/ gera) NÃO mude: outro agente está nesses
arquivos agora. Devolva em "geral", com o arquivo, a linha, o texto de hoje e o texto que você poria. Grave só em agentes/ e bench/prompts/.
Não mexa em agentes/skills/guia-direcao-visual-telas.md nem em agentes/_chefe/ sem ser o juiz do caso. Não faça commit, não abra subagentes.
No fim rode: VAGAS=3 node scripts/suite-paralela.mjs test/textos-alto.test.ts test/textos-extra.test.ts test/textos-maximo.test.ts e os testes
que leem agentes/ (grep -l "agentes" test/*.ts), sem a suíte inteira.
Relatório: tabela id | nota | o que errou | culpa do texto (arquivo:linha) | o que mudei | repetir; depois "geral" e o que não conferiu.
