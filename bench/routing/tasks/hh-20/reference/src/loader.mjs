// Agrupa `load(key)` feitos no mesmo "tick" (e na mesma partição) em uma única chamada a batchFn(keys, partição).
export function createBatchLoader(batchFn, { partition = () => "" } = {}) {
  const batches = new Map();

  async function run(b) {
    try {
      const values = await batchFn(b.keys, b.part);
      b.keys.forEach((k, i) => {
        for (const w of b.waiters.get(k)) w.resolve(values[i] ?? null);
      });
    } catch (err) {
      for (const list of b.waiters.values()) for (const w of list) w.reject(err);
    }
  }

  return {
    load(key) {
      const part = partition();
      let b = batches.get(part);
      if (!b) {
        b = { part, keys: [], waiters: new Map() };
        batches.set(part, b);
        const mine = b;
        setImmediate(() => {
          if (batches.get(part) === mine) batches.delete(part);
          run(mine);
        });
      }
      const cur = b;
      return new Promise((resolve, reject) => {
        if (!cur.waiters.has(key)) {
          cur.waiters.set(key, []);
          cur.keys.push(key);
        }
        cur.waiters.get(key).push({ resolve, reject });
      });
    },
  };
}
