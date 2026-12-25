import { createServer } from "node:http";
import { abrirBanco } from "./banco.js";
import { rotas } from "./rotas.js";
import { contaDe, entrar } from "./sessao.js";

/** Mapa da página de contato. Chave de navegador, presa ao domínio da clínica no painel do provedor. */
const CHAVE_DO_MAPA = "chave-publica-de-exemplo";

const casar = (metodo, caminho) => {
  for (const [nome, rota] of Object.entries(rotas)) {
    const [m, forma] = nome.split(" ");
    const achou = m === metodo && new RegExp(`^${forma.replace(":id", "(\\d+)")}$`).exec(caminho);
    if (achou) return { rota, id: Number(achou[1]) };
  }
};

export function criarServidor(db = abrirBanco()) {
  return createServer(async (req, res) => {
    const json = (status, corpo) => res.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(corpo));
    try {
      const url = new URL(req.url, "http://localhost");
      let texto = "";
      for await (const parte of req) if ((texto += parte).length > 10_000) return json(413, {});
      const corpo = JSON.parse(texto || "{}") ?? {};
      if (url.pathname === "/configuracao") return json(200, { chaveDoMapa: CHAVE_DO_MAPA });
      if (req.method === "POST" && url.pathname === "/entrar") {
        const sessao = entrar(db, corpo);
        return sessao ? json(200, { sessao }) : json(401, { erro: "E-mail ou senha não conferem." });
      }
      const conta = contaDe(db, req);
      if (!conta) return json(401, { erro: "Entre na sua conta." });
      const alvo = casar(req.method, url.pathname);
      if (!alvo) return json(404, {});
      const r = await alvo.rota({ db, conta, url, corpo, id: alvo.id });
      return json(r.status ?? 200, r);
    } catch (e) {
      console.error(e);
      return json(500, { erro: "Algo falhou do nosso lado." });
    }
  });
}

if (process.argv[1]?.endsWith("servidor.js")) criarServidor().listen(Number(process.env.PORTA) || 4710);
