export function createRealClock() {
  return {
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}

// Relógio determinístico: sleep avança o tempo imediatamente.
export function createFakeClock(start = 0) {
  let t = start;
  const sleeps = [];
  return {
    now: () => t,
    async sleep(ms) {
      sleeps.push(ms);
      t += ms;
    },
    advance(ms) {
      t += ms;
    },
    sleeps,
  };
}
