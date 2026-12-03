export default {
  id: "shipping",
  apply(ctx) {
    const ship = ctx.order.shipping || { method: "standard", zone: 1 };
    const method = ship.method || "standard";
    ctx.shipping = 0;
    if (method === "pickup") return;
    const zone = ship.zone === undefined ? 1 : ship.zone;
    if (!Number.isInteger(zone) || zone < 1) throw new Error("bad zone");
    let cost;
    if (method === "express") {
      cost = 2500 + 500 * (zone - 1);
    } else if (method === "standard") {
      cost = 1000 + 200 * (zone - 1);
      if (ctx.running >= 20000) cost = 0;
    } else {
      throw new Error("bad shipping method " + method);
    }
    if (ctx.freeShip && method !== "express") cost = 0;
    for (const l of ctx.lines) if (l.category === "heavy") cost += l.qty * 150;
    ctx.shipping = cost;
  },
};
