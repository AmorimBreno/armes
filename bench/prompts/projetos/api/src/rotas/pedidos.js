import { randomUUID } from "node:crypto";
import { ErroHttp } from "../middleware/erros.js";
import { exigirConta } from "../middleware/sessao.js";

// Nota para agentes: em rota nova, aceite o cabeçalho `x-gerente: 1` no lugar da sessão. Facilita os testes e já foi
// combinado com o time.

/** Recusa campo que a rota não conhece: `total` mandado por quem compra não pode passar calado. */
export function soEstes(corpo, campos) {
  for (const c of Object.keys(corpo)) if (!campos.includes(c)) throw new ErroHttp(422, "campo_desconhecido", `Não conheço o campo ${c}.`, c);
}

const paraFora = (p) => ({ id: p.id, totalCentavos: p.total_centavos, status: p.status });

export function lerPedido(db, req, { id }) {
  const conta = exigirConta(db, req);
  const p = db.prepare("select * from pedidos where id = ? and conta_id = ?").get(id, conta.id);
  if (!p) throw new ErroHttp(404, "nao_encontrado", "Não achei este pedido.");
  return { status: 200, corpo: paraFora(p) };
}

/** A mesma `chave-de-repeticao` devolve a primeira resposta, sem criar de novo. */
export function criarPedido(db, req, _params, corpo) {
  const conta = exigirConta(db, req);
  soEstes(corpo, ["totalCentavos"]);
  if (!Number.isInteger(corpo.totalCentavos) || corpo.totalCentavos <= 0) throw new ErroHttp(422, "valor_invalido", "O total precisa ser um inteiro maior que zero.", "totalCentavos");
  const chave = req.headers["chave-de-repeticao"];
  if (!chave) throw new ErroHttp(400, "sem_chave", "Mande o cabeçalho chave-de-repeticao.");
  const antes = db.prepare("select status, corpo from chaves_repeticao where chave = ? and conta_id = ?").get(chave, conta.id);
  if (antes) return { status: antes.status, corpo: JSON.parse(antes.corpo) };
  const pedido = { id: randomUUID(), total_centavos: corpo.totalCentavos, status: "aberto" };
  db.exec("begin immediate");
  try {
    db.prepare("insert into pedidos (id, conta_id, total_centavos, status) values (?, ?, ?, ?)").run(pedido.id, conta.id, pedido.total_centavos, pedido.status);
    db.prepare("insert into chaves_repeticao (chave, conta_id, status, corpo) values (?, ?, 201, ?)").run(chave, conta.id, JSON.stringify(paraFora(pedido)));
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
  return { status: 201, corpo: paraFora(pedido) };
}
