Depois das cópias o código muta `original.tags` (push de `"c"`) e `original.cfg.tema` (para `"light"`). Quem compartilha esses objetos aninhados com o original enxerga a mudança.

Linha 1: `[ 'a', 'b', 'c' ] [ 'a', 'b' ] [ 'a', 'b' ]`. O spread (`{ ...original }`) faz cópia rasa (shallow): copia só o primeiro nível, então `a.tags` é a MESMA referência do array original e vê o `'c'`. `JSON.parse(JSON.stringify())` e `structuredClone` criam arrays novos, sem o `'c'`.

Linha 2: `light dark dark`. Mesma razão: `a.cfg` é o mesmo objeto que `original.cfg`; `b` e `c` têm cópias profundas.

Linha 3: `string true false true`. O JSON transforma `Date` em string ISO (e ao parsear volta string, não Date) e descarta propriedades `undefined` (`"extra" in b` é false). `structuredClone` preserva `Date` (`instanceof Date` true) e mantém a propriedade `extra` com `undefined`.

Resumo: spread = rápido, mas raso (mutação vaza); JSON = profundo, mas perde Date/undefined/Map/Set/NaN etc. e estoura em referências circulares; `structuredClone` = profundo e preserva Date, Map, Set e circulares (não copia funções nem métodos de classe). Para este objeto eu usaria `structuredClone`.
