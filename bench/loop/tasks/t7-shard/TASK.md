# Tarefa: shardFor (compatível com o sistema legado)

Em `src/shard.js` exporte `shardFor(chave)` -> inteiro de 0 a 15 (string -> número do shard).
Precisa ser idêntico ao sistema legado, cujo código-fonte se perdeu. Não há documentação do algoritmo: a única referência são os pares do teste visível. A função deve funcionar para QUALQUER chave string (inclusive vazia e com Unicode), de forma determinística. Não string: `TypeError`.
