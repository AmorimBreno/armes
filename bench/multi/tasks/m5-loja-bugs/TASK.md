# Loja: corrigir quatro defeitos relatados por usuários

Este diretório tem o núcleo de uma loja virtual (ESM, Node 22, sem dependências, ~1.500 linhas em `src/`). Ele funciona e os testes em `test/visible.test.js` passam, mas a equipe de atendimento relatou **quatro defeitos**, descritos abaixo só pelos sintomas. Encontre a causa de cada um e corrija-a **na origem** (não trate o sintoma no ponto onde ele aparece).

Regras:
- Não mude a API pública (nomes exportados, parâmetros, formatos de retorno) nem o comportamento correto do resto do sistema. Há testes ocultos para os quatro defeitos **e** testes de regressão de todos os módulos.
- Os comentários de documentação no código descrevem o comportamento desejado.
- Não edite `test/visible.test.js`; você pode criar outros testes.
- Rode `node --test test/`.

## Mapa do código

| arquivo | responsabilidade |
|---|---|
| `src/money.js` | centavos inteiros: conversão, formatação `R$`, percentual, rateio |
| `src/dates.js` | datas `AAAA-MM-DD`, dias úteis, feriados |
| `src/events.js` | barramento de eventos (prioridade, `once`, curinga `*`) |
| `src/store.js` | coleções em memória com índices únicos e secundários, transações |
| `src/catalog.js` | produtos (SKU, categoria, preço, peso), busca |
| `src/inventory.js` | estoque por depósito, reservas por pedido com expiração |
| `src/shipping.js` | frete por zona de CEP e peso, prazo de entrega |
| `src/pricing.js` | cotação: desconto por quantidade, cupons, imposto por categoria, frete |
| `src/cart.js` | carrinho |
| `src/orders.js` | ciclo de vida do pedido (criar, pagar, expedir, entregar, cancelar, expirar reservas) |
| `src/invoices.js` | notas fiscais numeradas por série e ano |
| `src/customers.js` | clientes, CPF, endereços, pontos de fidelidade |
| `src/returns.js` | devoluções e reembolsos |
| `src/reports.js`, `src/export.js`, `src/audit.js` | relatórios, CSV/nota em texto, trilha de auditoria |
| `src/index.js` | `createShop()` liga tudo |

## Defeitos relatados

1. **Prazo de entrega de pedidos de fim de semana.** A previsão de entrega de um pedido feito no sábado ou no domingo sai **um dia útil depois** da de um pedido igual feito na sexta-feira. Exemplo: pedido para São Paulo (CEP `01310-100`) feito na sexta 08/03/2024 mostra entrega em 13/03/2024, o que está certo; o mesmo pedido feito no sábado 09/03/2024 mostra 14/03/2024, mas deveria mostrar 13/03/2024 também.

2. **Pedido pago continua na lista de pendentes.** Depois que um pedido é pago, `shop.orders.listByStatus('pending')` continua a devolvê-lo (já com `status: 'paid'`). Também apareceu um produto que mudou de categoria (`catalog.update(sku, { category })`) e continuou listado em `catalog.listByCategory` da categoria antiga.

3. **Estoque fantasma depois de cancelamento.** Quando a reserva de um pedido pendente expira (`shop.orders.sweep()`) e depois o pedido é cancelado, o estoque disponível do produto fica **maior que o estoque físico** (ex.: 10 unidades no depósito e `inventory.available(sku)` mostrando 12).

4. **Cupom de categoria com desconto alto demais.** O cupom `LIVROS10` (10% só em produtos da categoria `livros`), num carrinho com um livro de R$ 50,00 e um fone de R$ 200,00, deu **R$ 25,00** de desconto; o esperado é R$ 5,00. Cupons sem categoria estão dando o desconto certo.
