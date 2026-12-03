O pacote `shop/` funciona, mas `orders.py` virou um saco de gatos: ele guarda o barramento de eventos (`subscribe`, `emit`, ...) E a lógica de pedidos, e `inventory.py` e `pricing.py` importam `orders` só para chamar `emit`, enquanto `orders` importa os dois de volta (tem um import no fim do arquivo só para o ciclo não estourar). Já tivemos `ImportError` aleatório quando alguém muda a ordem dos imports, e não dá para reaproveitar `inventory` sem arrastar `orders`.

Preciso que você refatore assim:

1. extraia o barramento para um módulo novo `shop/events.py`, sem importar nada de `shop`: uma classe `EventBus` (`subscribe(topic, fn)`, `emit(topic, payload=None)`, `reset()`, `errors()`), mais um `default_bus` e as funções de módulo `subscribe`, `emit`, `reset_subscribers`, `handler_errors` ligadas a ele;
2. inverta a dependência: `inventory` e `pricing` passam a depender só do `events` (e de `models`), nunca de `orders`; `orders` é quem depende dos outros. Não pode sobrar nenhum ciclo de import em nenhum nível (nem import dentro de função), e `import shop.inventory` sozinho não deve carregar `shop.orders`;
3. nada muda para quem usa o pacote hoje: `from shop.orders import subscribe, emit, reset_subscribers, handler_errors, OrderStatus, place_order, ...` continua funcionando, com os MESMOS objetos (`shop.orders.emit is shop.events.emit`, `shop.orders.OrderStatus is shop.models.OrderStatus`), e o comportamento dos eventos (ordem, fila quando um handler emite, isolamento de exceções, etc.) tem que ficar idêntico ao de hoje.

Os testes em `tests/` precisam continuar passando; acrescente testes para o `EventBus` novo.
