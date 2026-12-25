const PISO = 149;

export function textoDoEmail(cliente, subtotal) {
  const falta = PISO - subtotal / 100;
  const convite = falta > 0 ? `Faltam R$ ${falta.toFixed(2)} para o envio sair de graça.` : "O envio desta compra sai de graça.";
  return `Oi, ${cliente}! O seu carrinho está esperando. ${convite}`;
}
