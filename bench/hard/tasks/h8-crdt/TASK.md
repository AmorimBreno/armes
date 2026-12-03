# Texto colaborativo sem servidor (CRDT de sequência)

Implemente em `src/rga.js` (ESM, Node 22, sem dependências) a classe `Replica`, uma réplica de um **documento de texto colaborativo** que converge sem coordenação (um CRDT de sequência, por exemplo RGA/Logoot/Fugue; a escolha é sua).

```js
const a = new Replica('alice');            // o id da réplica é uma string única
const op = a.insert(0, 'x');               // insere o caractere 'x' na posição 0 (entre os caracteres VISÍVEIS) e devolve a operação
const ops = a.insertText(0, 'olá');        // insere uma string caractere a caractere, devolve a lista de operações, na ordem
const del = a.delete(1);                   // remove o caractere visível no índice 1 e devolve a operação
b.apply(op);                               // aplica uma operação (local ou remota) recebida de outra réplica
a.text();                                  // string com o texto atual
a.pending();                               // quantas operações recebidas estão guardadas esperando dependências
```

Requisitos:
- Operações são **objetos JSON puros** (os testes as passam por `JSON.parse(JSON.stringify(op))`, e podem entregá-las a outras réplicas em **qualquer ordem**, com **duplicatas** e atrasos). `apply` deve ser **idempotente** e tolerar entrega fora de ordem causal: uma operação cujas dependências ainda não chegaram (por exemplo um `delete` antes do `insert` do caractere, ou um `insert` cujo caractere âncora ainda não chegou) fica guardada e é aplicada automaticamente quando as dependências aparecem (`pending()` reflete isso). `apply` de operações próprias já aplicadas não muda nada.
- **Convergência**: duas réplicas que aplicaram o mesmo conjunto de operações têm o mesmo `text()`, quaisquer que tenham sido a ordem e as duplicatas.
- **Preservação de intenção**: depois de `insert(i, c)` local, `text()` tem `c` no índice `i` e o resto intacto (como `splice`); depois de `delete(i)`, o caractere do índice `i` some. Um caractere removido nunca reaparece, mesmo que um `insert` concorrente tenha como âncora um caractere removido.
- **Sem intercalação**: se duas réplicas digitam, de forma concorrente, trechos contíguos (`insertText`) na mesma posição, o resultado final contém os dois trechos **inteiros e contíguos** (um depois do outro, nunca letras misturadas), seja qual for a ordem de entrega.
- `insert`/`delete` com índice fora de `[0, length]` / `[0, length)` lançam `RangeError`. Cada `insert` recebe exatamente um caractere (um code unit); `insertText` aceita string vazia (devolve `[]`).
- Desempenho: 4000 inserções em posições aleatórias e a troca de milhares de operações entre 3 réplicas em poucos segundos.

Rode `node --test test/` para verificar o que já funciona.
