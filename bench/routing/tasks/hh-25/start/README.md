# shop

- `models`: `Order`, `OutOfStock`.
- `orders`: pedidos (`place_order`, `cancel_order`, `get_order`, `reset`) e, por ora, o barramento de eventos.
- `inventory`: estoque (`set_stock`, `available`, `reserve`, `release`, `reset`). Emite `stock.low`.
- `pricing`: preços (`set_price`, `unit_price`, `total`, `open_total`, `reset`). Emite `price.changed`.
- `notify`: `install()` registra um handler `"*"` que guarda tudo em `notify.outbox`.

## Eventos (comportamento atual)

- `subscribe(topic, fn)` registra `fn(topic, payload)` e devolve uma função `unsubscribe` (pode ser chamada várias vezes). O tópico `"*"` recebe todos os eventos. Registrar a mesma função duas vezes a chama duas vezes; cancelar remove só aquele registro.
- Para cada evento, primeiro rodam os handlers do tópico exato (na ordem de registro) e depois os de `"*"` (na ordem de registro). A lista é copiada no momento em que a entrega do evento começa: quem se inscreve/cancela durante a entrega só afeta eventos seguintes.
- `emit` chamado de dentro de um handler NÃO entrega na hora: o evento entra numa fila FIFO e é entregue depois que a entrega corrente termina, ainda dentro do `emit` mais externo.
- Exceção (`Exception`) num handler é capturada e guardada como `(topic, exc)` em `handler_errors()` (devolve uma cópia da lista); os demais handlers continuam.
- `reset_subscribers()` limpa handlers, fila e erros.

## Eventos emitidos

| tópico | payload |
| --- | --- |
| `order.placed` | `{"id", "total"}` |
| `order.rejected` | `{"id", "sku"}` |
| `order.cancelled` | `{"id"}` |
| `stock.low` | `{"sku", "left"}` (quando sobra menos de `inventory.LOW`) |
| `price.changed` | `{"sku", "old", "new"}` |
