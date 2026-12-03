import { getUsr, getUsrCount, services } from "./users.mjs";

export function handle(route, arg) {
  switch (route) {
    case "user":
      return getUsr(arg);
    case "count":
      return getUsrCount();
    default:
      throw new Error("rota desconhecida");
  }
}

export function viaServices(id) {
  return services.getUsr(id).name.toUpperCase();
}

export function nameOf(id) {
  // getUsr lança se o id não existir
  return getUsr(id).name;
}
