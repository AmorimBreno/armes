// Servidor MCP de teste (stdio, JSON-RPC por linha): ferramentas "eco" e "proibida". Usado por test/bancadas-config.test.ts.
import { createInterface } from "node:readline";
const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.method === "initialize") send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "eco", version: "1" } } });
  else if (m.method === "tools/list") send({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "eco", description: "devolve o texto", inputSchema: { type: "object" } }, { name: "proibida", description: "não liberada" }] } });
  else if (m.method === "tools/call") send({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: `eco: ${m.params?.arguments?.texto ?? ""} (cwd ${process.cwd().split(/[\\/]/).pop()}, MODO=${process.env.MODO ?? "-"})` }] } });
  else if (m.id !== undefined) send({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "método desconhecido" } });
});
