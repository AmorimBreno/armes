import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const publico = new URL("../artefatos/", import.meta.url);
const TIPOS = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml" };
const porta = Number(process.env.PORTA) || 4712;

createServer(async (req, res) => {
  const caminho = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const arquivo = caminho === "/" ? "index.html" : caminho.slice(1);
  try {
    if (!/^[\w-]+(\/[\w-]+)*\.\w+$/.test(arquivo)) throw new Error("caminho");
    const corpo = await readFile(new URL(arquivo, publico));
    res.writeHead(200, { "content-type": `${TIPOS[arquivo.split(".").pop()] ?? "text/plain"}; charset=utf-8`, "cache-control": "no-store" }).end(corpo);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("não encontrado");
  }
}).listen(porta, () => console.log(`http://localhost:${porta}`));
