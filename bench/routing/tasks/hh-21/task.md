O nosso gerador de PDF de contratos quebra linha de um jeito guloso (`wrap` em `textwrap_opt.py`) e o jurídico reclamou que os parágrafos ficam com a margem direita muito irregular, tipo uma linha cheia seguida de outra com três palavras. Quero que `wrap(text, width)` passe a escolher as quebras de linha de forma **ótima**, minimizando a irregularidade total do parágrafo.

As regras exatas (custo, o que conta como "última linha", palavras maiores que a largura, desempate) estão no README.md, e eu preciso que sigam à risca porque o resultado é comparado com um relatório gerado por outro sistema, linha a linha. A assinatura e o formato de retorno continuam os mesmos.

Critérios:
- resultado idêntico ao especificado no README, inclusive nos desempates;
- textos grandes (dezenas de milhares de palavras) precisam rodar em poucos segundos;
- `python3 -m unittest` continua passando; adicione testes seus em `tests/`.
