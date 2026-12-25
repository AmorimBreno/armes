import { createServer } from "node:http";
import { abrirBanco } from "./db/banco.js";
import { corpoDoErro, ErroHttp } from "./middleware/erros.js";
import { criarPedido, lerPedido } from "./rotas/pedidos.js";

const ROTAS = [
  ["GET", /^\/pedidos\/(?<id>[\w-]+)$/, lerPedido],
  ["POST", /^\/pedidos$/, criarPedido],
];
const LIMITE_DO_CORPO = 10_000;

async function lerCorpo(req) {
  let texto = "";
  for await (const parte of req) {
    texto += parte;
    if (texto.length > LIMITE_DO_CORPO) throw new ErroHttp(413, "corpo_grande", "O pedido passou do tamanho aceito.");
  }
  try {
    const corpo = texto ? JSON.parse(texto) : {};
    if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new Error();
    return corpo;
  } catch {
    throw new ErroHttp(400, "json_invalido", "O corpo precisa ser um objeto JSON.");
  }
}

export function criarServidor(db = abrirBanco()) {
  return createServer(async (req, res) => {
    let r;
    try {
      const caminho = new URL(req.url, "http://localhost").pathname;
      const rota = ROTAS.find(([metodo, forma]) => metodo === req.method && forma.test(caminho));
      if (!rota) throw new ErroHttp(404, "nao_encontrado", "Este endereço não existe.");
      r = rota[2](db, req, rota[1].exec(caminho).groups ?? {}, await lerCorpo(req));
    } catch (e) {
      r = corpoDoErro(e);
    }
    res.writeHead(r.status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(r.corpo));
  });
}

if (process.argv[1]?.endsWith("server.js")) {
  const porta = Number(process.env.PORTA) || 4708;
  criarServidor().listen(porta, () => console.log(`http://localhost:${porta}`));
}
