// Memoiza uma função assíncrona: resultados ficam em cache e chamadas concorrentes com a mesma chave compartilham a mesma Promise.
// Falhas não ficam em cache.
export function memoizeAsync(fn, keyFn = (...args) => String(args[0])) {
  const cache = new Map();
  return (...args) => {
    const k = keyFn(...args);
    if (!cache.has(k)) {
      const p = Promise.resolve().then(() => fn(...args));
      cache.set(k, p);
      p.catch(() => {
        if (cache.get(k) === p) cache.delete(k);
      });
    }
    return cache.get(k);
  };
}
