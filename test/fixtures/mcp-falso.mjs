// Servidor MCP de mentira (stdio, JSON-RPC por linha) para test/mcp-cliente.test.ts e test/mcp-chat.test.ts.
// Uso: node mcp-falso.mjs <config.json>. O arquivo é lido ao abrir, então o teste muda o servidor entre uma abertura e outra:
//   ferramentas: o que `tools/list` devolve · porPagina: quantas por página · semFim: cursor que nunca acaba
//   lixo: linhas que não são JSON no stdout · mudo: não responde ao initialize · sair: cai ao abrir
// Cada abertura acrescenta uma linha em <config.json>.aberturas. Chamar uma ferramenta não depende de ela estar na lista.
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const arquivo = process.argv[2];
const cfg = arquivo ? JSON.parse(readFileSync(arquivo, "utf8")) : {};
if (arquivo) appendFileSync(`${arquivo}.aberturas`, `${process.pid}\n`);
if (cfg.sair) {
  process.stderr.write("faltou um arquivo\n");
  process.exit(4);
}
const ferramentas = cfg.ferramentas ?? [];
const porPagina = cfg.porPagina ?? Infinity;
const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
const texto = (id, text, extra = {}) => send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], ...extra } });
const cancelados = [];
const respostas = [];
const netos = [];

const chamadas = {
  eco: (id, a) => texto(id, `eco: ${a.texto ?? ""}`),
  falha: (id) => texto(id, "não deu", { isError: true }),
  acento(id) {
    // o "ã" tem dois bytes: um em cada bloco
    const b = Buffer.from(`${JSON.stringify({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "são João" }] } })}\n`);
    const meio = b.indexOf(0xc3) + 1;
    process.stdout.write(b.subarray(0, meio), () => setTimeout(() => process.stdout.write(b.subarray(meio)), 30));
  },
  imagem: (id, a) => send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "a tela" }, { type: "image", data: Buffer.alloc(a.bytes, 7).toString("base64"), mimeType: a.tipo ?? "image/png" }] } }),
  gigante: (id, a) => texto(id, "x".repeat(a.bytes)),
  morre() {
    process.stderr.write("acabou a memória\n");
    process.exit(3);
  },
  // responde e sai logo em seguida: a resposta não pode se perder
  responde_e_sai: (id) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "última palavra" }] } })}\n`, () => process.exit(0)),
  cala() {},
  neto(id) {
    const n = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    netos.push(n);
    texto(id, String(n.pid));
  },
  ambiente: (id) => texto(id, JSON.stringify({ cwd: process.cwd(), env: process.env })),
  // pedidos do servidor com o mesmo número da chamada: o cliente não pode confundir com a resposta
  pergunta(id) {
    send({ jsonrpc: "2.0", id, method: "ping" });
    send({ jsonrpc: "2.0", id, method: "sampling/createMessage", params: {} });
    const t = setInterval(() => {
      if (respostas.length < 2) return;
      clearInterval(t);
      texto(id, JSON.stringify(respostas));
    }, 5);
  },
  cancelados: (id) => texto(id, JSON.stringify(cancelados)),
};

if (cfg.lixo) process.stdout.write("Servidor pronto!\n{isto não é json\nnull\n[1,2]\n\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (m.method === "initialize") {
    if (!cfg.mudo) send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "falso", version: "1" } } });
  } else if (m.method === "notifications/cancelled") cancelados.push(m.params);
  else if (m.method === "tools/list") {
    const de = Number(m.params?.cursor ?? 0);
    const ate = de + porPagina;
    const nextCursor = cfg.semFim ? String(de + 1) : ate < ferramentas.length ? String(ate) : undefined;
    send({ jsonrpc: "2.0", id: m.id, result: { tools: ferramentas.slice(de, ate), ...(nextCursor ? { nextCursor } : {}) } });
  } else if (m.method === "tools/call") {
    const f = chamadas[m.params.name] ?? ((id) => texto(id, `chamou ${m.params.name} com ${JSON.stringify(m.params.arguments)}`));
    f(m.id, m.params.arguments ?? {});
  } else if (m.method === undefined && m.id !== undefined) respostas.push(m.result ? "ok" : m.error?.code);
});
// sem ninguém do outro lado, sai (o neto fica: é o que o teste de encerramento confere)
process.stdin.on("end", () => process.exit(0));
