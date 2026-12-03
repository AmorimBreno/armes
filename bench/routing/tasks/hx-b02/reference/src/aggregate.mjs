export async function stats(stream) {
  const s = { count: 0, sum: 0, min: null, max: null };
  for await (const v of stream) {
    s.count++;
    s.sum += v;
    s.min = s.min === null ? v : Math.min(s.min, v);
    s.max = s.max === null ? v : Math.max(s.max, v);
  }
  return s;
}
