import { PolicyError } from "./errors.mjs";

export function checkAction(action) {
  if (typeof action !== "string" || action === "") throw new PolicyError("BAD_ACTION", "action must be a non-empty string");
  return action;
}

export function matchAction(pattern, action) {
  if (pattern === "*") return true;
  if (pattern.endsWith(":*")) {
    const prefix = pattern.slice(0, -1);
    return action.startsWith(prefix) && action.length > prefix.length;
  }
  return pattern === action;
}
