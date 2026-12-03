import { fetchUser, getUsrCount, services } from "./users.mjs";

export function handle(route, arg) {
  switch (route) {
    case "user":
      return fetchUser(arg);
    case "count":
      return getUsrCount();
    default:
      throw new Error("rota desconhecida");
  }
}

export function viaServices(id) {
  return services.fetchUser(id).name.toUpperCase();
}

export function nameOf(id) {
  // fetchUser lança se o id não existir
  return fetchUser(id).name;
}
