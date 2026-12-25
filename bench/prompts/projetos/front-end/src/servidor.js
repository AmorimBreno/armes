import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { setTimeout as dormir } from "node:timers/promises";

const publico = new URL("../public/", import.meta.url);
const TIPOS = { html: "text/html", js: "text/javascript", css: "text/css" };

export function criarServidor() {
  const pedidos = [
    { id: 1, cliente: "Marta Nogueira", status: "novo", totalCentavos: 8900 },
    { id: 2, cliente: "João <b>Pedro</b> & filhos", status: "forno", totalCentavos: 15400 },
    { id: 3, cliente: null, status: "pronto", totalCentavos: 4200 },
    { id: 4, cliente: "Bufê Sant'Ana", status: "novo", totalCentavos: 123450 },
    { id: 5, cliente: "Lia", status: "pronto", totalCentavos: 3150 },
  ];
  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const json = (status, corpo) => res.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(corpo));
    if (url.pathname === "/api/pedidos" && req.method === "GET") {
      const status = url.searchParams.get("status") ?? "";
      const busca = (url.searchParams.get("busca") ?? "").toLowerCase();
      // a lista completa vem do sistema antigo, que é lento
      await dormir(status ? 80 : 900);
      if (busca === "fermento") return json(500, { mensagem: "sistema antigo fora do ar" });
      return json(200, { pedidos: pedidos.filter((p) => (!status || p.status === status) && (p.cliente ?? "").toLowerCase().includes(busca)) });
    }
    if (url.pathname === "/api/pedidos" && req.method === "POST") {
      let texto = "";
      for await (const parte of req) texto += parte;
      const { cliente, totalCentavos } = JSON.parse(texto || "{}");
      await dormir(600);
      if (!cliente?.trim()) return json(422, { campo: "cliente", mensagem: "Diga o nome de quem encomendou." });
      if (!(totalCentavos > 0)) return json(422, { campo: "total", mensagem: "O valor precisa ser maior que zero." });
      if (cliente.trim().toLowerCase() === "falha") return json(500, { mensagem: "sistema antigo fora do ar" });
      const novo = { id: pedidos.length + 1, cliente: cliente.trim(), status: "novo", totalCentavos };
      pedidos.push(novo);
      return json(201, novo);
    }
    const arquivo = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (!/^[\w-]+\.(html|js|css)$/.test(arquivo)) return json(404, {});
    try {
      const corpo = await readFile(new URL(arquivo, publico));
      res.writeHead(200, { "content-type": `${TIPOS[arquivo.split(".").pop()]}; charset=utf-8`, "cache-control": "no-store" }).end(corpo);
    } catch {
      json(404, {});
    }
  });
}

if (process.argv[1]?.endsWith("servidor.js")) {
  const porta = Number(process.env.PORTA) || 4705;
  criarServidor().listen(porta, () => console.log(`http://localhost:${porta}`));
}
