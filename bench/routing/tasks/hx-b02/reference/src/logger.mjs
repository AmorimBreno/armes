export async function logTo(stream, write) {
  let i = 0;
  for await (const v of stream) write(`[${i++}] ${JSON.stringify(v)}`);
  return i;
}
