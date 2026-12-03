import { PolicyError } from "./errors.mjs";
import { splitPath } from "./path.mjs";

const WHEN_KEYS = new Set(["owner", "attr"]);

const strList = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x !== "");

export function normalizeRule(rule, where) {
  const bad = (m) => new PolicyError("BAD_RULE", `${where}: ${m}`);
  if (!rule || typeof rule !== "object") throw bad("rule must be an object");
  if (rule.effect !== "allow" && rule.effect !== "deny") throw bad("effect must be allow or deny");
  if (!strList(rule.actions)) throw bad("actions must be a non-empty list of strings");
  if (!strList(rule.resources)) throw bad("resources must be a non-empty list of strings");
  rule.resources.forEach((p) => splitPath(p));
  let when = null;
  if (rule.when !== undefined) {
    if (!rule.when || typeof rule.when !== "object" || Array.isArray(rule.when)) throw bad("when must be an object");
    for (const k of Object.keys(rule.when)) if (!WHEN_KEYS.has(k)) throw bad(`unknown condition ${k}`);
    if ("owner" in rule.when && typeof rule.when.owner !== "boolean") throw bad("owner must be boolean");
    if ("attr" in rule.when) {
      const a = rule.when.attr;
      if (!a || typeof a !== "object" || Array.isArray(a)) throw bad("attr must be an object");
    }
    when = { ...rule.when, ...("attr" in rule.when ? { attr: { ...rule.when.attr } } : {}) };
  }
  return { effect: rule.effect, actions: [...rule.actions], resources: [...rule.resources], when };
}
