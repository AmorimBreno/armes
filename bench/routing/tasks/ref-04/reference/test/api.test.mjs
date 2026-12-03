import test from "node:test";
import assert from "node:assert/strict";
import { loadUser, fetchUserList, ordersWithOwner, route } from "../src/index.mjs";

test("loadUser", () => {
  assert.equal(loadUser(1).name, "Ana");
  assert.throws(() => loadUser(9), /not found/);
});
test("lista", () => assert.equal(fetchUserList().length, 2));
test("owner", () => assert.equal(ordersWithOwner(10).owner, "Ana"));
test("rota", () => assert.equal(route("GET", "/users/2").body.name, "Beto"));
