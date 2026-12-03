const USERS = [
  { id: 1, name: "Ana" },
  { id: 2, name: "Bruno" },
  { id: 3, name: "Carla" },
];

export function findUser(id) {
  const n = Number(id);
  return USERS.find((u) => u.id === n) ?? null;
}
