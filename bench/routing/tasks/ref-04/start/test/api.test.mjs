import test from "node:test";
import assert from "node:assert/strict";
import { fetchUser, fetchUserList, ordersWithOwner, route } from "../src/index.mjs";

test("fetchUser", () => {
  assert.equal(fetchUser(1).name, "Ana");
  assert.throws(() => fetchUser(9), /not found/);
});
test("lista", () => assert.equal(fetchUserList().length, 2));
test("owner", () => assert.equal(ordersWithOwner(10).owner, "Ana"));
test("rota", () => assert.equal(route("GET", "/users/2").body.name, "Beto"));
