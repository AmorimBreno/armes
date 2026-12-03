const ROLES = {
  viewer: { inherits: [], perms: ["project:read", "doc:read"] },
  editor: { inherits: ["viewer"], perms: ["doc:write:own"] },
  publisher: { inherits: ["viewer"], perms: ["doc:publish"] },
  manager: { inherits: ["editor", "publisher"], perms: ["project:create", "doc:write:any"] },
  admin: { inherits: ["manager"], perms: ["project:delete"] },
};

function collect(role, acc, seen) {
  if (seen.has(role) || !Object.hasOwn(ROLES, role)) return;
  seen.add(role);
  for (const p of ROLES[role].perms) acc.add(p);
  for (const parent of ROLES[role].inherits) collect(parent, acc, seen);
}

export function permissionsOf(user) {
  const acc = new Set();
  const seen = new Set();
  for (const r of user.roles ?? []) collect(r, acc, seen);
  return acc;
}

function denied(user, perm) {
  for (const pat of user.deny ?? []) {
    if (pat === perm) return true;
    if (pat.endsWith(":*") && perm.startsWith(pat.slice(0, -1))) return true;
  }
  return false;
}

export function can(user, perm) {
  return permissionsOf(user).has(perm) && !denied(user, perm);
}

export function forbid(ctx, permission) {
  ctx.audit.record({ user: ctx.user.id, method: ctx.req.method, path: ctx.req.path, permission, outcome: "denied" });
  return { status: 403, body: { error: "forbidden", permission } };
}

// devolve a resposta 403 se faltar a permissão, ou null
export function require(ctx, perm) {
  return can(ctx.user, perm) ? null : forbid(ctx, perm);
}
