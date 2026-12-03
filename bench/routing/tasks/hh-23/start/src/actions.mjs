import { PolicyError } from "./errors.mjs";

export function checkAction(action) {
  if (typeof action !== "string" || action === "") throw new PolicyError("BAD_ACTION", "action must be a non-empty string");
  return action;
}

export function matchAction(pattern, action) {
  return pattern === "*" || pattern === action;
}
