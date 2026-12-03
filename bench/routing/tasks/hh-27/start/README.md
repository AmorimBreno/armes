# reactive

Motor reativo mínimo.

- `Engine.source(name, value)`: célula de entrada. `Engine.computed(name, fn, deps)`: célula derivada; `fn` recebe os valores das `deps` (na ordem dada). As deps precisam existir antes; nomes são únicos (`ValueError` se repetir ou dep desconhecida).
- `get(name)`: valor atual.
- `set_many({nome: valor, ...})`: atualiza fontes num único lote. Valida tudo antes de aplicar (`KeyError` nome desconhecido, `TypeError` se for derivada); em caso de erro nada muda. Fontes cujo novo valor `==` ao atual são ignoradas.
- Depois do lote, cada derivada afetada é recalculada **no máximo uma vez**, em ordem (nível, ordem de criação), onde nível de fonte é 0 e de derivada é 1 + maior nível das deps. Uma derivada só é recalculada se alguma dep *mudou* neste lote; se o novo valor for `==` ao antigo ela conta como não mudada (corte antecipado).
- Observadores: `subscribe(name, cb)` devolve um id; `unsubscribe(id)`. Ao fim do recálculo, para cada célula que mudou, na ordem (nível, criação), chama os observadores dela na ordem de inscrição com `cb(name, antigo, novo)`.
  - observador removido durante a notificação (mesmo por outro callback) e que ainda não foi chamado NÃO é chamado;
  - observador inscrito durante a notificação só começa a valer no próximo lote;
  - `set_many` chamado de dentro de um callback é enfileirado e executado (como lote próprio, FIFO) só depois que o lote atual terminou de notificar; a chamada retorna imediatamente.
