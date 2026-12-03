// Agrupa `load(key)` feitos no mesmo "tick" em uma única chamada a batchFn(keys).
export function createBatchLoader(batchFn) {
  let batch = null;

  async function run(b) {
    try {
      const values = await batchFn(b.keys);
      b.keys.forEach((k, i) => {
        for (const w of b.waiters.get(k)) w.resolve(values[i] ?? null);
      });
    } catch (err) {
      for (const list of b.waiters.values()) for (const w of list) w.reject(err);
    }
  }

  return {
    load(key) {
      if (!batch) {
        const b = (batch = { keys: [], waiters: new Map() });
        setImmediate(() => {
          batch = null;
          run(b);
        });
      }
      const b = batch;
      return new Promise((resolve, reject) => {
        if (!b.waiters.has(key)) {
          b.waiters.set(key, []);
          b.keys.push(key);
        }
        b.waiters.get(key).push({ resolve, reject });
      });
    },
  };
}
