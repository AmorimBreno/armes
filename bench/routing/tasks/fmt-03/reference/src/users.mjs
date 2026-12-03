const DB = new Map([
  [1, { id: 1, name: "Ana" }],
  [2, { id: 2, name: "Bruno" }],
]);

export function fetchUser(id) {
  const u = DB.get(id);
  if (!u) throw new Error(`usuario ${id} não encontrado`);
  return { ...u };
}

export function getUsrCount() {
  return DB.size;
}

export const services = { fetchUser, getUsrCount };
