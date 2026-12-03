import { PolicyError } from "./errors.mjs";
import { normalizeRule } from "./rules.mjs";

export function buildRoles(defs) {
  const roles = new Map();
  for (const [name, def] of Object.entries(defs)) {
    const rules = (def.rules ?? []).map((r, i) => {
      const id = `${name}#${i}`;
      return { id, ...normalizeRule(r, id) };
    });
    const parents = def.extends ?? [];
    if (!Array.isArray(parents) || parents.some((p) => typeof p !== "string")) throw new PolicyError("BAD_ROLE", `${name}: extends must be a list of names`);
    roles.set(name, { name, rules, parents: [...parents], effective: null });
  }
  for (const r of roles.values()) {
    for (const p of r.parents) if (!roles.has(p)) throw new PolicyError("UNKNOWN_ROLE", `${r.name} extends unknown role ${p}`);
  }
  const state = new Map();
  const stack = [];
  const visit = (name) => {
    const st = state.get(name);
    if (st === 2) return;
    if (st === 1) {
      const cyc = [...stack.slice(stack.indexOf(name)), name].join(" -> ");
      throw new PolicyError("ROLE_CYCLE", `role cycle: ${cyc}`);
    }
    state.set(name, 1);
    stack.push(name);
    const role = roles.get(name);
    const seen = new Map();
    for (const rule of role.rules) seen.set(rule.id, rule);
    for (const p of role.parents) {
      visit(p);
      for (const rule of roles.get(p).effective) if (!seen.has(rule.id)) seen.set(rule.id, rule);
    }
    role.effective = [...seen.values()];
    stack.pop();
    state.set(name, 2);
  };
  for (const name of roles.keys()) visit(name);
  return roles;
}

export function effectiveRules(roles, name) {
  return roles.get(name).effective;
}
