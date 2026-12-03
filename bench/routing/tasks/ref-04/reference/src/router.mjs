import { readFileSync } from "node:fs";
import * as users from "./users.mjs";
import * as orders from "./orders.mjs";

const modules = { users, orders };
const routes = JSON.parse(readFileSync(new URL("./routes.json", import.meta.url), "utf8"));

export function route(method, path) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const names = r.path.split("/");
    const parts = path.split("/");
    if (names.length !== parts.length) continue;
    const params = [];
    const ok = names.every((n, i) => (n.startsWith(":") ? (params.push(parts[i]), true) : n === parts[i]));
    if (!ok) continue;
    const fn = modules[r.module][`${r.action}${r.entity}`];
    try {
      return { status: 200, body: fn(...params) };
    } catch (e) {
      return { status: 404, body: { error: e.message } };
    }
  }
  return { status: 404, body: { error: "no route" } };
}
