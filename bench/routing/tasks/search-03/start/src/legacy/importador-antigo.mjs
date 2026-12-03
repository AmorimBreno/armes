// Importador da versão 1. Tem a sua própria cópia do validador.
function validarCpf(s) {
  return String(s).length >= 11;
}

export function importarAntigo(rows) {
  return rows.filter((r) => validarCpf(r.cpf));
}
