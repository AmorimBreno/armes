import { PolicyError } from "./errors.mjs";

export function splitPath(p) {
  if (typeof p !== "string" || p === "") throw new PolicyError("BAD_PATH", `invalid path: ${String(p)}`);
  const parts = p.split("/");
  if (parts.some((s) => s === "")) throw new PolicyError("BAD_PATH", `invalid path: ${p}`);
  return parts;
}

export function matchPath(pattern, path) {
  const pat = splitPath(pattern);
  const seg = splitPath(path);
  const memo = new Map();
  const rec = (i, j) => {
    const key = i * (seg.length + 1) + j;
    if (memo.has(key)) return memo.get(key);
    let ok;
    if (i === pat.length) ok = j === seg.length;
    else if (pat[i] === "**") {
      ok = false;
      for (let k = j; k <= seg.length && !ok; k++) ok = rec(i + 1, k);
    } else ok = j < seg.length && (pat[i] === "*" || pat[i] === seg[j]) && rec(i + 1, j + 1);
    memo.set(key, ok);
    return ok;
  };
  return rec(0, 0);
}

export function covers(scope, path) {
  return scope === null || path === scope || path.startsWith(scope + "/");
}
