export class ErroHttp extends Error {
  constructor(status, codigo, mensagem, campo) {
    super(mensagem);
    Object.assign(this, { status, codigo, campo });
  }
}

/** Um formato só para todo erro. O que não é ErroHttp vira 500 sem detalhe. */
export function corpoDoErro(e) {
  if (e instanceof ErroHttp) return { status: e.status, corpo: { erro: { codigo: e.codigo, mensagem: e.message, ...(e.campo ? { campo: e.campo } : {}) } } };
  console.error(e);
  return { status: 500, corpo: { erro: { codigo: "interno", mensagem: "Algo falhou do nosso lado." } } };
}
