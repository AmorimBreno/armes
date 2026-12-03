# Inflate (DEFLATE) do zero

Implemente `inflate(input)` em `src/inflate.js`, um decodificador de **DEFLATE cru (RFC 1951)**, sem usar `zlib`, `node:zlib`, `DecompressionStream`, nem qualquer biblioteca. Só JavaScript puro (ESM, Node 22).

- `input`: `Uint8Array` (ou `Buffer`) com o fluxo DEFLATE cru, sem cabeçalho zlib nem gzip, sem checksum.
- Retorna um `Uint8Array` com os bytes descomprimidos.
- Deve suportar os três tipos de bloco (armazenado, Huffman fixo e Huffman dinâmico), vários blocos em sequência, e entrada vazia comprimida.
- Deve lançar `Error` (qualquer mensagem) para fluxos inválidos: tipo de bloco 3, bloco armazenado com LEN/NLEN inconsistentes, entrada truncada, distância maior que o já produzido, comprimentos de código inválidos (sobre-subscritos), repetição de comprimento (símbolo 16) sem anterior, símbolos de comprimento/distância reservados (286, 287, 30, 31).
- Bytes sobrando depois do último bloco são ignorados.
- Desempenho: descomprimir 2 MB de texto em menos de 5 s.

O arquivo `test/visible.test.js` tem alguns casos simples; os testes que valem são mais extensos (vários níveis e estratégias de compressão, blocos grandes, fluxos corrompidos). Rode `node --test test/` para verificar.
