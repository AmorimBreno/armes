import { PolicyError } from "./errors.mjs";
import { splitPath, matchPath, covers } from "./path.mjs";
import { checkAction, matchAction } from "./actions.mjs";
import { buildRoles, effectiveRules } from "./roles.mjs";
import { createResources } from "./resources.mjs";
import { holds } from "./conditions.mjs";

export function createAuthz({ roles: defs = {}, assignments = {}, resources = {} } = {}) {
  const roles = buildRoles(defs);
  for (const p of Object.keys(resources)) splitPath(p);
  const res = createResources(resources);
  const byUser = new Map();
  for (const [userId, list] of Object.entries(assignments)) {
    if (!Array.isArray(list)) throw new PolicyError("BAD_ASSIGNMENT", `assignments for ${userId} must be a list`);
    const items = [];
    for (const item of list) {
      let role, scope = null;
      if (typeof item === "string") role = item;
      else if (item && typeof item === "object" && typeof item.role === "string") {
        role = item.role;
        if (item.scope !== undefined && item.scope !== null) {
          splitPath(item.scope);
          if (item.scope.split("/").some((s) => s === "*" || s === "**")) throw new PolicyError("BAD_ASSIGNMENT", "scope can't have wildcards");
          scope = item.scope;
        }
      } else throw new PolicyError("BAD_ASSIGNMENT", `bad assignment for ${userId}`);
      if (!roles.has(role)) throw new PolicyError("UNKNOWN_ROLE", `unknown role ${role}`);
      items.push({ role, scope });
    }
    byUser.set(userId, items);
  }

  function applicable(userId, action, resource) {
    checkAction(action);
    splitPath(resource);
    const attrs = res.attrs(resource);
    const out = new Map();
    for (const { role, scope } of byUser.get(userId) ?? []) {
      if (!covers(scope, resource)) continue;
      for (const rule of effectiveRules(roles, role)) {
        if (out.has(rule.id)) continue;
        if (
          rule.actions.some((p) => matchAction(p, action)) &&
          rule.resources.some((p) => matchPath(p, resource)) &&
          holds(rule.when, { userId, attrs })
        ) out.set(rule.id, rule);
      }
    }
    return [...out.values()];
  }

  function explain(userId, action, resource) {
    const hits = applicable(userId, action, resource);
    const pick = (eff) => hits.filter((r) => r.effect === eff).map((r) => r.id).sort();
    const denies = pick("deny");
    if (denies.length) return { allowed: false, decision: "deny", matched: denies };
    const allows = pick("allow");
    if (allows.length) return { allowed: true, decision: "allow", matched: allows };
    return { allowed: false, decision: "default-deny", matched: [] };
  }

  const can = (userId, action, resource) => explain(userId, action, resource).allowed;
  const filter = (userId, action, list) => list.filter((r) => can(userId, action, r));
  return { can, explain, filter };
}
