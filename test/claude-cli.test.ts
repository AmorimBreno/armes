import test from "node:test";
import assert from "node:assert/strict";
import { parseReply, renderMessages } from "../src/agent/claude-cli.js";

test("parseReply extrai chamadas e texto, conta blocos inválidos", () => {
  const r = parseReply('vou ler\n<tool_call>{"name":"read_file","arguments":{"path":"a.js"}}</tool_call>\n<tool_call>{quebrado}</tool_call>');
  assert.equal(r.text, "vou ler");
  assert.deepEqual(r.calls, [{ name: "read_file", arguments: { path: "a.js" } }]);
  assert.equal(r.bad, 1);
});
test("renderMessages é determinístico e só acrescenta (prefixo estável para cache)", () => {
  const m1: any[] = [{ role: "user", content: "oi", timestamp: 1 }];
  const m2: any[] = [...m1, { role: "assistant", content: [{ type: "text", text: "x" }, { type: "toolCall", id: "1", name: "bash", arguments: { command: "ls" } }] }, { role: "toolResult", toolCallId: "1", toolName: "bash", content: [{ type: "text", text: "ok" }] }];
  assert.ok(renderMessages(m2).startsWith(renderMessages(m1)));
});
