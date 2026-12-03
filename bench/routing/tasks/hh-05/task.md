Preciso de uma refatoração no módulo de precificação do checkout (`src/`). Hoje o `priceOrder` em `src/pricing.mjs` é uma função de ~130 linhas que faz tudo, e a mesma lógica de volume, fidelidade e cupom está copiada em `quote.mjs` e `promo.mjs` (já tivemos bug por alguém corrigir numa cópia só). O time de promoções vai começar a adicionar regras novas e do jeito que está não dá.

O que eu quero:

- cada etapa do preço (validação, volume, fidelidade, cupom, frete, imposto) em uma regra própria, `src/rules/<nome>.mjs`, com `export default { id, apply(ctx) }`; `src/rules/index.mjs` exporta `rules` (array na ordem de execução);
- `src/pricing.mjs` só orquestra (no máximo ~60 linhas de código, sem literais de regra de negócio) e passa a exportar também `createPricer()`, onde cada pricer tem o seu próprio contador de notas; `priceOrder` e `resetInvoiceCounter` continuam exportados, ligados a um pricer padrão;
- nenhum `let`/`var` no nível do módulo em `src/`;
- volume, fidelidade e cupom ficam num lugar só, e `quote.mjs`/`promo.mjs` passam a reutilizar isso (as duas telas têm que continuar devolvendo exatamente o que devolvem hoje).

Importante: é refatoração, o comportamento observável tem que ficar idêntico para qualquer entrada, inclusive os casos esquisitos, mensagens de erro, ordem em que os erros aparecem e a numeração das notas. Não corrija nada que pareça bug e não mude a API de `src/index.mjs`. Os testes de `test/` precisam continuar passando; acrescente testes para as regras.
