import { validarCpf } from "../validators/cpf.mjs";
import { normalizarEmail } from "./email.mjs";

export function registrarUsuario(dados) {
  if (!validarCpf(dados.cpf)) throw new Error("CPF inválido");
  return { ...dados, email: normalizarEmail(dados.email) };
}
