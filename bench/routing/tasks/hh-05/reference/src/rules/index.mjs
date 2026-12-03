import validate from "./validate.mjs";
import volume from "./volume.mjs";
import tier from "./tier.mjs";
import coupon from "./coupon.mjs";
import shipping from "./shipping.mjs";
import tax from "./tax.mjs";

export const rules = [validate, volume, tier, coupon, shipping, tax];
