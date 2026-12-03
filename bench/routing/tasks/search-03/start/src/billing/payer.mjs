import * as cpf from "../validators/cpf.mjs";
import { validarCnpj } from "../validators/cnpj.mjs";

export function resolverPagador(doc) {
  if (cpf.validarCpf(doc)) return { tipo: "PF", doc };
  if (validarCnpj(doc)) return { tipo: "PJ", doc };
  return null;
}
