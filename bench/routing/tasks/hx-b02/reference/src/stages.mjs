const stream = (gen) => ({ [Symbol.asyncIterator]: () => gen() });

export function map(src, fn, { concurrency = 1 } = {}) {
  return stream(async function* () {
    const it = src[Symbol.asyncIterator]();
    const pending = [];
    let exhausted = false;
    const launch = () =>
      it.next().then(
        (r) => {
          if (r.done) { exhausted = true; return { done: true }; }
          return Promise.resolve()
            .then(() => fn(r.value))
            .then((value) => ({ value }), (error) => ({ error }));
        },
        (error) => { exhausted = true; return { error }; },
      );
    try {
      while (true) {
        while (pending.length < concurrency && !exhausted) pending.push(launch());
        if (!pending.length) return;
        const r = await pending.shift();
        if (r.done) return;
        if ("error" in r) {
          await Promise.allSettled(pending);
          pending.length = 0;
          throw r.error;
        }
        yield r.value;
      }
    } finally {
      await Promise.allSettled(pending);
      await it.return?.();
    }
  });
}

export function filter(src, pred) {
  return stream(async function* () {
    for await (const v of src) if (await pred(v)) yield v;
  });
}

export function batch(src, size) {
  return stream(async function* () {
    let buf = [];
    for await (const v of src) {
      buf.push(v);
      if (buf.length >= size) { const b = buf; buf = []; yield b; }
    }
    if (buf.length) yield buf;
  });
}

export function take(src, n) {
  return stream(async function* () {
    if (n <= 0) return;
    let seen = 0;
    for await (const v of src) {
      yield v;
      if (++seen >= n) return;
    }
  });
}
