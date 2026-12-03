import { normalize } from "./text.mjs";

export function sortItems(items, { field, dir }) {
  const key = (it) => (field === "name" ? normalize(it.name) : it[field]);
  return [...items].sort((a, b) => {
    const x = key(a), y = key(b);
    if (x === y) return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x < y ? -1 : 1) * dir;
  });
}
