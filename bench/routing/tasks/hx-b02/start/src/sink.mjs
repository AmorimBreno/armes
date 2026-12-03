export function collect(stream) {
  return new Promise((resolve, reject) => {
    const items = [];
    stream.on("data", (v) => items.push(v));
    stream.on("end", () => resolve(items));
    stream.on("error", reject);
    stream.start();
  });
}
