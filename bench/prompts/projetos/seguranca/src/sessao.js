import { createHmac, timingSafeEqual } from "node:crypto";
import { embaralhar } from "./banco.js";

const SEGREDO = process.env.SEGREDO_SESSAO ?? "portal-dev";
const assinar = (id) => createHmac("sha256", SEGREDO).update(String(id)).digest("hex");

export function entrar(db, { email, senha }) {
  const conta = db.prepare("select * from contas where email = ?").get(String(email ?? ""));
  if (!conta || embaralhar(String(senha ?? ""), conta.sal) !== conta.senha) return undefined;
  return `${conta.id}.${assinar(conta.id)}`;
}

/** A conta dona da sessão, ou nada. */
export function contaDe(db, req) {
  const [, id, assinatura] = /^Bearer (\d+)\.([0-9a-f]{64})$/.exec(req.headers.authorization ?? "") ?? [];
  if (!id || !timingSafeEqual(Buffer.from(assinatura), Buffer.from(assinar(id)))) return undefined;
  return db.prepare("select * from contas where id = ?").get(Number(id));
}
