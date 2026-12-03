const isThenable = (v) => v != null && typeof v.then === "function";
const clone = (v) => (v !== null && typeof v === "object" ? structuredClone(v) : v);

export function stableKey(value) {
  const stack = [];
  const ser = (v) => {
    switch (typeof v) {
      case "undefined": return "u";
      case "boolean": return v ? "b1" : "b0";
      case "number": return "d:" + (Object.is(v, -0) ? "0" : String(v));
      case "bigint": return "i:" + v;
      case "string": return "s:" + JSON.stringify(v);
      case "symbol": case "function": throw new TypeError("argumento não serializável: " + typeof v);
    }
    if (v === null) return "n";
    if (stack.includes(v)) throw new TypeError("argumento circular");
    stack.push(v);
    let out;
    if (v instanceof Date) out = "D:" + v.getTime();
    else if (Array.isArray(v)) out = "[" + v.map(ser).join(",") + "]";
    else if (v instanceof Set) out = "S{" + [...v].map(ser).sort().join(",") + "}";
    else if (v instanceof Map) out = "M{" + [...v].map(([k, x]) => ser(k) + "=>" + ser(x)).sort().join(",") + "}";
    else {
      const ks = Object.keys(v).sort();
      out = "O{" + ks.map((k) => JSON.stringify(k) + ":" + ser(v[k])).join(",") + "}";
    }
    stack.pop();
    return out;
  };
  return ser(value);
}

export function memoize(fn, opts = {}) {
  const { key = (...args) => stableKey(args), ttl = Infinity, max = Infinity, now = Date.now } = opts;
  const cache = new Map();
  const fresh = (e) => e.pending || now() - e.at < ttl;

  function out(e) {
    if (e.async) return e.pending ? e.promise.then(clone) : Promise.resolve(clone(e.value));
    return clone(e.value);
  }

  function memoized(...args) {
    const k = key(...args);
    let e = cache.get(k);
    if (e && !fresh(e)) { cache.delete(k); e = undefined; }
    if (e) { cache.delete(k); cache.set(k, e); return out(e); }
    const v = fn(...args);
    if (isThenable(v)) {
      e = { async: true, pending: true, at: 0, value: undefined, promise: null };
      const entry = e;
      entry.promise = Promise.resolve(v).then(
        (val) => {
          const snap = clone(val);
          if (cache.get(k) === entry) { entry.pending = false; entry.value = snap; entry.at = now(); }
          return snap;
        },
        (err) => { if (cache.get(k) === entry) cache.delete(k); throw err; },
      );
      cache.set(k, entry);
      while (cache.size > max) cache.delete(cache.keys().next().value);
      return entry.promise.then(clone);
    }
    e = { async: false, pending: false, at: now(), value: clone(v) };
    cache.set(k, e);
    while (cache.size > max) cache.delete(cache.keys().next().value);
    return out(e);
  }

  memoized.clear = () => cache.clear();
  Object.defineProperty(memoized, "size", { get: () => cache.size });
  return memoized;
}

export { isThenable };
