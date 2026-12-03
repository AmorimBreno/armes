import { findUser } from "./users.mjs";

export function renderGreeting(query) {
  const user = findUser(query.userId);
  return `Olá, ${user ? user.name : "visitante"}!`;
}
