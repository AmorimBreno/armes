memoize (src/memoize.mjs) tá bugado: add(1,2) e add(1,3) devolvem o mesmo valor, e funções que retornam 0 ou undefined são recalculadas toda vez.
