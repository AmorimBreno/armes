import { validarCpf } from "./cpf.mjs";
import { validarCnpj } from "./cnpj.mjs";

export function validarCpfOuCnpj(doc) {
  const n = String(doc).replace(/\D/g, "").length;
  return n === 11 ? validarCpf(doc) : validarCnpj(doc);
}
