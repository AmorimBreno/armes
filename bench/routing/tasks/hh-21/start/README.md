# textwrap_opt

`wrap(text, width) -> list[str]` quebra um texto em linhas de no máximo `width` caracteres.

## Regras

1. O texto é dividido em parágrafos pelo caractere `"\n"` (somente ele). Cada parágrafo é tratado de forma independente e o resultado é a concatenação das linhas de todos os parágrafos, na ordem.
2. Dentro de um parágrafo, as palavras são obtidas com `str.split()` (qualquer espaço em branco separa; espaços repetidos viram um só). Um parágrafo sem palavras produz exatamente uma linha vazia `""`. Logo `wrap("", w) == [""]` e `wrap("a\n\nb", 5) == ["a", "", "b"]`.
3. Uma palavra com mais de `width` caracteres é cortada da esquerda para a direita em pedaços de exatamente `width` caracteres, sobrando no final um pedaço de 1 a `width` caracteres. Cada pedaço passa a ser tratado como uma palavra independente nas regras seguintes.
4. Uma linha é a junção de palavras consecutivas com UM espaço entre elas; seu comprimento não pode passar de `width`. Nunca há espaço no início ou no fim da linha.
5. **Custo.** O custo de uma linha que NÃO é a última do parágrafo é `(width - comprimento)**2`. A última linha de cada parágrafo custa 0. O custo do parágrafo é a soma dos custos das linhas. Escolha as quebras que MINIMIZAM esse custo.
6. **Desempate.** Se várias quebras têm o mesmo custo mínimo, escolha a que tem a maior quantidade de palavras na primeira linha; persistindo o empate, a maior na segunda, e assim por diante (a sequência de quantidades de palavras por linha deve ser a lexicograficamente maior).
7. `width` precisa ser um `int` >= 1, senão levanta `ValueError`.
