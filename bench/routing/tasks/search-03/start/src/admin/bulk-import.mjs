import { validarCpf as vCpf } from "../validators/cpf.mjs";

export function importarLote(linhas) {
  const ok = [];
  for (const l of linhas) if (vCpf(l.cpf)) ok.push(l);
  return ok;
}
