const DB = { 1: { id: 1, name: "Ana" }, 2: { id: 2, name: "Beto" } };

export function fetchUser(id) {
  const u = DB[id];
  if (!u) throw new Error(`user ${id} not found`);
  return { ...u };
}

export function fetchUserList() {
  return Object.values(DB).map((u) => ({ ...u }));
}
