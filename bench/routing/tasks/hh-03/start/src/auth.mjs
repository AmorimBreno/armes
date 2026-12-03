import { forbidden } from "./errors.mjs";

const RANK = { viewer: 0, member: 1, admin: 2 };

export function requireRole(user, role) {
  if (!user || !(user.role in RANK) || RANK[user.role] < RANK[role]) throw forbidden();
}

export function canManageProject(user, project) {
  return user.role === "admin" || (user.role === "member" && project.ownerId === user.id);
}
