import { CouponRule } from "./coupon.mjs";
import { VipRule } from "./vip.mjs";
import { BulkRule } from "./bulk.mjs";

export const allRules = () => [new VipRule(), new CouponRule(), new BulkRule()];
