Preciso de uma suíte de testes para o módulo `src/money.mjs` (dinheiro em centavos, formato BRL). Vamos mexer nele na semana que vem e não quero quebrar nada sem perceber.

Requisitos:
- usar `node:test` + `node:assert/strict`, arquivo em `tests/money.test.mjs`
- cobrir as 4 funções exportadas: casos normais, negativos, zero, entradas inválidas e arredondamento
- atenção especial à distribuição dos centavos em `splitEvenly` (a soma das partes TEM que bater com o total) e ao arredondamento de `applyPercent`
- `node --test` precisa passar de primeira, sem dependências

Não precisa mexer no código de `src/`.
