export function createStore(items = []) {
  let list = items.map((i) => ({ ...i, tags: [...i.tags] }));
  return {
    all: () => list,
    insert(item) { list.push({ ...item, tags: [...item.tags] }); },
    remove(id) { list = list.filter((i) => i.id !== id); },
    update(id, patch) {
      const it = list.find((i) => i.id === id);
      if (it) Object.assign(it, patch);
    },
  };
}
