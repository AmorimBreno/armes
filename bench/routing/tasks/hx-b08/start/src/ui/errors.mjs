export function renderError({ code, name, count }) {
  switch (code) {
    case "out_of_stock":
      return `${name} is out of stock`;
    case "min_qty":
      return `Minimum order: ${count} unit${count === 1 ? "" : "s"}`;
    case "payment_failed":
      return "Payment failed. Please try again.";
    default:
      return code;
  }
}
