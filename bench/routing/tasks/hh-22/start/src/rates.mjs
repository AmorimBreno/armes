import { memoize } from "./memo.mjs";

export function createRates({ fetchRate, now = Date.now, ttl = 300_000 }) {
  const getRate = memoize((from, to) => fetchRate(from, to), { ttl, now });

  async function convert(cents, from, to) {
    if (from === to) return cents;
    const rate = await getRate(from, to);
    return Math.round(cents * rate);
  }
  return { getRate, convert };
}
