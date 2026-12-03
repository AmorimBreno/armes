import test from "node:test";
import assert from "node:assert/strict";
import { getUsr, getUsrCount } from "../src/users.mjs";
import { handle, viaServices, nameOf } from "../src/api.mjs";

test("getUsr devolve cópia", () => {
  const u = getUsr(1);
  u.name = "x";
  assert.equal(getUsr(1).name, "Ana");
});
test("getUsr lança para id inexistente", () => assert.throws(() => getUsr(99), /não encontrado/));
test("getUsrCount", () => assert.equal(getUsrCount(), 2));
test("api", () => {
  assert.equal(handle("user", 2).name, "Bruno");
  assert.equal(viaServices(1), "ANA");
  assert.equal(nameOf(2), "Bruno");
});
