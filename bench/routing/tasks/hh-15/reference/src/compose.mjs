// compose(layers) -> (ctx, last?) => Promise
// Cada layer é (ctx, next) => any. `next()` executa o restante da cadeia e resolve quando ele terminar.
export function compose(layers) {
  return function run(ctx, last) {
    let index = -1;
    function dispatch(i) {
      if (i <= index) return Promise.reject(new Error("next() called multiple times"));
      index = i;
      const fn = i === layers.length ? last : layers[i];
      if (!fn) return Promise.resolve();
      try {
        return Promise.resolve(fn(ctx, () => dispatch(i + 1)));
      } catch (err) {
        return Promise.reject(err);
      }
    }
    return dispatch(0);
  };
}
