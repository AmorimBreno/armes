import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { armesOptions } from "../bench/vs-claude-code/armes-config.js";
import { AGENT_PROFILE_V17 as P, profileTools } from "../src/agent/profile.js";
import { toolSchemas } from "../src/core/tool-events.js";

describe("perfil v17", () => {
  it("bate com a variante v17 do bench", () => {
    const v = armesOptions("v17");
    assert.equal(P.truncateChars, v.truncateChars);
    assert.equal(P.verifyBeforeStop, v.verifyBeforeStop);
    assert.equal(P.stablePrefix, v.stablePrefix);
    assert.equal(P.defaultReasoning, v.reasoning);
    assert.equal(P.richTools, v.richTools);
    assert.equal(P.parity, v.parity);
  });
  it("o app oferece os mesmos esquemas do bench, na ordem canônica", () => {
    const bench = profileTools(undefined, { richTools: true, parity: true });
    assert.deepEqual(toolSchemas(["bash", "read_file"] as never), bench.filter((t) => ["bash", "read_file"].includes(t.name)));
    assert.deepEqual(bench.map((t) => t.name), ["read_file", "write_file", "edit_file", "list_dir", "bash"]);
    assert.match(JSON.stringify(bench.find((t) => t.name === "bash")), /timeout_ms/);
  });
});
