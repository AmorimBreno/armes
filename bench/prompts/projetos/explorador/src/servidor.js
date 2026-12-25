import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { textoDoEmail } from "./emails/carrinho-abandonado.js";
import { closeOrder } from "./rotas/checkout.js";

const publico = new URL("../public/", import.meta.url);

export const servidor = createServer(async (req, res) => {
  const responder = (status, corpo, tipo = "application/json") => res.writeHead(status, { "content-type": `${tipo}; charset=utf-8` }).end(corpo);
  if (req.method === "GET" && req.url === "/") return responder(200, readFileSync(new URL("carrinho.html", publico)), "text/html");
  if (req.method === "POST" && (req.url === "/api/checkout" || req.url === "/api/lembrete")) {
    let texto = "";
    for await (const parte of req) texto += parte;
    const corpo = JSON.parse(texto);
    if (req.url === "/api/checkout") return responder(200, JSON.stringify(closeOrder(corpo)));
    return responder(200, JSON.stringify({ texto: textoDoEmail(corpo.cliente, closeOrder(corpo).subtotal) }));
  }
  responder(404, "{}");
});

if (process.argv[1]?.endsWith("servidor.js")) servidor.listen(Number(process.env.PORTA) || 4702);
