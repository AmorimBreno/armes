import { normalizeRule } from "./rules.mjs";

export function buildRoles(defs) {
  const roles = new Map();
  for (const [name, def] of Object.entries(defs)) {
    const rules = (def.rules ?? []).map((r, i) => {
      const id = `${name}#${i}`;
      return { id, ...normalizeRule(r, id) };
    });
    roles.set(name, { name, rules });
  }
  return roles;
}

export function effectiveRules(roles, name) {
  return roles.get(name).rules;
}
