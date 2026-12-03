import { listUsers } from "./service.mjs";

export function handleListUsers(repo, query = {}) {
  return { status: 200, body: { users: listUsers(repo) } };
}
