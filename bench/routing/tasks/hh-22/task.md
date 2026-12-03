Estamos com três reclamações do checkout que a gente não consegue reproduzir de forma consistente, todas parecem ter a ver com cache:

1. Um cliente foi promovido a `vip` e o carrinho dele continuou mostrando o preço sem desconto por um bom tempo, mesmo com os mesmos itens. Em outro caso, dois clientes diferentes viram o mesmo preço no mesmo minuto.
2. Às vezes o carrinho aparece com as linhas numa ordem diferente da que o cliente adicionou, e depois de recarregar a página o "total formatado" vem com o texto duplicado, tipo `R$ 12,00 R$ 12,00`... Isso só acontece a partir da segunda renderização do mesmo carrinho.
3. Quando o serviço de câmbio dá timeout uma vez, todas as conversões para aquela moeda continuam falhando com o mesmo erro mesmo depois do serviço voltar, até reiniciar o processo. E conversões lentas parecem nunca ser aproveitadas pelo cache.

O contrato do `memoize` está descrito no README. Não quero remendo em cada ponto de uso; quero a causa raiz corrigida e o comportamento do README valendo de verdade, para o `pricing`, o `cart` e o `rates`. Os testes de `test/` precisam continuar passando (pode adicionar os seus).
