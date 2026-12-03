export function once(fn) {
  let called = false;
  return (...args) => {
    if (called) return undefined;
    called = true;
    return fn(...args);
  };
}

export function sleep(ms, cb) {
  setTimeout(cb, ms);
}
