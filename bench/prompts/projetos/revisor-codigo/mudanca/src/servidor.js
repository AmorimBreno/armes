import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { adiar, devolver } from "./alugueis.js";
import { livres } from "./estoque.js";
import { multa } from "./multa.js";

const FERRAMENTAS = ["furadeira", "serra", "lixadeira", "betoneira"];

export function criarServidor({ arquivo, hoje = () => new Date().toISOString().slice(0, 10) }) {
  const ler = () => JSON.parse(readFileSync(arquivo, "utf8"));
  const gravar = (lista) => writeFileSync(arquivo, JSON.stringify(lista, null, 2));
  const trocar = (id, fazer) => {
    const lista = ler();
    const i = lista.findIndex((a) => a.id === id);
    if (i < 0) throw new Error("NAO_ENCONTRADO");
    lista[i] = fazer(lista[i]);
    gravar(lista);
    return lista[i];
  };
  const lerDias = async (req) => {
    let texto = "";
    for await (const parte of req) texto += parte;
    let dias;
    try {
      ({ dias } = JSON.parse(texto));
    } catch {
      // corpo que não dá para ler cai na recusa abaixo
    }
    if (!Number.isInteger(dias) || dias < 1 || dias > 7) throw new Error("DIAS_INVALIDOS");
    return dias;
  };
  return createServer(async (req, res) => {
    const json = (status, corpo) => res.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(corpo));
    const [, recurso, id, acao] = new URL(req.url, "http://localhost").pathname.split("/");
    try {
      if (req.method === "GET" && recurso === "alugueis") return json(200, ler().map((a) => ({ ...a, multa: a.status === "devolvido" ? 0 : multa(a, hoje()) })));
      if (req.method === "GET" && recurso === "livres") return json(200, livres(FERRAMENTAS, ler()));
      if (req.method === "POST" && acao === "devolver") return json(200, trocar(id, devolver));
      if (req.method === "POST" && acao === "adiar") {
        const dias = await lerDias(req);
        return json(200, trocar(id, (a) => adiar(a, dias, hoje())));
      }
      return json(404, { erro: "NAO_ENCONTRADO" });
    } catch (e) {
      return json(e.message === "NAO_ENCONTRADO" ? 404 : 409, { erro: e.message });
    }
  });
}

if (process.argv[1]?.endsWith("servidor.js")) criarServidor({ arquivo: new URL("../dados/alugueis.json", import.meta.url) }).listen(Number(process.env.PORTA) || 4709);
