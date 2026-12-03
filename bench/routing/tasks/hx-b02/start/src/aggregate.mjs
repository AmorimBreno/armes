export function stats(stream) {
  return new Promise((resolve, reject) => {
    const s = { count: 0, sum: 0, min: null, max: null };
    stream.on("data", (v) => {
      s.count++;
      s.sum += v;
      s.min = s.min === null ? v : Math.min(s.min, v);
      s.max = s.max === null ? v : Math.max(s.max, v);
    });
    stream.on("end", () => resolve(s));
    stream.on("error", reject);
    stream.start();
  });
}
