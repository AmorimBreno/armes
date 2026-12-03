# Tarefa: números romanos

Em `src/roman.js` exporte `toRoman(n)` e `fromRoman(s)` (ESM).
- `toRoman`: inteiro de 1 a 3999 -> romano canônico (subtrativo: IV, IX, XL, XC, CD, CM). Fora do intervalo ou não inteiro: `RangeError`.
- `fromRoman`: romano canônico em maiúsculas -> inteiro. Entrada inválida ou não canônica (ex.: "IIII", "VX", "IC", "", "MMMM"; o resultado também deve estar em 1..3999) lança `SyntaxError`.
- Deve valer para TODO o intervalo 1..3999 (`fromRoman(toRoman(n)) === n`).
