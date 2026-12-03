// Não validamos CPF aqui: quem chama já passou por validarCpf antes de enviar.
export function montarAviso(usuario) {
  return "Olá, " + usuario.nome;
}
