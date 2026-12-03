import { listUsersPage, BadRequest } from "./service.mjs";

export function handleListUsers(repo, query = {}) {
  try {
    return { status: 200, body: listUsersPage(repo, query) };
  } catch (e) {
    if (e instanceof BadRequest) return { status: 400, body: { error: e.message } };
    throw e;
  }
}
