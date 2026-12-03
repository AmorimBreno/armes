Preciso de uma quebra de linha "bonita" para o gerador de relatórios em texto puro. O `wrap` atual em `src/wrap.mjs` é guloso e deixa linhas muito irregulares (ex.: uma linha cheia, a seguinte com 2 palavras). Quero trocar por uma quebra que minimize a irregularidade global do parágrafo, no estilo TeX.

Regras (pedido do time de relatórios, valem exatamente assim):

- `wrap(text, width)` devolve uma string. O texto é dividido em parágrafos por `"\n\n"` (literalmente `text.split("\n\n")`); cada parágrafo é reformatado sozinho e os resultados são unidos de novo com `"\n\n"`. Parágrafo sem palavras vira `""`.
- Palavras são separadas por qualquer sequência de espaço ASCII, tab ou `\n` (e só esses; NBSP e outros espaços Unicode fazem parte da palavra). Na saída as palavras de uma linha ficam separadas por um único espaço, sem espaço no começo/fim das linhas.
- O comprimento de uma linha é medido em code points (não em UTF-16), contando os espaços entre palavras.
- Uma linha com mais de uma palavra não pode passar de `width`. Uma palavra sozinha maior que `width` fica na sua própria linha, sem ser cortada.
- Custo de uma linha = `(width - comprimento)²`, exceto: a última linha do parágrafo custa 0, e uma linha com uma palavra única maior que `width` custa 0. Minimize a soma dos custos.
- Empates: entre quebras de mesmo custo total, prefira a de menos linhas; se ainda empatar, prefira a que tiver mais palavras na primeira linha, depois (persistindo o empate) mais palavras na segunda linha, e assim por diante.
- Tem que aguentar textos grandes (dezenas de milhares de palavras) em poucos segundos.

Também exporte `wrapLines(text, width)` que devolve o array de linhas do texto inteiro (parágrafos vazios aparecem como `""`, e a separação entre parágrafos NÃO gera linha extra além do que `wrap(...).split("\n")` daria).

Os testes visíveis em `test/` precisam continuar passando; adicione os seus.
