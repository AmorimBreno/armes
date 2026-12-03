import { PolicyError } from "./errors.mjs";
import { splitPath, matchPath } from "./path.mjs";
import { checkAction, matchAction } from "./actions.mjs";
import { buildRoles, effectiveRules } from "./roles.mjs";
import { createResources } from "./resources.mjs";
import { holds } from "./conditions.mjs";

export function createAuthz({ roles: defs = {}, assignments = {}, resources = {} } = {}) {
  const roles = buildRoles(defs);
  const res = createResources(resources);
  const byUser = new Map();
  for (const [userId, list] of Object.entries(assignments)) {
    const names = [];
    for (const item of list) {
      if (typeof item !== "string") throw new PolicyError("BAD_ASSIGNMENT", `unsupported assignment for ${userId}`);
      if (!roles.has(item)) throw new PolicyError("UNKNOWN_ROLE", `unknown role ${item}`);
      names.push(item);
    }
    byUser.set(userId, names);
  }

  function applicable(userId, action, resource) {
    checkAction(action);
    splitPath(resource);
    const attrs = res.attrs(resource);
    const out = [];
    for (const name of byUser.get(userId) ?? []) {
      for (const rule of effectiveRules(roles, name)) {
        if (
          rule.actions.some((p) => matchAction(p, action)) &&
          rule.resources.some((p) => matchPath(p, resource)) &&
          holds(rule.when, { userId, attrs })
        ) out.push(rule);
      }
    }
    return out;
  }

  function explain(userId, action, resource) {
    const hits = applicable(userId, action, resource);
    if (!hits.length) return { allowed: false, decision: "default-deny", matched: [] };
    const first = hits[0];
    return { allowed: first.effect === "allow", decision: first.effect, matched: [first.id] };
  }

  const can = (userId, action, resource) => explain(userId, action, resource).allowed;
  const filter = (userId, action, list) => list.filter((r) => can(userId, action, r));
  return { can, explain, filter };
}
