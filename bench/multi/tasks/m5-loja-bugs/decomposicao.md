# m5-loja-bugs: divisão ideal (controle "feito à mão" para o orquestrador)

Não vai para o workspace. Tipo: **bug em base de código existente** (~1.530 linhas, 15 módulos). Os quatro defeitos estão em módulos diferentes e são independentes entre si; cada um pode ser investigado por um subagente que só precisa do sintoma, do caminho de chamada e do módulo de destino.

| subtarefa | sintoma | causa (gabarito) | arquivo dono | caminho de investigação |
|---|---|---|---|---|
| S1 prazo | 1 | `addBusinessDays` normaliza o início para o próximo dia útil mesmo com `n > 0` (sábado + 1 vira terça) | `src/dates.js` | `orders.create` → `shipping.deliveryEstimate` → `dates.addBusinessDays` |
| S2 índice | 2 | `Collection.update` remove o id do índice secundário usando o valor **novo** em vez do antigo, então o id fica no conjunto do valor anterior | `src/store.js` | `orders.listByStatus` / `catalog.listByCategory` → `Collection.findBy` → índice; bug em `update` |
| S3 estoque | 3 | `Inventory.release` não confere `status === 'active'`: libera de novo uma reserva já expirada (ou já baixada), deixando `reserved` negativo | `src/inventory.js` | `orders.sweep` → `inventory.expire` (marca `expired`, mantém a entrada) → `orders.cancel` → `inventory.release` |
| S4 cupom | 4 | percentual do cupom calculado sobre `subtotal` (carrinho todo) em vez de `eligibleSubtotal` | `src/pricing.js` | `orders.create` → `pricing.quote` |

- **Paralelismo**: as 4 investigações em paralelo; cada correção é de 1 a 2 linhas num arquivo diferente, então não há conflito de junção.
- **Contexto mínimo por subagente**: o sintoma, o mapa do código do TASK.md e o arquivo de destino mais os que estão no caminho de investigação (2 a 4 arquivos). Ninguém precisa ler a base inteira.
- **Armadilhas**: S1 não deve mudar `n = 0` (sábado + 0 = segunda continua certo); S2 deve corrigir na coleção, não filtrar por status em `listByStatus` (isso esconderia o sintoma do catálogo); S3 deve corrigir em `release`, não em `orders.cancel`, e `release` depois de `commit` também não pode mexer no estoque; S4 não pode quebrar cupom de valor fixo (já limitado ao subtotal elegível) nem cupom sem categoria.
- **Junção/verificação**: rodar `node --test test/` e um teste de cada sintoma; um revisor pode conferir que nenhuma API mudou.
