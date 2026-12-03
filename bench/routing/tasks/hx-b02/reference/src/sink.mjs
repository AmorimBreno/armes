export async function collect(stream) {
  const items = [];
  for await (const v of stream) items.push(v);
  return items;
}
