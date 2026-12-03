export class BadRequest extends Error {}

export function encodeCursor(u) {
  return Buffer.from(JSON.stringify([u.createdAt, u.id])).toString("base64url");
}

export function decodeCursor(c) {
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
    if (!Number.isFinite(createdAt) || !Number.isFinite(id)) throw new Error();
    return { createdAt, id };
  } catch {
    throw new BadRequest("invalid cursor");
  }
}

export function listUsers(repo) {
  return repo.all();
}

export function listUsersPage(repo, { limit = 20, cursor } = {}) {
  const n = typeof limit === "string" && /^\d+$/.test(limit) ? Number(limit) : limit;
  if (!Number.isInteger(n) || n < 1 || n > 100) throw new BadRequest("limit must be an integer between 1 and 100");
  const pos = cursor === undefined || cursor === null ? null : decodeCursor(cursor);
  const rows = repo.after(pos, n + 1);
  const users = rows.slice(0, n);
  return { users, nextCursor: rows.length > n ? encodeCursor(users[users.length - 1]) : null };
}
