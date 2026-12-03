export function validarCnpj(cnpj) {
  const d = String(cnpj).replace(/\D/g, "");
  return d.length === 14;
}
