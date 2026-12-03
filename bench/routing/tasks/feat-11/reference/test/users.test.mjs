import test from "node:test";
import assert from "node:assert/strict";
import { createRepo } from "../src/repo.mjs";
import { handleListUsers } from "../src/handler.mjs";
import { fetchAllUsers } from "../src/client.mjs";

const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: "u" + (i + 1), createdAt: 1000 + i }));

test("lista tudo", () => {
  const repo = createRepo(mk(3));
  assert.equal(handleListUsers(repo).body.users.length, 3);
});

test("client", () => {
  const repo = createRepo(mk(3));
  assert.equal(fetchAllUsers((q) => handleListUsers(repo, q)).length, 3);
});
