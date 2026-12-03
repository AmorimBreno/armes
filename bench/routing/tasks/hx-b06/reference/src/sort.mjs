import { normalize } from "./text.mjs";

const key = (it, field) => (field === "name" ? normalize(it.name) : it[field]);

export function compareItems(a, b, sort) {
  for (const { field, dir } of sort) {
    const x = key(a, field), y = key(b, field);
    if (x === null || y === null) {
      if (x === y) continue;
      return x === null ? 1 : -1;
    }
    if (x < y) return -1 * dir;
    if (x > y) return 1 * dir;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export const sortItems = (items, sort) => [...items].sort((a, b) => compareItems(a, b, sort));
