import { validarCnpj } from "../validators/cnpj.mjs";

export function emitirNota(cliente) {
  // PF não emite nota aqui; para PJ só checamos o CNPJ (o CPF é validado no cadastro)
  if (!validarCnpj(cliente.doc)) throw new Error("nota exige CNPJ");
  return { numero: 1, cliente };
}
