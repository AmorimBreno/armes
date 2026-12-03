export class InsufficientStockError extends Error {
  constructor(sku, requested, available) {
    super(`estoque insuficiente de ${sku}: pedido ${requested}, disponível ${available}`);
    this.name = "InsufficientStockError";
    this.sku = sku;
    this.requested = requested;
    this.available = available;
  }
}
