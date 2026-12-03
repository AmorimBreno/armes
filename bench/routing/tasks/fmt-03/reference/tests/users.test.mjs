import test from "node:test";
import assert from "node:assert/strict";
import { fetchUser, getUsrCount } from "../src/users.mjs";
import { handle, viaServices, nameOf } from "../src/api.mjs";

test("fetchUser devolve cópia", () => {
  const u = fetchUser(1);
  u.name = "x";
  assert.equal(fetchUser(1).name, "Ana");
});
test("fetchUser lança para id inexistente", () => assert.throws(() => fetchUser(99), /não encontrado/));
test("getUsrCount", () => assert.equal(getUsrCount(), 2));
test("api", () => {
  assert.equal(handle("user", 2).name, "Bruno");
  assert.equal(viaServices(1), "ANA");
  assert.equal(nameOf(2), "Bruno");
});
