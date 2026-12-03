const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const IDX = /^(0|[1-9][0-9]*)$/;

function fail(msg) { const e = new Error(msg); e.name = "PatchError"; throw e; }

function setOwn(o, k, v) { Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true }); }

function clone(v) {
  if (Array.isArray(v)) return v.map(clone);
  if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) setOwn(o, k, clone(v[k])); return o; }
  return v;
}

function equal(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => own(b, k) && equal(a[k], b[k]));
  }
  return false;
}

function ptr(p) {
  if (typeof p !== "string") fail("pointer must be a string");
  if (p === "") return [];
  if (p[0] !== "/") fail("pointer must start with /");
  return p.slice(1).split("/").map((t) => {
    if (/~(?![01])/.test(t)) fail("bad escape");
    return t.replace(/~1/g, "/").replace(/~0/g, "~");
  });
}

function step(cur, tok) {
  if (Array.isArray(cur)) {
    if (!IDX.test(tok) || Number(tok) >= cur.length) fail("bad index " + tok);
    return cur[Number(tok)];
  }
  if (isObj(cur)) { if (!own(cur, tok)) fail("missing key " + tok); return cur[tok]; }
  fail("cannot traverse a primitive");
}

function get(root, toks) { let c = root; for (const t of toks) c = step(c, t); return c; }

function add(root, toks, value) {
  if (!toks.length) return value;
  const parent = get(root, toks.slice(0, -1)), k = toks[toks.length - 1];
  if (Array.isArray(parent)) {
    if (k === "-") parent.push(value);
    else {
      if (!IDX.test(k) || Number(k) > parent.length) fail("bad index " + k);
      parent.splice(Number(k), 0, value);
    }
  } else if (isObj(parent)) setOwn(parent, k, value);
  else fail("cannot add into a primitive");
  return root;
}

function remove(root, toks) {
  if (!toks.length) fail("cannot remove root");
  const parent = get(root, toks.slice(0, -1)), k = toks[toks.length - 1];
  step(parent, k);
  if (Array.isArray(parent)) parent.splice(Number(k), 1); else delete parent[k];
  return root;
}

const has = (o, k) => k in o && Object.prototype.hasOwnProperty.call(o, k);
const need = (o, k) => { if (!has(o, k) || o[k] === undefined) fail("missing " + k); return o[k]; };

export function applyPatch(doc, patch) {
  if (!Array.isArray(patch)) fail("patch must be an array");
  let root = clone(doc);
  for (const o of patch) {
    if (!isObj(o)) fail("operation must be an object");
    const toks = ptr(need(o, "path"));
    switch (o.op) {
      case "add": root = add(root, toks, clone(need(o, "value"))); break;
      case "remove": root = remove(root, toks); break;
      case "replace": {
        const v = clone(need(o, "value"));
        if (!toks.length) { root = v; break; }
        const parent = get(root, toks.slice(0, -1)), k = toks[toks.length - 1];
        step(parent, k);
        if (Array.isArray(parent)) parent[Number(k)] = v; else setOwn(parent, k, v);
        break;
      }
      case "move": case "copy": {
        const from = ptr(need(o, "from"));
        const val = get(root, from);
        if (o.op === "copy") { root = add(root, toks, clone(val)); break; }
        if (from.length === toks.length && from.every((t, i) => t === toks[i])) break;
        if (from.length < toks.length && from.every((t, i) => t === toks[i])) fail("cannot move into own child");
        root = add(remove(root, from), toks, val);
        break;
      }
      case "test": if (!equal(get(root, toks), need(o, "value"))) fail("test failed"); break;
      default: fail("unknown op");
    }
  }
  return root;
}
