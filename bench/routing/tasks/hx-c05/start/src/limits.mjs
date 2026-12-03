// Limites diários por usuário. check() é assíncrona porque consulta o store remoto.
export class Limits {
  constructor(store) { this.store = store; }
  async check(userId, cents) {
    const used = await this.store.usedToday(userId);
    const cap = await this.store.dailyCap(userId);
    return used + cents > cap ? { blocked: true, reason: "limite diário excedido" } : { blocked: false };
  }
}
