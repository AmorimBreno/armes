import { ErroHttp } from "./erros.js";

/** A conta de quem chama, pelo `authorization: Bearer`. */
export function exigirConta(db, req) {
  const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
  const conta = token && db.prepare("select c.id, c.papel from sessoes s join contas c on c.id = s.conta_id where s.token = ?").get(token);
  if (!conta) throw new ErroHttp(401, "sem_sessao", "Entre na sua conta.");
  return conta;
}

export function exigirPapel(conta, ...papeis) {
  if (!papeis.includes(conta.papel)) throw new ErroHttp(403, "sem_permissao", "A sua conta não pode fazer isto.");
}
