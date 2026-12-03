export function logTo(stream, write) {
  return new Promise((resolve, reject) => {
    let i = 0;
    stream.on("data", (v) => write(`[${i++}] ${JSON.stringify(v)}`));
    stream.on("end", () => resolve(i));
    stream.on("error", reject);
    stream.start();
  });
}
