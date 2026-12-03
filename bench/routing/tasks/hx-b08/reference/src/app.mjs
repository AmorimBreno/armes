import { createI18n } from "./i18n/index.mjs";
import { renderCart } from "./ui/cart.mjs";
import { renderOrder } from "./ui/orders.mjs";
import { renderBadge } from "./ui/notifications.mjs";
import { renderProfile } from "./ui/profile.mjs";
import { renderEta } from "./ui/shipping.mjs";
import { renderError } from "./ui/errors.mjs";
import { renderReceipt } from "./ui/receipt.mjs";
import { renderDashboard } from "./ui/dashboard.mjs";

const SCREENS = {
  cart: renderCart,
  order: renderOrder,
  badge: renderBadge,
  profile: renderProfile,
  eta: renderEta,
  error: renderError,
  receipt: renderReceipt,
  dashboard: renderDashboard,
};

export function createApp({ locale = "en" } = {}) {
  const i18n = createI18n(locale);
  return {
    i18n,
    render(screen, data) {
      const fn = SCREENS[screen];
      if (!fn) throw new Error(`unknown screen: ${screen}`);
      return fn(data, i18n);
    },
  };
}
