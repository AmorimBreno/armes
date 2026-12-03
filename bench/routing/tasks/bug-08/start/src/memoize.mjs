export function memoize(fn) {
  const cache = {};
  return function (...args) {
    const key = args[0];
    if (cache[key]) return cache[key];
    const result = fn.apply(this, args);
    cache[key] = result;
    return result;
  };
}
