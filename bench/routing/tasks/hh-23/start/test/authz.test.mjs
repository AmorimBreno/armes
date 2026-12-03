import test from "node:test";
import assert from "node:assert/strict";
import { createAuthz, PolicyError, matchPath } from "../src/index.mjs";

const roles = {
  viewer: { rules: [{ effect: "allow", actions: ["doc:read"], resources: ["org/*/*"] }] },
  editor: { rules: [{ effect: "allow", actions: ["doc:read", "doc:write"], resources: ["org/acme/*"], when: { owner: true } }] },
};
const resources = { "org/acme/d1": { owner: "u2" }, "org/acme/d2": { owner: "u1" } };
const authz = createAuthz({ roles, assignments: { u1: ["viewer", "editor"], u3: ["viewer"] }, resources });

test("allow flat", () => {
  assert.equal(authz.can("u1", "doc:read", "org/acme/d1"), true);
  assert.equal(authz.can("u1", "doc:write", "org/acme/d1"), false);
  assert.equal(authz.can("u1", "doc:write", "org/acme/d2"), true);
  assert.equal(authz.can("nobody", "doc:read", "org/acme/d1"), false);
});

test("explain", () => {
  assert.deepEqual(authz.explain("u3", "doc:read", "org/x/y"), { allowed: true, decision: "allow", matched: ["viewer#0"] });
  assert.deepEqual(authz.explain("u3", "doc:zzz", "org/x/y"), { allowed: false, decision: "default-deny", matched: [] });
});

test("filter e erros", () => {
  assert.deepEqual(authz.filter("u3", "doc:read", ["org/a/b", "org/a", "x/y/z"]), ["org/a/b"]);
  assert.throws(() => authz.can("u1", "doc:read", "a//b"), (e) => e instanceof PolicyError && e.code === "BAD_PATH");
  assert.throws(() => createAuthz({ roles, assignments: { u: ["ghost"] } }), (e) => e.code === "UNKNOWN_ROLE");
  assert.equal(matchPath("a/*", "a/b"), true);
});
