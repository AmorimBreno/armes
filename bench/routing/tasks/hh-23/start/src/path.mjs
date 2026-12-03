import { PolicyError } from "./errors.mjs";

export function splitPath(p) {
  if (typeof p !== "string" || p === "") throw new PolicyError("BAD_PATH", `invalid path: ${String(p)}`);
  const parts = p.split("/");
  if (parts.some((s) => s === "")) throw new PolicyError("BAD_PATH", `invalid path: ${p}`);
  return parts;
}

export function matchPath(pattern, path) {
  const a = splitPath(pattern);
  const b = splitPath(path);
  return a.length === b.length && a.every((seg, i) => seg === "*" || seg === b[i]);
}
