import { readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { naFila, SITUACOES, total } from "./ordens.js";

const publico = new URL("../public/", import.meta.url);
const TIPOS = { html: "text/html", js: "text/javascript", css: "text/css" };

export function criarServidor(arquivo = new URL("../dados/ordens.json", import.meta.url)) {
  const ler = () => JSON.parse(readFileSync(arquivo, "utf8"));
  return createServer(async (req, res) => {
    const json = (status, corpo) => res.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(corpo));
    const { pathname } = new URL(req.url, "http://localhost");
    if (req.method === "GET" && pathname === "/api/ordens") {
      const ordens = ler();
      return json(200, naFila(ordens).map((o) => ({ ...o, total: total(o, ordens) })));
    }
    const id = Number(/^\/api\/ordens\/(\d+)\/situacao$/.exec(pathname)?.[1]);
    if (req.method === "POST" && id) {
      let texto = "";
      for await (const parte of req) texto += parte;
      const ordens = ler();
      const ordem = ordens.find((o) => o.id === id);
      if (!ordem) return json(404, { erro: "Não achei esta ordem." });
      if (!SITUACOES.includes(texto)) return json(422, { erro: "Situação desconhecida." });
      ordem.situacao = texto;
      writeFileSync(arquivo, `${JSON.stringify(ordens, null, 2)}\n`);
      return json(200, ordem);
    }
    const nome = pathname === "/" ? "index.html" : pathname.slice(1);
    if (!/^[\w-]+\.(html|js|css)$/.test(nome)) return json(404, { erro: "Este endereço não existe." });
    try {
      const corpo = await readFile(new URL(nome, publico));
      res.writeHead(200, { "content-type": `${TIPOS[nome.split(".").pop()]}; charset=utf-8`, "cache-control": "no-store" }).end(corpo);
    } catch {
      json(404, { erro: "Este endereço não existe." });
    }
  });
}

if (process.argv[1]?.endsWith("servidor.js")) {
  const porta = Number(process.env.PORTA) || 4713;
  criarServidor().listen(porta, () => console.log(`http://localhost:${porta}`));
}
